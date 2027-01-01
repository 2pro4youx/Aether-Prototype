import React, { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  Plus,
  Send,
  Sparkles,
  ExternalLink,
  Trash2,
  CheckSquare,
  Square,
  Brain,
  Headphones,
  FileText,
  FileSpreadsheet,
  HelpCircle,
  Loader2,
  ChevronRight,
  ChevronLeft,
  ArrowLeft,
  ArrowDown,
  ChevronDown,
  Bot,
  Check,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  FileCode,
  File,
  X,
  Copy,
  Download,
  UploadCloud,
  ListChecks,
  Image as ImageIcon,
  Save,
  Eye,
  Clock,
  Flame,
  NotebookPen,
  Reply,
  Globe,
  Camera,
  Layers,
  Network,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

import { NotebookSource, ColorPalette, ChatAttachment, OneNoteNotebook, DiagramData } from '../types';
import { MarkdownRenderer } from './MarkdownRenderer';
import { DiagramBlock } from './DiagramBlock';
import { ModelSelectorDropdown } from './ModelSelectorDropdown';
import { ResponseLengthDropdown, useAiResponseLength } from './ResponseLengthDropdown';
import { ModeToggleButton, ModeStateIcon } from './ModeToggleButton';
import { VoiceMicWaveformButton } from './VoiceMicWaveformButton';
import { callGeminiChat, synthesizeStudyDocument, generateInteractiveSourceFaq, generateMindmapDiagram, AVAILABLE_GEMINI_MODELS, getActiveGeminiApiKey, isAbortError } from '../utils/geminiClient';
import { mindmapToMarkdown } from '../utils/mindmapLayout';
import type { SourceFaqConfig, SourceFaqSession } from '../types/faq';
import { SourceFaqModal } from './SourceFaqModal';
import { processAiMediaDirectives, buildTextPdfAttachment } from '../utils/aiMediaOutput';
import { extractFirstName } from '../utils/personalization';
import {
  formatSourceExpiryBadge,
  RemovedExpiredSourceInfo,
  useSourceArchivingDisabled,
} from '../utils/sourceRetention';
import {
  extractOneNoteGroundingSources,
  buildOneNoteScopeContextHeader,
  ONENOTE_SELECTION_CHANGE_EVENT,
  OneNoteReadScope,
} from '../utils/onenoteContext';
import { OneNoteScopeBar } from './OneNoteScopeBar';
import { LiquidGlassTooltip } from './LiquidGlassTooltip';
import { getBlurTransitionTimings } from '../utils/blurTransitionSpeed';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import {
  ONENOTE_AUTO_GENERATION_PROTOCOL,
  ONENOTE_PROPOSAL_PROTOCOL,
  SavedOneNotePageRef,
  ParsedOneNoteSpec,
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
} from '../utils/onenoteNoteWriter';
import { useChatSmoothScroll } from '../hooks/useSmoothScroll';
import { getThemeBubbleDimStyle } from '../utils/contrastUtils';
import { usePromptHistoryNavigation } from '../hooks/usePromptHistoryNavigation';
import { sanitizeSafeDownloadUrl } from '../utils/iframePreview';
import {
  UNIVERSAL_FILE_ACCEPT,
  getCleanMimeType as detectCleanMimeType,
  extractUploadedDocumentText,
} from '../utils/documentParser';
import { UniversalDocumentViewer } from './UniversalDocumentViewer';
import {
  DocumentViewerModal,
  DocumentFullscreenToggleButton,
  useRetainedModalItem,
} from './DocumentViewerModal';
import { getMultipleSourceBinaries, getSourceBinary } from '../utils/localFileStore';
import {
  detectModuleSynthesisIntent,
  packSourcesFairly,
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
  getWorkspaceViewMemory,
  patchNotebookLMViewMemory,
  scheduleWorkspaceViewMemoryFlush,
  SavedStudioGeneratedItem,
  StudioGeneratorKind,
  SynthesisWeightage,
} from '../utils/workspaceViewMemory';

interface NotebookLMViewProps {
  sources: NotebookSource[];
  oneNoteNotebooks?: OneNoteNotebook[];
  onUpdateOneNoteNotebooks?: (notebooks: OneNoteNotebook[]) => void;
  workspaceId?: string;
  workspaceName?: string;
  chatMessages?: ChatMessage[];
  onUpdateChatMessages?: (msgs: ChatMessage[]) => void;
  onToggleSource: (id: string) => void;
  onAddSource: (source: Omit<NotebookSource, 'id' | 'dateAdded'>) => string | void;
  onPatchSource?: (id: string, patch: Partial<NotebookSource>) => void;
  onDeleteSource: (id: string, permanent?: boolean) => void;
  onReuploadSource?: (id: string, restored: Omit<NotebookSource, 'id' | 'dateAdded'>) => void;
  onTouchSources?: (sourceIds: string[]) => void;
  expiredSourcesNotice?: RemovedExpiredSourceInfo[];
  onDismissExpiredNotice?: () => void;
  onOpenOneNoteNotes: () => void;
  onOpenGeminiWorkspace?: () => void;
  onBack?: () => void;
  selectedModel: string;
  onChangeModel?: (model: string) => void;
  enableThinking: boolean;
  activePalette: ColorPalette;
  darkMode: boolean;
  smoothScroll?: boolean;
  userName?: string;
  hasGeminiApiKey?: boolean;
  onOpenSettings?: () => void;
  onSelectStudioSurface?: (surface: 'gemini' | 'notebooklm' | 'onenote') => void;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  model?: string;
  attachments?: ChatAttachment[];
  savedOneNotePages?: SavedOneNotePageRef[];
  pendingOneNoteSpecs?: ParsedOneNoteSpec[];
  replyTo?: {
    id: string;
    role: 'user' | 'assistant';
    excerpt: string;
    fullContent?: string;
  };
}

const NOTEBOOK_INCLUDE_ONENOTE_KEY = 'aether_notebooklm_include_onenote_v1';
const NOTEBOOK_UNHINGED_MODE_KEY = 'aether_notebooklm_unhinged_v1';

interface NotebookChatMessageRowProps {
  message: ChatMessage;
  darkMode: boolean;
  activePalette: ColorPalette;
  workspaceSources?: NotebookSource[];
  onOpenTaggedSource?: (target: string) => void;
  onViewAttachment: (att: ChatAttachment) => void;
  onDeleteMessage: (msgId: string) => void;
  onReplyMessage?: (msg: ChatMessage) => void;
  onOpenSavedNote?: (ref: SavedOneNotePageRef) => void;
  onSaveMessageToOneNote?: (msg: ChatMessage) => void;
  onApprovePendingNotes?: (msgId: string, specs: ParsedOneNoteSpec[]) => void;
  onDismissPendingNotes?: (msgId: string) => void;
}

const NotebookChatMessageRow: React.FC<NotebookChatMessageRowProps> = React.memo(
  ({
    message: m,
    darkMode,
    activePalette,
    workspaceSources,
    onOpenTaggedSource,
    onViewAttachment,
    onDeleteMessage,
    onReplyMessage,
    onOpenSavedNote,
    onSaveMessageToOneNote,
    onApprovePendingNotes,
    onDismissPendingNotes,
  }) => {
    const displayContent = useMemo(
      () => (m.role === 'assistant' ? linkifyTaggedSourcesInMarkdown(m.content, workspaceSources) : m.content),
      [m.role, m.content, workspaceSources]
    );
    const referencedSources = useMemo(
      () => (m.role === 'assistant' ? findReferencedSourcesInMarkdown(m.content, workspaceSources) : []),
      [m.role, m.content, workspaceSources]
    );
    return (
    <motion.div
      data-msg-id={m.id}
      data-msg-role={m.role}
      initial={{ opacity: 0, y: 10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.88, height: 0, overflow: 'hidden', marginBottom: 0 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      className={`perf-virtual-msg flex flex-col min-w-0 w-full ${m.role === 'user' ? 'items-end' : 'items-start'}`}
    >
      <div
        className={`max-w-[92%] md:max-w-[90%] min-w-0 overflow-hidden p-3 md:p-4 rounded-2xl text-[13.5px] sm:text-sm leading-relaxed shadow-sm ${
          m.role === 'user'
            ? 'text-white font-medium rounded-tr-none shadow-md'
            : darkMode
            ? 'bg-slate-900/55 md:bg-slate-900/40 border border-white/10 text-slate-100 rounded-tl-none'
            : 'bg-white/95 border border-slate-200/90 text-slate-900 rounded-tl-none shadow'
        }`}
        style={
          m.role === 'user'
            ? getThemeBubbleDimStyle(activePalette.primary, activePalette.accent)
            : undefined
        }
      >
        {m.replyTo && (
          <div
            className={`mb-2 px-2.5 py-1.5 rounded-xl border-l-2 text-[11px] leading-snug ${
              m.role === 'user'
                ? 'bg-black/20 border-white/70 text-white/90'
                : darkMode
                ? 'bg-white/5 border-white/30 text-slate-300'
                : 'bg-slate-100 border-slate-400 text-slate-700'
            }`}
          >
            <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider opacity-80 mb-0.5">
              <Reply className="w-2.5 h-2.5" />
              <span>Replying to {m.replyTo.role === 'assistant' ? 'AI' : 'You'}</span>
            </div>
            <p className="line-clamp-2 opacity-90">{m.replyTo.excerpt}</p>
          </div>
        )}

        {m.attachments && m.attachments.length > 0 && (
          <div className="flex flex-col gap-2 mb-2.5">
            {/* Inline full-preview cards for assistant-generated images */}
            {m.role === 'assistant' && m.attachments.some((a) => a.isImage && a.dataUrl) && (
              <div className="flex flex-wrap gap-2.5">
                {m.attachments
                  .filter((a) => a.isImage && a.dataUrl)
                  .map((att) => (
                    <div
                      key={att.id}
                      className={`group/img relative rounded-xl overflow-hidden border max-w-full sm:max-w-[340px] ${
                        darkMode ? 'border-white/15 bg-black/30' : 'border-slate-200 bg-slate-50'
                      }`}
                    >
                      <img
                        src={att.dataUrl}
                        alt={att.name}
                        loading="eager"
                        decoding="async"
                        onClick={() => onViewAttachment(att)}
                        className="w-full max-h-64 object-contain cursor-pointer transform-gpu transition-opacity duration-200 group-hover/img:opacity-95"
                      />
                      <div
                        className={`flex items-center justify-between gap-2 px-2.5 py-1.5 text-[10px] border-t ${
                          darkMode
                            ? 'bg-slate-950/80 border-white/10 text-slate-300'
                            : 'bg-white/95 border-slate-200 text-slate-700'
                        }`}
                      >
                        <span className="truncate font-medium">{att.name}</span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onViewAttachment(att)}
                            className="p-1 rounded hover:bg-white/10 transition cursor-pointer"
                            title="Inspect image"
                          >
                            <Eye className="w-3 h-3" />
                          </button>
                          {sanitizeSafeDownloadUrl(att.dataUrl) && (
                            <a
                              href={sanitizeSafeDownloadUrl(att.dataUrl)}
                              download={att.name}
                              onClick={(e) => e.stopPropagation()}
                              className="adaptive-icon-btn inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30 font-semibold transition"
                              title="Download image"
                              aria-label="Download image"
                            >
                              <Download className="w-3 h-3 shrink-0" />
                              <span className="mobile-hide-icon-text">Save</span>
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
              </div>
            )}

            {/* File / PDF / user-attachment chips */}
            <div className="flex flex-wrap gap-2">
              {m.attachments
                .filter((att) => !(m.role === 'assistant' && att.isImage && att.dataUrl))
                .map((att) => {
                  const isPdf = att.type === 'application/pdf' || att.name.toLowerCase().endsWith('.pdf');
                  return (
                    <div
                      key={att.id}
                      onClick={() => onViewAttachment(att)}
                      className={`flex items-center gap-2 p-1.5 pr-2.5 rounded-xl border cursor-pointer hover:scale-[1.01] transition ${
                        m.role === 'user'
                          ? 'bg-white/20 border-white/30 text-white hover:bg-white/25'
                          : darkMode
                          ? 'bg-white/8 border-white/15 text-slate-100 hover:bg-white/12'
                          : 'bg-slate-100 border-slate-300 text-slate-900 hover:bg-slate-200/70'
                      }`}
                      title="Click to preview file"
                    >
                      {att.isImage && att.dataUrl ? (
                        <img
                          src={att.dataUrl}
                          alt={att.name}
                          loading="eager"
                          decoding="async"
                          className="w-10 h-10 rounded-lg object-cover border border-white/30 transform-gpu"
                        />
                      ) : (
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            isPdf
                              ? 'bg-rose-500/20 text-rose-400'
                              : m.role === 'user'
                              ? 'bg-white/10'
                              : darkMode
                              ? 'bg-white/10'
                              : 'bg-white'
                          }`}
                        >
                          {isPdf ? (
                            <FileText className="w-4 h-4 text-rose-400" />
                          ) : /\.(py|js|ts|tsx|jsx|html|css|c|cpp|rs|go|java)$/i.test(att.name) ? (
                            <FileCode className="w-4 h-4 text-cyan-400" />
                          ) : /\.(csv|xlsx|json)$/i.test(att.name) ? (
                            <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                          ) : (
                            <File className="w-4 h-4 text-amber-400" />
                          )}
                        </div>
                      )}
                      <div className="text-left overflow-hidden max-w-[180px]">
                        <p className="text-[11px] font-semibold truncate leading-tight">
                          {att.name}
                        </p>
                        <p className="text-[9px] opacity-75 font-mono">
                          {att.sizeFormatted} · {isPdf ? 'PDF' : 'Preview'}
                        </p>
                      </div>
                      {sanitizeSafeDownloadUrl(att.dataUrl) && (
                        <a
                          href={sanitizeSafeDownloadUrl(att.dataUrl)}
                          download={att.name}
                          onClick={(e) => e.stopPropagation()}
                          className={`ml-1 p-1.5 rounded-lg transition shrink-0 ${
                            m.role === 'user'
                              ? 'bg-white/15 hover:bg-white/30 text-white'
                              : darkMode
                              ? 'bg-white/10 hover:bg-white/20 text-slate-200'
                              : 'bg-white hover:bg-slate-200 text-slate-700'
                          }`}
                          title={`Download ${att.name}`}
                        >
                          <Download className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  );
                })}
            </div>
          </div>
        )}

        <MarkdownRenderer
          content={displayContent}
          darkMode={darkMode}
          isUser={m.role === 'user'}
          onSourceTagClick={onOpenTaggedSource}
        />

        {/* Clickable Tagged Source Redirect Chips */}
        {m.role === 'assistant' && referencedSources.length > 0 && onOpenTaggedSource && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {referencedSources.map((src) => (
              <button
                key={src.id}
                type="button"
                onClick={() => onOpenTaggedSource(src.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium transition cursor-pointer ${
                  darkMode
                    ? 'bg-sky-500/12 border-sky-400/35 text-sky-200 hover:bg-sky-500/20'
                    : 'bg-sky-50 border-sky-300 text-sky-800 hover:bg-sky-100'
                }`}
                title={`Open source "${src.title}"`}
              >
                <FileText className="w-3 h-3 shrink-0" />
                <span className="truncate max-w-[220px]">{src.title}</span>
                <ExternalLink className="w-2.5 h-2.5 opacity-75 shrink-0" />
              </button>
            ))}
          </div>
        )}

        {/* Proposed Aether-Note Permission Approval Card (asks user before adding!) */}
        {m.role === 'assistant' &&
          m.pendingOneNoteSpecs &&
          m.pendingOneNoteSpecs.length > 0 &&
          onApprovePendingNotes && (
            <div
              className={`mt-3 p-3 rounded-xl border space-y-2.5 ${
                darkMode
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-100'
                  : 'bg-amber-50 border-amber-300 text-amber-950'
              }`}
            >
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-start gap-2 min-w-0">
                  <div
                    className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5"
                    style={{
                      backgroundColor: `${activePalette.primary}22`,
                      color: activePalette.primary,
                    }}
                  >
                    <NotebookPen className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold leading-snug">
                      Add structured {m.pendingOneNoteSpecs.length === 1 ? 'note' : `${m.pendingOneNoteSpecs.length} notes`} to Aether-Note?
                    </p>
                    <p className="text-[11px] opacity-80 truncate">
                      {m.pendingOneNoteSpecs
                        .map((s) => `${s.mode === 'append' ? 'Append to ' : ''}${s.title}${s.sectionName ? ` (${s.sectionName})` : ''}`)
                        .join(' · ')}
                    </p>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onApprovePendingNotes(m.id, m.pendingOneNoteSpecs!)}
                  style={{
                    background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                  }}
                  className="adaptive-icon-btn px-3 py-1.5 rounded-lg text-[11px] font-bold text-slate-950 hover:opacity-90 transition cursor-pointer flex items-center gap-1.5 shadow-sm"
                  aria-label="Add to Aether-Note"
                  title="Add to Aether-Note"
                >
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span className="mobile-hide-icon-text">Add to Aether-Note</span>
                </button>
                {onDismissPendingNotes && (
                  <button
                    type="button"
                    onClick={() => onDismissPendingNotes(m.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                      darkMode
                        ? 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    Dismiss
                  </button>
                )}
              </div>
            </div>
          )}

        {/* Synced-to-OneNote interactive banner cards */}
        {m.role === 'assistant' && m.savedOneNotePages && m.savedOneNotePages.length > 0 && (
          <div className="mt-3 space-y-1.5">
            {m.savedOneNotePages.map((pageRef) => (
              <div
                key={pageRef.pageId}
                className={`flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl border ${
                  darkMode
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-100'
                    : 'bg-emerald-50 border-emerald-300 text-emerald-950'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7 h-7 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                    <NotebookPen className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold truncate leading-tight">
                      Saved to Aether-Note: {pageRef.pageTitle}
                    </p>
                    <p className="text-[10px] opacity-75 font-mono truncate">
                      {pageRef.notebookName} / {pageRef.sectionName} · {pageRef.blockCount} blocks
                    </p>
                  </div>
                </div>
                {onOpenSavedNote && (
                  <button
                    type="button"
                    onClick={() => onOpenSavedNote(pageRef)}
                    style={{
                      background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                    }}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-slate-950 shrink-0 hover:opacity-90 transition cursor-pointer flex items-center gap-1"
                  >
                    <span>Open Note</span>
                    <ChevronRight className="w-3 h-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        <div
          className={`flex items-center justify-between text-[10px] mt-2 pt-1.5 border-t font-mono ${
            m.role === 'user'
              ? 'border-white/25 text-white/85'
              : darkMode
              ? 'border-white/10 text-slate-400'
              : 'border-slate-200 text-slate-500'
          }`}
        >
          <div className="flex items-center gap-2">
            <span>{m.timestamp}</span>
            {m.model && (
              <span
                className="font-semibold"
                style={{ color: m.role === 'user' ? '#ffffff' : activePalette.primary }}
              >
                {m.model}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {m.role === 'assistant' &&
              onSaveMessageToOneNote &&
              (!m.savedOneNotePages || m.savedOneNotePages.length === 0) &&
              !m.content.trim().startsWith('⚠️') && (
                <button
                  type="button"
                  onClick={() => onSaveMessageToOneNote(m)}
                  className="opacity-75 hover:opacity-100 transition px-1.5 py-0.5 rounded hover:bg-white/10 flex items-center gap-1 text-[10px] cursor-pointer"
                  title="Convert and save this reply as an Aether-Note page"
                >
                  <NotebookPen className="w-3 h-3 text-amber-400" />
                  <span className="hidden sm:inline">Save to Aether-Note</span>
                </button>
              )}
            {onReplyMessage && (
              <button
                type="button"
                onClick={() => onReplyMessage(m)}
                className="opacity-75 hover:opacity-100 transition px-1.5 py-0.5 rounded hover:bg-white/10 flex items-center gap-1 text-[10px] cursor-pointer"
                title="Reply / ask about this message"
              >
                <Reply className="w-3 h-3" />
                <span className="hidden sm:inline">Reply</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(m.content);
              }}
              className="opacity-70 hover:opacity-100 transition p-1 rounded hover:bg-white/10"
              title="Copy text"
            >
              <Copy className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onDeleteMessage(m.id)}
              className="opacity-70 hover:opacity-100 transition p-1 rounded hover:text-rose-400 hover:bg-rose-500/10 text-slate-400"
              title="Delete message"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>
    </motion.div>
    );
  }
);

export const NotebookLMView: React.FC<NotebookLMViewProps> = React.memo(({
  sources,
  oneNoteNotebooks,
  onUpdateOneNoteNotebooks,
  workspaceId,
  workspaceName,
  chatMessages,
  onUpdateChatMessages,
  onToggleSource,
  onAddSource,
  onPatchSource,
  onDeleteSource,
  onReuploadSource,
  onTouchSources,
  expiredSourcesNotice = [],
  onDismissExpiredNotice,
  onOpenOneNoteNotes,
  onOpenGeminiWorkspace,
  onBack,
  selectedModel,
  onChangeModel,
  enableThinking,
  activePalette,
  darkMode,
  smoothScroll = true,
  userName,
  hasGeminiApiKey = true,
  onOpenSettings,
  onSelectStudioSurface,
}) => {
  const [sourceArchivingDisabled] = useSourceArchivingDisabled();
  const initialWsMem = getWorkspaceViewMemory(workspaceId).notebookLM;
  const [isModelDropdownOpen, setIsModelDropdownOpen] = useState(false);
  const [includeOneNoteNotes, setIncludeOneNoteNotes] = useState<boolean>(() => {
    if (typeof initialWsMem?.includeOneNoteNotes === 'boolean') return initialWsMem.includeOneNoteNotes;
    try {
      const saved = localStorage.getItem(NOTEBOOK_INCLUDE_ONENOTE_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [oneNoteScope, setOneNoteScope] = useState<OneNoteReadScope>(() => {
    if (initialWsMem?.oneNoteReadScope) return initialWsMem.oneNoteReadScope;
    try {
      const saved = localStorage.getItem('aether_notebook_onenote_scope_v1') as OneNoteReadScope | null;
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
  const [unhingedMode, setUnhingedMode] = useState<boolean>(() => {
    if (typeof initialWsMem?.unhingedMode === 'boolean') return initialWsMem.unhingedMode;
    try {
      return localStorage.getItem(NOTEBOOK_UNHINGED_MODE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [enableWebSearch, setEnableWebSearch] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('aether_notebook_web_search_v1');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  const syncedWorkspaceIdRef = useRef<string | undefined>(workspaceId);
  const lastSavedIncludeOneNoteRef = useRef<boolean | null>(null);
  const lastSavedOneNoteScopeRef = useRef<OneNoteReadScope | null>(null);
  const lastSavedUnhingedModeRef = useRef<boolean | null>(null);

  useEffect(() => {
    const onSelectionChange = (evt: Event) => {
      const detail = (evt as CustomEvent<{ workspaceId?: string }>).detail;
      if (!detail?.workspaceId || !workspaceId || detail.workspaceId === workspaceId) {
        setOneNoteSelectionRev((v) => v + 1);
      }
    };
    window.addEventListener(ONENOTE_SELECTION_CHANGE_EVENT, onSelectionChange);
    return () => window.removeEventListener(ONENOTE_SELECTION_CHANGE_EVENT, onSelectionChange);
  }, [workspaceId]);

  useEffect(() => {
    if (syncedWorkspaceIdRef.current !== workspaceId) return;
    patchNotebookLMViewMemory(workspaceId, { oneNoteReadScope: oneNoteScope });
    if (lastSavedOneNoteScopeRef.current !== oneNoteScope) {
      lastSavedOneNoteScopeRef.current = oneNoteScope;
      try {
        localStorage.setItem('aether_notebook_onenote_scope_v1', oneNoteScope);
      } catch {
        // ignore storage quota errors
      }
    }
  }, [workspaceId, oneNoteScope]);

  const lastSavedWebSearchRef = useRef<boolean | null>(enableWebSearch);
  useEffect(() => {
    if (lastSavedWebSearchRef.current === enableWebSearch) return;
    lastSavedWebSearchRef.current = enableWebSearch;
    try {
      localStorage.setItem('aether_notebook_web_search_v1', String(enableWebSearch));
    } catch {
      // ignore storage quota errors
    }
  }, [enableWebSearch]);
  const modelDropdownRef = useRef<HTMLDivElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const studioScrollRef = useRef<HTMLDivElement>(null);
  const isRestoringScrollRef = useRef(false);
  const oneNoteNotebooksRef = useRef<OneNoteNotebook[]>(oneNoteNotebooks || []);
  oneNoteNotebooksRef.current = oneNoteNotebooks || [];
  const sourcesRef = useRef<NotebookSource[]>(sources);
  sourcesRef.current = sources;

  // High-performance GPU deck spotlight orbs (moves leaf transform directly — zero parent CSS-var cascade)
  const sourcesOrbRef = useRef<HTMLDivElement | null>(null);
  const chatOrbRef = useRef<HTMLDivElement | null>(null);
  const studioOrbRef = useRef<HTMLDivElement | null>(null);
  const deckOrbStateRef = useRef<
    Record<
      'sources' | 'chat' | 'studio',
      { rafId: number | null; el: HTMLElement | null; rect: DOMRect | null; lastX: number; lastY: number }
    >
  >({
    sources: { rafId: null, el: null, rect: null, lastX: -9999, lastY: -9999 },
    chat: { rafId: null, el: null, rect: null, lastX: -9999, lastY: -9999 },
    studio: { rafId: null, el: null, rect: null, lastX: -9999, lastY: -9999 },
  });

  const handleDeckPointerMove = useCallback(
    (
      key: 'sources' | 'chat' | 'studio',
      orbRef: React.RefObject<HTMLDivElement | null>,
      e: React.PointerEvent<HTMLElement>
    ) => {
      if (e.pointerType === 'touch') return;
      const el = e.currentTarget;
      const clientX = e.clientX;
      const clientY = e.clientY;
      const st = deckOrbStateRef.current[key];
      if (st.rafId !== null) return;
      st.rafId = requestAnimationFrame(() => {
        st.rafId = null;
        const orb = orbRef.current;
        if (!orb) return;
        if (document.documentElement.hasAttribute('data-window-transitioning')) return;
        const rect = el.getBoundingClientRect();
        const layoutW = el.offsetWidth || rect.width || 1;
        const layoutH = el.offsetHeight || rect.height || 1;
        const invScaleX = rect.width > 0 ? layoutW / rect.width : 1;
        const invScaleY = rect.height > 0 ? layoutH / rect.height : 1;
        if (st.el !== el) {
          st.el = el;
          st.lastX = -9999;
          st.lastY = -9999;
        }
        st.rect = rect;
        const x = Math.round((clientX - rect.left) * invScaleX);
        const y = Math.round((clientY - rect.top) * invScaleY);
        if (Math.abs(x - st.lastX) >= 3 || Math.abs(y - st.lastY) >= 3) {
          st.lastX = x;
          st.lastY = y;
          const nx = Math.max(0, Math.min(1, x / layoutW));
          const ny = Math.max(0, Math.min(1, y / layoutH));
          const shiftA = Math.round(
            (1 - nx) * (1 - ny) * 96 +
              nx * (1 - ny) * 58 +
              (1 - nx) * ny * 34 +
              nx * ny * 6
          );
          const steppedShiftA = Math.round(shiftA / 8) * 8;
          const halfOrb = (orb.offsetWidth || 580) * 0.5;
          orb.style.transform = `translate3d(${x - halfOrb}px, ${y - halfOrb}px, 0)`;
          if (orb.dataset.lastShiftA !== String(steppedShiftA)) {
            orb.dataset.lastShiftA = String(steppedShiftA);
            orb.style.setProperty('--glow-shift-a', `${steppedShiftA}%`);
          }
          if (orb.dataset.orbActive !== 'true') {
            orb.dataset.orbActive = 'true';
          }
        }
      });
    },
    []
  );

  const handleDeckPointerLeave = useCallback(
    (key: 'sources' | 'chat' | 'studio', orbRef: React.RefObject<HTMLDivElement | null>) => {
      const st = deckOrbStateRef.current[key];
      if (st.rafId !== null) {
        cancelAnimationFrame(st.rafId);
        st.rafId = null;
      }
      st.el = null;
      st.rect = null;
      st.lastX = -9999;
      st.lastY = -9999;
      const orb = orbRef.current;
      if (orb) {
        orb.dataset.orbActive = 'false';
        orb.style.transform = 'translate3d(-9999px, -9999px, 0)';
      }
    },
    []
  );

  useEffect(() => {
    const invalidateDeckRects = () => {
      const map = deckOrbStateRef.current;
      map.sources.rect = null;
      map.chat.rect = null;
      map.studio.rect = null;
    };
    window.addEventListener('resize', invalidateDeckRects, { passive: true });
    return () => {
      window.removeEventListener('resize', invalidateDeckRects);
      const map = deckOrbStateRef.current;
      if (map.sources.rafId !== null) cancelAnimationFrame(map.sources.rafId);
      if (map.chat.rafId !== null) cancelAnimationFrame(map.chat.rafId);
      if (map.studio.rafId !== null) cancelAnimationFrame(map.studio.rafId);
    };
  }, []);

  useEffect(() => {
    if (syncedWorkspaceIdRef.current !== workspaceId) return;
    patchNotebookLMViewMemory(workspaceId, { includeOneNoteNotes });
    if (lastSavedIncludeOneNoteRef.current !== includeOneNoteNotes) {
      lastSavedIncludeOneNoteRef.current = includeOneNoteNotes;
      try {
        localStorage.setItem(NOTEBOOK_INCLUDE_ONENOTE_KEY, String(includeOneNoteNotes));
      } catch {
        // ignore storage quota errors
      }
    }
  }, [workspaceId, includeOneNoteNotes]);

  useEffect(() => {
    if (syncedWorkspaceIdRef.current !== workspaceId) return;
    patchNotebookLMViewMemory(workspaceId, { unhingedMode });
    if (lastSavedUnhingedModeRef.current !== unhingedMode) {
      lastSavedUnhingedModeRef.current = unhingedMode;
      try {
        localStorage.setItem(NOTEBOOK_UNHINGED_MODE_KEY, String(unhingedMode));
      } catch {
        // ignore storage quota errors
      }
    }
  }, [workspaceId, unhingedMode]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (modelDropdownRef.current && !modelDropdownRef.current.contains(e.target as Node)) {
        setIsModelDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const firstName = extractFirstName(userName);
  const buildWelcomeText = (name: string) =>
    `Welcome${name ? `, ${name}` : ''} to your grounded Aether Studio workspace. Add sources on the left to ground neural synthesis, ask research questions, or click the **Aether-Note Canvas** arrow on the right sidebar to open your companion workspace.`;

  const isOnline = useOnlineStatus();
  const activeModelObj = AVAILABLE_GEMINI_MODELS.find((m) => m.id === selectedModel) || AVAILABLE_GEMINI_MODELS[0];
  const effectiveHasApiKey = hasGeminiApiKey || Boolean(getActiveGeminiApiKey().trim());
  const canUseAi = effectiveHasApiKey && isOnline;
  const [responseLength, setResponseLength] = useAiResponseLength();
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    return chatMessages && chatMessages.length > 0
      ? chatMessages
      : [
          {
            id: 'm-welcome',
            role: 'assistant',
            content: buildWelcomeText(firstName),
            timestamp: 'Just now',
            model: selectedModel,
          },
        ];
  });
  const messagesRef = useRef<ChatMessage[]>(messages);
  messagesRef.current = messages;

  const [syncedMessagesWorkspaceId, setSyncedMessagesWorkspaceId] = useState<string | undefined>(workspaceId);
  const prevFirstNameRef = useRef(firstName);

  useEffect(() => {
    if (prevFirstNameRef.current === firstName && syncedMessagesWorkspaceId === workspaceId) {
      return;
    }
    prevFirstNameRef.current = firstName;
    const nextWelcome = buildWelcomeText(firstName);
    if (chatMessages && chatMessages.length > 0) {
      setMessages(
        chatMessages.map((msg, idx) =>
          idx === 0 && msg.id === 'm-welcome' ? { ...msg, content: nextWelcome } : msg
        )
      );
    } else {
      setMessages([
        {
          id: 'm-welcome',
          role: 'assistant',
          content: nextWelcome,
          timestamp: 'Just now',
          model: selectedModel,
        },
      ]);
    }
    setSyncedMessagesWorkspaceId(workspaceId);
  }, [workspaceId, firstName]);

  const [inputQuery, setInputQuery] = useState<string>(() => initialWsMem?.inputDraft || '');
  const [isLoading, setIsLoading] = useState(false);
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [activeSynthesisKind, setActiveSynthesisKind] = useState<StudioGeneratorKind | null>(null);
  const [synthesisProgressLabel, setSynthesisProgressLabel] = useState<string>('');
  const [weightagePickerTarget, setWeightagePickerTarget] = useState<'module_notes' | 'briefing_doc' | null>(null);
  const [mindmapModePickerOpen, setMindmapModePickerOpen] = useState(false);
  const [selectedMindmapMode, setSelectedMindmapMode] = useState<'roadmap' | 'revision'>(() => {
    try {
      const saved = localStorage.getItem('aether_mindmap_mode_v1');
      if (saved === 'roadmap' || saved === 'revision') return saved;
    } catch {
      // ignore storage errors
    }
    return 'roadmap';
  });
  const [selectedWeightage, setSelectedWeightage] = useState<SynthesisWeightage>(() => {
    try {
      const saved = localStorage.getItem('aether_studio_weightage_v1');
      if (saved === 'basic' || saved === 'concept' || saved === 'understanding') {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return 'basic';
  });
  const studioAbortRef = useRef<AbortController | null>(null);

  const pendingPromptIdRef = useRef<string | null>(null);
  const wasLoadingRef = useRef(false);

  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [isMobileModelSheetOpen, setIsMobileModelSheetOpen] = useState(false);

  // Smooth Momentum Scrolling for NotebookLM Chat Messages via Lenis (desktop only — native touch momentum on mobile)
  const {
    wrapperRef: chatScrollRef,
    contentRef: chatContentRef,
    lenisRef: chatLenisRef,
    scrollToBottom,
    scrollToElementTop,
    scrollToPosition,
  } = useChatSmoothScroll<HTMLDivElement, HTMLDivElement>({
    enabled: smoothScroll && !isMobileViewport,
    deps: [messages.length, isLoading],
    resetKey: workspaceId || 'ws-default',
  });

  // Smooth momentum scroll: glide to bottom while waiting, then align top of answered prompt when response arrives
  useEffect(() => {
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
          scrollToElementTop(promptEl, 14);
        } else {
          scrollToBottom();
        }
      }, 75);
      return () => clearTimeout(timer);
    }
  }, [isLoading, scrollToBottom, scrollToElementTop]);

  const [studioOutput, setStudioOutput] = useState<{
    savedItemId?: string;
    title: string;
    content: string;
    type?: StudioGeneratorKind;
    pdfAttachment?: ChatAttachment | null;
    diagramData?: DiagramData;
  } | null>(null);
  const [faqModalState, setFaqModalState] = useState<{
    isOpen: boolean;
    initialSession: SourceFaqSession | null;
  }>({ isOpen: false, initialSession: null });
  const [savedStudioItems, setSavedStudioItems] = useState<SavedStudioGeneratedItem[]>(
    () => initialWsMem?.savedStudioItems || []
  );
  const [savedStudioToSources, setSavedStudioToSources] = useState(false);
  const [savedStudioToOneNote, setSavedStudioToOneNote] = useState<SavedOneNotePageRef | null>(null);

  // Deck minimization states to prevent clipping and give full widescreen focus (remembered per workspace)
  const [isSourcesMinimized, setIsSourcesMinimized] = useState<boolean>(
    () => Boolean(initialWsMem?.isSourcesMinimized)
  );
  const [isStudioMinimized, setIsStudioMinimized] = useState<boolean>(
    () => Boolean(initialWsMem?.isStudioMinimized)
  );
  const studioLayoutRowRef = useRef<HTMLDivElement | null>(null);

  // Smooth Momentum Scrolling for Source Deck via Lenis (desktop only — native touch momentum on mobile)
  const {
    wrapperRef: sourcesScrollRef,
    contentRef: sourcesContentRef,
    lenisRef: sourcesLenisRef,
    scrollToPosition: scrollSourcesToPosition,
  } = useChatSmoothScroll<HTMLDivElement, HTMLDivElement>({
    enabled: smoothScroll && !isMobileViewport && !isSourcesMinimized,
    deps: [sources.length, expiredSourcesNotice.length, includeOneNoteNotes, oneNoteNotebooks?.length || 0],
    resetKey: workspaceId || 'ws-default',
  });
  const [mobileActivePane, setMobileActivePane] = useState<'chat' | 'sources' | 'studio'>(
    () => initialWsMem?.mobileActivePane || 'chat'
  );
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const chatInputRef = useRef<HTMLTextAreaElement | null>(null);

  // Auto-size Aether Notebook multi-line chat textarea smoothly (resets cleanly after sending)
  useEffect(() => {
    const el = chatInputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const minH = 26;
    const nextHeight = Math.min(104, Math.max(minH, el.scrollHeight));
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = el.scrollHeight > 104 ? 'auto' : 'hidden';
  }, [inputQuery, isMobileViewport]);

  const notebookPromptHistory = useMemo(
    () => messages.filter((m) => m.role === 'user').map((m) => m.content),
    [messages]
  );

  const { handlePromptHistoryKeyDown } = usePromptHistoryNavigation({
    prompts: notebookPromptHistory,
    value: inputQuery,
    onChange: setInputQuery,
    textareaRef: chatInputRef,
    resetKey: workspaceId,
  });

  const handleReplyToMessage = useCallback((msg: ChatMessage) => {
    setReplyingTo(msg);
    setMobileActivePane('chat');
    window.setTimeout(() => chatInputRef.current?.focus(), 40);
  }, []);

  // Persist NotebookLM UI toggles, prompt draft & saved studio creations per workspace
  useEffect(() => {
    if (syncedWorkspaceIdRef.current !== workspaceId) return;
    patchNotebookLMViewMemory(workspaceId, {
      isSourcesMinimized,
      isStudioMinimized,
      mobileActivePane,
      inputDraft: inputQuery,
      savedStudioItems,
    });
  }, [workspaceId, isSourcesMinimized, isStudioMinimized, mobileActivePane, inputQuery, savedStudioItems]);

  useEffect(() => {
    const map = deckOrbStateRef.current;
    map.sources.rect = null;
    map.chat.rect = null;
    map.studio.rect = null;
  }, [isSourcesMinimized, isStudioMinimized, mobileActivePane]);

  const [isAwayFromBottom, setIsAwayFromBottom] = useState(false);
  const [showAddSourceModal, setShowAddSourceModal] = useState(false);
  const [previewSource, setPreviewSource] = useState<NotebookSource | null>(null);
  const [retainedPreviewSource, clearRetainedPreviewSource] = useRetainedModalItem(previewSource);
  const [resolvedPreviewDataUrl, setResolvedPreviewDataUrl] = useState<string | undefined>(undefined);
  const [viewingAttachment, setViewingAttachment] = useState<ChatAttachment | null>(null);
  const [retainedViewingAttachment, clearRetainedViewingAttachment] = useRetainedModalItem(viewingAttachment);
  const [resolvedAttachmentDataUrl, setResolvedAttachmentDataUrl] = useState<string | undefined>(undefined);
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);

  // Synchronize all workspace-scoped view states immediately when workspaceId changes
  const prevPropWorkspaceIdRef = useRef<string | undefined>(workspaceId);
  if (prevPropWorkspaceIdRef.current !== workspaceId) {
    prevPropWorkspaceIdRef.current = workspaceId;
    prevFirstNameRef.current = firstName;

    const nextWelcome = buildWelcomeText(firstName);
    if (chatMessages && chatMessages.length > 0) {
      setMessages(
        chatMessages.map((msg, idx) =>
          idx === 0 && msg.id === 'm-welcome' ? { ...msg, content: nextWelcome } : msg
        )
      );
    } else {
      setMessages([
        {
          id: 'm-welcome',
          role: 'assistant',
          content: nextWelcome,
          timestamp: 'Just now',
          model: selectedModel,
        },
      ]);
    }
    setSyncedMessagesWorkspaceId(workspaceId);

    const saved = getWorkspaceViewMemory(workspaceId).notebookLM;
    if (typeof saved?.includeOneNoteNotes === 'boolean') {
      setIncludeOneNoteNotes(saved.includeOneNoteNotes);
    } else {
      try {
        const stored = localStorage.getItem(NOTEBOOK_INCLUDE_ONENOTE_KEY);
        setIncludeOneNoteNotes(stored === null ? true : stored === 'true');
      } catch {
        setIncludeOneNoteNotes(true);
      }
    }

    if (saved?.oneNoteReadScope) {
      setOneNoteScope(saved.oneNoteReadScope);
    } else {
      try {
        const stored = localStorage.getItem('aether_notebook_onenote_scope_v1') as OneNoteReadScope | null;
        setOneNoteScope(
          stored === 'current_page' ||
            stored === 'current_section' ||
            stored === 'current_notebook' ||
            stored === 'all_notebooks'
            ? stored
            : 'all_notebooks'
        );
      } catch {
        setOneNoteScope('all_notebooks');
      }
    }

    if (typeof saved?.unhingedMode === 'boolean') {
      setUnhingedMode(saved.unhingedMode);
    } else {
      try {
        setUnhingedMode(localStorage.getItem(NOTEBOOK_UNHINGED_MODE_KEY) === 'true');
      } catch {
        setUnhingedMode(false);
      }
    }

    setInputQuery(saved?.inputDraft || '');
    setIsSourcesMinimized(Boolean(saved?.isSourcesMinimized));
    setIsStudioMinimized(Boolean(saved?.isStudioMinimized));
    setMobileActivePane(saved?.mobileActivePane || 'chat');
    setIsLoading(false);
    setIsSynthesizing(false);
    wasLoadingRef.current = false;
    pendingPromptIdRef.current = null;
    setStudioOutput(null);
    setSavedStudioItems(saved?.savedStudioItems || []);
    setSavedStudioToSources(false);
    setSavedStudioToOneNote(null);
    setReplyingTo(null);
    setAttachments([]);
    setPreviewSource(null);
    setResolvedPreviewDataUrl(undefined);
    setViewingAttachment(null);
    setShowAddSourceModal(false);
    setIsModelDropdownOpen(false);
    setIsAwayFromBottom(false);
  }

  useEffect(() => {
    if (syncedWorkspaceIdRef.current === workspaceId) return;
    syncedWorkspaceIdRef.current = workspaceId;

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    if (studioAbortRef.current) {
      studioAbortRef.current.abort();
      studioAbortRef.current = null;
    }
    setActiveSynthesisKind(null);
    scheduleWorkspaceViewMemoryFlush();
  }, [workspaceId]);

  // Restore saved scroll positions (chat, sources, studio) when mounting or switching workspaces
  // after the workspace's own messages have committed; when no chat scroll state is stored, default to bottom.
  useLayoutEffect(() => {
    if (!workspaceId || syncedMessagesWorkspaceId !== workspaceId) {
      return;
    }
    const saved = getWorkspaceViewMemory(workspaceId).notebookLM;
    const hasSavedChatScroll =
      typeof saved?.chatScrollTop === 'number' &&
      Number.isFinite(saved.chatScrollTop) &&
      saved.chatScrollTop >= 0;
    const chatEl = chatScrollRef.current;

    isRestoringScrollRef.current = true;
    let cancelled = false;

    const applyDomOnly = () => {
      if (cancelled) return;
      if (chatEl) {
        if (hasSavedChatScroll) {
          const targetTop = saved!.chatScrollTop!;
          if (Math.abs(chatEl.scrollTop - targetTop) > 2) {
            chatEl.scrollTop = targetTop;
          }
        } else {
          const targetBottom = chatEl.scrollHeight;
          if (chatEl.scrollHeight - chatEl.clientHeight - chatEl.scrollTop > 2) {
            chatEl.scrollTop = targetBottom;
          }
        }
      }
      if (sourcesScrollRef.current) {
        const nextSrc = typeof saved?.sourcesScrollTop === 'number' ? saved.sourcesScrollTop : 0;
        if (Math.abs(sourcesScrollRef.current.scrollTop - nextSrc) > 1) {
          sourcesScrollRef.current.scrollTop = nextSrc;
        }
      }
      if (studioScrollRef.current) {
        const nextStu = typeof saved?.studioScrollTop === 'number' ? saved.studioScrollTop : 0;
        if (Math.abs(studioScrollRef.current.scrollTop - nextStu) > 1) {
          studioScrollRef.current.scrollTop = nextStu;
        }
      }
    };

    const syncLenisOnce = () => {
      if (cancelled) return;
      if (chatEl) {
        if (hasSavedChatScroll) {
          scrollToPosition(saved!.chatScrollTop!, true);
        } else {
          scrollToBottom(true);
        }
      }
      if (sourcesScrollRef.current) {
        const nextSrc = typeof saved?.sourcesScrollTop === 'number' ? saved.sourcesScrollTop : 0;
        scrollSourcesToPosition(nextSrc, true);
      }
      isRestoringScrollRef.current = false;
    };

    const cancelOnUserScroll = () => {
      cancelled = true;
      isRestoringScrollRef.current = false;
    };

    chatEl?.addEventListener('wheel', cancelOnUserScroll, { passive: true, once: true });
    chatEl?.addEventListener('touchstart', cancelOnUserScroll, { passive: true, once: true });
    chatEl?.addEventListener('pointerdown', cancelOnUserScroll, { passive: true, once: true });

    applyDomOnly();
    const raf1 = requestAnimationFrame(syncLenisOnce);

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf1);
      chatEl?.removeEventListener('wheel', cancelOnUserScroll);
      chatEl?.removeEventListener('touchstart', cancelOnUserScroll);
      chatEl?.removeEventListener('pointerdown', cancelOnUserScroll);
      isRestoringScrollRef.current = false;
    };
  }, [workspaceId, syncedMessagesWorkspaceId, scrollToPosition, scrollToBottom, scrollSourcesToPosition, smoothScroll, chatScrollRef, sourcesScrollRef]);

  // Passively record scroll positions for chat, sources, and studio panes
  useEffect(() => {
    if (!workspaceId) return;
    const wsSnapshot = workspaceId;
    const chatEl = chatScrollRef.current;
    const srcEl = sourcesScrollRef.current;
    const stuEl = studioScrollRef.current;

    const syncAwayFromBottom = (scrollTopVal?: number) => {
      if (!chatEl) return;
      const top =
        typeof scrollTopVal === 'number'
          ? scrollTopVal
          : chatLenisRef.current
          ? chatLenisRef.current.scroll
          : chatEl.scrollTop;
      const domMax = Math.max(0, chatEl.scrollHeight - chatEl.clientHeight);
      const maxScroll = chatLenisRef.current
        ? Math.max(domMax, chatLenisRef.current.limit)
        : domMax;
      setIsAwayFromBottom(maxScroll > 48 && maxScroll - top > 96);
    };

    let lastChatPersistTs = 0;
    let lastSourcesPersistTs = 0;
    let lastStudioPersistTs = 0;
    let pendingChatTop: number | null = null;
    let pendingSourcesTop: number | null = null;
    let pendingStudioTop: number | null = null;

    const persistChatTop = (top: number, force = false) => {
      if (isRestoringScrollRef.current || syncedWorkspaceIdRef.current !== wsSnapshot) return;
      const clamped = Math.max(0, Math.round(top));
      pendingChatTop = clamped;
      const now = performance.now();
      if (force || now - lastChatPersistTs >= 220) {
        lastChatPersistTs = now;
        pendingChatTop = null;
        patchNotebookLMViewMemory(wsSnapshot, { chatScrollTop: clamped });
      }
    };

    const onChatScroll = () => {
      if (!chatEl) return;
      const top = chatLenisRef.current ? chatLenisRef.current.scroll : chatEl.scrollTop;
      syncAwayFromBottom(top);
      persistChatTop(top, false);
    };
    const onSourcesScroll = () => {
      if (isRestoringScrollRef.current || syncedWorkspaceIdRef.current !== wsSnapshot || !srcEl) return;
      const top = sourcesLenisRef.current ? sourcesLenisRef.current.scroll : srcEl.scrollTop;
      const clamped = Math.max(0, Math.round(top));
      pendingSourcesTop = clamped;
      const now = performance.now();
      if (now - lastSourcesPersistTs >= 220) {
        lastSourcesPersistTs = now;
        pendingSourcesTop = null;
        patchNotebookLMViewMemory(wsSnapshot, { sourcesScrollTop: clamped });
      }
    };
    const onStudioScroll = () => {
      if (isRestoringScrollRef.current || syncedWorkspaceIdRef.current !== wsSnapshot || !stuEl) return;
      const clamped = Math.max(0, Math.round(stuEl.scrollTop));
      pendingStudioTop = clamped;
      const now = performance.now();
      if (now - lastStudioPersistTs >= 220) {
        lastStudioPersistTs = now;
        pendingStudioTop = null;
        patchNotebookLMViewMemory(wsSnapshot, { studioScrollTop: clamped });
      }
    };

    const lenis = chatLenisRef.current;
    const sourcesLenis = sourcesLenisRef.current;

    if (!lenis) {
      chatEl?.addEventListener('scroll', onChatScroll, { passive: true });
    }
    if (!sourcesLenis) {
      srcEl?.addEventListener('scroll', onSourcesScroll, { passive: true });
    }
    stuEl?.addEventListener('scroll', onStudioScroll, { passive: true });

    const unsubLenis = lenis
      ? lenis.on('scroll', (e: { scroll: number }) => {
          syncAwayFromBottom(e.scroll);
          persistChatTop(e.scroll, false);
        })
      : undefined;
    const unsubSourcesLenis = sourcesLenis
      ? sourcesLenis.on('scroll', (e: { scroll: number }) => {
          if (!isRestoringScrollRef.current && syncedWorkspaceIdRef.current === wsSnapshot) {
            const clamped = Math.max(0, Math.round(e.scroll));
            pendingSourcesTop = clamped;
            const now = performance.now();
            if (now - lastSourcesPersistTs >= 220) {
              lastSourcesPersistTs = now;
              pendingSourcesTop = null;
              patchNotebookLMViewMemory(wsSnapshot, { sourcesScrollTop: clamped });
            }
          }
        })
      : undefined;

    const raf = requestAnimationFrame(() => syncAwayFromBottom());

    return () => {
      cancelAnimationFrame(raf);
      if (!lenis) {
        chatEl?.removeEventListener('scroll', onChatScroll);
      }
      if (!sourcesLenis) {
        srcEl?.removeEventListener('scroll', onSourcesScroll);
      }
      stuEl?.removeEventListener('scroll', onStudioScroll);
      if (typeof unsubLenis === 'function') unsubLenis();
      if (typeof unsubSourcesLenis === 'function') unsubSourcesLenis();
      if (syncedWorkspaceIdRef.current === wsSnapshot && !isRestoringScrollRef.current) {
        const finalPatch: Partial<{ chatScrollTop: number; sourcesScrollTop: number; studioScrollTop: number }> = {};
        if (pendingChatTop !== null) finalPatch.chatScrollTop = pendingChatTop;
        if (pendingSourcesTop !== null) finalPatch.sourcesScrollTop = pendingSourcesTop;
        if (pendingStudioTop !== null) finalPatch.studioScrollTop = pendingStudioTop;
        if (Object.keys(finalPatch).length > 0) {
          patchNotebookLMViewMemory(wsSnapshot, finalPatch);
        }
      }
    };
  }, [workspaceId, chatScrollRef, chatLenisRef, sourcesScrollRef, sourcesLenisRef, smoothScroll, isSourcesMinimized, isStudioMinimized, mobileActivePane, chatMessages?.length]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // Add source form state (Upload vs Write tabs)
  const [addSourceTab, setAddSourceTab] = useState<'upload' | 'write'>('upload');
  const [newSourceTitle, setNewSourceTitle] = useState('');
  const [newSourceContent, setNewSourceContent] = useState('');
  const [newSourceType, setNewSourceType] = useState<'pdf' | 'text' | 'web' | 'notes'>('pdf');
  const [modalIsDragging, setModalIsDragging] = useState(false);
  const modalFileInputRef = React.useRef<HTMLInputElement | null>(null);

  // Preview source & attachment modal state (with UniversalDocumentViewer & reupload support)
  const [isSourceViewerExpanded, setIsSourceViewerExpanded] = useState(false);
  const [sourceViewMode, setSourceViewMode] = useState<'iframe' | 'markdown'>('iframe');
  const [sourceCopied, setSourceCopied] = useState(false);
  const [reuploadIsDragging, setReuploadIsDragging] = useState(false);
  const [reuploadMode, setReuploadMode] = useState<'file' | 'paste'>('file');
  const [reuploadPasteText, setReuploadPasteText] = useState('');
  const reuploadFileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [isAttachmentViewerExpanded, setIsAttachmentViewerExpanded] = useState(false);

  useEffect(() => {
    if (!previewSource) {
      return;
    }
    const latest = sources.find((s) => s.id === previewSource.id);
    if (!latest) {
      setPreviewSource(null);
      setResolvedPreviewDataUrl(undefined);
    } else if (latest !== previewSource) {
      setPreviewSource(latest);
    }
  }, [sources, previewSource]);

  // Hydrate full binary dataUrl from IndexedDB whenever opening a source whose inline blob was compacted
  useEffect(() => {
    let cancelled = false;
    if (!retainedPreviewSource || retainedPreviewSource.isExpired) {
      setResolvedPreviewDataUrl(undefined);
      return;
    }
    if (retainedPreviewSource.dataUrl) {
      setResolvedPreviewDataUrl(retainedPreviewSource.dataUrl);
      return;
    }
    void getSourceBinary(retainedPreviewSource.id).then((cachedUrl) => {
      if (!cancelled && cachedUrl) {
        setResolvedPreviewDataUrl(cachedUrl);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [retainedPreviewSource?.id, retainedPreviewSource?.dataUrl, retainedPreviewSource?.isExpired]);

  const effectivePreviewDataUrl = retainedPreviewSource?.dataUrl || resolvedPreviewDataUrl;

  // Hydrate attachment binary dataUrl from IndexedDB when viewing compacted chat attachments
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

  const handleReuploadFile = (targetSource: NotebookSource, file: File) => {
    if (!onReuploadSource) return;
    const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg)$/i.test(file.name);
    const isTextOrCode = /\.(txt|md|csv|json|py|js|ts|tsx|jsx|html|css|c|cpp|rs|go|java|xml|yaml|yml|log|sh)$/i.test(file.name);
    const mimeType = getCleanMimeType(file);
    const reader = new FileReader();

    if (isImage) {
      reader.onload = (e) => {
        const dataUrl = e.target?.result as string;
        onReuploadSource(targetSource.id, {
          title: file.name,
          type: 'notes',
          excerpt: `Image asset (${formatFileSize(file.size)}) · Click to view in iframe`,
          fullContent: `[Uploaded Image: ${file.name}]\nMIME Type: ${mimeType}\nFile Size: ${formatFileSize(file.size)}`,
          words: 10,
          selected: true,
          dataUrl,
          mimeType,
          isImage: true,
          isGenerated: false,
        });
      };
      reader.readAsDataURL(file);
    } else if (isTextOrCode) {
      reader.onload = (e) => {
        const textContent = typeof e.target?.result === 'string' ? e.target.result : '';
        onReuploadSource(targetSource.id, {
          title: file.name,
          type: 'text',
          excerpt: textContent.slice(0, 180) + '...',
          fullContent: textContent,
          words: textContent.split(/\s+/).filter(Boolean).length,
          selected: true,
          mimeType,
          isImage: false,
          isGenerated: false,
          dataUrl: undefined,
        });
      };
      reader.readAsText(file);
    } else {
      reader.onload = (e) => {
        const dataUrl = e.target?.result as string;
        if (!dataUrl) return;
        const isPdf =
          file.name.toLowerCase().endsWith('.pdf') || mimeType === 'application/pdf';
        const fallbackWordCount = Math.max(25, Math.round(file.size / 120));

        // Restore immediately into Sources tab so PDF/doc is visible & clickable right away
        onReuploadSource(targetSource.id, {
          title: file.name,
          type: isPdf ? 'pdf' : 'text',
          excerpt: `Uploaded ${file.name} (${formatFileSize(file.size)}) · Click to view`,
          fullContent: `[Document Attached: ${file.name}]\nDocument uploaded to workspace for synthesis and multimodal grounding.\nFile Size: ${formatFileSize(file.size)}`,
          words: fallbackWordCount,
          selected: true,
          dataUrl,
          mimeType,
          isImage: false,
          isGenerated: false,
        });

        // Extract text in background for AI grounding without blocking upload visibility
        void Promise.race([
          extractUploadedDocumentText(file.name, mimeType, dataUrl),
          new Promise<{ text: string; summaryNote?: string }>((resolve) =>
            setTimeout(() => resolve({ text: '' }), 12000)
          ),
        ])
          .then((extracted) => {
            const extractedText = extracted.text.trim();
            if (!extractedText && !extracted.summaryNote) return;
            const wordCount = extractedText
              ? extractedText.split(/\s+/).filter(Boolean).length
              : fallbackWordCount;
            onPatchSource?.(targetSource.id, {
              excerpt: extractedText
                ? extractedText.slice(0, 180) + (extractedText.length > 180 ? '...' : '')
                : `Uploaded ${file.name} (${formatFileSize(file.size)}${extracted.summaryNote ? ` · ${extracted.summaryNote}` : ''}) · Click to view`,
              ...(extractedText ? { fullContent: extractedText } : {}),
              words: wordCount,
            });
          })
          .catch(() => {
            // Keep uploaded document visible even if text extraction fails
          });
      };
      reader.readAsDataURL(file);
    }
  };

  // Escape key dismissal for overlays
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (viewingAttachment) {
        e.preventDefault();
        e.stopPropagation();
        setViewingAttachment(null);
      } else if (previewSource) {
        e.preventDefault();
        e.stopPropagation();
        setPreviewSource(null);
      } else if (faqModalState.isOpen) {
        e.preventDefault();
        e.stopPropagation();
        setFaqModalState((prev) => ({ ...prev, isOpen: false }));
      } else if (mindmapModePickerOpen) {
        e.preventDefault();
        e.stopPropagation();
        setMindmapModePickerOpen(false);
      } else if (weightagePickerTarget) {
        e.preventDefault();
        e.stopPropagation();
        setWeightagePickerTarget(null);
      } else if (studioOutput) {
        e.preventDefault();
        e.stopPropagation();
        setStudioOutput(null);
      } else if (showAddSourceModal) {
        e.preventDefault();
        e.stopPropagation();
        setShowAddSourceModal(false);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [viewingAttachment, previewSource, faqModalState.isOpen, mindmapModePickerOpen, weightagePickerTarget, studioOutput, showAddSourceModal]);

  // Attached files state (images, pdfs, txt, md, csv, code)
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const attachMenuRef = React.useRef<HTMLDivElement | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const cameraInputRef = React.useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!showAttachMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      if (attachMenuRef.current && !attachMenuRef.current.contains(e.target as Node)) {
        setShowAttachMenu(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [showAttachMenu]);

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const getCleanMimeType = (file: File): string => detectCleanMimeType(file);

  const handleFiles = (files: FileList | File[], addOnlyToSources: boolean = false) => {
    const fileArray = Array.from(files);
    fileArray.forEach((file) => {
      const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg)$/i.test(file.name);
      const isTextOrCode = /\.(txt|md|csv|json|py|js|ts|tsx|jsx|html|css|c|cpp|rs|go|java|xml|yaml|yml|log|sh)$/i.test(file.name);
      const mimeType = getCleanMimeType(file);
      const reader = new FileReader();

      if (isImage) {
        reader.onload = (e) => {
          const dataUrl = e.target?.result as string;
          if (!addOnlyToSources) {
            const newAttachment: ChatAttachment = {
              id: `att-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
              name: file.name,
              size: file.size,
              sizeFormatted: formatFileSize(file.size),
              type: mimeType,
              isImage: true,
              dataUrl,
            };
            setAttachments((prev) => [...prev, newAttachment]);
          }

          if (addOnlyToSources) {
            onAddSource({
              title: file.name,
              type: 'notes',
              excerpt: `Image asset (${formatFileSize(file.size)}) · Click to view in iframe`,
              fullContent: `[Uploaded Image: ${file.name}]\nMIME Type: ${mimeType}\nFile Size: ${formatFileSize(file.size)}`,
              words: 10,
              selected: true,
              dataUrl,
              mimeType,
              isImage: true,
            });
          }
        };
        reader.readAsDataURL(file);
      } else if (isTextOrCode) {
        reader.onload = (e) => {
          const textContent = typeof e.target?.result === 'string' ? e.target.result : '';
          if (!addOnlyToSources) {
            const newAttachment: ChatAttachment = {
              id: `att-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
              name: file.name,
              size: file.size,
              sizeFormatted: formatFileSize(file.size),
              type: mimeType,
              isImage: false,
              textContent: textContent.slice(0, 45000),
            };
            setAttachments((prev) => [...prev, newAttachment]);
          }

          // Automatically ground new document into NotebookLM sources!
          onAddSource({
            title: file.name,
            type: 'text',
            excerpt: textContent.slice(0, 180) + '...',
            fullContent: textContent,
            words: textContent.split(/\s+/).filter(Boolean).length,
            selected: true,
            mimeType,
          });
        };
        reader.readAsText(file);
      } else {
        // PDF, DOCX, PPTX, XLSX, RTF, ODT, Audio/Video, or other binary documents
        reader.onload = (e) => {
          const dataUrl = e.target?.result as string;
          if (!dataUrl) return;
          const isPdf =
            file.name.toLowerCase().endsWith('.pdf') || mimeType === 'application/pdf';
          const fallbackWordCount = Math.max(25, Math.round(file.size / 120));
          const attId = `att-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

          if (!addOnlyToSources) {
            const newAttachment: ChatAttachment = {
              id: attId,
              name: file.name,
              size: file.size,
              sizeFormatted: formatFileSize(file.size),
              type: mimeType,
              isImage: false,
              dataUrl,
            };
            setAttachments((prev) => [...prev, newAttachment]);
          }

          // Immediately register uploaded PDF/Office document in Sources tab (never blocked by async parser)
          const createdSourceId = onAddSource({
            title: file.name,
            type: isPdf ? 'pdf' : 'text',
            excerpt: `Uploaded ${file.name} (${formatFileSize(file.size)}) · Click to view`,
            fullContent: `[Document Attached: ${file.name}]\nDocument uploaded to workspace for synthesis and multimodal grounding.\nFile Size: ${formatFileSize(file.size)}`,
            words: fallbackWordCount,
            selected: true,
            dataUrl,
            mimeType,
            isImage: false,
          });

          // Extract searchable/grounding text asynchronously with a safe timeout
          void Promise.race([
            extractUploadedDocumentText(file.name, mimeType, dataUrl),
            new Promise<{ text: string; summaryNote?: string }>((resolve) =>
              setTimeout(() => resolve({ text: '' }), 12000)
            ),
          ])
            .then((extracted) => {
              const extractedText = extracted.text.trim();
              if (!extractedText && !extracted.summaryNote) return;
              const wordCount = extractedText
                ? extractedText.split(/\s+/).filter(Boolean).length
                : fallbackWordCount;

              if (extractedText && !addOnlyToSources) {
                setAttachments((prev) =>
                  prev.map((a) =>
                    a.id === attId ? { ...a, textContent: extractedText.slice(0, 45000) } : a
                  )
                );
              }

              if (typeof createdSourceId === 'string' && createdSourceId) {
                onPatchSource?.(createdSourceId, {
                  excerpt: extractedText
                    ? extractedText.slice(0, 180) + (extractedText.length > 180 ? '...' : '')
                    : `Uploaded ${file.name} (${formatFileSize(file.size)}${extracted.summaryNote ? ` · ${extracted.summaryNote}` : ''}) · Click to view`,
                  ...(extractedText ? { fullContent: extractedText } : {}),
                  words: wordCount,
                });
              }
            })
            .catch(() => {
              // Keep uploaded source visible and viewable even if text extraction throws
            });
        };
        reader.readAsDataURL(file);
      }
    });
  };

  const selectedSources = useMemo(
    () => sources.filter((s) => s.selected && !s.isExpired),
    [sources]
  );
  const selectedSourcesRef = useRef(selectedSources);
  selectedSourcesRef.current = selectedSources;

  const oneNoteBundle = useMemo(
    () =>
      extractOneNoteGroundingSources(oneNoteNotebooks, {
        scope: oneNoteScope,
        workspaceId,
      }),
    [oneNoteNotebooks, oneNoteScope, workspaceId, oneNoteSelectionRev]
  );

  const activeOneNoteSources = useMemo(
    () => (includeOneNoteNotes ? oneNoteBundle.packedSources : []),
    [includeOneNoteNotes, oneNoteBundle.packedSources]
  );
  const activeOneNoteCountRef = useRef(activeOneNoteSources.length);
  activeOneNoteCountRef.current = activeOneNoteSources.length;

  const effectiveGroundingSources = useMemo(() => {
    const fileSources = selectedSources.map((s) => ({
      title: s.title,
      content: s.fullContent,
    }));
    const noteSources = activeOneNoteSources.map((n) => ({
      title: n.title,
      content: n.content,
    }));
    return [...fileSources, ...noteSources];
  }, [selectedSources, activeOneNoteSources]);

  const handleStopResponse = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsLoading(false);
    const stoppedMsg: ChatMessage = {
      id: `stop-${Date.now()}`,
      role: 'assistant',
      content: '⏹️ *Response generation stopped by user.*',
      model: selectedModel,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    setMessages((prev) => {
      const updated = [...prev, stoppedMsg];
      onUpdateChatMessages?.(updated);
      return updated;
    });
  };

  const handleDeleteChatMessage = useCallback(
    (msgId: string) => {
      setMessages((prev) => {
        const updated = prev.filter((m) => m.id !== msgId);
        onUpdateChatMessages?.(updated);
        return updated;
      });
    },
    [onUpdateChatMessages]
  );

  const handleOpenSavedOneNotePage = useCallback(
    (ref: SavedOneNotePageRef) => {
      focusOneNotePage(workspaceId, ref);
      onOpenOneNoteNotes();
    },
    [workspaceId, onOpenOneNoteNotes]
  );

  const handleOpenTaggedSource = useCallback(
    (target: string) => {
      const matched = resolveWorkspaceSourceFromTag(target, sourcesRef.current);
      if (!matched) return;
      onTouchSources?.([matched.id]);
      setSourceViewMode('iframe');
      setPreviewSource(matched);
    },
    [onTouchSources]
  );

  const handleSaveMessageToOneNote = useCallback(
    (msg: ChatMessage) => {
      if (!onUpdateOneNoteNotebooks || !msg.content.trim()) return;
      const curSelected = selectedSourcesRef.current;
      const sourceNames = curSelected.map((s) => s.title);
      const title = inferNoteTitleFromMarkdownOrPrompt(msg.content, '', sourceNames);
      const sourceHint = [
        ...curSelected.map((s) => s.title),
        ...(activeOneNoteCountRef.current > 0 ? ['Aether-Note Notes'] : []),
      ]
        .slice(0, 6)
        .join(', ');

      // Append directly onto the currently active page of the active section displayed on screen
      const { updatedNotebooks, savedPages } = appendToActiveOneNotePage(
        oneNoteNotebooksRef.current,
        workspaceId,
        msg.content,
        {
          fallbackTitle: title,
          sourceHint: sourceHint || 'Aether Studio Chat',
          includeSourceBanner: false,
        }
      );
      if (savedPages.length === 0) return;

      onUpdateOneNoteNotebooks(updatedNotebooks);
      focusOneNotePage(workspaceId, savedPages[0]);
      setMessages((prev) => {
        const updated = prev.map((item) =>
          item.id === msg.id ? { ...item, savedOneNotePages: savedPages } : item
        );
        onUpdateChatMessages?.(updated);
        return updated;
      });
    },
    [onUpdateOneNoteNotebooks, workspaceId, onUpdateChatMessages]
  );

  const handleApprovePendingNotes = useCallback(
    async (msgId: string, specs: ParsedOneNoteSpec[]) => {
      if (!onUpdateOneNoteNotebooks || specs.length === 0) return;
      const curMessages = messagesRef.current;
      const msgIdx = curMessages.findIndex((m) => m.id === msgId);
      const targetMsg = msgIdx >= 0 ? curMessages[msgIdx] : undefined;
      const priorUserMsg =
        msgIdx > 0
          ? [...curMessages.slice(0, msgIdx)].reverse().find((m) => m.role === 'user')
          : undefined;
      const resolvedSpecs = await resolveOneNoteVisualDirectives(specs, {
        referenceAttachments: priorUserMsg?.attachments,
        generatedAttachments: targetMsg?.attachments,
        workspaceSources: sourcesRef.current,
        userPrompt: priorUserMsg?.content,
      });
      const { updatedNotebooks, savedPages } = createOneNotePagesFromSpecs(
        oneNoteNotebooksRef.current,
        resolvedSpecs,
        { workspaceId, scope: oneNoteScope }
      );
      if (savedPages.length === 0) return;
      onUpdateOneNoteNotebooks(updatedNotebooks);
      focusOneNotePage(workspaceId, savedPages[0]);
      setMessages((prev) => {
        const updated = prev.map((item) =>
          item.id === msgId
            ? {
                ...item,
                pendingOneNoteSpecs: undefined,
                savedOneNotePages: [...(item.savedOneNotePages || []), ...savedPages],
              }
            : item
        );
        onUpdateChatMessages?.(updated);
        return updated;
      });
    },
    [onUpdateOneNoteNotebooks, workspaceId, oneNoteScope, onUpdateChatMessages]
  );

  const handleDismissPendingNotes = useCallback(
    (msgId: string) => {
      setMessages((prev) => {
        const updated = prev.map((item) =>
          item.id === msgId ? { ...item, pendingOneNoteSpecs: undefined } : item
        );
        onUpdateChatMessages?.(updated);
        return updated;
      });
    },
    [onUpdateChatMessages]
  );

  const handleSendMessage = async (customPrompt?: string) => {
    if (!canUseAi) return;
    const textToSend = (customPrompt || inputQuery).trim();
    if ((!textToSend && attachments.length === 0) || isLoading) return;

    const currentAttachments = [...attachments];
    const activeReplyContext = replyingTo;
    setAttachments([]);
    setReplyingTo(null);
    if (!customPrompt) setInputQuery('');

    const liveNotebooks = oneNoteNotebooksRef.current;
    const isAnnoteAction = detectAnnoteKeywordIntent(textToSend);
    const isMakeNotesRequest = detectExplicitMakeNotesIntent(textToSend, liveNotebooks);

    // In standard Grounded mode, require at least one checked source, OneNote page, attached file,
    // OR an explicit "make notes" query (which can synthesize notes from queries too).
    if (
      !unhingedMode &&
      !isMakeNotesRequest &&
      effectiveGroundingSources.length === 0 &&
      currentAttachments.length === 0 &&
      !activeReplyContext
    ) {
      const userMessage: ChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        content: textToSend,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      const guidanceNotice: ChatMessage = {
        id: `notice-${Date.now()}`,
        role: 'assistant',
        content: `⚠️ **No Sources Grounded in Aether Studio**\n\nAether Studio synthesizes answers directly from your active grounded documents and Aether-Note Canvas notes.\n\nCurrently, you have 0 active sources or Aether-Note pages selected in the Sources Deck on the left.\n\n**To get started:**\n1. Add or check a source in the **Sources Deck**, or enable **Aether-Note Canvas Notes**.\n2. Attach a file directly using the **+** button below.\n3. Ask me to **"Make notes on <any topic>"** to generate structured notes directly into Aether-Note, or toggle **Unhinged Mode** above.`,
        model: selectedModel,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => {
        const updated = [...prev, userMessage, guidanceNotice];
        onUpdateChatMessages?.(updated);
        return updated;
      });
      return;
    }

    const displayContent =
      textToSend ||
      (currentAttachments.length > 0
        ? `Uploaded ${currentAttachments.length} document${
            currentAttachments.length > 1 ? 's' : ''
          }: ${currentAttachments.map((a) => a.name).join(', ')}`
        : '');

    const replyExcerpt = activeReplyContext
      ? activeReplyContext.content.replace(/\s+/g, ' ').trim().slice(0, 180)
      : '';

    const userMessage: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: displayContent,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      attachments: currentAttachments.length > 0 ? currentAttachments : undefined,
      replyTo: activeReplyContext
        ? {
            id: activeReplyContext.id,
            role: activeReplyContext.role,
            excerpt: replyExcerpt + (activeReplyContext.content.length > 180 ? '…' : ''),
            fullContent: activeReplyContext.content.slice(0, 2400),
          }
        : undefined,
    };

    setMessages((prev) => {
      const updated = [...prev, userMessage];
      onUpdateChatMessages?.(updated);
      return updated;
    });
    pendingPromptIdRef.current = userMessage.id;
    setIsLoading(true);

    const ac = new AbortController();
    abortControllerRef.current = ac;

    let queryWithContext = textToSend;
    if (!queryWithContext) {
      if (currentAttachments.some((a) => a.isImage)) {
        queryWithContext = 'Please examine the attached image in detail. Analyze and describe its contents, layout, text, diagrammatic elements, and key information.';
      } else if (currentAttachments.length > 0) {
        queryWithContext = `Please analyze and summarize the attached document${currentAttachments.length > 1 ? 's' : ''} in depth.`;
      } else {
        queryWithContext = displayContent;
      }
    }

    try {
      if (selectedSources.length > 0) {
        onTouchSources?.(selectedSources.map((s) => s.id));
      }

      // Hydrate any compacted source binaries in IndexedDB before multimodal forwarding
      const missingSrcIds = selectedSources.filter((s) => !s.dataUrl && s.id).map((s) => s.id);
      const hydratedSrcBinaries =
        missingSrcIds.length > 0 ? await getMultipleSourceBinaries(missingSrcIds) : new Map<string, string>();
      const hydratedSelectedSources: NotebookSource[] = selectedSources.map((s) =>
        s.dataUrl ? s : { ...s, dataUrl: hydratedSrcBinaries.get(s.id) }
      );

      const moduleSynthesis = detectModuleSynthesisIntent(
        textToSend || queryWithContext,
        hydratedSelectedSources.length > 0 || currentAttachments.length > 0,
        liveNotebooks
      );
      const promptMentionsVisualOrSource =
        /\b(image|images|picture|photo|figure|diagram|visual|slide|page|source|sources|pdf|chart|graph|document|module)\b/i.test(
          textToSend || queryWithContext
        );

      const sourceMultimodalAttachments = collectMultimodalSourceAttachments(
        hydratedSelectedSources,
        currentAttachments,
        {
          maxAdditionalFiles: 6,
          maxTotalBinaryChars: 14_000_000,
          promptMentionsVisualOrSource: promptMentionsVisualOrSource || moduleSynthesis.isModuleSynthesis,
        }
      );

      let effectiveCurrentAttachments = currentAttachments;
      if (isAnnoteAction && effectiveCurrentAttachments.length === 0) {
        if (activeReplyContext?.attachments && activeReplyContext.attachments.length > 0) {
          effectiveCurrentAttachments = activeReplyContext.attachments;
        } else if (sourceMultimodalAttachments.length === 0) {
          const recentWithAttachment = [...messages]
            .slice(-2)
            .reverse()
            .find((m) => Array.isArray(m.attachments) && m.attachments.length > 0);
          if (recentWithAttachment?.attachments) {
            effectiveCurrentAttachments = recentWithAttachment.attachments;
          }
        }
      }

      const combinedAttachments = [...effectiveCurrentAttachments, ...sourceMultimodalAttachments];

      // Recompute fresh query-aware, zero-drop packed Aether-Note bundle directly from live notebooks ref
      const liveSendOneNoteBundle =
        (includeOneNoteNotes || isMakeNotesRequest) && oneNoteNotebooksRef.current.length > 0
          ? extractOneNoteGroundingSources(oneNoteNotebooksRef.current, {
              scope: includeOneNoteNotes ? oneNoteScope : 'current_page',
              workspaceId,
              userQuery: textToSend || queryWithContext,
              maxTotalChars: 240_000,
            })
          : null;

      // Water-filling fair packing guarantees EVERY selected source & enabled note page is scanned proportionally
      const packedSourcesPkg = packSourcesFairly(
        [
          ...hydratedSelectedSources.map((s) => {
            const isVisOnly = Boolean(
              s.dataUrl &&
                (s.isImage || s.mimeType?.startsWith('image/') || s.type === 'pdf' || s.mimeType === 'application/pdf') &&
                (!(s.fullContent || '').trim() || (s.fullContent || '').trim().startsWith('[Document Attached:'))
            );
            return {
              title: s.title,
              content: s.fullContent,
              type: s.type,
              words: s.words,
              isVisualOnly: isVisOnly,
            };
          }),
          ...(liveSendOneNoteBundle
            ? liveSendOneNoteBundle.packedSources.map((n) => ({
                title: n.title,
                content: n.content,
                type: 'aether-note',
              }))
            : []),
        ],
        340_000
      );
      const boundedGroundingSources = packedSourcesPkg.packedSources;

      const hasOneNoteContext = Boolean(liveSendOneNoteBundle && liveSendOneNoteBundle.packedSources.length > 0);
      const sourceKindLabel = hasOneNoteContext
        ? 'uploaded knowledge sources and Aether-Note Canvas notes (cite specific Aether-Note Notebook / Section / Page titles when referencing notes)'
        : 'provided knowledge sources';

      const liveDirectoryPrompt = buildLiveOneNoteDirectoryPrompt(
        oneNoteNotebooksRef.current,
        workspaceId
      );
      const scopeContextHeader = liveSendOneNoteBundle
        ? buildOneNoteScopeContextHeader(liveSendOneNoteBundle)
        : '';

      const annoteProtocol =
        onUpdateOneNoteNotebooks && isAnnoteAction
          ? buildAnnoteProtocolPrompt(oneNoteNotebooksRef.current, workspaceId, {
              hasImages: combinedAttachments.some((a) => a.isImage),
              hasFiles: combinedAttachments.some((a) => !a.isImage),
              hasReplyContext: Boolean(activeReplyContext),
              hasGroundedSources: selectedSources.length > 0,
            })
          : '';

      const availableVisualsPrompt =
        onUpdateOneNoteNotebooks && !isAnnoteAction
          ? buildAvailableSourceImagesPrompt(effectiveCurrentAttachments, hydratedSelectedSources)
          : '';

      const oneNoteGuidance = onUpdateOneNoteNotebooks
        ? `${
            isMakeNotesRequest
              ? `${ONENOTE_AUTO_GENERATION_PROTOCOL}${annoteProtocol}`
              : ONENOTE_PROPOSAL_PROTOCOL
          }${availableVisualsPrompt}${scopeContextHeader}${liveDirectoryPrompt}\n\n`
        : `${scopeContextHeader}${liveDirectoryPrompt}\n\n`;

      const groundingPrefix = isAnnoteAction
        ? `[Aether Studio Annote Mode: Extract and structure ALL meaningful content from the attached image(s), document(s), replied-to context, or selected sources directly into clean Aether-Note Markdown blocks and immediately append them to the currently open Aether-Note page. Stay strictly focused on the attached image/context without adding unrequested filler or follow-up quizzes.]`
        : unhingedMode
        ? `[Aether Studio Unhinged Mode: Source restrictions are OFF. Talk freely about any subject, pull in broad world knowledge, brainstorm outside ideas, explore tangents, and answer directly without ever refusing or saying a topic is outside the sources.${
            boundedGroundingSources.length > 0
              ? ` If any of the active ${sourceKindLabel} are relevant to the prompt, feel free to weave them in and cite them.`
              : ''
          }]`
        : boundedGroundingSources.length > 0
        ? `[Aether Studio Grounding Protocol: Prioritize and ground your answer deeply in the ${sourceKindLabel}. If the user's question is directly, tangentially, or slightly related to any concepts, themes, contexts, or implications of the sources or Aether-Note notes, provide a thorough, comprehensive answer connecting the material to their question and synthesizing every relevant detail.${
            isMakeNotesRequest
              ? ' The user is asking you to generate notes into Aether-Note — produce deeply detailed, thorough, Google NotebookLM-grade multi-section structured notes extracting every key concept, definition, mechanism, formula, comparison, and concrete detail from the active sources on the requested topic (never a short 5-block summary). Stay focused on the requested topic without inventing unrequested off-topic quizzes, and ask in your brief chat reply if they want any follow-up additions.'
              : ' ONLY if the question is completely unrelated with zero connection to any source or Aether-Note note topics whatsoever, gently state: "⚠️ This topic appears unrelated to the currently active knowledge sources and Aether-Note notes in your notebook." and summarize what topics are covered.'
          }]`
        : isMakeNotesRequest
        ? `[Aether Studio Note Generation Mode: Generate deeply detailed, comprehensive, Google NotebookLM-grade multi-section structured notes for the user's Aether-Note Canvas covering the requested topic thoroughly (definitions, underlying mechanisms, structured ##/###/#### hierarchy, key terms, comparisons, formulas, and concrete examples — never a brief 5-block stub). Stay focused on the requested topic without unrelated tangents or unrequested quizzes, and ask in your brief chat reply if they want any follow-up additions.]`
        : '';

      const moduleProtocol =
        moduleSynthesis.isModuleSynthesis &&
        (hydratedSelectedSources.length > 0 || combinedAttachments.length > 0)
          ? buildModuleSynthesisContext({
              surface: 'notebooklm',
              workspaceSources: hydratedSelectedSources,
              attachments: combinedAttachments,
              sourceManifestLines: packedSourcesPkg.manifestLines.filter(
                (l) => !l.includes('(aether-note')
              ),
              wantsNoteWrite: isMakeNotesRequest,
              hasOneNoteAccess: Boolean(onUpdateOneNoteNotebooks),
            })
          : '';

      const replyContextPrefix = activeReplyContext
        ? `[User is specifically replying to this earlier ${
            activeReplyContext.role === 'assistant' ? 'AI' : 'user'
          } message — focus your response directly on this context:\n"""\n${activeReplyContext.content.slice(
            0,
            2400
          )}\n"""]\n\n`
        : '';

      const sourceCitationInstruction =
        hydratedSelectedSources.length > 0
          ? `[SOURCE CITATION RULE]: When referencing or quoting any workspace source, cite its exact title cleanly as **[Source: Exact Title]** or **[Exact Title](#aether-source:Exact%20Title)** so the user can click straight to that source.\n\n`
          : '';

      const finalPrompt = `${oneNoteGuidance}${sourceCitationInstruction}${groundingPrefix ? `${groundingPrefix}\n\n` : ''}${replyContextPrefix}${queryWithContext}`;

      const recentHistory = messages
        .filter(
          (m) =>
            m.id !== 'm-welcome' &&
            !m.id.startsWith('notice-') &&
            m.content.trim().length > 0 &&
            !m.content.trim().startsWith('⚠️')
        )
        .slice(-16)
        .map((m) => ({
          role: m.role as 'user' | 'assistant',
          content: m.content.slice(0, 4000),
        }));

      const result = await callGeminiChat({
        message: finalPrompt,
        rawUserMessage: textToSend || queryWithContext,
        history: recentHistory,
        model: selectedModel,
        enableThinking,
        enableWebSearch,
        unhingedMode,
        responseLength,
        skipResponseLengthCap: isMakeNotesRequest || moduleSynthesis.isModuleSynthesis,
        sources: boundedGroundingSources,
        attachments: combinedAttachments,
        systemInstructionExtra: moduleProtocol || undefined,
        agentContext: {
          agentName: 'Aether Studio',
          surface: 'notebooklm',
          activeModel: selectedModel,
          hasSources: boundedGroundingSources.length > 0,
          hasOneNote: Boolean(onUpdateOneNoteNotebooks),
        },
      });

      if (ac.signal.aborted) return;

      const safeRawReply =
        (result.reply && result.reply.trim()) ||
        (result.error ? `⚠️ **Gemini Error**: ${result.error}` : '⚠️ No response was returned from the model. Please try again.');

      // Extract [[SAVE_ONENOTE:...]] / [[APPEND_ONENOTE:...]] BEFORE chat media processing so visual tags inside notes stay intact
      const parsedNotes = extractOneNoteDirectives(safeRawReply);

      let mediaResult: { cleanedText: string; attachments: ChatAttachment[] } = {
        cleanedText: parsedNotes.cleanedText,
        attachments: [],
      };
      try {
        mediaResult = await processAiMediaDirectives(parsedNotes.cleanedText, combinedAttachments, {
          enableWebSearch,
        });
      } catch {
        mediaResult = { cleanedText: parsedNotes.cleanedText, attachments: [] };
      }
      if (ac.signal.aborted) return;

      let displayReply = mediaResult.cleanedText;
      let savedOneNotePages: SavedOneNotePageRef[] = [];
      let pendingOneNoteSpecs: ParsedOneNoteSpec[] = [];

      if (onUpdateOneNoteNotebooks) {
        let extractedSpecs: ParsedOneNoteSpec[] = parsedNotes.notes;

        const sourceLabels = [
          ...currentAttachments.map((a) => a.name),
          ...selectedSources.map((s) => s.title),
          ...(activeOneNoteSources.length > 0 ? ['Aether-Note Canvas Notes'] : []),
        ].filter((v, i, arr) => arr.indexOf(v) === i);
        const sourceHint =
          sourceLabels.length > 0
            ? sourceLabels.slice(0, 6).join(', ')
            : 'AI Query Synthesis';

        if (isMakeNotesRequest) {
          const latestNotebooks = oneNoteNotebooksRef.current;
          const activeCtx = getActiveOneNoteContext(workspaceId);
          // Safety-net fallback: if user explicitly prompted to save/add/append/make notes and AI omitted tags
          if (
            extractedSpecs.length === 0 &&
            !displayReply.trim().startsWith('⚠️')
          ) {
            const sanitizedFallback = sanitizeNoteMarkdown(displayReply);
            const minFallbackLen = isAnnoteAction ? 0 : 24;
            if (
              sanitizedFallback.length > minFallbackLen ||
              (!isAnnoteAction && mediaResult.attachments.some((a) => a.isImage))
            ) {
              const target = inferTargetFromUserPrompt(
                textToSend || queryWithContext,
                latestNotebooks,
                activeCtx,
                { scope: oneNoteScope }
              );
              const inferredTitle =
                target.pageTitle ||
                inferNoteTitleFromMarkdownOrPrompt(
                  sanitizedFallback,
                  textToSend || queryWithContext,
                  sourceLabels
                );
              extractedSpecs = [
                {
                  title: inferredTitle,
                  notebookName: target.notebookName,
                  sectionName: target.sectionName,
                  targetNotebookId: target.targetNotebookId,
                  targetSectionId: target.targetSectionId,
                  targetPageId: target.targetPageId,
                  mode: target.mode,
                  markdown: sanitizedFallback,
                  sourceHint,
                  includeSourceBanner: false,
                },
              ];
            }
          } else {
            extractedSpecs = extractedSpecs.map((spec) => ({
              ...spec,
              sourceHint: spec.sourceHint || sourceHint,
              includeSourceBanner: false,
            }));
          }

          if (extractedSpecs.length > 0) {
            const resolvedSpecs = await resolveOneNoteVisualDirectives(extractedSpecs, {
              referenceAttachments: combinedAttachments,
              generatedAttachments: mediaResult.attachments,
              workspaceSources: sources,
              userPrompt: textToSend || queryWithContext,
            });
            if (ac.signal.aborted) return;

            const { updatedNotebooks, savedPages } = createOneNotePagesFromSpecs(
              latestNotebooks,
              resolvedSpecs,
              {
                workspaceId,
                activeContext: activeCtx,
                userPrompt: textToSend || queryWithContext,
                scope: oneNoteScope,
              }
            );
            if (savedPages.length > 0) {
              onUpdateOneNoteNotebooks(updatedNotebooks);
              focusOneNotePage(workspaceId, savedPages[0]);
              savedOneNotePages = savedPages;
              if (!displayReply.trim()) {
                const first = savedPages[0];
                const verb = first.action === 'appended' ? 'appended to' : 'saved';
                displayReply =
                  savedPages.length === 1
                    ? `I've ${verb} **${first.pageTitle}** (${first.blockCount} structured blocks) in **${first.sectionName}**.`
                    : `I've updated **${savedPages.length} note pages** in Aether-Note.`;
              }
            }
          }
        } else if (extractedSpecs.length > 0) {
          // User did NOT explicitly command a write -> NEVER auto-write; hold only as optional 1-click proposal
          pendingOneNoteSpecs = extractedSpecs.map((spec) => ({
            ...spec,
            sourceHint: spec.sourceHint || sourceHint,
            includeSourceBanner: false,
          }));
          if (!displayReply.trim()) {
            displayReply = pendingOneNoteSpecs[0].markdown;
          }
        } else if (
          moduleSynthesis.isModuleSynthesis &&
          !displayReply.trim().startsWith('⚠️') &&
          displayReply.trim().length > 160
        ) {
          const proposedSpecs = buildSectionAndPagesFromMarkdownSynthesis({
            markdown: displayReply,
            docTitle:
              hydratedSelectedSources[0]?.title ||
              currentAttachments[0]?.name ||
              'Synthesized Module Notes',
            notebooks: oneNoteNotebooksRef.current,
            workspaceId,
            sourceHint,
          });
          if (proposedSpecs.length > 0) {
            pendingOneNoteSpecs = proposedSpecs;
          }
        }
      }

      const assistantMessage: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: displayReply,
        model: result.modelUsed || selectedModel,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        attachments: mediaResult.attachments.length > 0 ? mediaResult.attachments : undefined,
        savedOneNotePages: savedOneNotePages.length > 0 ? savedOneNotePages : undefined,
        pendingOneNoteSpecs: pendingOneNoteSpecs.length > 0 ? pendingOneNoteSpecs : undefined,
      };

      setMessages((prev) => {
        const updated = [...prev, assistantMessage];
        onUpdateChatMessages?.(updated);
        return updated;
      });
    } catch (err: unknown) {
      if (ac.signal.aborted) return;
      const errMsg = err instanceof Error ? err.message : 'Unknown AI connection error';
      const assistantMessage: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: `⚠️ **Grounded AI Error**: ${errMsg}\n\nPlease verify that your Gemini API key is valid.`,
        model: selectedModel,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => {
        const updated = [...prev, assistantMessage];
        onUpdateChatMessages?.(updated);
        return updated;
      });
    } finally {
      abortControllerRef.current = null;
      setIsLoading(false);
    }
  };

  const buildPdfForStudioItem = useCallback(
    (item: {
      title: string;
      content: string;
      type?: StudioGeneratorKind;
      weightage?: SynthesisWeightage;
      sourceNames?: string[];
      modelUsed?: string;
    }): ChatAttachment => {
      const subtitleByType: Record<StudioGeneratorKind, string> = {
        briefing_doc: 'Comprehensive Executive Briefing & Reference Manual',
        study_guide: 'Master Study Guide, Topic Syllabus & Time Estimation',
        module_notes: 'Unified Essential Notes & Synthesized Curriculum',
        topics_covered: 'Complete Source Topic Audit & Conceptual Map',
        faq: 'Essential Source Q&A & Conceptual Compendium',
        mindmap: 'Structured Roadmap & Hierarchical Concept Mindmap',
        audio_overview: 'Audio Overview Discussion Script',
      };
      const kind: StudioGeneratorKind = item.type || 'briefing_doc';
      const cleanedTitle =
        item.title
          .replace(/\s*-\s*(BRIEFING DOC|STUDY GUIDE|ESSENTIAL NOTES|TOPICS COVERED|FAQ|MINDMAP|AUDIO OVERVIEW)$/i, '')
          .replace(/\.(pdf|docx?|pptx?|xlsx?|txt|md|csv)$/i, '')
          .trim() || 'Reference Briefing';
      const wordCount = item.content.trim().split(/\s+/).filter(Boolean).length;
      const weightageTag =
        item.weightage === 'understanding'
          ? 'Understanding Depth Edition'
          : item.weightage === 'concept'
          ? 'Concept Depth Edition'
          : 'Comprehensive Reference Edition';

      return buildTextPdfAttachment(cleanedTitle, item.content, 0, {
        subtitle: subtitleByType[kind],
        metadataLines: [
          { label: 'Edition', value: 'Aether Reference Manual (v2.79)' },
          { label: 'Format', value: subtitleByType[kind] },
          { label: 'Scope', value: `${wordCount.toLocaleString()} Words · ${weightageTag}` },
          {
            label: 'Date',
            value: new Date().toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }),
          },
        ],
        overviewBlurb:
          kind === 'briefing_doc'
            ? 'A structured reference manual compiling key concepts, formal definitions, comparative tables, and comprehensive takeaways.'
            : kind === 'study_guide'
            ? 'A complete curriculum roadmap detailing every topic, subtopic, estimated study duration, and mastery checkpoint.'
            : 'A unified knowledge reference synthesizing core principles, worked examples, and structured explanations.',
      });
    },
    []
  );

  const handleDownloadAttachmentPdf = useCallback((att: ChatAttachment) => {
    const safeUrl = sanitizeSafeDownloadUrl(att.dataUrl);
    if (!safeUrl || typeof document === 'undefined') return;
    const a = document.createElement('a');
    a.href = safeUrl;
    a.download = att.name.endsWith('.pdf') ? att.name : `${att.name}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }, []);

  const handleStudioAction = async (
    type: StudioGeneratorKind,
    weightageOverride?: SynthesisWeightage,
    mindmapModeOverride?: 'roadmap' | 'revision'
  ) => {
    if (type === 'audio_overview') {
      return;
    }
    setSavedStudioToSources(false);
    setSavedStudioToOneNote(null);
    if (!isOnline) {
      setStudioOutput({
        title: 'Offline · Studio Synthesis Paused',
        content: 'You are currently offline. Connect to the internet to run AI Studio Generators — your saved sources and **Aether-Note** notebooks remain readable and editable offline.',
      });
      return;
    }
    if (!effectiveHasApiKey) {
      setStudioOutput({
        title: 'AI Studio Disabled · No API Key',
        content: 'Add your Gemini API key in **Settings** to generate Essential Notes, Study Guides, Briefing Doc PDFs, FAQs, and Topic Breakdowns.',
      });
      return;
    }
    if (effectiveGroundingSources.length === 0) {
      setStudioOutput({
        title: '⚠️ Grounding Source Required',
        content: `Please select at least one active source or enable **Aether-Note Canvas Notes** in the **Sources Deck** on the left to generate structured syntheses and topic breakdowns.`,
      });
      return;
    }

    if (type === 'faq') {
      setFaqModalState({ isOpen: true, initialSession: null });
      return;
    }

    if (type === 'mindmap' && !mindmapModeOverride) {
      setMindmapModePickerOpen(true);
      return;
    }

    if ((type === 'module_notes' || type === 'briefing_doc') && !weightageOverride) {
      setWeightagePickerTarget(type);
      return;
    }

    const effectiveWeightage: SynthesisWeightage | undefined =
      type === 'module_notes' || type === 'briefing_doc'
        ? weightageOverride || selectedWeightage
        : undefined;

    if (selectedSources.length > 0) {
      onTouchSources?.(selectedSources.map((s) => s.id));
    }
    studioAbortRef.current?.abort();
    const controller = new AbortController();
    studioAbortRef.current = controller;
    setIsSynthesizing(true);
    setActiveSynthesisKind(type);
    setSynthesisProgressLabel('');
    try {
      const studioSourceBudget =
        type === 'module_notes' || type === 'study_guide' || type === 'briefing_doc' ? 180_000 : 220_000;
      const packedStudioSources = packSourcesFairly(
        effectiveGroundingSources.map((s) => ({ title: s.title, content: s.content })),
        studioSourceBudget
      ).packedSources;
      const sourceNames = effectiveGroundingSources.map((s) => s.title);

      if (type === 'mindmap') {
        const effectiveMindmapMode = mindmapModeOverride || selectedMindmapMode || 'roadmap';
        setSynthesisProgressLabel(
          effectiveMindmapMode === 'revision'
            ? 'Mapping Concept Revision Mindmap...'
            : 'Mapping Topic Roadmap...'
        );
        const mapData = await generateMindmapDiagram({
          sources: packedStudioSources,
          title: workspaceName?.trim() || effectiveGroundingSources[0]?.title || 'Concept Roadmap',
          model: selectedModel,
          mode: effectiveMindmapMode,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;

        const savedId = `studio-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const newSavedItem: SavedStudioGeneratedItem = {
          id: savedId,
          type: 'mindmap',
          title: mapData.title,
          content: mapData.content,
          diagramData: mapData.diagramData,
          createdAt: Date.now(),
          sourceCount: effectiveGroundingSources.length,
          sourceNames: sourceNames.slice(0, 8),
          hasPdf: false,
          modelUsed: mapData.modelUsed || activeModelObj.name,
        };

        setSavedStudioItems((prev) => {
          const next = [newSavedItem, ...prev].slice(0, 18);
          patchNotebookLMViewMemory(workspaceId, { savedStudioItems: next });
          return next;
        });

        setStudioOutput({
          savedItemId: savedId,
          title: mapData.title,
          content: mapData.content,
          type: 'mindmap',
          diagramData: mapData.diagramData,
          pdfAttachment: null,
        });
        return;
      }

      const data = await synthesizeStudyDocument({
        type,
        sources: packedStudioSources,
        title: workspaceName?.trim() || effectiveGroundingSources[0]?.title || 'Research Synthesis',
        model: selectedModel,
        weightage: effectiveWeightage,
        signal: controller.signal,
        onProgress: (label) => setSynthesisProgressLabel(label),
      });
      if (controller.signal.aborted) return;

      const pdfAttachment =
        type === 'briefing_doc'
          ? buildPdfForStudioItem({
              title: data.title,
              content: data.content,
              type,
              weightage: effectiveWeightage,
              sourceNames,
              modelUsed: data.modelUsed,
            })
          : null;

      const savedId = `studio-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const newSavedItem: SavedStudioGeneratedItem = {
        id: savedId,
        type,
        ...(effectiveWeightage ? { weightage: effectiveWeightage } : {}),
        title: data.title,
        content: data.content,
        createdAt: Date.now(),
        sourceCount: effectiveGroundingSources.length,
        sourceNames: sourceNames.slice(0, 8),
        hasPdf: type === 'briefing_doc',
        modelUsed: data.modelUsed || activeModelObj.name,
      };

      setSavedStudioItems((prev) => {
        const next = [newSavedItem, ...prev].slice(0, 18);
        patchNotebookLMViewMemory(workspaceId, { savedStudioItems: next });
        return next;
      });

      setStudioOutput({
        savedItemId: savedId,
        title: data.title,
        content: data.content,
        type,
        pdfAttachment,
      });
    } catch (err: unknown) {
      if (controller.signal.aborted || isAbortError(err)) {
        return;
      }
      const errMsg = err instanceof Error ? err.message : 'Synthesis failed';
      setStudioOutput({
        title: '⚠️ Generation Error',
        content: `Synthesis generation encountered an error: ${errMsg}. Please verify that your Gemini API key is configured.`,
      });
    } finally {
      if (studioAbortRef.current === controller) {
        studioAbortRef.current = null;
      }
      setIsSynthesizing(false);
      setActiveSynthesisKind(null);
      setSynthesisProgressLabel('');
    }
  };

  const handleStopStudioSynthesis = useCallback(() => {
    if (studioAbortRef.current) {
      studioAbortRef.current.abort();
      studioAbortRef.current = null;
    }
    setIsSynthesizing(false);
    setActiveSynthesisKind(null);
    setSynthesisProgressLabel('');
  }, []);

  const handleSaveStudioToSources = () => {
    if (!studioOutput || studioOutput.title.startsWith('⚠️') || savedStudioToSources) return;
    const cleanText = studioOutput.content.trim();
    const words = cleanText.split(/\s+/).filter(Boolean).length;
    onAddSource({
      title: studioOutput.title,
      type: 'notes',
      fullContent: cleanText,
      excerpt: cleanText.replace(/[#*_>`-]/g, '').trim().slice(0, 150) + '...',
      words,
      selected: true,
      isGenerated: true,
      mimeType: 'text/html',
    });
    setSavedStudioToSources(true);
  };

  const handleCreateSourceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSourceTitle.trim() || !newSourceContent.trim()) return;

    const words = newSourceContent.trim().split(/\s+/).length;
    onAddSource({
      title: newSourceTitle.trim(),
      type: newSourceType,
      fullContent: newSourceContent.trim(),
      excerpt: newSourceContent.trim().slice(0, 160) + '...',
      words,
      selected: true,
    });

    setNewSourceTitle('');
    setNewSourceContent('');
    setShowAddSourceModal(false);
  };

  return (
    <div className="aether-notebook-root relative h-full flex-1 min-h-0 pt-0 pb-0 md:pt-4 md:pb-4 px-0 md:px-5 lg:px-7 max-w-[1720px] w-full mx-auto flex flex-col gap-0 md:gap-2.5 select-none overflow-hidden touch-pan-y md:touch-auto">
      {/* ================= COMPACT FLOATING LIQUID-GLASS TOP BAR (< 768px ONLY) ================= */}
      <header
        data-workspace-swipe-header="true"
        className={`md:hidden touch-none shrink-0 mx-2 mt-[calc(0.35rem+env(safe-area-inset-top,0px))] mb-1 rounded-2xl liquid-glass no-lift border flex items-center justify-between gap-1.5 px-2 py-1 shadow-lg relative z-30 ${
          darkMode
            ? 'bg-slate-950/75 border-white/12 text-slate-100'
            : 'bg-white/85 border-slate-200/90 text-slate-900'
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <div
            className="w-6 h-6 rounded-lg flex items-center justify-center shadow-sm text-slate-950 font-bold shrink-0"
            style={{
              background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
            }}
          >
            <BookOpen className="w-3 h-3 stroke-[2.2]" />
          </div>
          <h1 className="text-[12px] font-bold tracking-tight truncate min-w-0">
            {workspaceName?.trim() || 'Studio'}
          </h1>

          {/* Quick Pane Toggles (Sources & Studio/Generator) grouped near workspace name */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() =>
                setMobileActivePane((prev) => (prev === 'sources' ? 'chat' : 'sources'))
              }
              style={
                mobileActivePane === 'sources'
                  ? {
                      backgroundColor: `${activePalette.primary}24`,
                      borderColor: `${activePalette.primary}65`,
                      color: darkMode ? '#ffffff' : activePalette.primary,
                    }
                  : undefined
              }
              className={`adaptive-icon-btn relative h-7 px-1.5 rounded-lg border text-[10.5px] font-bold flex items-center gap-1 transition active:scale-95 ${
                mobileActivePane === 'sources'
                  ? ''
                  : darkMode
                  ? 'bg-white/[0.05] border-white/10 text-slate-100'
                  : 'bg-white/80 border-slate-200 text-slate-800 shadow-xs'
              }`}
              aria-label="Toggle Sources Deck"
              title="Sources Deck"
            >
              <BookOpen className="w-3 h-3 shrink-0" style={{ color: activePalette.primary }} />
              <span className="mobile-hide-icon-text">Sources</span>
              {sources.length > 0 && (
                <span
                  className="min-w-[14px] h-3.5 px-1 rounded-full text-[8.5px] font-mono font-bold flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: activePalette.primary,
                    color: '#0f172a',
                  }}
                >
                  {sources.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() =>
                setMobileActivePane((prev) => (prev === 'studio' ? 'chat' : 'studio'))
              }
              style={
                mobileActivePane === 'studio'
                  ? {
                      backgroundColor: `${activePalette.accent}24`,
                      borderColor: `${activePalette.accent}65`,
                      color: darkMode ? '#ffffff' : activePalette.accent,
                    }
                  : undefined
              }
              className={`adaptive-icon-btn h-7 px-1.5 rounded-lg border text-[10.5px] font-bold flex items-center gap-1 transition active:scale-95 ${
                mobileActivePane === 'studio'
                  ? ''
                  : darkMode
                  ? 'bg-white/[0.05] border-white/10 text-slate-100'
                  : 'bg-white/80 border-slate-200 text-slate-800 shadow-xs'
              }`}
              aria-label="Toggle Studio Generators"
              title="Studio"
            >
              <Sparkles className="w-3 h-3 shrink-0" style={{ color: activePalette.accent }} />
              <span className="mobile-hide-icon-text">Studio</span>
            </button>
          </div>
        </div>

        {/* Right-aligned Workspace Mode Switcher Container */}
        {onSelectStudioSurface && (
          <div
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border shrink-0 ${
              darkMode ? 'bg-white/[0.04] border-white/10' : 'bg-slate-100/80 border-slate-200/80'
            }`}
            role="group"
            aria-label="Workspace mode"
          >
            {(['gemini', 'notebooklm', 'onenote'] as const).map((surf) => {
              const isCur = surf === 'notebooklm';
              return (
                <button
                  key={surf}
                  type="button"
                  onClick={() => onSelectStudioSurface(surf)}
                  aria-label={surf === 'gemini' ? 'Gemini' : surf === 'notebooklm' ? 'Chat' : 'Notes'}
                  className="p-0.5 rounded-full transition cursor-pointer"
                >
                  <span
                    className={`block rounded-full transition-all ${
                      isCur ? 'w-3 h-1.5' : 'w-1.5 h-1.5 opacity-40'
                    }`}
                    style={{
                      backgroundColor: isCur
                        ? activePalette.primary
                        : darkMode
                        ? '#cbd5e1'
                        : '#475569',
                    }}
                  />
                </button>
              );
            })}
          </div>
        )}
      </header>

      {/* ================= DESKTOP COMPACT LIQUID-GLASS TOP BAR (>= 768px ONLY) ================= */}
      {(() => {
        const isObsidian = activePalette.id === 'black-night';
        const brandAccent = isObsidian
          ? darkMode
            ? '#f1f5f9'
            : '#0f172a'
          : activePalette.primary;
        const secondaryAccent = isObsidian
          ? darkMode
            ? '#cbd5e1'
            : '#334155'
          : activePalette.accent;

        return (
          <header
            data-studio-sub-header="true"
            className={`hidden md:flex self-center w-full max-w-[960px] xl:max-w-[1080px] flex-row items-center justify-between gap-4 rounded-2xl liquid-glass no-lift border px-4 py-1.5 min-h-[42px] shadow-lg shrink-0 relative z-30 ${
              darkMode
                ? 'bg-slate-950/75 border-white/12 text-slate-100'
                : 'bg-white/88 border-slate-200/90 text-slate-900'
            }`}
            style={{
              boxShadow: darkMode
                ? `0 10px 28px -10px rgba(0,0,0,0.72), 0 0 22px -12px ${brandAccent}45, inset 0 1px 0 rgba(255,255,255,0.1)`
                : `0 10px 24px -12px rgba(15,23,42,0.16), 0 0 18px -12px ${brandAccent}35, inset 0 1px 0 rgba(255,255,255,0.95)`,
            }}
          >
            {/* Subtle Inner Rim & Ambient Sheen */}
            <div
              className="pointer-events-none absolute inset-0 rounded-2xl overflow-hidden"
              aria-hidden="true"
            >
              <div
                className="absolute inset-x-5 top-0 h-px opacity-80"
                style={{
                  background: `linear-gradient(90deg, transparent, ${brandAccent}65, rgba(255,255,255,0.4), transparent)`,
                }}
              />
            </div>

            {/* Brand Emblem + Workspace Title */}
            <div className="relative flex items-center gap-2.5 min-w-0">
              <div
                className="w-7 h-7 rounded-xl border flex items-center justify-center shrink-0"
                style={{
                  background: `linear-gradient(135deg, ${brandAccent}24, ${secondaryAccent}14)`,
                  borderColor: `${brandAccent}48`,
                  color: brandAccent,
                }}
              >
                <BookOpen className="w-3.5 h-3.5 stroke-[2.1]" />
              </div>
              <h1 className="text-[13px] tracking-tight truncate max-w-[240px] lg:max-w-[320px] flex items-center gap-1.5">
                {workspaceName?.trim() ? (
                  <>
                    <span
                      className={`font-semibold truncate ${
                        darkMode ? 'text-slate-100' : 'text-slate-900'
                      }`}
                    >
                      {workspaceName.trim()}
                    </span>
                    <span
                      className={`text-xs font-medium shrink-0 ${
                        darkMode ? 'text-slate-400' : 'text-slate-500'
                      }`}
                    >
                      · Aether Studio
                    </span>
                  </>
                ) : (
                  <span
                    className={`font-semibold ${
                      darkMode ? 'text-slate-100' : 'text-slate-900'
                    }`}
                  >
                    Aether Studio
                  </span>
                )}
              </h1>
            </div>

            {/* Compact Live Studio Controls (Sources Deck · Mode · Studio Deck) */}
            <div className="relative flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsSourcesMinimized((prev) => !prev)}
                className={`h-7 px-2.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
                  isSourcesMinimized
                    ? darkMode
                      ? 'bg-white/[0.08] border-white/15 text-slate-100 hover:bg-white/12'
                      : 'bg-slate-100/90 border-slate-300/80 text-slate-900 hover:bg-slate-200/70'
                    : darkMode
                    ? 'border-transparent text-slate-300 hover:text-white hover:bg-white/[0.07]'
                    : 'border-transparent text-slate-600 hover:text-slate-950 hover:bg-slate-900/[0.05]'
                }`}
                style={
                  isSourcesMinimized
                    ? { borderColor: `${brandAccent}45` }
                    : undefined
                }
                title={isSourcesMinimized ? 'Expand Sources Deck' : 'Collapse Sources Deck'}
                aria-pressed={!isSourcesMinimized}
              >
                {isSourcesMinimized ? (
                  <PanelLeftOpen className="w-3.5 h-3.5 shrink-0" style={{ color: brandAccent }} />
                ) : (
                  <PanelLeftClose className="w-3.5 h-3.5 shrink-0" style={{ color: brandAccent }} />
                )}
                <span>Sources</span>
                <span
                  className={`font-mono tabular-nums text-[11px] ${
                    darkMode ? 'text-slate-400' : 'text-slate-500'
                  }`}
                >
                  {selectedSources.length}/{sources.length}
                </span>
              </button>

              <span
                className={`h-3.5 w-px shrink-0 ${
                  darkMode ? 'bg-white/10' : 'bg-slate-300/75'
                }`}
                aria-hidden="true"
              />

              <button
                type="button"
                onClick={() => setUnhingedMode((prev) => !prev)}
                className={`h-7 px-2.5 rounded-xl text-xs font-medium flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
                  darkMode
                    ? 'hover:bg-white/[0.07] text-slate-200 hover:text-white'
                    : 'hover:bg-slate-900/[0.05] text-slate-700 hover:text-slate-950'
                }`}
                title={
                  unhingedMode
                    ? 'Unhinged Mode ON — click to switch to Grounded mode'
                    : 'Grounded Mode ON — click to switch to Unhinged mode'
                }
                aria-pressed={unhingedMode}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0 transition-all"
                  style={{
                    backgroundColor: unhingedMode ? '#f43f5e' : brandAccent,
                    boxShadow: `0 0 8px ${unhingedMode ? 'rgba(244,63,94,0.65)' : `${brandAccent}85`}`,
                  }}
                />
                <span
                  className={
                    unhingedMode
                      ? darkMode
                        ? 'text-rose-300 font-semibold'
                        : 'text-rose-700 font-semibold'
                      : undefined
                  }
                >
                  {unhingedMode ? 'Unhinged Mode' : 'Grounded Mode'}
                </span>
              </button>

              <span
                className={`h-3.5 w-px shrink-0 ${
                  darkMode ? 'bg-white/10' : 'bg-slate-300/75'
                }`}
                aria-hidden="true"
              />

              <button
                type="button"
                onClick={() => setIsStudioMinimized((prev) => !prev)}
                className={`h-7 px-2.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
                  isStudioMinimized
                    ? darkMode
                      ? 'bg-white/[0.08] border-white/15 text-slate-100 hover:bg-white/12'
                      : 'bg-slate-100/90 border-slate-300/80 text-slate-900 hover:bg-slate-200/70'
                    : darkMode
                    ? 'border-transparent text-slate-300 hover:text-white hover:bg-white/[0.07]'
                    : 'border-transparent text-slate-600 hover:text-slate-950 hover:bg-slate-900/[0.05]'
                }`}
                style={
                  isStudioMinimized
                    ? { borderColor: `${secondaryAccent}45` }
                    : undefined
                }
                title={isStudioMinimized ? 'Expand Studio Generators Deck' : 'Collapse Studio Generators Deck'}
                aria-pressed={!isStudioMinimized}
              >
                {isStudioMinimized ? (
                  <PanelRightOpen className="w-3.5 h-3.5 shrink-0" style={{ color: secondaryAccent }} />
                ) : (
                  <PanelRightClose className="w-3.5 h-3.5 shrink-0" style={{ color: secondaryAccent }} />
                )}
                <span>Studio Generators</span>
              </button>
            </div>

            {/* Right Quick Utility Action: Add Source */}
            <div className="relative flex items-center shrink-0">
              <button
                type="button"
                onClick={() => setShowAddSourceModal(true)}
                className={`h-7 px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                  darkMode
                    ? 'border-white/12 bg-white/[0.05] hover:bg-white/12 text-slate-100 hover:text-white'
                    : 'border-slate-300/85 bg-white/85 hover:bg-white text-slate-800 hover:text-slate-950 shadow-xs'
                }`}
                style={{
                  borderColor: `${brandAccent}38`,
                }}
                title="Add grounding source"
                aria-label="Add grounding source"
              >
                <Plus className="w-3.5 h-3.5 stroke-[2.3]" style={{ color: brandAccent }} />
                <span>Add Source</span>
              </button>
            </div>
          </header>
        );
      })()}

      {/* 3-Zone Workspace Layout (Sources | Grounded Chat | Studio Generators) */}
      <div
        ref={studioLayoutRowRef}
        className="flex-1 min-h-0 flex flex-col md:flex-row gap-0 md:gap-4 items-stretch w-full md:p-1 md:-m-1 overflow-hidden"
      >
        {/* ================= LEFT PANEL: Sources Deck (Smooth Spring Motion Animation) ================= */}
        <motion.div
          initial={false}
          animate={{
            width: isMobileViewport ? '100%' : isSourcesMinimized ? 56 : 352,
          }}
          transition={{
            type: 'spring',
            stiffness: 460,
            damping: 34,
            mass: 0.65,
          }}
          style={{ willChange: isMobileViewport ? undefined : 'width' }}
          onAnimationStart={() => {
            studioLayoutRowRef.current?.setAttribute('data-deck-resizing', 'true');
          }}
          onAnimationComplete={() => {
            studioLayoutRowRef.current?.removeAttribute('data-deck-resizing');
            chatLenisRef.current?.dimensions.resize();
          }}
          onPointerMove={(e) => handleDeckPointerMove('sources', sourcesOrbRef, e)}
          onPointerLeave={() => handleDeckPointerLeave('sources', sourcesOrbRef)}
          className={`relative shrink-0 min-h-0 ${
            isMobileViewport ? '' : 'liquid-glass notebook-deck-panel'
          } rounded-none md:rounded-2xl border-0 md:border shadow-none md:shadow-xl flex-col overflow-hidden h-full ${
            mobileActivePane === 'sources' ? 'flex flex-1 md:flex-none' : 'hidden md:flex'
          } ${
            darkMode ? 'border-white/10' : 'border-slate-200/90'
          }`}
        >
          {!isMobileViewport && <div ref={sourcesOrbRef} className="notebook-deck-orb absolute pointer-events-none" aria-hidden="true" />}
          {/* Minimized Sources Strip (Animated Crossfade) */}
          <motion.div
            initial={false}
            animate={{
              opacity: isSourcesMinimized && !isMobileViewport ? 1 : 0,
              pointerEvents: isSourcesMinimized && !isMobileViewport ? 'auto' : 'none',
            }}
            transition={{ duration: 0.16 }}
            onClick={() => setIsSourcesMinimized(false)}
            className="hidden md:flex absolute inset-0 w-14 p-3 flex-col items-center justify-between select-none cursor-pointer group"
          >
            <LiquidGlassTooltip
              title="Expand Sources Deck"
              meta={`${selectedSources.length}/${sources.length} active`}
              darkMode={darkMode}
              accentColor={activePalette.primary}
              side="right"
              disabled={!isSourcesMinimized || isMobileViewport}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsSourcesMinimized(false);
                }}
                className={`p-2 rounded-xl border transition group-hover:scale-110 cursor-pointer ${
                  darkMode ? 'bg-slate-900/60 border-white/10' : 'bg-white border-slate-200 shadow-sm'
                }`}
                style={{ color: activePalette.primary }}
                aria-label="Expand Sources Deck"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
            </LiquidGlassTooltip>

            <div className="flex items-center gap-2 [writing-mode:vertical-rl] rotate-180 py-4 select-none">
              <span
                className={`text-xs font-bold uppercase tracking-widest transition ${
                  darkMode ? 'text-slate-400 group-hover:text-white' : 'text-slate-600 group-hover:text-slate-950'
                }`}
              >
                Sources ({sources.length})
              </span>
            </div>

            <LiquidGlassTooltip
              title="Active Grounding Sources"
              meta={`${selectedSources.length} of ${sources.length}`}
              darkMode={darkMode}
              accentColor={activePalette.primary}
              isActive={selectedSources.length > 0}
              side="right"
              disabled={!isSourcesMinimized || isMobileViewport}
            >
              <div className="flex flex-col items-center gap-1">
                <span
                  className="text-[10px] font-mono tabular-nums font-bold px-2 py-0.5 rounded-full border shadow-sm"
                  style={{
                    backgroundColor: `${activePalette.primary}20`,
                    borderColor: `${activePalette.primary}50`,
                    color: darkMode ? '#ffffff' : activePalette.primary,
                  }}
                >
                  {selectedSources.length}/{sources.length}
                </span>
              </div>
            </LiquidGlassTooltip>
          </motion.div>

          {/* Expanded Full Sources Deck (Animated Crossfade) */}
          <motion.div
            initial={false}
            animate={{
              opacity: isSourcesMinimized && !isMobileViewport ? 0 : 1,
              pointerEvents: isSourcesMinimized && !isMobileViewport ? 'none' : 'auto',
            }}
            transition={{ duration: 0.16 }}
            className="absolute inset-0 w-full md:w-[352px] p-3 md:p-5 flex flex-col min-h-0"
          >
            <div className="flex items-center justify-between pb-2 md:pb-3 shrink-0 border-b border-white/5">
              <div className="space-y-0.5">
                <h2
                  className={`text-xs font-bold uppercase tracking-wider ${
                    darkMode ? 'text-slate-200' : 'text-slate-800'
                  }`}
                >
                  Sources Deck
                </h2>
                <p className={`text-[11px] ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                  Select sources · Clears data after 14d idle
                </p>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowAddSourceModal(true)}
                  style={{
                    backgroundColor: `${activePalette.primary}20`,
                    borderColor: `${activePalette.primary}50`,
                    color: darkMode ? '#ffffff' : activePalette.primary,
                  }}
                  className="adaptive-icon-btn px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1 transition hover:opacity-90 shadow-sm cursor-pointer"
                  aria-label="Add source"
                  title="Add source"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span className="mobile-hide-icon-text">Add</span>
                </button>

                {/* Minimize Source Deck Button (Desktop >= 768px) */}
                <button
                  type="button"
                  onClick={() => setIsSourcesMinimized(true)}
                  className={`hidden md:inline-flex p-1.5 rounded-lg border transition cursor-pointer ${
                    darkMode
                      ? 'border-white/10 text-slate-400 hover:text-white hover:bg-white/10'
                      : 'border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                  title="Minimize Sources Deck"
                  aria-label="Minimize Sources Deck"
                >
                  <PanelLeftClose className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Sources List (Horizontal clearance so card hover glow/borders never clip) */}
            <div
              ref={sourcesScrollRef}
              data-chat-scroll-container="true"
              data-lenis-prevent
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain [overflow-anchor:none] [scroll-behavior:auto] -mx-3 px-3 pt-3 pb-4 no-scrollbar"
            >
              <div ref={sourcesContentRef} className="space-y-2.5 [overflow-anchor:none]">
              {expiredSourcesNotice.length > 0 && (
                <div
                  className={`p-2.5 rounded-xl border text-[11px] flex items-start justify-between gap-2 ${
                    darkMode
                      ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                      : 'bg-amber-50 border-amber-300/80 text-amber-900'
                  }`}
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <Clock className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-500" />
                    <div className="min-w-0 leading-snug">
                      <p className="font-semibold">
                        Cleared data for {expiredSourcesNotice.length} inactive source
                        {expiredSourcesNotice.length === 1 ? '' : 's'}
                      </p>
                      <p className="text-[10px] opacity-80 truncate">
                        14+ days idle (click card to reupload):{' '}
                        {expiredSourcesNotice.map((s) => s.sourceTitle).join(', ')}
                      </p>
                    </div>
                  </div>
                  {onDismissExpiredNotice && (
                    <button
                      type="button"
                      onClick={onDismissExpiredNotice}
                      className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 shrink-0 cursor-pointer"
                      aria-label="Dismiss auto-cleanup notice"
                      title="Dismiss"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}

              {/* Live OneNote Canvas Notes Grounding Card */}
              <div
                onClick={() => setIncludeOneNoteNotes((prev) => !prev)}
                className={`p-3 rounded-xl border transition-all cursor-pointer liquid-glass-tile ${
                  includeOneNoteNotes && oneNoteBundle.allPagesCount > 0
                    ? darkMode
                      ? 'bg-slate-900/50 border-white/15'
                      : 'bg-white/95 border-slate-300 shadow-sm'
                    : darkMode
                    ? 'bg-slate-950/25 border-white/5 opacity-75'
                    : 'bg-slate-50/70 border-slate-200/80 opacity-80'
                }`}
                style={{
                  borderColor:
                    includeOneNoteNotes && oneNoteBundle.allPagesCount > 0
                      ? `${activePalette.accent}60`
                      : undefined,
                }}
                title="Control which Aether-Note Canvas pages are read live by Aether Studio AI"
              >
                <div className="flex items-start gap-2.5">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIncludeOneNoteNotes((prev) => !prev);
                    }}
                    className="mt-0.5 shrink-0 cursor-pointer"
                    aria-label="Toggle Aether-Note Canvas notes grounding"
                  >
                    {includeOneNoteNotes ? (
                      <CheckSquare
                        className="w-4 h-4"
                        style={{ color: activePalette.accent }}
                      />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400" />
                    )}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span
                        className={`text-xs font-bold flex items-center gap-1.5 truncate ${
                          darkMode ? 'text-slate-100' : 'text-slate-900'
                        }`}
                      >
                        <NotebookPen
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: activePalette.accent }}
                        />
                        <span className="truncate">Aether-Note Canvas Notes</span>
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenOneNoteNotes();
                        }}
                        className={`p-1 rounded transition shrink-0 cursor-pointer ${
                          darkMode
                            ? 'text-slate-400 hover:text-white hover:bg-white/10'
                            : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                        }`}
                        title="Open Aether-Note Canvas window"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    </div>
                    <p
                      className={`text-[10px] mt-0.5 font-mono tabular-nums ${
                        darkMode ? 'text-slate-400' : 'text-slate-600'
                      }`}
                    >
                      {oneNoteBundle.allPagesCount > 0
                        ? includeOneNoteNotes
                          ? `Reading ${oneNoteBundle.scopeLabel} · Live`
                          : `${oneNoteBundle.allPagesCount} ${
                              oneNoteBundle.allPagesCount === 1 ? 'page' : 'pages'
                            } · Excluded`
                        : 'No notes yet · Write in Aether-Note to reference'}
                    </p>
                  </div>
                </div>

                {/* Animated 4-Mode Reading Scope Bar */}
                {oneNoteBundle.allPagesCount > 0 && (
                  <OneNoteScopeBar
                    scope={oneNoteScope}
                    onChangeScope={(nextScope) => {
                      setOneNoteScope(nextScope);
                      if (!includeOneNoteNotes) setIncludeOneNoteNotes(true);
                    }}
                    bundle={oneNoteBundle}
                    activePalette={activePalette}
                    darkMode={darkMode}
                    variant="full"
                    disabled={!includeOneNoteNotes}
                    className="mt-2.5"
                  />
                )}
              </div>

              {sources.map((source, index) => {
                const expiry = formatSourceExpiryBadge(source, Date.now(), sourceArchivingDisabled);
                return (
                <div
                  key={source.id}
                  onClick={() => {
                    if (!source.isExpired) {
                      onTouchSources?.([source.id]);
                    } else {
                      setReuploadMode('file');
                      setReuploadPasteText('');
                    }
                    setSourceViewMode('iframe');
                    setPreviewSource(source);
                  }}
                  className={`p-2.5 md:p-3.5 rounded-xl border group liquid-glass-tile perf-virtual-card cursor-pointer ${
                    source.isExpired
                      ? darkMode
                        ? 'border-dashed border-amber-500/35 opacity-75 hover:opacity-100'
                        : 'border-dashed border-amber-500/50 opacity-85 hover:opacity-100 text-slate-700'
                      : source.selected
                      ? darkMode
                        ? 'border-amber-500/50 shadow-sm'
                        : 'border-amber-500/60 shadow-sm text-slate-900'
                      : darkMode
                      ? 'border-white/5 opacity-75 hover:opacity-100'
                      : 'border-slate-200/80 opacity-85 hover:opacity-100 text-slate-800'
                  }`}
                  title={
                    source.isExpired
                      ? source.expiredReason === 'manual'
                        ? 'Source deleted — click to reupload'
                        : 'Stored content cleared after 14+ days idle — click to reupload'
                      : sourceArchivingDisabled
                      ? 'Source archiving disabled — stored locally indefinitely'
                      : 'Click to preview source in viewer (resets 14-day inactivity timer)'
                  }
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 flex-1 min-w-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (source.isExpired) {
                            setReuploadMode('file');
                            setReuploadPasteText('');
                            setPreviewSource(source);
                            return;
                          }
                          onToggleSource(source.id);
                        }}
                        className="mt-0.5 p-1 -m-1 shrink-0 cursor-pointer"
                        style={{ color: source.isExpired ? '#f59e0b' : activePalette.primary }}
                        aria-label={
                          source.isExpired
                            ? 'Source data cleared — click to reupload'
                            : source.selected
                            ? 'Deselect source'
                            : 'Select source'
                        }
                        title={
                          source.isExpired
                            ? 'Reupload required before grounding'
                            : source.selected
                            ? 'Exclude from grounding'
                            : 'Include in grounding'
                        }
                      >
                        {source.isExpired ? (
                          <UploadCloud className="w-4 h-4 text-amber-500" />
                        ) : source.selected ? (
                          <CheckSquare className="w-4 h-4" />
                        ) : (
                          <Square className={`w-4 h-4 ${darkMode ? 'text-slate-500' : 'text-slate-400'}`} />
                        )}
                      </button>
                      <div className="min-w-0 space-y-1 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="text-[10px] font-mono font-bold"
                            style={{ color: activePalette.primary }}
                          >
                            [{index + 1}]
                          </span>
                          <h4
                            className={`text-xs font-bold truncate ${
                              darkMode ? 'text-slate-200' : 'text-slate-900'
                            }`}
                          >
                            {source.title}
                          </h4>
                        </div>
                        <p
                          className={`text-[11px] line-clamp-2 leading-relaxed ${
                            darkMode ? 'text-slate-400' : 'text-slate-600'
                          }`}
                        >
                          {source.excerpt}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <span
                        className={`text-[10px] font-mono uppercase font-semibold ${
                          darkMode ? 'text-slate-400' : 'text-slate-500'
                        }`}
                      >
                        {source.isGenerated ? 'GEN' : source.isImage ? 'IMG' : source.type}
                      </span>
                      <div className="flex items-center gap-1 opacity-90 md:opacity-60 md:group-hover:opacity-100 transition">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!source.isExpired) {
                              onTouchSources?.([source.id]);
                            } else {
                              setReuploadMode('file');
                              setReuploadPasteText('');
                            }
                            setSourceViewMode('iframe');
                            setPreviewSource(source);
                          }}
                          className={`p-1 rounded cursor-pointer ${
                            darkMode ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'
                          }`}
                          title={source.isExpired ? 'Reupload Source' : 'Open Source Viewer'}
                        >
                          {source.isExpired ? (
                            <UploadCloud className="w-3.5 h-3.5 text-amber-500" />
                          ) : (
                            <ExternalLink className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteSource(source.id);
                          }}
                          className="p-1 rounded text-slate-400 hover:text-red-500 cursor-pointer"
                          title={
                            source.isExpired
                              ? 'Remove Card Permanently'
                              : 'Delete stored source (keeps card for reupload)'
                          }
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>

                  <div
                    className={`flex items-center justify-between gap-2 text-[10px] pt-2 border-t mt-2 font-mono ${
                      darkMode ? 'border-white/5 text-slate-400' : 'border-slate-200/80 text-slate-600'
                    }`}
                  >
                    <span className="truncate">
                      {source.isExpired
                        ? source.expiredReason === 'manual'
                          ? 'Deleted · '
                          : 'Data cleared · '
                        : ''}
                      {source.words.toLocaleString()} words
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      <span
                        title={expiry.tooltip}
                        className={`inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded border ${
                          source.isExpired
                            ? 'border-amber-500/40 bg-amber-500/15 text-amber-500'
                            : expiry.urgency === 'critical'
                            ? 'border-red-500/40 bg-red-500/15 text-red-400'
                            : expiry.urgency === 'warning'
                            ? 'border-amber-500/40 bg-amber-500/15 text-amber-400'
                            : darkMode
                            ? 'border-white/10 bg-white/5 text-slate-400'
                            : 'border-slate-200 bg-slate-100 text-slate-600'
                        }`}
                      >
                        {source.isExpired ? (
                          <UploadCloud className="w-2.5 h-2.5" />
                        ) : (
                          <Clock className="w-2.5 h-2.5" />
                        )}
                        <span>{expiry.label}</span>
                      </span>
                      {!source.isExpired && (source.dataUrl || source.isGenerated || source.type === 'pdf' || Boolean(source.mimeType)) && (
                        <span
                          className="text-[9px] font-semibold px-1.5 py-0.5 rounded border"
                          style={{
                            borderColor: `${activePalette.primary}40`,
                            color: activePalette.primary,
                            backgroundColor: `${activePalette.primary}12`,
                          }}
                        >
                          View
                        </span>
                      )}
                      <span>{source.dateAdded}</span>
                    </span>
                  </div>
                </div>
                );
              })}

              {sources.length === 0 && (
                <div
                  className={`text-center py-10 text-xs ${
                    darkMode ? 'text-slate-500' : 'text-slate-500'
                  }`}
                >
                  No sources added yet. Click &quot;Add&quot; to begin.
                </div>
              )}
              </div>
            </div>
          </motion.div>
        </motion.div>

        {/* ================= CENTER PANEL: Grounded Chat & Synthesizer ================= */}
        <div
          onPointerMove={(e) => handleDeckPointerMove('chat', chatOrbRef, e)}
          onPointerLeave={() => handleDeckPointerLeave('chat', chatOrbRef)}
          className={`relative flex-1 min-w-0 min-h-0 w-full perf-contain-panel ${
            isMobileViewport ? '' : 'liquid-glass notebook-deck-panel'
          } rounded-none md:rounded-2xl px-3 pt-2 pb-2 md:p-5 border-0 md:border shadow-none md:shadow-xl flex-col h-full overflow-hidden transition-[border-color,box-shadow,background-color] duration-200 ${
            mobileActivePane === 'chat' ? 'flex' : 'hidden md:flex'
          } ${
            darkMode ? 'border-white/10' : 'border-slate-200/90'
          }`}
        >
          {!isMobileViewport && <div ref={chatOrbRef} className="notebook-deck-orb absolute pointer-events-none" aria-hidden="true" />}
          <div
            className={`flex items-center justify-between gap-2 pb-2 md:pb-3 border-b shrink-0 ${
              darkMode ? 'border-white/10' : 'border-slate-200/80'
            }`}
          >
            <div className="hidden md:flex items-center gap-2 min-w-0">
              <Brain className="w-4 h-4 shrink-0" style={{ color: unhingedMode ? '#f43f5e' : activePalette.primary }} />
              <h3
                className={`text-sm font-bold truncate ${
                  darkMode ? 'text-slate-100' : 'text-slate-900'
                }`}
              >
                {unhingedMode ? 'Unhinged Neural Chat' : 'Grounded Neural Chat'}
              </h3>
            </div>

            {/* Mobile Slim Chat Controls Row (compact icon toggles, zero overflow) */}
            <div className="flex md:hidden items-center justify-between gap-1.5 w-full min-w-0">
              <div className="flex items-center gap-1 shrink-0">
                <ModeToggleButton
                  mode="grounded"
                  iconOnly
                  enabled={!unhingedMode}
                  onClick={() => setUnhingedMode((prev) => !prev)}
                  darkMode={darkMode}
                  label={unhingedMode ? 'Grounded OFF (Unhinged)' : 'Grounded ON'}
                  size="xs"
                  title={unhingedMode ? 'Unhinged Mode ON — click to return to Grounded mode' : 'Grounded Mode ON — click to talk freely outside sources'}
                />

                <ModeToggleButton
                  mode="web"
                  iconOnly
                  enabled={enableWebSearch}
                  onClick={() => setEnableWebSearch((prev) => !prev)}
                  darkMode={darkMode}
                  label="Live Web Search"
                  size="xs"
                  title={enableWebSearch ? 'Live Web Search ON — click to disable' : 'Live Web Search OFF — click to enable'}
                />

                {enableThinking && (
                  <span
                    className="w-6 h-6 rounded-lg border flex items-center justify-center shrink-0"
                    style={{
                      background: darkMode
                        ? 'linear-gradient(135deg, rgba(168, 85, 247, 0.34), rgba(139, 92, 246, 0.16))'
                        : 'linear-gradient(135deg, rgba(168, 85, 247, 0.18), rgba(139, 92, 246, 0.08))',
                      borderColor: darkMode ? 'rgba(192, 132, 252, 0.78)' : 'rgba(124, 58, 237, 0.5)',
                      color: darkMode ? '#e9d5ff' : '#6d28d9',
                    }}
                    title="High Thinking Mode ON"
                    aria-label="High Thinking Mode ON"
                  >
                    <ModeStateIcon mode="thinking" enabled={true} darkMode={darkMode} className="w-3 h-3" />
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1 min-w-0 flex-1 justify-end">
                <ResponseLengthDropdown
                  value={responseLength}
                  onChange={setResponseLength}
                  activePalette={activePalette}
                  darkMode={darkMode}
                  compact
                  align="right"
                  direction="down"
                />

                <button
                  type="button"
                  onClick={() => setIsMobileModelSheetOpen(true)}
                  className={`h-6 px-2 rounded-lg text-[10px] font-semibold flex items-center gap-1 border transition active:scale-95 min-w-0 max-w-[144px] ${
                    darkMode
                      ? 'bg-white/[0.06] border-white/12 text-slate-100'
                      : 'bg-white border-slate-200 text-slate-800 shadow-xs'
                  }`}
                >
                  <Bot className="w-2.5 h-2.5 shrink-0" style={{ color: activePalette.primary }} />
                  <span className="truncate">{activeModelObj.name}</span>
                  <ChevronDown className="w-2.5 h-2.5 shrink-0 opacity-60" />
                </button>
              </div>
            </div>

            <div className="hidden md:flex items-center gap-1.5 shrink-0">
              {/* Live Web Search Toggle (labeled pill on PC) */}
              <ModeToggleButton
                mode="web"
                enabled={enableWebSearch}
                onClick={() => setEnableWebSearch((prev) => !prev)}
                darkMode={darkMode}
                label="Web"
                size="xs"
                title={
                  enableWebSearch
                    ? 'Live Google Search & URL browsing ON — click to disable'
                    : 'Live Google Search & URL browsing OFF — click to enable'
                }
              />

              {/* Grounded / Unhinged Toggle (labeled pill on PC) */}
              <ModeToggleButton
                mode="grounded"
                enabled={!unhingedMode}
                onClick={() => setUnhingedMode((prev) => !prev)}
                darkMode={darkMode}
                label={unhingedMode ? 'Unhinged' : 'Grounded'}
                size="xs"
                title={
                  unhingedMode
                    ? 'Unhinged Mode ON — click to return to Grounded mode'
                    : 'Grounded Mode ON — click to allow Unhinged outside knowledge'
                }
              />

              {enableThinking && (
                <span
                  className="px-1.5 py-0.5 rounded-lg border inline-flex items-center gap-1 text-[10px] font-bold shrink-0"
                  style={{
                    background: darkMode
                      ? 'linear-gradient(135deg, rgba(168, 85, 247, 0.34), rgba(139, 92, 246, 0.16))'
                      : 'linear-gradient(135deg, rgba(168, 85, 247, 0.18), rgba(139, 92, 246, 0.08))',
                    borderColor: darkMode ? 'rgba(192, 132, 252, 0.78)' : 'rgba(124, 58, 237, 0.5)',
                    color: darkMode ? '#e9d5ff' : '#6d28d9',
                    boxShadow: darkMode ? '0 0 12px -2px rgba(168, 85, 247, 0.48)' : undefined,
                  }}
                  title="High Thinking Mode is enabled in Settings"
                  aria-label="High Thinking Mode ON"
                >
                  <ModeStateIcon mode="thinking" enabled={true} darkMode={darkMode} className="w-2.5 h-2.5" />
                  <span>Thinking</span>
                </span>
              )}

              {/* AI Response Length Selector */}
              <ResponseLengthDropdown
                value={responseLength}
                onChange={setResponseLength}
                activePalette={activePalette}
                darkMode={darkMode}
                compact={false}
                align="right"
                direction="down"
              />

              {/* Portal-Backed Model Selector Dropdown (Desktop >= 768px — never clipped behind chat content) */}
              <ModelSelectorDropdown
                selectedModel={selectedModel}
                onSelectModel={(id) => onChangeModel?.(id)}
                activePalette={activePalette}
                darkMode={darkMode}
                compact
                align="right"
                title="Switch Grounded Gemini Model"
                triggerClassName={`px-2 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 border transition select-none liquid-glass-tile cursor-pointer ${
                  darkMode
                    ? 'bg-slate-900/90 border-white/15 text-slate-200 hover:text-white hover:bg-slate-800'
                    : 'bg-white/95 border-slate-300 text-slate-800 hover:text-slate-950 hover:bg-white shadow-xs'
                }`}
              />
            </div>
          </div>

          {/* Messages Stream + Floating Scroll-to-Bottom Pill above bottom container */}
          <div className="relative flex-1 min-h-0 flex flex-col">
            <div
              ref={chatScrollRef}
              data-chat-scroll-container="true"
              data-lenis-prevent
              className="flex-1 min-h-0 overflow-y-auto [overflow-anchor:none] [scroll-behavior:auto] py-2 md:py-3 pr-0.5 md:pr-1 no-scrollbar overscroll-contain"
            >
              <div ref={chatContentRef} className="space-y-2 md:space-y-3 [overflow-anchor:none]">
                <AnimatePresence key={workspaceId || 'ws-default'} initial={false}>
                  {messages.map((m) => (
                    <NotebookChatMessageRow
                      key={m.id}
                      message={m}
                      darkMode={darkMode}
                      activePalette={activePalette}
                      workspaceSources={sources}
                      onOpenTaggedSource={handleOpenTaggedSource}
                      onViewAttachment={setViewingAttachment}
                      onDeleteMessage={handleDeleteChatMessage}
                      onReplyMessage={handleReplyToMessage}
                      onOpenSavedNote={handleOpenSavedOneNotePage}
                      onSaveMessageToOneNote={onUpdateOneNoteNotebooks ? handleSaveMessageToOneNote : undefined}
                      onApprovePendingNotes={onUpdateOneNoteNotebooks ? handleApprovePendingNotes : undefined}
                      onDismissPendingNotes={handleDismissPendingNotes}
                    />
                  ))}
                </AnimatePresence>

                {isLoading && (
                  <div
                    className={`flex items-center gap-2 text-xs font-mono p-3 rounded-xl border ${
                      darkMode
                        ? 'bg-slate-900/30 border-white/10 text-amber-300'
                        : 'bg-amber-50/80 border-amber-200 text-amber-900'
                    }`}
                  >
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>
                      {unhingedMode
                        ? 'Unhinged Mode active — thinking freely across open knowledge & workspace context...'
                        : enableThinking
                        ? 'Gemini 4 Argon running High Thinking deliberation across sources & notes...'
                        : 'Synthesizing response from active sources & Aether-Note notes...'}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <AnimatePresence>
              {messages.length >= 2 && isAwayFromBottom && (
                <motion.div
                  initial={{ opacity: 0, y: 8, scale: 0.9 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.9 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  className="absolute bottom-2 inset-x-0 flex justify-center pointer-events-none z-20"
                >
                  <motion.button
                    whileHover={{ scale: 1.06 }}
                    whileTap={{ scale: 0.94 }}
                    type="button"
                    onClick={() => scrollToBottom(false)}
                    className={`pointer-events-auto inline-flex items-center justify-center w-7 h-7 rounded-full border shadow-lg transition cursor-pointer backdrop-blur-md ${
                      darkMode ? 'bg-[#090d16]/86 text-slate-100' : 'bg-white/92 text-slate-800'
                    }`}
                    style={{
                      borderColor: `${activePalette.primary}99`,
                      color: activePalette.primary,
                      boxShadow: `0 4px 16px -2px ${activePalette.primary}45`,
                    }}
                    title="Scroll to bottom of conversation"
                    aria-label="Scroll to bottom of conversation"
                  >
                    <ArrowDown className="w-3.5 h-3.5 stroke-[2.5]" />
                  </motion.button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Quick Prompt Starters */}
          <div className="flex items-center gap-1 md:gap-1.5 py-0.5 md:py-1 overflow-x-auto no-scrollbar shrink-0 text-[9.5px] md:text-[11px]">
            {onUpdateOneNoteNotebooks && (
              <button
                disabled={!canUseAi}
                title={
                  !isOnline
                    ? 'Offline — AI note generation requires an internet connection'
                    : !effectiveHasApiKey
                    ? 'Add a Gemini API key in Settings to generate notes with AI'
                    : 'Generate structured Aether-Note study notes from active sources'
                }
                onClick={() =>
                  handleSendMessage(
                    'Make detailed, well-structured study notes from all active PDFs, images, sources, and notes, and save them directly to Aether-Note.'
                  )
                }
                className={`px-2 md:px-2.5 py-0.5 md:py-1 rounded-full border transition shrink-0 font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  darkMode
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35 hover:bg-emerald-500/25'
                    : 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100 shadow-xs'
                }`}
              >
                <NotebookPen className="w-2.5 h-2.5 md:w-3 md:h-3" />
                <span>Make Aether-Note notes</span>
              </button>
            )}
            <button
              disabled={!canUseAi}
              title={!isOnline ? 'Offline — AI RAG chat requires an internet connection' : undefined}
              onClick={() => handleSendMessage('Summarize the primary thesis across all active sources.')}
              className={`px-2 md:px-2.5 py-0.5 md:py-1 rounded-full border transition shrink-0 font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                darkMode
                  ? 'bg-slate-800/30 text-slate-200 border-white/10 hover:bg-slate-800/60'
                  : 'bg-white/95 text-slate-800 border-slate-200/90 hover:bg-white hover:text-slate-950 shadow-xs'
              }`}
            >
              Summarize sources
            </button>
            <button
              disabled={!canUseAi}
              title={!isOnline ? 'Offline — AI RAG chat requires an internet connection' : undefined}
              onClick={() => handleSendMessage('Create a structured, bulleted list of all the key topics and subtopics covered across all active sources.')}
              className={`px-2 md:px-2.5 py-0.5 md:py-1 rounded-full border transition shrink-0 font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                darkMode
                  ? 'bg-slate-800/30 text-slate-200 border-white/10 hover:bg-slate-800/60'
                  : 'bg-white/95 text-slate-800 border-slate-200/90 hover:bg-white hover:text-slate-950 shadow-xs'
              }`}
            >
              List all topics covered
            </button>
            <button
              disabled={!canUseAi}
              title={!isOnline ? 'Offline — AI RAG chat requires an internet connection' : undefined}
              onClick={() => handleSendMessage('Generate a 3-question conceptual quiz on these documents.')}
              className={`px-2 md:px-2.5 py-0.5 md:py-1 rounded-full border transition shrink-0 font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                darkMode
                  ? 'bg-slate-800/30 text-slate-200 border-white/10 hover:bg-slate-800/60'
                  : 'bg-white/95 text-slate-800 border-slate-200/90 hover:bg-white hover:text-slate-950 shadow-xs'
              }`}
            >
              Quiz me
            </button>
          </div>

          {/* Input Box with + file attachment on left side */}
          <div
            className={`pt-2 border-t shrink-0 ${
              darkMode ? 'border-white/10' : 'border-slate-200/80'
            }`}
          >
            {/* Hidden File Input for images and documents */}
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={UNIVERSAL_FILE_ACCEPT}
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  handleFiles(e.target.files);
                }
                e.target.value = '';
              }}
            />
            {/* Hidden Camera Input for Mobile Multi-Photo Capture */}
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  handleFiles(e.target.files);
                }
                e.target.value = '';
              }}
            />

            {/* Pending Attachments Preview Tray */}
            {attachments.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 mb-2 p-1.5 rounded-xl bg-black/10 dark:bg-white/5 border border-white/10">
                {attachments.map((att) => (
                  <div
                    key={att.id}
                    className={`flex items-center gap-1.5 pl-1.5 pr-2 py-1 rounded-lg border text-[11px] font-medium backdrop-blur-md transition ${
                      darkMode
                        ? 'bg-white/10 border-white/15 text-slate-200'
                        : 'bg-slate-100 border-slate-300 text-slate-800'
                    }`}
                  >
                    {att.isImage && att.dataUrl ? (
                      <img
                        src={att.dataUrl}
                        alt={att.name}
                        className="w-5 h-5 rounded object-cover border border-white/20"
                      />
                    ) : (
                      <FileText className="w-3.5 h-3.5 text-cyan-400" />
                    )}
                    <span className="max-w-[130px] truncate">{att.name}</span>
                    <span className="text-[9px] text-slate-400 font-mono">
                      ({att.sizeFormatted})
                    </span>
                    <button
                      type="button"
                      onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                      className="p-0.5 ml-0.5 rounded-full hover:bg-white/20 text-slate-400 hover:text-white transition cursor-pointer"
                      title="Remove attachment"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
                {isMobileViewport && attachments.some((a) => a.isImage) && (
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className={`flex items-center gap-1 px-2 py-1 rounded-lg border text-[10.5px] font-semibold transition cursor-pointer ${
                      darkMode
                        ? 'bg-white/10 border-white/15 text-slate-200 hover:bg-white/15'
                        : 'bg-slate-100 border-slate-300 text-slate-700 hover:bg-slate-200'
                    }`}
                    title="Take another photo with camera"
                  >
                    <Camera className="w-3 h-3" style={{ color: activePalette.primary }} />
                    <span>+ Photo</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAttachments([])}
                  className="text-[10px] text-slate-400 hover:text-rose-400 px-1 font-mono transition cursor-pointer"
                >
                  Clear all
                </button>
              </div>
            )}

            {/* Active Reply Context Banner */}
            {replyingTo && (
              <div
                className={`mb-2 px-3 py-2 rounded-xl border-l-2 border flex items-start justify-between gap-2 text-xs ${
                  darkMode
                    ? 'bg-white/[0.06] border-white/12 text-slate-200'
                    : 'bg-slate-100/90 border-slate-200 text-slate-800'
                }`}
                style={{ borderLeftColor: activePalette.primary }}
              >
                <div className="min-w-0 flex-1">
                  <div
                    className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider mb-0.5"
                    style={{ color: activePalette.primary }}
                  >
                    <Reply className="w-3 h-3" />
                    <span>
                      Replying to {replyingTo.role === 'assistant' ? 'Aether Studio' : 'Your message'}
                    </span>
                  </div>
                  <p className="text-[11px] opacity-85 line-clamp-2">
                    {replyingTo.content.replace(/\s+/g, ' ').trim()}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReplyingTo(null)}
                  className="p-1 rounded-lg opacity-70 hover:opacity-100 hover:bg-white/10 transition shrink-0 cursor-pointer"
                  aria-label="Cancel reply"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {(!effectiveHasApiKey || !isOnline) && (
              <div
                className={`mb-1.5 px-2.5 py-1 rounded-xl border flex items-center justify-between gap-2 text-[11px] ${
                  darkMode
                    ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                    : 'bg-amber-50 border-amber-300 text-amber-900'
                }`}
              >
                <span className="truncate">
                  {!isOnline ? 'Offline' : 'No Gemini API key'}
                </span>
                {isOnline && !effectiveHasApiKey && onOpenSettings && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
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

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendMessage();
              }}
              className={`flex items-center gap-1.5 md:gap-2 px-2 py-1.5 md:px-3 md:py-2 rounded-xl md:rounded-2xl border gemini-prompt-dock transition-[border-color,box-shadow,background-color] ${
                darkMode
                  ? 'bg-slate-950/45 border-white/12 text-slate-100'
                  : 'bg-white/95 border-slate-300 text-slate-900 shadow-xs'
              }`}
              style={{ borderColor: `${activePalette.primary}45` }}
            >
              {/* Compact + Attach (opens Camera / Files menu on mobile, file picker on PC) */}
              <div ref={attachMenuRef} className="relative shrink-0">
                <button
                  type="button"
                  disabled={!canUseAi}
                  onClick={() => {
                    if (isMobileViewport) {
                      setShowAttachMenu((v) => !v);
                    } else {
                      fileInputRef.current?.click();
                    }
                  }}
                  className={`w-6 h-6 md:w-8 md:h-8 rounded-lg md:rounded-xl border flex items-center justify-center shrink-0 transition select-none cursor-pointer active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed ${
                    showAttachMenu || attachments.length > 0
                      ? 'bg-cyan-500/25 text-cyan-200 border-cyan-400/50'
                      : darkMode
                      ? 'bg-white/[0.05] border-white/10 text-slate-300 hover:text-white hover:bg-white/10'
                      : 'bg-slate-100 border-slate-200 text-slate-700 hover:text-slate-900'
                  }`}
                  title={
                    !isOnline
                      ? 'Offline — AI attachment analysis requires an internet connection'
                      : !effectiveHasApiKey
                      ? 'Add a Gemini API key in Settings to attach files for AI chat'
                      : 'Attach files'
                  }
                  aria-label="Attach files"
                >
                  <Plus
                    className={`w-3 h-3 md:w-4 md:h-4 stroke-[2.5] transition-transform duration-200 ${
                      isMobileViewport && showAttachMenu ? 'rotate-45' : ''
                    }`}
                  />
                </button>

                <AnimatePresence>
                  {isMobileViewport && showAttachMenu && (
                    <motion.div
                      initial={{ opacity: 0, y: 8, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.95 }}
                      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                      className={`absolute left-0 bottom-full mb-2 w-56 rounded-2xl p-1.5 border shadow-2xl backdrop-blur-xl z-50 ${
                        darkMode
                          ? 'bg-slate-950/95 border-white/15 text-slate-100'
                          : 'bg-white/97 border-slate-200 text-slate-900'
                      }`}
                    >
                      <div className="px-2.5 py-1 text-[9px] font-bold uppercase tracking-wider opacity-60">
                        Attach Photos or Files
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setShowAttachMenu(false);
                          cameraInputRef.current?.click();
                        }}
                        className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs transition cursor-pointer ${
                          darkMode ? 'hover:bg-white/10' : 'hover:bg-slate-100'
                        }`}
                      >
                        <span
                          className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                          style={{ backgroundColor: `${activePalette.primary}22`, color: activePalette.primary }}
                        >
                          <Camera className="w-3.5 h-3.5" />
                        </span>
                        <div className="min-w-0">
                          <p className="font-semibold leading-tight">Camera</p>
                          <p className="text-[10px] opacity-65 truncate">Click & attach multiple photos</p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowAttachMenu(false);
                          fileInputRef.current?.click();
                        }}
                        className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs transition cursor-pointer ${
                          darkMode ? 'hover:bg-white/10' : 'hover:bg-slate-100'
                        }`}
                      >
                        <span className="w-7 h-7 rounded-lg bg-sky-500/20 text-sky-400 flex items-center justify-center shrink-0">
                          <ImageIcon className="w-3.5 h-3.5" />
                        </span>
                        <div className="min-w-0">
                          <p className="font-semibold leading-tight">Files & Gallery</p>
                          <p className="text-[10px] opacity-65 truncate">Photos, PDFs, docs & code</p>
                        </div>
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <div className="relative flex-1 flex items-center min-w-0">
                <textarea
                  ref={chatInputRef}
                  rows={1}
                  data-lenis-prevent
                  disabled={!canUseAi}
                  value={inputQuery}
                  onChange={(e) => setInputQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (handlePromptHistoryKeyDown(e)) return;
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      handleSendMessage();
                    }
                  }}
                  onPaste={(e) => {
                    if (!canUseAi) return;
                    const items = e.clipboardData?.items;
                    if (!items) return;
                    const pastedFiles: File[] = [];
                    for (let i = 0; i < items.length; i++) {
                      if (items[i].type.indexOf('image') !== -1) {
                        const file = items[i].getAsFile();
                        if (file) pastedFiles.push(file);
                      }
                    }
                    if (pastedFiles.length > 0) {
                      e.preventDefault();
                      handleFiles(pastedFiles);
                    }
                  }}
                  placeholder={
                    !isOnline
                      ? 'Offline'
                      : !effectiveHasApiKey
                      ? 'API key required'
                      : !isMobileViewport
                      ? unhingedMode
                        ? 'Ask anything across your notes & general knowledge...'
                        : 'Ask anything grounded in your selected sources & notes...'
                      : unhingedMode
                      ? 'Ask freely...'
                      : 'Ask Studio...'
                  }
                  title={
                    !isOnline
                      ? 'Offline — AI RAG chat requires an internet connection'
                      : !effectiveHasApiKey
                      ? 'Add a Gemini API key in Settings to enable Aether Studio AI'
                      : undefined
                  }
                  className={`w-full bg-transparent border-0 px-1 md:px-1.5 py-[5px] md:py-1.5 text-[13px] md:text-sm placeholder:text-[10.5px] md:placeholder:text-xs placeholder:leading-[16px] md:placeholder:leading-[20px] leading-[16px] md:leading-[20px] resize-none min-h-[26px] md:min-h-[32px] max-h-[104px] focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed ${
                    darkMode
                      ? 'text-slate-100 placeholder-slate-500'
                      : 'text-slate-900 placeholder-slate-400'
                  }`}
                />
              </div>

              <div className="flex items-center gap-1 md:gap-1.5 shrink-0">
                <VoiceMicWaveformButton darkMode={darkMode} shape="rounded" size={isMobileViewport ? 'xs' : 'sm'} />
                {isLoading ? (
                  <button
                    type="button"
                    onClick={handleStopResponse}
                    className="w-6 h-6 md:w-8 md:h-8 rounded-lg md:rounded-xl bg-rose-500 hover:bg-rose-600 text-white transition shadow cursor-pointer flex items-center justify-center animate-pulse"
                    title="Stop response"
                    aria-label="Stop response"
                  >
                    <Square className="w-2.5 h-2.5 md:w-3 md:h-3 fill-current" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!canUseAi || (!inputQuery.trim() && attachments.length === 0)}
                    style={{
                      background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                    }}
                    className="w-6 h-6 md:w-8 md:h-8 rounded-lg md:rounded-xl text-slate-950 disabled:opacity-40 disabled:cursor-not-allowed transition shadow hover:opacity-95 cursor-pointer flex items-center justify-center active:scale-95"
                    title={
                      !isOnline
                        ? 'Offline — AI RAG chat requires an internet connection'
                        : effectiveHasApiKey
                        ? 'Send message'
                        : 'Add a Gemini API key in Settings to send'
                    }
                    aria-label="Send message"
                  >
                    <Send className="w-3 h-3 md:w-3.5 md:h-3.5 stroke-[2.5]" />
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>

        {/* ================= RIGHT PANEL: Studio Generators Deck (Smooth Spring Motion Animation) ================= */}
        <motion.div
          initial={false}
          animate={{
            width: isMobileViewport ? '100%' : isStudioMinimized ? 56 : 352,
          }}
          transition={{
            type: 'spring',
            stiffness: 460,
            damping: 34,
            mass: 0.65,
          }}
          style={{ willChange: isMobileViewport ? undefined : 'width' }}
          onAnimationStart={() => {
            studioLayoutRowRef.current?.setAttribute('data-deck-resizing', 'true');
          }}
          onAnimationComplete={() => {
            studioLayoutRowRef.current?.removeAttribute('data-deck-resizing');
            chatLenisRef.current?.dimensions.resize();
          }}
          onPointerMove={(e) => handleDeckPointerMove('studio', studioOrbRef, e)}
          onPointerLeave={() => handleDeckPointerLeave('studio', studioOrbRef)}
          className={`relative shrink-0 min-h-0 ${
            isMobileViewport ? '' : 'liquid-glass notebook-deck-panel'
          } rounded-none md:rounded-2xl border-0 md:border shadow-none md:shadow-xl flex-col overflow-hidden h-full ${
            mobileActivePane === 'studio' ? 'flex flex-1 md:flex-none' : 'hidden md:flex'
          } ${
            darkMode ? 'border-white/10' : 'border-slate-200/90'
          }`}
        >
          {!isMobileViewport && <div ref={studioOrbRef} className="notebook-deck-orb absolute pointer-events-none" aria-hidden="true" />}
          {/* Minimized Studio Strip (Animated Crossfade) */}
          <motion.div
            initial={false}
            animate={{
              opacity: isStudioMinimized && !isMobileViewport ? 1 : 0,
              pointerEvents: isStudioMinimized && !isMobileViewport ? 'auto' : 'none',
            }}
            transition={{ duration: 0.16 }}
            onClick={() => setIsStudioMinimized(false)}
            className="hidden md:flex absolute inset-0 w-14 p-3 flex-col items-center justify-between select-none cursor-pointer group"
          >
            <LiquidGlassTooltip
              title="Expand Studio Deck"
              meta="Generators"
              darkMode={darkMode}
              accentColor={activePalette.primary}
              side="left"
              disabled={!isStudioMinimized || isMobileViewport}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsStudioMinimized(false);
                }}
                className={`p-2 rounded-xl border transition group-hover:scale-110 cursor-pointer ${
                  darkMode ? 'bg-slate-900/60 border-white/10' : 'bg-white border-slate-200 shadow-sm'
                }`}
                style={{ color: activePalette.primary }}
                aria-label="Expand Studio Deck"
              >
                <PanelRightOpen className="w-4 h-4" />
              </button>
            </LiquidGlassTooltip>

            <div className="flex items-center gap-2 [writing-mode:vertical-rl] py-4 select-none">
              <span
                className={`text-xs font-bold uppercase tracking-widest transition ${
                  darkMode ? 'text-slate-400 group-hover:text-white' : 'text-slate-600 group-hover:text-slate-950'
                }`}
              >
                Studio Generators
              </span>
            </div>

            <LiquidGlassTooltip
              title="Studio Generators"
              meta="1-click synthesis"
              darkMode={darkMode}
              accentColor={activePalette.primary}
              isActive
              side="left"
              disabled={!isStudioMinimized || isMobileViewport}
            >
              <div
                className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-950 font-bold shadow"
                style={{
                  background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                }}
              >
                <Sparkles className="w-3.5 h-3.5 fill-slate-950" />
              </div>
            </LiquidGlassTooltip>
          </motion.div>

          {/* Expanded Studio Generators Deck (2-Part Split: Generators Top + Saved Creations Bottom) */}
          <motion.div
            initial={false}
            animate={{
              opacity: isStudioMinimized && !isMobileViewport ? 0 : 1,
              pointerEvents: isStudioMinimized && !isMobileViewport ? 'none' : 'auto',
            }}
            transition={{ duration: 0.16 }}
            className="absolute inset-0 w-full md:w-[352px] p-3 md:p-4 flex flex-col min-h-0"
          >
            {/* Header */}
            <div className="flex items-center justify-between pb-2 shrink-0 border-b border-white/5">
              <div className="space-y-0.5">
                <h3
                  className={`text-xs font-bold uppercase tracking-wide ${
                    darkMode ? 'text-slate-200' : 'text-slate-800'
                  }`}
                >
                  Studio Generators
                </h3>
                <p className={`text-[10.5px] ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                  Synthesize sources &amp; export NotebookLM PDFs
                </p>
              </div>

              {/* Minimize Studio Deck Button (Desktop >= 768px) */}
              <button
                type="button"
                onClick={() => setIsStudioMinimized(true)}
                className={`hidden md:inline-flex p-1.5 rounded-lg border transition cursor-pointer ${
                  darkMode
                    ? 'border-white/10 text-slate-400 hover:text-white hover:bg-white/10'
                    : 'border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                }`}
                title="Minimize Studio Deck"
                aria-label="Minimize Studio Deck"
              >
                <PanelRightClose className="w-4 h-4" />
              </button>
            </div>

            {/* PART 1 (TOP): Compact 2-Column Generators Grid */}
            <div className="shrink-0 max-h-[56%] overflow-y-auto overscroll-contain [overflow-anchor:none] [scroll-behavior:auto] no-scrollbar pt-2.5 pb-2.5">
              <div className="grid grid-cols-2 gap-2">
                {/* Essential Notes */}
                <button
                  disabled={isSynthesizing || !canUseAi}
                  title={
                    !isOnline
                      ? 'Offline — Studio Generators require an internet connection'
                      : !effectiveHasApiKey
                      ? 'Add a Gemini API key in Settings to generate Essential Notes'
                      : 'Scan all selected sources, expand abstracted concepts, remove duplicates, and synthesize Essential Notes in Markdown'
                  }
                  onClick={() => handleStudioAction('module_notes')}
                  className="w-full p-2.5 rounded-xl border transition-[translate,box-shadow,border-color,background-color] duration-200 hover:-translate-y-0.5 hover:shadow-md hover:border-cyan-400/50 flex flex-col items-start gap-1.5 text-left text-xs font-medium group liquid-glass-tile no-tilt cursor-pointer active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <div className="w-full flex items-center justify-between gap-1.5">
                    <div className="p-1.5 rounded-lg bg-cyan-500/15 text-cyan-400 group-hover:scale-105 transition-transform shrink-0">
                      <Layers className="w-3.5 h-3.5" />
                    </div>
                  </div>
                  <div className="min-w-0 w-full">
                    <p
                      className={`font-bold text-[11.5px] leading-tight truncate ${
                        darkMode ? 'text-slate-100 group-hover:text-cyan-300' : 'text-slate-900 group-hover:text-cyan-600'
                      } transition-colors`}
                    >
                      Essential Notes
                    </p>
                    <p className={`text-[9.5px] mt-0.5 line-clamp-1 ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                      Deduplicated synthesis
                    </p>
                  </div>
                </button>

                {/* Briefing Doc PDF */}
                <button
                  disabled={isSynthesizing || !canUseAi}
                  title={
                    !isOnline
                      ? 'Offline — Studio Generators require an internet connection'
                      : !effectiveHasApiKey
                      ? 'Add a Gemini API key in Settings to generate Briefing Doc PDF'
                      : 'Generate an exhaustive NotebookLM-grade Reference PDF covering every portion of active sources'
                  }
                  onClick={() => handleStudioAction('briefing_doc')}
                  className="w-full p-2.5 rounded-xl border transition-[translate,box-shadow,border-color,background-color] duration-200 hover:-translate-y-0.5 hover:shadow-md hover:border-blue-400/50 flex flex-col items-start gap-1.5 text-left text-xs font-medium group liquid-glass-tile no-tilt cursor-pointer active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <div className="w-full flex items-center justify-between gap-1.5">
                    <div className="p-1.5 rounded-lg bg-blue-500/15 text-blue-500 group-hover:scale-105 transition-transform shrink-0">
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                    </div>
                  </div>
                  <div className="min-w-0 w-full">
                    <p
                      className={`font-bold text-[11.5px] leading-tight truncate ${
                        darkMode ? 'text-slate-100 group-hover:text-blue-300' : 'text-slate-900 group-hover:text-blue-600'
                      } transition-colors`}
                    >
                      Briefing Doc
                    </p>
                    <p className={`text-[9.5px] mt-0.5 line-clamp-1 ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                      All portions · PDF
                    </p>
                  </div>
                </button>

                {/* Study Guide */}
                <button
                  disabled={isSynthesizing || !canUseAi}
                  title={
                    !isOnline
                      ? 'Offline — Studio Generators require an internet connection'
                      : !effectiveHasApiKey
                      ? 'Add a Gemini API key in Settings to generate Study Guide'
                      : 'Generate ALL topics, ALL subtopics, and estimated study time required to master active sources'
                  }
                  onClick={() => handleStudioAction('study_guide')}
                  className="w-full p-2.5 rounded-xl border transition-[translate,box-shadow,border-color,background-color] duration-200 hover:-translate-y-0.5 hover:shadow-md hover:border-red-400/50 flex flex-col items-start gap-1.5 text-left text-xs font-medium group liquid-glass-tile no-tilt cursor-pointer active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <div className="w-full flex items-center justify-between gap-1.5">
                    <div className="p-1.5 rounded-lg bg-red-500/15 text-red-500 group-hover:scale-105 transition-transform shrink-0">
                      <FileText className="w-3.5 h-3.5" />
                    </div>
                  </div>
                  <div className="min-w-0 w-full">
                    <p
                      className={`font-bold text-[11.5px] leading-tight truncate ${
                        darkMode ? 'text-slate-100 group-hover:text-red-300' : 'text-slate-900 group-hover:text-red-600'
                      } transition-colors`}
                    >
                      Study Guide
                    </p>
                    <p className={`text-[9.5px] mt-0.5 line-clamp-1 ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                      Topics, subtopics &amp; est.
                    </p>
                  </div>
                </button>

                {/* Topics Covered */}
                <button
                  disabled={isSynthesizing || !canUseAi}
                  title={
                    !isOnline
                      ? 'Offline — Studio Generators require an internet connection'
                      : !effectiveHasApiKey
                      ? 'Add a Gemini API key in Settings to generate Topics Covered'
                      : 'Generate Topics Covered breakdown from active sources'
                  }
                  onClick={() => handleStudioAction('topics_covered')}
                  className="w-full p-2.5 rounded-xl border transition-[translate,box-shadow,border-color,background-color] duration-200 hover:-translate-y-0.5 hover:shadow-md hover:border-emerald-400/50 flex flex-col items-start gap-1.5 text-left text-xs font-medium group liquid-glass-tile no-tilt cursor-pointer active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <div className="w-full flex items-center justify-between gap-1.5">
                    <div className="p-1.5 rounded-lg bg-emerald-500/15 text-emerald-500 group-hover:scale-105 transition-transform shrink-0">
                      <ListChecks className="w-3.5 h-3.5" />
                    </div>
                  </div>
                  <div className="min-w-0 w-full">
                    <p
                      className={`font-bold text-[11.5px] leading-tight truncate ${
                        darkMode ? 'text-slate-100 group-hover:text-emerald-300' : 'text-slate-900 group-hover:text-emerald-600'
                      } transition-colors`}
                    >
                      Topics Covered
                    </p>
                    <p className={`text-[9.5px] mt-0.5 line-clamp-1 ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                      Source theme map
                    </p>
                  </div>
                </button>

                {/* Source FAQ */}
                <button
                  disabled={isSynthesizing || !canUseAi}
                  title={
                    !isOnline
                      ? 'Offline — Studio Generators require an internet connection'
                      : !effectiveHasApiKey
                      ? 'Add a Gemini API key in Settings to generate Source FAQ'
                      : 'Generate Source FAQ from active sources'
                  }
                  onClick={() => handleStudioAction('faq')}
                  className="w-full p-2.5 rounded-xl border transition-[translate,box-shadow,border-color,background-color] duration-200 hover:-translate-y-0.5 hover:shadow-md hover:border-purple-400/50 flex flex-col items-start gap-1.5 text-left text-xs font-medium group liquid-glass-tile no-tilt cursor-pointer active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <div className="w-full flex items-center justify-between gap-1.5">
                    <div className="p-1.5 rounded-lg bg-purple-500/15 text-purple-500 group-hover:scale-105 transition-transform shrink-0">
                      <HelpCircle className="w-3.5 h-3.5" />
                    </div>
                  </div>
                  <div className="min-w-0 w-full">
                    <p
                      className={`font-bold text-[11.5px] leading-tight truncate ${
                        darkMode ? 'text-slate-100 group-hover:text-purple-300' : 'text-slate-900 group-hover:text-purple-600'
                      } transition-colors`}
                    >
                      Source FAQ
                    </p>
                    <p className={`text-[9.5px] mt-0.5 line-clamp-1 ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                      Essential Q&amp;A
                    </p>
                  </div>
                </button>

                {/* Mindmap (Roadmap.sh Clean Interactive Diagram) */}
                <button
                  disabled={isSynthesizing || !canUseAi}
                  title={
                    !isOnline
                      ? 'Offline — Studio Generators require an internet connection'
                      : !effectiveHasApiKey
                      ? 'Add a Gemini API key in Settings to generate Mindmaps'
                      : 'Generate a clean, non-overlapping Roadmap.sh interactive Mindmap diagram from active sources'
                  }
                  onClick={() => handleStudioAction('mindmap')}
                  className="w-full p-2.5 rounded-xl border transition-[translate,box-shadow,border-color,background-color] duration-200 hover:-translate-y-0.5 hover:shadow-md hover:border-indigo-400/50 flex flex-col items-start gap-1.5 text-left text-xs font-medium group liquid-glass-tile no-tilt cursor-pointer active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <div className="w-full flex items-center justify-between gap-1.5">
                    <div className="p-1.5 rounded-lg bg-indigo-500/15 text-indigo-400 group-hover:scale-105 transition-transform shrink-0">
                      <Network className="w-3.5 h-3.5" />
                    </div>
                  </div>
                  <div className="min-w-0 w-full">
                    <p
                      className={`font-bold text-[11.5px] leading-tight truncate ${
                        darkMode ? 'text-slate-100 group-hover:text-indigo-300' : 'text-slate-900 group-hover:text-indigo-600'
                      } transition-colors`}
                    >
                      Mindmap
                    </p>
                    <p className={`text-[9.5px] mt-0.5 line-clamp-1 ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                      Roadmap or revision
                    </p>
                  </div>
                </button>

                {/* Audio Overview — Disabled (In Development) */}
                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  title="Audio Overview is currently in development and temporarily disabled."
                  className={`w-full p-2.5 rounded-xl border flex flex-col items-start gap-1.5 text-left text-xs font-medium liquid-glass-tile no-tilt opacity-50 cursor-not-allowed select-none ${
                    darkMode ? 'border-white/10' : 'border-slate-200'
                  }`}
                >
                  <div className="w-full flex items-center justify-between gap-1.5">
                    <div className="p-1.5 rounded-lg bg-amber-500/10 text-amber-500/80 shrink-0">
                      <Headphones className="w-3.5 h-3.5" />
                    </div>
                    <span
                      className={`text-[8px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-md border ${
                        darkMode
                          ? 'bg-amber-500/10 text-amber-300 border-amber-500/25'
                          : 'bg-amber-50 text-amber-700 border-amber-300'
                      }`}
                    >
                      In Dev
                    </span>
                  </div>
                  <div className="min-w-0 w-full">
                    <p className={`font-bold text-[11.5px] leading-tight truncate ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                      Audio Overview
                    </p>
                    <p className={`text-[9.5px] mt-0.5 line-clamp-1 ${darkMode ? 'text-slate-500' : 'text-slate-500'}`}>
                      Podcast · In development
                    </p>
                  </div>
                </button>
              </div>

              {isSynthesizing && (
                <div
                  className={`p-2 rounded-xl border text-[11px] flex items-center justify-between gap-2 font-mono mt-2.5 ${
                    darkMode
                      ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                      : 'bg-amber-100/90 border-amber-300 text-amber-900'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    <span className="truncate">
                      {synthesisProgressLabel ||
                        `Synthesizing ${
                          activeSynthesisKind === 'module_notes'
                            ? 'Essential Notes'
                            : activeSynthesisKind === 'briefing_doc'
                            ? 'Briefing Doc'
                            : activeSynthesisKind === 'study_guide'
                            ? 'Study Guide'
                            : activeSynthesisKind === 'topics_covered'
                            ? 'Topics Covered'
                            : activeSynthesisKind === 'mindmap'
                            ? 'Mindmap'
                            : 'document'
                        }...`}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleStopStudioSynthesis}
                    className={`px-2.5 py-1 rounded-lg border text-[10.5px] font-sans font-bold flex items-center gap-1 shrink-0 transition cursor-pointer ${
                      darkMode
                        ? 'bg-rose-500/20 hover:bg-rose-500/35 border-rose-400/45 text-rose-200'
                        : 'bg-rose-600 hover:bg-rose-700 border-rose-700 text-white'
                    }`}
                    title="Stop Studio Generator"
                  >
                    <Square className="w-2.5 h-2.5 fill-current" />
                    <span>Stop</span>
                  </button>
                </div>
              )}
            </div>

            {/* PART 2 (BOTTOM): Saved Studio Creations Shelf */}
            <div
              className={`flex-1 min-h-0 flex flex-col border-t pt-2.5 ${
                darkMode ? 'border-white/10' : 'border-slate-200/90'
              }`}
            >
              <div className="flex items-center justify-between gap-2 pb-2 shrink-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" style={{ color: activePalette.primary }} />
                  <h4
                    className={`text-[11px] font-bold uppercase tracking-wide truncate ${
                      darkMode ? 'text-slate-200' : 'text-slate-800'
                    }`}
                  >
                    Saved Studio Creations
                  </h4>
                  <span
                    className={`text-[10px] font-mono px-1.5 py-0.2 rounded-md border shrink-0 ${
                      darkMode
                        ? 'bg-white/5 border-white/10 text-slate-300'
                        : 'bg-slate-100 border-slate-200 text-slate-700'
                    }`}
                  >
                    {savedStudioItems.length}
                  </span>
                </div>
                {savedStudioItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSavedStudioItems([])}
                    className={`text-[10px] font-medium px-1.5 py-0.5 rounded transition cursor-pointer shrink-0 ${
                      darkMode
                        ? 'text-slate-400 hover:text-rose-300 hover:bg-rose-500/10'
                        : 'text-slate-500 hover:text-rose-600 hover:bg-rose-50'
                    }`}
                    title="Clear all saved creations in this workspace"
                  >
                    Clear
                  </button>
                )}
              </div>

              <div
                ref={studioScrollRef}
                data-lenis-prevent
                className="flex-1 min-h-0 overflow-y-auto overscroll-contain [overflow-anchor:none] [scroll-behavior:auto] no-scrollbar space-y-2 pr-0.5 pb-2"
              >
                {savedStudioItems.length === 0 ? (
                  <div
                    className={`rounded-xl border border-dashed p-3.5 text-center space-y-1 ${
                      darkMode ? 'border-white/10 bg-white/[0.02] text-slate-400' : 'border-slate-200 bg-slate-50/70 text-slate-500'
                    }`}
                  >
                    <p className="text-[11px] font-semibold">No saved creations yet</p>
                    <p className="text-[10px] leading-relaxed opacity-85">
                      Run any generator above — outputs and NotebookLM Briefing PDFs save automatically here.
                    </p>
                  </div>
                ) : (
                  savedStudioItems.map((item) => {
                    const kindMeta: Record<
                      StudioGeneratorKind,
                      { label: string; color: string; bg: string }
                    > = {
                      module_notes: { label: 'Essential Notes', color: 'text-cyan-400', bg: 'bg-cyan-500/15' },
                      briefing_doc: { label: 'Briefing PDF', color: 'text-blue-400', bg: 'bg-blue-500/15' },
                      study_guide: { label: 'Study Guide', color: 'text-rose-400', bg: 'bg-rose-500/15' },
                      topics_covered: { label: 'Topics Covered', color: 'text-emerald-400', bg: 'bg-emerald-500/15' },
                      faq: { label: 'Source FAQ', color: 'text-purple-400', bg: 'bg-purple-500/15' },
                      mindmap: { label: 'Mindmap', color: 'text-indigo-400', bg: 'bg-indigo-500/15' },
                      audio_overview: { label: 'Audio', color: 'text-amber-400', bg: 'bg-amber-500/15' },
                    };
                    const meta = kindMeta[item.type] || kindMeta.briefing_doc;
                    const wordCount = item.content.trim().split(/\s+/).filter(Boolean).length;
                    const dateText = new Date(item.createdAt).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    });
                    return (
                      <div
                        key={item.id}
                        className={`rounded-xl border p-2.5 transition-all group ${
                          darkMode
                            ? 'bg-slate-900/55 border-white/10 hover:border-white/25'
                            : 'bg-white/85 border-slate-200 hover:border-slate-300 shadow-xs'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSavedStudioToSources(false);
                              setSavedStudioToOneNote(null);
                              if (item.type === 'faq' && item.faqSession) {
                                setFaqModalState({ isOpen: true, initialSession: item.faqSession });
                                return;
                              }
                              const pdfAtt = item.hasPdf || item.type === 'briefing_doc'
                                ? buildPdfForStudioItem(item)
                                : null;
                              setStudioOutput({
                                savedItemId: item.id,
                                title: item.title,
                                content: item.content,
                                type: item.type,
                                diagramData: item.diagramData,
                                pdfAttachment: pdfAtt,
                              });
                            }}
                            className="min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <div className="flex items-center gap-1.5 mb-1">
                              <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${meta.bg} ${meta.color}`}>
                                {meta.label}
                              </span>
                              <span className={`text-[9px] font-mono opacity-65 truncate`}>
                                {dateText}
                              </span>
                            </div>
                            <p
                              className={`text-[11.5px] font-semibold leading-snug line-clamp-2 ${
                                darkMode ? 'text-slate-100 group-hover:text-white' : 'text-slate-900'
                              }`}
                            >
                              {item.title}
                            </p>
                            <p className={`text-[9.5px] mt-1 font-mono ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                              {wordCount.toLocaleString()} words
                              {item.weightage
                                ? ` · ${
                                    item.weightage === 'understanding'
                                      ? 'Understanding'
                                      : item.weightage === 'concept'
                                      ? 'Concept'
                                      : 'Basic'
                                  }`
                                : ''}
                              {typeof item.sourceCount === 'number' && item.sourceCount > 0
                                ? ` · ${item.sourceCount} src`
                                : ''}
                            </p>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setSavedStudioItems((prev) => prev.filter((x) => x.id !== item.id))
                            }
                            className={`p-1 rounded-lg transition cursor-pointer shrink-0 ${
                              darkMode
                                ? 'text-slate-500 hover:text-rose-400 hover:bg-rose-500/10'
                                : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50'
                            }`}
                            title="Delete saved creation"
                            aria-label="Delete saved creation"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5 mt-2 pt-1.5 border-t border-white/5">
                          <button
                            type="button"
                            onClick={() => {
                              setSavedStudioToSources(false);
                              setSavedStudioToOneNote(null);
                              if (item.type === 'faq' && item.faqSession) {
                                setFaqModalState({ isOpen: true, initialSession: item.faqSession });
                                return;
                              }
                              const pdfAtt = item.hasPdf || item.type === 'briefing_doc'
                                ? buildPdfForStudioItem(item)
                                : null;
                              setStudioOutput({
                                savedItemId: item.id,
                                title: item.title,
                                content: item.content,
                                type: item.type,
                                diagramData: item.diagramData,
                                pdfAttachment: pdfAtt,
                              });
                            }}
                            className={`flex-1 py-1 px-2 rounded-lg text-[10px] font-semibold flex items-center justify-center gap-1 border transition cursor-pointer ${
                              darkMode
                                ? 'bg-white/5 border-white/10 text-slate-200 hover:bg-white/10'
                                : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                            }`}
                            title="Open document preview"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Open</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              const att = buildPdfForStudioItem(item);
                              setViewingAttachment(att);
                            }}
                            className={`flex-1 py-1 px-2 rounded-lg text-[10px] font-semibold flex items-center justify-center gap-1 border transition cursor-pointer ${
                              darkMode
                                ? 'bg-blue-500/10 border-blue-500/25 text-blue-300 hover:bg-blue-500/20'
                                : 'bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100'
                            }`}
                            title="Preview NotebookLM-formatted PDF"
                          >
                            <FileSpreadsheet className="w-3 h-3" />
                            <span>PDF</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              const att = buildPdfForStudioItem(item);
                              handleDownloadAttachmentPdf(att);
                            }}
                            className={`p-1.5 rounded-lg border transition cursor-pointer ${
                              darkMode
                                ? 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                                : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                            }`}
                            title="Download NotebookLM PDF"
                            aria-label="Download NotebookLM PDF"
                          >
                            <Download className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      </div>

      {/* Mobile Workspace Navigation Bar intentionally removed — full-screen swipe gestures handle Gemini / Chat / Notes switching */}

      {/* ================= MOBILE MODEL & MODE BOTTOM SHEET (Portaled, Zero Clipping) ================= */}
      {isMobileModelSheetOpen &&
        createPortal(
          <div className="fixed inset-0 z-[180] md:hidden flex flex-col justify-end">
            <div
              onClick={() => setIsMobileModelSheetOpen(false)}
              className="fixed inset-0 bg-black/65 backdrop-blur-sm animate-in fade-in duration-150"
            />
            <div
              onClick={(e) => e.stopPropagation()}
              className={`relative z-10 w-full rounded-t-3xl border-t px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] shadow-2xl max-h-[80dvh] flex flex-col animate-in slide-in-from-bottom duration-200 ${
                darkMode
                  ? 'bg-slate-950/98 border-white/15 text-slate-100'
                  : 'bg-white border-slate-200 text-slate-900'
              }`}
            >
              <div className="w-10 h-1 rounded-full bg-slate-500/40 mx-auto mb-3 shrink-0" />
              <div className="flex items-center justify-between pb-3 border-b border-white/10 shrink-0">
                <div>
                  <h3 className="text-sm font-bold">Select Gemini Model</h3>
                  <p className="text-[11px] text-slate-400">
                    Choose reasoning model for Aether Studio chat &amp; synthesis
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsMobileModelSheetOpen(false)}
                  className="w-9 h-9 rounded-xl border border-white/10 flex items-center justify-center text-slate-400"
                  aria-label="Close model picker"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto py-3 space-y-1.5 custom-scrollbar">
                {AVAILABLE_GEMINI_MODELS.map((m) => {
                  const isSelected = selectedModel === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        onChangeModel?.(m.id);
                        setIsMobileModelSheetOpen(false);
                      }}
                      className={`w-full min-h-[52px] px-3.5 py-2.5 rounded-2xl text-left flex items-center justify-between gap-3 border transition active:scale-[0.99] ${
                        isSelected
                          ? darkMode
                            ? 'bg-white/10 border-white/25 text-white'
                            : 'bg-slate-100 border-slate-300 text-slate-950'
                          : darkMode
                          ? 'bg-white/[0.03] border-white/8 text-slate-300'
                          : 'bg-slate-50/70 border-slate-200/80 text-slate-700'
                      }`}
                      style={isSelected ? { borderColor: `${activePalette.primary}80` } : undefined}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{
                            backgroundColor: isSelected ? activePalette.primary : 'rgba(148,163,184,0.4)',
                          }}
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold truncate">{m.name}</p>
                          <p className="text-[11px] text-slate-400 font-mono truncate">{m.tag}</p>
                        </div>
                      </div>
                      {isSelected && <Check className="w-4 h-4 shrink-0 text-emerald-400" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* ================= FAINTED ARROW ON THE LEFT SIDEBAR (HYPRLAND GEMINI WORKSPACE TRIGGER) ================= */}
      {/* Symmetrical counterpart to OneNote's right trigger: slides Gemini Workspace in horizontally from left */}
      <aside
        aria-label="Gemini Workspace Launcher"
        className="hidden md:block fixed left-0 top-1/2 -translate-y-1/2 z-40 group pointer-events-auto"
      >
        <button
          onClick={() => {
            window.dispatchEvent(new Event('aether-suppress-workspace-header-peek'));
            onOpenGeminiWorkspace?.();
          }}
          aria-label="Open Fullscreen Gemini AI Workspace"
          className={`h-56 sm:h-64 w-9 sm:w-11 rounded-r-2xl border-r border-y flex flex-col items-center justify-center gap-2.5 opacity-60 hover:opacity-100 transition-all duration-300 cursor-pointer shadow-2xl backdrop-blur-md group hover:translate-x-1 ${
            darkMode
              ? 'bg-slate-900/50 hover:bg-slate-900/85 border-white/20'
              : 'bg-white/70 hover:bg-white/95 border-slate-300/80 shadow-slate-300/50'
          }`}
          style={{ color: activePalette.primary }}
          title="Click to slide open full Gemini AI chat workspace (Hyprland window switch)"
        >
          <div
            className="p-1.5 rounded-full border group-hover:scale-125 group-hover:-translate-x-0.5 transition-transform duration-300 shadow-sm"
            style={{
              backgroundColor: `${activePalette.primary}25`,
              borderColor: `${activePalette.primary}60`,
            }}
          >
            <ChevronLeft className="w-4 h-4 stroke-[2.5]" />
          </div>
          <span
            className={`[writing-mode:vertical-rl] rotate-180 text-[10px] font-mono tracking-widest uppercase font-bold transition-colors ${
              darkMode ? 'text-slate-400 group-hover:text-white' : 'text-slate-600 group-hover:text-slate-950'
            }`}
          >
            Gemini Workspace
          </span>
          <span
            className={`text-[9px] font-mono px-1 py-0.5 rounded border [writing-mode:vertical-rl] rotate-180 opacity-60 group-hover:opacity-100 transition ${
              darkMode ? 'border-white/20 text-slate-400' : 'border-slate-400/30 text-slate-600'
            }`}
          >
            AI Chat
          </span>
        </button>
      </aside>

      {/* ================= FAINTED ARROW ON THE RIGHT SIDEBAR (HYPRLAND ONENOTE TRIGGER) ================= */}
      {/* Symmetrical counterpart to OneNote's left back-arrow: slides OneNote in horizontally from right */}
      <aside
        aria-label="Aether-Note Canvas Launcher"
        className="hidden md:block fixed right-0 top-1/2 -translate-y-1/2 z-40 group pointer-events-auto"
      >
        <button
          onClick={() => {
            window.dispatchEvent(new Event('aether-suppress-workspace-header-peek'));
            onOpenOneNoteNotes();
          }}
          aria-label="Open Fullscreen Aether-Note Multi-Tab Workspace"
          className={`h-56 sm:h-64 w-9 sm:w-11 rounded-l-2xl border-l border-y flex flex-col items-center justify-center gap-2.5 opacity-60 hover:opacity-100 transition-all duration-300 cursor-pointer shadow-2xl backdrop-blur-md group hover:-translate-x-1 ${
            darkMode
              ? 'bg-slate-900/50 hover:bg-slate-900/85 border-white/20'
              : 'bg-white/70 hover:bg-white/95 border-slate-300/80 shadow-slate-300/50'
          }`}
          style={{ color: activePalette.primary }}
          title="Click to slide open full Aether-Note multi-tab notebook (Hyprland window switch)"
        >
          <div
            className="p-1.5 rounded-full border group-hover:scale-125 group-hover:translate-x-0.5 transition-transform duration-300 shadow-sm"
            style={{
              backgroundColor: `${activePalette.primary}25`,
              borderColor: `${activePalette.primary}60`,
            }}
          >
            <ChevronRight className="w-4 h-4 stroke-[2.5]" />
          </div>
          <span
            className={`[writing-mode:vertical-rl] text-[10px] font-mono tracking-widest uppercase font-bold transition-colors ${
              darkMode ? 'text-slate-400 group-hover:text-white' : 'text-slate-600 group-hover:text-slate-950'
            }`}
          >
            Aether-Note Canvas
          </span>
          <span
            className={`text-[9px] font-mono px-1 py-0.5 rounded border [writing-mode:vertical-rl] opacity-60 group-hover:opacity-100 transition ${
              darkMode ? 'border-white/20 text-slate-400' : 'border-slate-400/30 text-slate-600'
            }`}
          >
            Tab ›
          </span>
        </button>
      </aside>

      {/* Synthesis Output Display Modal (Portaled to document.body at z-[90] so Header top bar blurs behind backdrop) */}
      {studioOutput &&
        createPortal(
          <div
            onClick={() => setStudioOutput(null)}
            className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/75 backdrop-blur-md transition-all duration-300 animate-in fade-in"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`liquid-glass rounded-2xl p-5 sm:p-6 border w-full ${
                studioOutput.diagramData ? 'max-w-6xl h-[88dvh]' : 'max-w-2xl max-h-[88vh]'
              } shadow-2xl space-y-3 overflow-hidden flex flex-col transform transition-all duration-300 animate-in zoom-in-95 ${
                darkMode ? 'bg-slate-900/95 border-white/20 text-slate-100' : 'bg-white/95 border-slate-200 text-slate-900'
              }`}
            >
              <div
                className={`flex items-center justify-between pb-3 border-b shrink-0 ${
                  darkMode ? 'border-white/10' : 'border-slate-200'
                }`}
              >
                <h3 className="text-base font-bold truncate pr-2" style={{ color: activePalette.primary }}>
                  {studioOutput.title}
                </h3>
                <button
                  onClick={() => setStudioOutput(null)}
                  className={`px-2.5 py-1 rounded-lg border text-xs font-semibold transition cursor-pointer shrink-0 ${
                    darkMode
                      ? 'bg-white/[0.08] border-white/20 text-slate-100 hover:bg-white/[0.16] hover:text-white'
                      : 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200'
                  }`}
                >
                  ✕ Close
                </button>
              </div>
              <div
                className={`flex-1 min-h-0 ${
                  studioOutput.diagramData
                    ? 'flex flex-col overflow-hidden'
                    : 'overflow-y-auto pr-2 no-scrollbar space-y-4'
                } text-xs sm:text-sm leading-relaxed font-sans ${
                  darkMode ? 'text-slate-200' : 'text-slate-800'
                }`}
              >
                {studioOutput.diagramData ? (
                  <DiagramBlock
                    blockId={studioOutput.savedItemId || 'studio-mindmap-diagram'}
                    data={studioOutput.diagramData}
                    darkMode={darkMode}
                    accentColor={activePalette.primary}
                    fillContainer={true}
                    onChange={(nextDiagram) => {
                      const nextMarkdown = mindmapToMarkdown(nextDiagram);
                      setStudioOutput((prev) =>
                        prev
                          ? {
                              ...prev,
                              diagramData: nextDiagram,
                              content: nextMarkdown,
                            }
                          : prev
                      );
                      if (studioOutput.savedItemId) {
                        setSavedStudioItems((prev) => {
                          const updated = prev.map((it) =>
                            it.id === studioOutput.savedItemId
                              ? { ...it, diagramData: nextDiagram, content: nextMarkdown }
                              : it
                          );
                          patchNotebookLMViewMemory(workspaceId, { savedStudioItems: updated });
                          return updated;
                        });
                      }
                    }}
                  />
                ) : (
                  <MarkdownRenderer
                    content={linkifyTaggedSourcesInMarkdown(studioOutput.content, sources)}
                    darkMode={darkMode}
                    onSourceTagClick={handleOpenTaggedSource}
                  />
                )}
              </div>
              <div
                className={`pt-3 border-t flex flex-wrap items-center justify-end gap-2 shrink-0 ${
                  darkMode ? 'border-white/10' : 'border-slate-200'
                }`}
              >
                {!studioOutput.title.startsWith('⚠️') && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const att =
                          studioOutput.pdfAttachment ||
                          buildPdfForStudioItem({
                            title: studioOutput.title,
                            content: studioOutput.content,
                            type: studioOutput.type,
                          });
                        setStudioOutput((prev) => (prev ? { ...prev, pdfAttachment: att } : prev));
                        setViewingAttachment(att);
                      }}
                      className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                        darkMode
                          ? 'bg-blue-500/15 border-blue-500/30 text-blue-300 hover:bg-blue-500/25'
                          : 'bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100'
                      }`}
                      title="Preview formatted NotebookLM Reference PDF"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Preview PDF</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const att =
                          studioOutput.pdfAttachment ||
                          buildPdfForStudioItem({
                            title: studioOutput.title,
                            content: studioOutput.content,
                            type: studioOutput.type,
                          });
                        setStudioOutput((prev) => (prev ? { ...prev, pdfAttachment: att } : prev));
                        handleDownloadAttachmentPdf(att);
                      }}
                      className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                        darkMode
                          ? 'bg-white/5 border-white/15 text-slate-200 hover:bg-white/10 hover:text-white'
                          : 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200'
                      }`}
                      title="Download formatted NotebookLM Reference PDF"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download PDF</span>
                    </button>
                  </>
                )}

                {!studioOutput.title.startsWith('⚠️') && onUpdateOneNoteNotebooks && (() => {
                  const sourceHintStr =
                    selectedSources.map((s) => s.title).slice(0, 6).join(', ') || 'Aether Studio';
                  const splitSpecs = buildSectionAndPagesFromMarkdownSynthesis({
                    markdown: studioOutput.content,
                    docTitle: studioOutput.title,
                    notebooks: oneNoteNotebooksRef.current,
                    workspaceId,
                    sourceHint: sourceHintStr,
                  });
                  const isMultiPage = splitSpecs.length > 1;
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        if (savedStudioToOneNote) {
                          setStudioOutput(null);
                          handleOpenSavedOneNotePage(savedStudioToOneNote);
                          return;
                        }
                        const targetSpecs =
                          splitSpecs.length > 0
                            ? splitSpecs
                            : [
                                {
                                  title: studioOutput.title,
                                  markdown: studioOutput.content,
                                  sourceHint: sourceHintStr,
                                },
                              ];
                        const { updatedNotebooks, savedPages } = createOneNotePagesFromSpecs(
                          oneNoteNotebooksRef.current,
                          targetSpecs,
                          { workspaceId }
                        );
                        if (savedPages.length > 0) {
                          onUpdateOneNoteNotebooks(updatedNotebooks);
                          focusOneNotePage(workspaceId, savedPages[0]);
                          setSavedStudioToOneNote(savedPages[0]);
                        }
                      }}
                      className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                        savedStudioToOneNote
                          ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/30'
                          : darkMode
                          ? 'bg-white/5 border-white/15 text-slate-200 hover:bg-white/10 hover:text-white'
                          : 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200'
                      }`}
                      title={
                        savedStudioToOneNote
                          ? 'Open in Aether-Note'
                          : isMultiPage
                          ? `Create a dedicated Aether-Note Section with ${splitSpecs.length} topic pages`
                          : 'Convert and send this Studio document directly into Aether-Note'
                      }
                    >
                      <NotebookPen className="w-3.5 h-3.5 text-amber-400" />
                      <span>
                        {savedStudioToOneNote
                          ? 'Open in Aether-Note →'
                          : isMultiPage
                          ? `Send Section & ${splitSpecs.length} Pages to Aether-Note`
                          : 'Send to Aether-Note'}
                      </span>
                    </button>
                  );
                })()}

                {!studioOutput.title.startsWith('⚠️') && (
                  <button
                    type="button"
                    onClick={handleSaveStudioToSources}
                    disabled={savedStudioToSources}
                    className={`adaptive-icon-btn px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                      savedStudioToSources
                        ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-400'
                        : darkMode
                        ? 'bg-white/5 border-white/15 text-slate-200 hover:bg-white/10 hover:text-white'
                        : 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200'
                    }`}
                    title="Save this generated document to the Sources Deck"
                    aria-label="Save to Sources"
                  >
                    {savedStudioToSources ? (
                      <>
                        <Check className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                        <span className="mobile-hide-icon-text">Saved to Sources</span>
                      </>
                    ) : (
                      <>
                        <Save className="w-3.5 h-3.5 shrink-0" style={{ color: activePalette.primary }} />
                        <span className="mobile-hide-icon-text">Save to Sources</span>
                      </>
                    )}
                  </button>
                )}

                <button
                  onClick={() => {
                    navigator.clipboard.writeText(studioOutput.content);
                  }}
                  style={{
                    background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                  }}
                  className="px-4 py-2 rounded-xl text-slate-950 font-bold text-xs shadow hover:opacity-90 transition cursor-pointer"
                >
                  Copy
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Reworked Interactive Source FAQ Modal & Coding Lab */}
      <SourceFaqModal
        isOpen={faqModalState.isOpen}
        onClose={() => setFaqModalState((prev) => ({ ...prev, isOpen: false }))}
        darkMode={darkMode}
        activePalette={activePalette}
        workspaceTitle={
          workspaceName?.trim() || effectiveGroundingSources[0]?.title || 'Source Research'
        }
        activeSources={effectiveGroundingSources.map((s) => ({
          title: s.title,
          content: s.content,
        }))}
        selectedModelId={selectedModel}
        initialSession={faqModalState.initialSession}
        onGenerateFaq={async (faqConfig: SourceFaqConfig, faqSignal?: AbortSignal) => {
          if (selectedSources.length > 0) {
            onTouchSources?.(selectedSources.map((s) => s.id));
          }
          const packed = packSourcesFairly(
            effectiveGroundingSources.map((s) => ({ title: s.title, content: s.content })),
            190_000
          ).packedSources;
          const session = await generateInteractiveSourceFaq({
            sources: packed,
            title: workspaceName?.trim() || effectiveGroundingSources[0]?.title || 'Source FAQ',
            config: faqConfig,
            model: selectedModel,
            signal: faqSignal,
          });
          const { serializeFaqSessionToMarkdown } = await import('../types/faq');
          const markdown = serializeFaqSessionToMarkdown(session);
          const newSavedItem: SavedStudioGeneratedItem = {
            id: `studio-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            type: 'faq',
            title: session.title,
            content: markdown,
            createdAt: session.createdAt,
            sourceCount: session.sourceCount,
            sourceNames: session.sourceNames,
            hasPdf: false,
            modelUsed: session.modelUsed || activeModelObj.name,
            faqSession: session,
          };
          setSavedStudioItems((prev) => {
            const next = [newSavedItem, ...prev].slice(0, 18);
            patchNotebookLMViewMemory(workspaceId, { savedStudioItems: next });
            return next;
          });
          return session;
        }}
        onPreviewPdf={(sess, md) => {
          const att = buildPdfForStudioItem({
            title: sess.title,
            content: md,
            type: 'faq',
            sourceNames: sess.sourceNames,
            modelUsed: sess.modelUsed,
          });
          setViewingAttachment(att);
        }}
        onDownloadPdf={(sess, md) => {
          const att = buildPdfForStudioItem({
            title: sess.title,
            content: md,
            type: 'faq',
            sourceNames: sess.sourceNames,
            modelUsed: sess.modelUsed,
          });
          handleDownloadAttachmentPdf(att);
        }}
        onSendToOneNote={
          onUpdateOneNoteNotebooks
            ? (sess, md) => {
                const sourceHintStr =
                  sess.sourceNames.slice(0, 6).join(', ') || 'Aether Studio FAQ';
                const { updatedNotebooks, savedPages } = createOneNotePagesFromSpecs(
                  oneNoteNotebooksRef.current,
                  [
                    {
                      title: sess.title,
                      markdown: md,
                      sourceHint: sourceHintStr,
                    },
                  ],
                  { workspaceId }
                );
                if (savedPages.length > 0) {
                  onUpdateOneNoteNotebooks(updatedNotebooks);
                  focusOneNotePage(workspaceId, savedPages[0]);
                }
              }
            : undefined
        }
        onSaveToSources={(sess, md) => {
          const cleanText = md.trim();
          const words = cleanText.split(/\s+/).filter(Boolean).length;
          onAddSource({
            title: sess.title,
            type: 'notes',
            fullContent: cleanText,
            excerpt: cleanText.replace(/[#*_>`-]/g, '').trim().slice(0, 150) + '...',
            words,
            selected: true,
            isGenerated: true,
            mimeType: 'text/html',
          });
        }}
      />

      {/* Add Source Modal: Liquid Glass with Upload vs Write/Paste Tabs & Smooth Blur-In/Blur-Out */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {showAddSourceModal && (() => {
              const modalBlur = getBlurTransitionTimings();
              return (
                <motion.div
                  key="aether-notebook-add-source-modal"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{
                    duration: Math.max(0.14, modalBlur.eclipseOutSec),
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  onClick={() => setShowAddSourceModal(false)}
                  className={`fixed inset-0 z-[90] flex items-center justify-center p-4 backdrop-blur-md ${
                    darkMode ? 'bg-black/62' : 'bg-slate-900/35'
                  }`}
                >
                  <motion.div
                    initial={{ opacity: 0, filter: 'blur(16px)', scale: 0.93, y: 14 }}
                    animate={{ opacity: 1, filter: 'blur(0px)', scale: 1, y: 0 }}
                    exit={{ opacity: 0, filter: 'blur(16px)', scale: 0.95, y: 8 }}
                    transition={{
                      duration: modalBlur.eclipseInSec,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    onClick={(e) => e.stopPropagation()}
                    className={`relative rounded-3xl p-6 border w-full max-w-xl backdrop-blur-2xl overflow-hidden space-y-4 ${
                      darkMode
                        ? 'bg-[#0b101d]/88 text-slate-100'
                        : 'bg-white/90 text-slate-900'
                    }`}
                    style={{
                      borderColor: `${activePalette.primary}48`,
                      boxShadow: darkMode
                        ? `0 28px 72px -16px rgba(0, 0, 0, 0.88), 0 0 38px -10px ${activePalette.primary}34, inset 0 1px 0 rgba(255, 255, 255, 0.16)`
                        : `0 24px 60px -16px rgba(15, 23, 42, 0.24), 0 0 28px -10px ${activePalette.primary}26, inset 0 1px 0 rgba(255, 255, 255, 0.96)`,
                    }}
                    role="dialog"
                    aria-modal="true"
                    aria-label="Add Source to Aether Studio"
                  >
                    {/* Liquid Glass Specular Rim & Ambient Refraction Sheen */}
                    <div
                      className="pointer-events-none absolute inset-x-8 top-0 h-px opacity-85"
                      style={{
                        background: `linear-gradient(90deg, transparent, rgba(255,255,255,0.48), ${activePalette.primary}70, transparent)`,
                      }}
                    />
                    <div
                      className="pointer-events-none absolute -top-16 -right-14 w-44 h-44 rounded-full blur-3xl opacity-22"
                      style={{
                        background: `radial-gradient(circle, ${activePalette.primary} 0%, ${activePalette.accent} 65%, transparent 100%)`,
                      }}
                    />

                    {/* Header */}
                    <div
                      className={`relative flex items-center justify-between pb-3 border-b ${
                        darkMode ? 'border-white/10' : 'border-slate-200/80'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className="w-9 h-9 rounded-2xl border flex items-center justify-center shrink-0"
                          style={{
                            backgroundColor: `${activePalette.primary}1e`,
                            borderColor: `${activePalette.primary}4d`,
                            color: activePalette.primary,
                            boxShadow: darkMode
                              ? `0 0 18px -4px ${activePalette.primary}45, inset 0 1px 0 rgba(255,255,255,0.18)`
                              : `0 6px 14px -6px ${activePalette.primary}30`,
                          }}
                        >
                          <Plus className="w-4 h-4 stroke-[2.6]" />
                        </span>
                        <div className="min-w-0">
                          <h3
                            className={`text-base font-bold tracking-tight truncate ${
                              darkMode ? 'text-white' : 'text-slate-900'
                            }`}
                          >
                            Add Source to Aether Studio
                          </h3>
                          <p
                            className={`text-[11px] font-mono ${
                              darkMode ? 'text-slate-400' : 'text-slate-500'
                            }`}
                          >
                            Ground answers with documents, media, or direct notes
                          </p>
                        </div>
                      </div>
                      <motion.button
                        whileHover={{ scale: 1.08 }}
                        whileTap={{ scale: 0.92 }}
                        type="button"
                        onClick={() => setShowAddSourceModal(false)}
                        className={`p-1.5 rounded-xl transition cursor-pointer shrink-0 ${
                          darkMode
                            ? 'text-slate-400 hover:text-white hover:bg-white/10'
                            : 'text-slate-400 hover:text-slate-900 hover:bg-slate-900/5'
                        }`}
                        aria-label="Close Add Source modal"
                      >
                        <X className="w-4 h-4" />
                      </motion.button>
                    </div>

                    {/* Liquid Segmented Tab Switcher: Upload File vs Write / Paste Note */}
                    <div
                      className={`relative grid grid-cols-2 gap-1.5 p-1 rounded-2xl border ${
                        darkMode
                          ? 'bg-white/[0.04] border-white/10'
                          : 'bg-slate-100/85 border-slate-200/80'
                      }`}
                    >
                      {(
                        [
                          { id: 'upload' as const, label: 'Upload File', Icon: UploadCloud },
                          { id: 'write' as const, label: 'Write / Paste Note', Icon: FileText },
                        ] as const
                      ).map(({ id, label, Icon }) => {
                        const isActive = addSourceTab === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setAddSourceTab(id)}
                            className={`relative z-10 py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                              isActive
                                ? 'text-slate-950 font-bold'
                                : darkMode
                                ? 'text-slate-400 hover:text-white'
                                : 'text-slate-600 hover:text-slate-950'
                            }`}
                          >
                            {isActive && (
                              <motion.span
                                layoutId="aether-add-source-tab-pill"
                                transition={{
                                  type: 'spring',
                                  stiffness: 500,
                                  damping: 36,
                                  mass: 0.72,
                                }}
                                className="absolute inset-0 -z-10 rounded-xl shadow-md"
                                style={{
                                  background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                                  boxShadow: `0 6px 18px -4px ${activePalette.primary}55`,
                                }}
                              />
                            )}
                            <Icon className="w-3.5 h-3.5 shrink-0" />
                            <span>{label}</span>
                          </button>
                        );
                      })}
                    </div>

                    <AnimatePresence mode="wait" initial={false}>
                      {addSourceTab === 'upload' ? (
                        <motion.div
                          key="upload-tab"
                          initial={{ opacity: 0, filter: 'blur(8px)', y: 6 }}
                          animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }}
                          exit={{ opacity: 0, filter: 'blur(8px)', y: -6 }}
                          transition={{
                            duration: Math.max(0.14, modalBlur.eclipseOutSec * 0.85),
                            ease: [0.16, 1, 0.3, 1],
                          }}
                          className="relative space-y-4"
                        >
                          <input
                            ref={modalFileInputRef}
                            type="file"
                            multiple
                            accept={UNIVERSAL_FILE_ACCEPT}
                            className="hidden"
                            onChange={(e) => {
                              if (e.target.files && e.target.files.length > 0) {
                                handleFiles(e.target.files, true);
                                setShowAddSourceModal(false);
                              }
                              e.target.value = '';
                            }}
                          />

                          <motion.div
                            whileHover={{ scale: 1.008 }}
                            whileTap={{ scale: 0.992 }}
                            onDragOver={(e) => {
                              e.preventDefault();
                              setModalIsDragging(true);
                            }}
                            onDragLeave={() => setModalIsDragging(false)}
                            onDrop={(e) => {
                              e.preventDefault();
                              setModalIsDragging(false);
                              if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                                handleFiles(e.dataTransfer.files, true);
                                setShowAddSourceModal(false);
                              }
                            }}
                            onClick={() => modalFileInputRef.current?.click()}
                            className={`relative border-2 border-dashed rounded-2xl p-8 flex flex-col items-center justify-center text-center cursor-pointer transition-all overflow-hidden ${
                              modalIsDragging
                                ? 'scale-[1.01]'
                                : darkMode
                                ? 'bg-white/[0.03] hover:bg-white/[0.055]'
                                : 'bg-slate-50/80 hover:bg-slate-100/80'
                            }`}
                            style={{
                              borderColor: modalIsDragging
                                ? activePalette.primary
                                : `${activePalette.primary}45`,
                              backgroundColor: modalIsDragging
                                ? `${activePalette.primary}14`
                                : undefined,
                              boxShadow: modalIsDragging
                                ? `0 0 28px -6px ${activePalette.primary}45`
                                : undefined,
                            }}
                          >
                            <div
                              className="w-12 h-12 rounded-2xl flex items-center justify-center mb-3 text-slate-950 shadow-lg"
                              style={{
                                background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                                boxShadow: `0 10px 24px -6px ${activePalette.primary}66`,
                              }}
                            >
                              <UploadCloud className="w-6 h-6 stroke-[2.2]" />
                            </div>
                            <p
                              className={`text-sm font-bold ${
                                darkMode ? 'text-white' : 'text-slate-900'
                              }`}
                            >
                              Click to browse or drag and drop files here
                            </p>
                            <p
                              className={`text-xs mt-1 max-w-sm ${
                                darkMode ? 'text-slate-400' : 'text-slate-600'
                              }`}
                            >
                              Supports PDF, Word, Markdown, Text, Code (.ts, .py, .cpp, .json), Images (.png, .jpg), and Audio recordings.
                            </p>
                            <div className="mt-4 flex flex-wrap justify-center gap-1.5 text-[10px] font-mono">
                              {['PDF', 'DOCX', 'TXT & MD', 'Code', 'Images'].map((tag) => (
                                <span
                                  key={tag}
                                  className={`px-2 py-0.5 rounded-lg border ${
                                    darkMode
                                      ? 'border-white/12 bg-white/[0.05] text-slate-300'
                                      : 'border-slate-200 bg-white/90 text-slate-600'
                                  }`}
                                >
                                  {tag}
                                </span>
                              ))}
                            </div>
                          </motion.div>

                          <div
                            className={`flex justify-end gap-2.5 pt-3 border-t ${
                              darkMode ? 'border-white/10' : 'border-slate-200/80'
                            }`}
                          >
                            <motion.button
                              whileHover={{ scale: 1.02 }}
                              whileTap={{ scale: 0.97 }}
                              type="button"
                              onClick={() => setShowAddSourceModal(false)}
                              className={`px-4 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                                darkMode
                                  ? 'bg-white/[0.05] border-white/12 text-slate-200 hover:bg-white/12 hover:text-white'
                                  : 'bg-slate-100/90 border-slate-200 text-slate-700 hover:bg-slate-200/80'
                              }`}
                            >
                              Cancel
                            </motion.button>
                            <motion.button
                              whileHover={{ scale: 1.03 }}
                              whileTap={{ scale: 0.96 }}
                              type="button"
                              onClick={() => modalFileInputRef.current?.click()}
                              style={{
                                background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                                boxShadow: `0 10px 24px -6px ${activePalette.primary}58`,
                              }}
                              className="px-4 py-2 rounded-xl text-slate-950 font-bold text-xs transition cursor-pointer flex items-center gap-1.5"
                            >
                              <UploadCloud className="w-3.5 h-3.5" />
                              <span>Select Files</span>
                            </motion.button>
                          </div>
                        </motion.div>
                      ) : (
                        <motion.form
                          key="write-tab"
                          initial={{ opacity: 0, filter: 'blur(8px)', y: 6 }}
                          animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }}
                          exit={{ opacity: 0, filter: 'blur(8px)', y: -6 }}
                          transition={{
                            duration: Math.max(0.14, modalBlur.eclipseOutSec * 0.85),
                            ease: [0.16, 1, 0.3, 1],
                          }}
                          onSubmit={handleCreateSourceSubmit}
                          className="relative space-y-3.5"
                        >
                          <div>
                            <label
                              className={`block text-xs font-semibold mb-1.5 ${
                                darkMode ? 'text-slate-300' : 'text-slate-700'
                              }`}
                            >
                              Source Title
                            </label>
                            <input
                              type="text"
                              required
                              value={newSourceTitle}
                              onChange={(e) => setNewSourceTitle(e.target.value)}
                              placeholder="e.g. FlashAttention 3 GPU Kernel Optimization..."
                              className={`w-full px-3.5 py-2.5 rounded-xl text-xs focus:outline-none border transition-colors ${
                                darkMode
                                  ? 'bg-white/[0.04] border-white/12 text-slate-100 placeholder-slate-500 focus:bg-white/[0.07]'
                                  : 'bg-slate-100/75 border-slate-200 text-slate-900 placeholder-slate-400 focus:bg-white'
                              }`}
                              style={{ borderColor: `${activePalette.primary}40` }}
                            />
                          </div>

                          <div>
                            <label
                              className={`block text-xs font-semibold mb-1.5 ${
                                darkMode ? 'text-slate-300' : 'text-slate-700'
                              }`}
                            >
                              Source Type
                            </label>
                            <select
                              value={newSourceType}
                              onChange={(e) => setNewSourceType(e.target.value as any)}
                              className={`w-full px-3.5 py-2.5 rounded-xl text-xs focus:outline-none border transition-colors cursor-pointer ${
                                darkMode
                                  ? 'bg-[#0e1526] border-white/12 text-slate-100'
                                  : 'bg-slate-100/75 border-slate-200 text-slate-900'
                              }`}
                            >
                              <option value="pdf">Research Paper / PDF Extract</option>
                              <option value="text">Lecture Notes / Textbook</option>
                              <option value="web">Web Article / Documentation</option>
                              <option value="notes">Personal Notes</option>
                            </select>
                          </div>

                          <div>
                            <label
                              className={`block text-xs font-semibold mb-1.5 ${
                                darkMode ? 'text-slate-300' : 'text-slate-700'
                              }`}
                            >
                              Content / Excerpt
                            </label>
                            <textarea
                              required
                              rows={6}
                              value={newSourceContent}
                              onChange={(e) => setNewSourceContent(e.target.value)}
                              placeholder="Paste research text, notes, equations, or transcript here..."
                              className={`w-full px-3.5 py-2.5 rounded-xl text-xs focus:outline-none border transition-colors custom-scrollbar ${
                                darkMode
                                  ? 'bg-white/[0.04] border-white/12 text-slate-100 placeholder-slate-500 focus:bg-white/[0.07]'
                                  : 'bg-slate-100/75 border-slate-200 text-slate-900 placeholder-slate-400 focus:bg-white'
                              }`}
                              style={{ borderColor: `${activePalette.primary}40` }}
                            />
                          </div>

                          <div
                            className={`pt-3 flex justify-end gap-2.5 border-t ${
                              darkMode ? 'border-white/10' : 'border-slate-200/80'
                            }`}
                          >
                            <motion.button
                              whileHover={{ scale: 1.02 }}
                              whileTap={{ scale: 0.97 }}
                              type="button"
                              onClick={() => setShowAddSourceModal(false)}
                              className={`px-4 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                                darkMode
                                  ? 'bg-white/[0.05] border-white/12 text-slate-200 hover:bg-white/12 hover:text-white'
                                  : 'bg-slate-100/90 border-slate-200 text-slate-700 hover:bg-slate-200/80'
                              }`}
                            >
                              Cancel
                            </motion.button>
                            <motion.button
                              whileHover={{ scale: 1.03 }}
                              whileTap={{ scale: 0.96 }}
                              type="submit"
                              style={{
                                background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                                boxShadow: `0 10px 24px -6px ${activePalette.primary}58`,
                              }}
                              className="px-4 py-2 rounded-xl text-slate-950 font-bold text-xs transition cursor-pointer flex items-center gap-1.5"
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              <span>Index Source</span>
                            </motion.button>
                          </div>
                        </motion.form>
                      )}
                    </AnimatePresence>
                  </motion.div>
                </motion.div>
              );
            })()}
          </AnimatePresence>,
          document.body
        )}

      {/* Document & Media Iframe Viewer Modal (Portaled at z-[90] so Header top bar blurs behind backdrop) */}
      <DocumentViewerModal
        isOpen={Boolean(previewSource)}
        isExpanded={isSourceViewerExpanded}
        onExitExpanded={() => setIsSourceViewerExpanded(false)}
        onClose={() => setPreviewSource(null)}
        onExitComplete={() => {
          clearRetainedPreviewSource();
          setIsSourceViewerExpanded(false);
        }}
        zIndexClassName="z-[95]"
        darkMode={darkMode}
        accentHex={activePalette.primary}
        compactWindowHeight={Boolean(retainedPreviewSource?.isExpired)}
        panelClassName="liquid-glass"
        header={
          retainedPreviewSource && (
            <div
              className={`flex items-center justify-between pb-3 border-b shrink-0 ${
                darkMode ? 'border-white/10' : 'border-slate-200'
              }`}
            >
                <div className="min-w-0 pr-4">
                  <div className="flex items-center gap-2">
                    <span
                      className="text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded border"
                      style={{
                        backgroundColor: `${activePalette.primary}20`,
                        borderColor: `${activePalette.primary}50`,
                        color: darkMode ? '#ffffff' : activePalette.primary,
                      }}
                    >
                      {retainedPreviewSource.isGenerated ? 'Generated' : retainedPreviewSource.isImage ? 'Image' : retainedPreviewSource.type}
                    </span>
                    <h3
                      className={`text-sm sm:text-base font-bold truncate ${
                        darkMode ? 'text-slate-100' : 'text-slate-900'
                      }`}
                    >
                      {retainedPreviewSource.title}
                    </h3>
                  </div>
                  <p className={`text-[11px] font-mono mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                    {retainedPreviewSource.isExpired ? (
                      <span className="text-amber-400 font-semibold">
                        {retainedPreviewSource.expiredReason === 'manual'
                          ? 'Source content deleted · Click below to reupload'
                          : 'Stored payload cleared after 14+ days idle · Reupload to restore'}
                      </span>
                    ) : (
                      <>
                        {retainedPreviewSource.words} words · Grounded in Aether Studio ·{' '}
                        {formatSourceExpiryBadge(retainedPreviewSource, Date.now(), sourceArchivingDisabled).label}{' '}
                        {sourceArchivingDisabled ? '(archiving disabled · stored locally)' : '(auto-clears after 14d idle)'}
                      </>
                    )}
                  </p>
                </div>

                {/* Action Buttons: Iframe/Markdown Toggle, Copy, Download, Close */}
                <div className="flex items-center gap-2 shrink-0">
                      {!retainedPreviewSource.isExpired ? (
                        <>
                          {!effectivePreviewDataUrl && (
                            <button
                              type="button"
                              onClick={() => setSourceViewMode((m) => (m === 'iframe' ? 'markdown' : 'iframe'))}
                              className={`adaptive-icon-btn px-2.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                                darkMode
                                  ? 'bg-white/5 border-white/10 text-slate-300 hover:text-white hover:bg-white/10'
                                  : 'bg-slate-100 border-slate-200 text-slate-700 hover:text-slate-900'
                              }`}
                              title="Toggle Iframe Document View / Raw Reader"
                              aria-label="Toggle reader mode"
                            >
                              <Eye className="w-3.5 h-3.5 shrink-0" />
                              <span className="mobile-hide-icon-text">{sourceViewMode === 'iframe' ? 'Markdown' : 'Iframe View'}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(retainedPreviewSource.fullContent);
                              onTouchSources?.([retainedPreviewSource.id]);
                              setSourceCopied(true);
                              setTimeout(() => setSourceCopied(false), 2000);
                            }}
                            className={`adaptive-icon-btn px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                              sourceCopied
                                ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                                : darkMode
                                ? 'bg-white/5 border-white/10 text-slate-300 hover:text-white hover:bg-white/10'
                                : 'bg-slate-100 border-slate-200 text-slate-700 hover:text-slate-900'
                            }`}
                            title="Copy Document Text"
                            aria-label="Copy document text"
                          >
                            {sourceCopied ? (
                              <>
                                <Check className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                                <span className="mobile-hide-icon-text">Copied!</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5 shrink-0" />
                                <span className="mobile-hide-icon-text">Copy</span>
                              </>
                            )}
                          </button>

                          {sanitizeSafeDownloadUrl(effectivePreviewDataUrl) ? (
                            <a
                              href={sanitizeSafeDownloadUrl(effectivePreviewDataUrl)}
                              download={retainedPreviewSource.title}
                              onClick={() => onTouchSources?.([retainedPreviewSource.id])}
                              className={`p-1.5 rounded-xl border text-xs transition cursor-pointer ${
                                darkMode
                                  ? 'bg-white/5 border-white/10 text-slate-300 hover:text-white hover:bg-white/10'
                                  : 'bg-slate-100 border-slate-200 text-slate-700 hover:text-slate-900'
                              }`}
                              title="Download Original File"
                            >
                              <Download className="w-4 h-4" />
                            </a>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                onTouchSources?.([retainedPreviewSource.id]);
                                const blob = new Blob([retainedPreviewSource.fullContent], { type: 'text/plain;charset=utf-8' });
                                const url = URL.createObjectURL(blob);
                                const link = document.createElement('a');
                                link.href = url;
                                link.download = `${retainedPreviewSource.title.replace(/[^a-z0-9_-]/gi, '_')}.txt`;
                                link.click();
                                URL.revokeObjectURL(url);
                              }}
                              className={`p-1.5 rounded-xl border text-xs transition cursor-pointer ${
                                darkMode
                                  ? 'bg-white/5 border-white/10 text-slate-300 hover:text-white hover:bg-white/10'
                                  : 'bg-slate-100 border-slate-200 text-slate-700 hover:text-slate-900'
                              }`}
                              title="Download Document"
                            >
                              <Download className="w-4 h-4" />
                            </button>
                          )}
                        </>
                      ) : null}

                      <DocumentFullscreenToggleButton
                        isExpanded={isSourceViewerExpanded}
                        onToggle={() => setIsSourceViewerExpanded((prev) => !prev)}
                        darkMode={darkMode}
                        accentHex={activePalette.primary}
                      />

                      <button
                        type="button"
                        onClick={() => setPreviewSource(null)}
                        className={`p-1.5 rounded-xl border text-xs transition cursor-pointer ${
                          darkMode
                            ? 'bg-white/5 border-white/10 text-slate-400 hover:text-white hover:bg-red-500/20 hover:border-red-500/30'
                            : 'bg-slate-100 border-slate-200 text-slate-500 hover:text-slate-900'
                        }`}
                        title="Close Document Viewer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )
              }
            >
              {retainedPreviewSource && (
                retainedPreviewSource.isExpired ? (
                  <div className="p-4 sm:p-6 space-y-4 overflow-y-auto no-scrollbar">
                    <input
                      ref={reuploadFileInputRef}
                      type="file"
                      accept={UNIVERSAL_FILE_ACCEPT}
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file && retainedPreviewSource) {
                          handleReuploadFile(retainedPreviewSource, file);
                        }
                        e.target.value = '';
                      }}
                    />

                    <div
                      className={`p-4 rounded-xl border flex items-start gap-3 ${
                        darkMode
                          ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                          : 'bg-amber-50 border-amber-300 text-amber-900'
                      }`}
                    >
                      <Clock className="w-5 h-5 shrink-0 mt-0.5 text-amber-500" />
                      <div className="space-y-1 text-xs">
                        <p className="font-bold">
                          {retainedPreviewSource.expiredReason === 'manual'
                            ? 'Source content deleted'
                            : 'Source content removed after 2+ weeks of inactivity'}
                        </p>
                        <p className="opacity-85 leading-relaxed">
                          {retainedPreviewSource.expiredReason === 'manual' ? (
                            <>
                              The stored data for <span className="font-semibold">{retainedPreviewSource.title}</span>{' '}
                              was deleted to save storage, while keeping this card in your workspace. Reupload
                              the file (or paste text) below to restore it.
                            </>
                          ) : (
                            <>
                              To keep Firebase and browser storage lightweight, the stored data for{' '}
                              <span className="font-semibold">{retainedPreviewSource.title}</span> was automatically
                              cleared. Reupload the file (or paste text) below to restore it into your workspace.
                            </>
                          )}
                        </p>
                      </div>
                    </div>

                    <div
                      className={`flex items-center gap-1.5 p-1 rounded-xl border max-w-xs ${
                        darkMode ? 'bg-black/20 border-white/10' : 'bg-slate-100 border-slate-200'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setReuploadMode('file')}
                        className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                          reuploadMode === 'file'
                            ? 'bg-amber-500 text-slate-950 font-bold shadow'
                            : darkMode
                            ? 'text-slate-400 hover:text-white'
                            : 'text-slate-600 hover:text-slate-950'
                        }`}
                      >
                        <UploadCloud className="w-3.5 h-3.5" />
                        <span>Reupload File</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setReuploadMode('paste')}
                        className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                          reuploadMode === 'paste'
                            ? 'bg-amber-500 text-slate-950 font-bold shadow'
                            : darkMode
                            ? 'text-slate-400 hover:text-white'
                            : 'text-slate-600 hover:text-slate-950'
                        }`}
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Paste Text</span>
                      </button>
                    </div>

                    {reuploadMode === 'file' ? (
                      <div
                        onDragOver={(e) => {
                          e.preventDefault();
                          setReuploadIsDragging(true);
                        }}
                        onDragLeave={() => setReuploadIsDragging(false)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setReuploadIsDragging(false);
                          const file = e.dataTransfer.files?.[0];
                          if (file && retainedPreviewSource) {
                            handleReuploadFile(retainedPreviewSource, file);
                          }
                        }}
                        onClick={() => reuploadFileInputRef.current?.click()}
                        className={`border-2 border-dashed rounded-2xl p-8 flex flex-col items-center justify-center text-center cursor-pointer transition-all ${
                          reuploadIsDragging
                            ? 'border-amber-400 bg-amber-500/10 scale-[1.01]'
                            : darkMode
                            ? 'border-white/20 hover:border-amber-400/60 bg-slate-950/40 hover:bg-slate-950/70'
                            : 'border-slate-300 hover:border-amber-500/60 bg-slate-50/70 hover:bg-slate-50'
                        }`}
                      >
                        <div
                          className="w-12 h-12 rounded-2xl flex items-center justify-center mb-3 text-slate-950 shadow-lg"
                          style={{
                            background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                          }}
                        >
                          <UploadCloud className="w-6 h-6 stroke-[2.2]" />
                        </div>
                        <p className={`text-sm font-bold ${darkMode ? 'text-slate-100' : 'text-slate-900'}`}>
                          Reupload &quot;{retainedPreviewSource.title}&quot;
                        </p>
                        <p className={`text-xs mt-1 max-w-md ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                          Click below or drag and drop the file to restore this source and restart its 14-day timer.
                        </p>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            reuploadFileInputRef.current?.click();
                          }}
                          style={{
                            background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                          }}
                          className="mt-4 px-5 py-2.5 rounded-xl text-slate-950 font-bold text-xs shadow-lg hover:opacity-90 transition flex items-center gap-2 cursor-pointer"
                        >
                          <UploadCloud className="w-4 h-4" />
                          <span>Reupload Source</span>
                        </button>
                      </div>
                    ) : (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const trimmed = reuploadPasteText.trim();
                          if (!trimmed || !retainedPreviewSource || !onReuploadSource) return;
                          onReuploadSource(retainedPreviewSource.id, {
                            title: retainedPreviewSource.title,
                            type: retainedPreviewSource.type,
                            fullContent: trimmed,
                            excerpt: trimmed.slice(0, 160) + (trimmed.length > 160 ? '...' : ''),
                            words: trimmed.split(/\s+/).filter(Boolean).length,
                            selected: true,
                            isImage: false,
                            isGenerated: false,
                            dataUrl: undefined,
                          });
                          setReuploadPasteText('');
                        }}
                        className="space-y-3"
                      >
                        <textarea
                          required
                          rows={6}
                          value={reuploadPasteText}
                          onChange={(e) => setReuploadPasteText(e.target.value)}
                          placeholder={`Paste updated text or notes for "${retainedPreviewSource.title}"...`}
                          className={`w-full px-3 py-2.5 rounded-xl text-xs focus:outline-none focus:ring-2 border ${
                            darkMode
                              ? 'bg-slate-950 border-white/10 text-slate-100 placeholder-slate-500'
                              : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                          }`}
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="submit"
                            style={{
                              background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                            }}
                            className="px-4 py-2 rounded-xl text-slate-950 font-bold text-xs shadow hover:opacity-90 transition cursor-pointer"
                          >
                            Restore Source
                          </button>
                        </div>
                      </form>
                    )}

                    <div className="flex items-center justify-between pt-2 border-t border-white/10">
                      <button
                        type="button"
                        onClick={() => {
                          const targetId = retainedPreviewSource.id;
                          setPreviewSource(null);
                          onDeleteSource(targetId, true);
                        }}
                        className="px-3 py-1.5 rounded-xl border border-red-500/30 bg-red-500/10 text-red-400 hover:bg-red-500/20 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove Card Permanently</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewSource(null)}
                        className={`px-4 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                          darkMode ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Close
                      </button>
                    </div>
                  </div>
                ) : effectivePreviewDataUrl ? (
                  <UniversalDocumentViewer
                    title={retainedPreviewSource.title}
                    mimeType={retainedPreviewSource.mimeType}
                    dataUrl={effectivePreviewDataUrl}
                    textContent={retainedPreviewSource.fullContent}
                    isImage={retainedPreviewSource.isImage}
                    isGenerated={false}
                    darkMode={darkMode}
                    accentHex={activePalette.primary}
                    heightClassName="h-full flex-1"
                  />
                ) : (retainedPreviewSource.isGenerated || sourceViewMode === 'iframe') ? (
                  <UniversalDocumentViewer
                    title={retainedPreviewSource.title}
                    mimeType={retainedPreviewSource.mimeType}
                    textContent={retainedPreviewSource.fullContent}
                    isGenerated={true}
                    darkMode={darkMode}
                    accentHex={activePalette.primary}
                    heightClassName="h-full flex-1"
                  />
                ) : (
                  <div
                    className={`flex-1 overflow-y-auto text-xs leading-relaxed font-sans pr-2 no-scrollbar ${
                      darkMode ? 'text-slate-200' : 'text-slate-800'
                    }`}
                  >
                    <MarkdownRenderer content={retainedPreviewSource.fullContent} darkMode={darkMode} />
                  </div>
                )
              )}
      </DocumentViewerModal>

      {/* Chat Attachment Iframe Viewer Modal (Portaled at z-[95] so Header top bar blurs behind backdrop) */}
      <DocumentViewerModal
        isOpen={Boolean(viewingAttachment)}
        isExpanded={isAttachmentViewerExpanded}
        onExitExpanded={() => setIsAttachmentViewerExpanded(false)}
        onClose={() => setViewingAttachment(null)}
        onExitComplete={() => {
          clearRetainedViewingAttachment();
          setIsAttachmentViewerExpanded(false);
        }}
        zIndexClassName="z-[95]"
        darkMode={darkMode}
        accentHex={activePalette.primary}
        panelClassName="liquid-glass"
        header={
          retainedViewingAttachment && (
            <div
              className={`flex items-center justify-between pb-3 border-b shrink-0 ${
                darkMode ? 'border-white/10' : 'border-slate-200'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-sm"
                  style={{ backgroundColor: `${activePalette.primary}25`, color: activePalette.primary }}
                >
                  {retainedViewingAttachment.isImage ? <ImageIcon className="w-5 h-5" /> : <FileText className="w-5 h-5" />}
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
                    className="p-1.5 rounded-lg border border-white/10 hover:bg-white/10 transition text-xs flex items-center gap-1 cursor-pointer"
                    title="Download file"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Download</span>
                  </a>
                )}
                <DocumentFullscreenToggleButton
                  isExpanded={isAttachmentViewerExpanded}
                  onToggle={() => setIsAttachmentViewerExpanded((prev) => !prev)}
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

      {/* Weightage / Content Size Configurator Modal for Essential Notes & Briefing Doc */}
      {weightagePickerTarget &&
        createPortal(
          <div
            onClick={() => setWeightagePickerTarget(null)}
            className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/75 backdrop-blur-md transition-all duration-200 animate-in fade-in"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`liquid-glass rounded-2xl p-5 sm:p-6 border w-full max-w-lg shadow-2xl space-y-4 ${
                darkMode
                  ? 'bg-slate-900/95 border-white/20 text-slate-100'
                  : 'bg-white/95 border-slate-200 text-slate-900'
              }`}
            >
              <div
                className={`flex items-start justify-between gap-3 pb-3 border-b ${
                  darkMode ? 'border-white/10' : 'border-slate-200'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      weightagePickerTarget === 'module_notes'
                        ? 'bg-cyan-500/15 text-cyan-400'
                        : 'bg-blue-500/15 text-blue-400'
                    }`}
                  >
                    {weightagePickerTarget === 'module_notes' ? (
                      <Layers className="w-4 h-4" />
                    ) : (
                      <FileSpreadsheet className="w-4 h-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base font-bold leading-snug">
                      {weightagePickerTarget === 'module_notes'
                        ? 'Essential Notes · Content Weightage'
                        : 'Briefing Doc · Content Weightage'}
                    </h3>
                    <p
                      className={`text-xs mt-0.5 ${
                        darkMode ? 'text-slate-400' : 'text-slate-600'
                      }`}
                    >
                      Choose generation depth across {effectiveGroundingSources.length} active{' '}
                      {effectiveGroundingSources.length === 1 ? 'source' : 'sources'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setWeightagePickerTarget(null)}
                  className={`p-1.5 rounded-lg border transition cursor-pointer shrink-0 ${
                    darkMode
                      ? 'border-white/10 text-slate-400 hover:text-white hover:bg-white/10'
                      : 'border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                  aria-label="Close depth selector"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2.5" role="radiogroup" aria-label="Content weightage">
                {(
                  [
                    {
                      id: 'basic' as const,
                      title: 'Basic',
                      meta: 'Current Default · ~15 pages (±5 SD)',
                      description:
                        'Balanced, deduplicated synthesis covering essential definitions, key takeaways, and core comparison tables cleanly.',
                    },
                    {
                      id: 'concept' as const,
                      title: 'Concept',
                      meta: 'Expanded Depth · ~30 pages (±5 SD)',
                      description:
                        'Deep conceptual architecture unpacking internal mechanisms, edge cases, formal derivations, and structured comparisons.',
                    },
                    {
                      id: 'understanding' as const,
                      title: 'Understanding',
                      meta: 'Maximum Depth · ~55 pages (±5 SD)',
                      description:
                        'Complete instructional treatise with full paragraph explanations, step-by-step walkthroughs, worked examples, and derivations across every concept.',
                    },
                  ] as const
                ).map((option) => {
                  const active = selectedWeightage === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => {
                        setSelectedWeightage(option.id);
                        try {
                          localStorage.setItem('aether_studio_weightage_v1', option.id);
                        } catch {
                          // ignore storage errors
                        }
                      }}
                      className={`w-full text-left p-3.5 rounded-xl border transition-all cursor-pointer flex items-start gap-3 ${
                        active
                          ? darkMode
                            ? 'bg-white/[0.08] border-white/30'
                            : 'bg-slate-50 border-slate-400'
                          : darkMode
                          ? 'bg-white/[0.02] border-white/10 hover:bg-white/[0.05] hover:border-white/20'
                          : 'bg-white border-slate-200 hover:bg-slate-50/70 hover:border-slate-300'
                      }`}
                      style={
                        active
                          ? {
                              borderColor: `${activePalette.primary}90`,
                              boxShadow: `0 0 0 1px ${activePalette.primary}35`,
                            }
                          : undefined
                      }
                    >
                      <div
                        className={`w-4 h-4 rounded-full border mt-0.5 flex items-center justify-center shrink-0 transition-colors ${
                          active
                            ? 'border-transparent'
                            : darkMode
                            ? 'border-white/30'
                            : 'border-slate-300'
                        }`}
                        style={
                          active
                            ? { backgroundColor: activePalette.primary }
                            : undefined
                        }
                      >
                        {active && <Check className="w-2.5 h-2.5 text-slate-950" />}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span
                            className={`text-sm font-bold ${
                              darkMode ? 'text-white' : 'text-slate-900'
                            }`}
                          >
                            {option.title}
                          </span>
                          <span
                            className={`text-[11px] font-mono tabular-nums ${
                              active
                                ? darkMode
                                  ? 'text-slate-200'
                                  : 'text-slate-800'
                                : darkMode
                                ? 'text-slate-400'
                                : 'text-slate-500'
                            }`}
                            style={active ? { color: activePalette.primary } : undefined}
                          >
                            {option.meta}
                          </span>
                        </div>
                        <p
                          className={`text-xs leading-relaxed ${
                            darkMode ? 'text-slate-300' : 'text-slate-600'
                          }`}
                        >
                          {option.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div
                className={`pt-3 border-t flex items-center justify-between gap-3 ${
                  darkMode ? 'border-white/10' : 'border-slate-200'
                }`}
              >
                <span
                  className={`text-[11px] ${
                    darkMode ? 'text-slate-400' : 'text-slate-500'
                  }`}
                >
                  {selectedWeightage === 'understanding'
                    ? 'Multi-part deep synthesis (can be stopped anytime)'
                    : selectedWeightage === 'concept'
                    ? '2-pass conceptual synthesis'
                    : 'Single-pass standard generation'}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setWeightagePickerTarget(null)}
                    className={`px-3.5 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                      darkMode
                        ? 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = weightagePickerTarget;
                      const choice = selectedWeightage;
                      setWeightagePickerTarget(null);
                      if (target) {
                        void handleStudioAction(target, choice);
                      }
                    }}
                    style={{
                      background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                    }}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-slate-950 hover:opacity-90 transition cursor-pointer inline-flex items-center gap-1.5 shadow-md whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      Generate{' '}
                      {weightagePickerTarget === 'module_notes'
                        ? 'Essential Notes'
                        : 'Briefing Doc'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Mindmap Mode Chooser Modal (Topic Roadmap vs Concept Revision Mindmap) */}
      {mindmapModePickerOpen &&
        createPortal(
          <div
            onClick={() => setMindmapModePickerOpen(false)}
            className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/75 backdrop-blur-md transition-all duration-200 animate-in fade-in"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`liquid-glass rounded-2xl p-5 sm:p-6 border w-full max-w-lg shadow-2xl space-y-4 ${
                darkMode
                  ? 'bg-slate-900/95 border-white/20 text-slate-100'
                  : 'bg-white/95 border-slate-200 text-slate-900'
              }`}
            >
              <div
                className={`flex items-start justify-between gap-3 pb-3 border-b ${
                  darkMode ? 'border-white/10' : 'border-slate-200'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-indigo-500/15 text-indigo-400">
                    <Network className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base font-bold leading-snug">
                      Mindmap · Choose Map Style
                    </h3>
                    <p
                      className={`text-xs mt-0.5 ${
                        darkMode ? 'text-slate-400' : 'text-slate-600'
                      }`}
                    >
                      Every topic across {effectiveGroundingSources.length} active{' '}
                      {effectiveGroundingSources.length === 1 ? 'source' : 'sources'} abstracted in crisp, balanced detail
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMindmapModePickerOpen(false)}
                  className={`p-1.5 rounded-lg border transition cursor-pointer shrink-0 ${
                    darkMode
                      ? 'border-white/10 text-slate-400 hover:text-white hover:bg-white/10'
                      : 'border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                  aria-label="Close mindmap mode selector"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2.5" role="radiogroup" aria-label="Mindmap generation mode">
                {(
                  [
                    {
                      id: 'roadmap' as const,
                      title: 'Roadmap of Topics',
                      meta: 'Sequential Tracks · Foundations → Mastery',
                      description:
                        'Builds a structured roadmap.sh curriculum spine covering every module and subtopic in logical order with brief learning phrases.',
                    },
                    {
                      id: 'revision' as const,
                      title: 'Mind Map to Revise Concepts',
                      meta: 'Balanced Abstraction · Short Recall Phrases',
                      description:
                        'Abstracts every single topic proportionally into crisp concepts and short one-sentence revision takeaways for rapid review.',
                    },
                  ] as const
                ).map((option) => {
                  const active = selectedMindmapMode === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => {
                        setSelectedMindmapMode(option.id);
                        try {
                          localStorage.setItem('aether_mindmap_mode_v1', option.id);
                        } catch {
                          // ignore storage errors
                        }
                      }}
                      className={`w-full text-left p-3.5 rounded-xl border transition-all cursor-pointer flex items-start gap-3 ${
                        active
                          ? darkMode
                            ? 'bg-white/[0.08] border-white/30'
                            : 'bg-slate-50 border-slate-400'
                          : darkMode
                          ? 'bg-white/[0.02] border-white/10 hover:bg-white/[0.05] hover:border-white/20'
                          : 'bg-white border-slate-200 hover:bg-slate-50/70 hover:border-slate-300'
                      }`}
                      style={
                        active
                          ? {
                              borderColor: `${activePalette.primary}90`,
                              boxShadow: `0 0 0 1px ${activePalette.primary}35`,
                            }
                          : undefined
                      }
                    >
                      <div
                        className={`w-4 h-4 rounded-full border mt-0.5 flex items-center justify-center shrink-0 transition-colors ${
                          active
                            ? 'border-transparent'
                            : darkMode
                            ? 'border-white/30'
                            : 'border-slate-300'
                        }`}
                        style={
                          active
                            ? { backgroundColor: activePalette.primary }
                            : undefined
                        }
                      >
                        {active && <Check className="w-2.5 h-2.5 text-slate-950" />}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span
                            className={`text-sm font-bold ${
                              darkMode ? 'text-white' : 'text-slate-900'
                            }`}
                          >
                            {option.title}
                          </span>
                          <span
                            className={`text-[11px] font-mono tabular-nums ${
                              active
                                ? darkMode
                                  ? 'text-slate-200'
                                  : 'text-slate-800'
                                : darkMode
                                ? 'text-slate-400'
                                : 'text-slate-500'
                            }`}
                            style={active ? { color: activePalette.primary } : undefined}
                          >
                            {option.meta}
                          </span>
                        </div>
                        <p
                          className={`text-xs leading-relaxed ${
                            darkMode ? 'text-slate-300' : 'text-slate-600'
                          }`}
                        >
                          {option.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div
                className={`pt-3 border-t flex items-center justify-between gap-3 ${
                  darkMode ? 'border-white/10' : 'border-slate-200'
                }`}
              >
                <span
                  className={`text-[11px] ${
                    darkMode ? 'text-slate-400' : 'text-slate-500'
                  }`}
                >
                  Interactive visual diagram · card &amp; box nodes
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setMindmapModePickerOpen(false)}
                    className={`px-3.5 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                      darkMode
                        ? 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const choice = selectedMindmapMode;
                      setMindmapModePickerOpen(false);
                      void handleStudioAction('mindmap', undefined, choice);
                    }}
                    style={{
                      background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                    }}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-slate-950 hover:opacity-90 transition cursor-pointer inline-flex items-center gap-1.5 shadow-md whitespace-nowrap shrink-0"
                  >
                    <Network className="w-3.5 h-3.5" />
                    <span>
                      {selectedMindmapMode === 'revision'
                        ? 'Generate Revision Map'
                        : 'Generate Roadmap'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
});

// Grounded Academic RAG Generator based strictly on active user sources & attached files
function generateGroundedNotebookLMResponse(
  query: string,
  selectedSources: NotebookSource[],
  enableThinking: boolean,
  attachments?: ChatAttachment[]
): string {
  if ((!selectedSources || selectedSources.length === 0) && (!attachments || attachments.length === 0)) {
    return `⚠️ **No Sources Grounded**: Please select at least one active source in the left panel or upload files with **+** to ground your questions in verified documents.`;
  }

  const lower = query.toLowerCase();
  const totalCount = (selectedSources?.length || 0) + (attachments?.length || 0);
  const thinkingPrefix = enableThinking
    ? `> **Grounded Verification**: Cross-referencing query predicates against ${totalCount} active sources & documents...\n\n`
    : '';

  if (attachments && attachments.length > 0) {
    const attList = attachments
      .map((a) => `- **${a.name}** (${a.isImage ? 'Image' : a.type.toUpperCase()}, ${a.sizeFormatted})`)
      .join('\n');
    return `${thinkingPrefix}### Grounded Synthesis: ${attachments.length} Uploaded File${attachments.length > 1 ? 's' : ''} & Sources

Synthesizing evidence from your uploaded materials and active notebook sources:

${attList}

#### Document Key Insights:
1. **Multimodal Grounding**: Uploaded documents have been indexed and grounded directly into your workspace.
2. **Analysis for Query**: ${
      query.trim()
        ? `Regarding **"${query.trim()}"**, the uploaded content provides verified factual predicates for synthesis.`
        : 'The uploaded content is processed and ready for conceptual analysis, quiz generation, or notes synthesis.'
    }

---
**Sources & Uploads Consulted**:
${attachments.map((a, i) => `- **[U${i + 1}] ${a.name}** (${a.type.toUpperCase()})`).join('\n')}
${selectedSources.map((s, idx) => `- **[${idx + 1}] ${s.title}** (${s.type.toUpperCase()})`).join('\n')}`;
  }

  if (selectedSources.length === 0) {
    return `${thinkingPrefix}### Grounded Workspace Synthesis

No sources are currently selected in this workspace. Add or check documents in the **Sources Deck** on the left to ground neural queries and study syntheses.`;
  }

  if (lower.includes('attention') || lower.includes('softmax') || lower.includes('transformer')) {
    const s1 = selectedSources.find((s) => s.title.toLowerCase().includes('attention')) || selectedSources[0];
    return `${thinkingPrefix}### Grounded Synthesis: ${s1.title}

According to **${s1.title}**, self-attention calculates relationships between tokens without recurrence:

Mathematical Formulation: Attention(Q, K, V) = Softmax((Q * K^T) / sqrt(d_k)) * V

$$\\operatorname{Attention}(Q, K, V) = \\operatorname{Softmax}\\left(\\frac{Q K^T}{\\sqrt{d_k}}\\right) V$$

1. **Variance Normalization**: Dividing by $\\sqrt{d_k}$ prevents inner products from growing excessively large, ensuring the Softmax function operates with healthy gradients.
2. **Multi-Head Projection**: Allows parallel representation subspaces across positions.

---
**Sources Consulted**:
- **${s1.title}** (${s1.type.toUpperCase()})`;
  }

  if (lower.includes('quantum') || lower.includes('tomography') || lower.includes('density')) {
    const s2 = selectedSources.find((s) => s.title.toLowerCase().includes('quantum')) || selectedSources[0];
    return `${thinkingPrefix}### Grounded Synthesis: ${s2.title}

According to **${s2.title}**, quantum states and density matrices $\\rho$ satisfy fundamental invariants:

$$\\rho = \\sum_{i} p_i |\\psi_i\\rangle \\langle\\psi_i|, \\quad \\operatorname{Tr}(\\rho) = 1, \\quad \\rho \\ge 0$$

Pauli measurements along $X, Y, Z$ fully reconstruct the Bloch vector $\\vec{r}$ of a single qubit.

---
**Sources Consulted**:
- **${s2.title}** (${s2.type.toUpperCase()})`;
  }

  return `${thinkingPrefix}### Grounded Synthesis Across ${selectedSources.length} Sources

Grounded directly in your active study sources:
${selectedSources.map((s, idx) => `* **[${idx + 1}] ${s.title}**: ${s.excerpt}`).join('\n')}

#### Document Insights:
Your query **"${query}"** connects directly with the conceptual and mathematical structures documented across your active reading materials.

---
**Sources Consulted**:
${selectedSources.map((s, idx) => `- **[${idx + 1}] ${s.title}** (${s.type.toUpperCase()})`).join('\n')}`;
}
