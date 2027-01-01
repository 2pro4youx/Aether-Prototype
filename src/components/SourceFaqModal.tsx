import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  HelpCircle,
  Check,
  CheckCircle2,
  XCircle,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Loader2,
  Code2,
  Play,
  RotateCcw,
  Sparkles,
  Download,
  Save,
  Copy,
  NotebookPen,
  FileSpreadsheet,
  SlidersHorizontal,
  BookOpen,
  AlertTriangle,
  Minus,
  Plus,
  Square,
  ArrowUp,
  Trash2,
} from 'lucide-react';
import { ColorPalette } from '../types';
import {
  FaqQuestionItem,
  FaqQuestionType,
  FaqDifficultyMix,
  SourceFaqConfig,
  SourceFaqSession,
  FAQ_TYPE_META,
  serializeFaqSessionToMarkdown,
} from '../types/faq';
import { CodeEditor, renderHighlightedTokens } from '../utils/codeHighlighter';
import {
  CodingTestCaseEvaluation,
  evaluateCodeAgainstTestCases,
} from '../utils/codeRunner';
import { MarkdownRenderer } from './MarkdownRenderer';
import { EclipseMoonIcon } from './EclipseMoonIcon';
import { getAgentDisplayNames } from '../utils/personalization';
import { getReadableAccentTextColor } from '../utils/contrastUtils';
import { getBlurTransitionTimings, useBlurTransitionSpeed } from '../utils/blurTransitionSpeed';
import { useLowEndMode } from '../utils/lowEndMode';
import { callGeminiChat, isAbortError } from '../utils/geminiClient';

interface SourceFaqModalProps {
  isOpen: boolean;
  onClose: () => void;
  darkMode: boolean;
  activePalette: ColorPalette;
  workspaceTitle: string;
  activeSources: Array<{ id?: string; title: string; content: string }>;
  selectedModelId: string;
  onGenerateFaq: (config: SourceFaqConfig, signal?: AbortSignal) => Promise<SourceFaqSession>;
  initialSession?: SourceFaqSession | null;
  onPreviewPdf?: (session: SourceFaqSession, markdown: string) => void;
  onDownloadPdf?: (session: SourceFaqSession, markdown: string) => void;
  onSendToOneNote?: (session: SourceFaqSession, markdown: string) => void;
  onSaveToSources?: (session: SourceFaqSession, markdown: string) => void;
}

const ALL_FAQ_TYPES: FaqQuestionType[] = [
  'mcq',
  'msq',
  'tf',
  'ar',
  'fib',
  'qna',
  'case_study',
  'coding',
];

const SIZE_PRESETS = [5, 10, 15, 20, 30, 50];

const CODING_LANG_OPTIONS = [
  { id: 'auto', label: 'Auto (From Sources)' },
  { id: 'python', label: 'Python 3' },
  { id: 'cpp', label: 'C++ (GCC)' },
  { id: 'c', label: 'C (GCC)' },
  { id: 'javascript', label: 'JavaScript' },
  { id: 'bash', label: 'Bash' },
];

const DIFFICULTY_MIX_OPTIONS: Array<{
  id: FaqDifficultyMix;
  label: string;
  hint: string;
}> = [
  {
    id: 'balanced',
    label: 'Balanced (Easy → Hard)',
    hint: 'Foundational checkpoints paired with vast cross-source synthesis',
  },
  {
    id: 'challenge',
    label: 'Hard & Vast Focus',
    hint: 'Heavy synthesis, edge cases & deep architecture with core anchors',
  },
  {
    id: 'foundation',
    label: 'Foundations First',
    hint: 'Concept clarity & intuition builders first, scaling up cleanly',
  },
];

const MODAL_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const SourceFaqModal: React.FC<SourceFaqModalProps> = ({
  isOpen,
  onClose,
  darkMode,
  activePalette,
  workspaceTitle,
  activeSources,
  selectedModelId,
  onGenerateFaq,
  initialSession = null,
  onPreviewPdf,
  onDownloadPdf,
  onSendToOneNote,
  onSaveToSources,
}) => {
  const [blurSpeed] = useBlurTransitionSpeed();
  const isLowEndMode = useLowEndMode();
  const { eclipseName } = useMemo(() => getAgentDisplayNames(), []);
  const blurTimings = useMemo(() => getBlurTransitionTimings(blurSpeed), [blurSpeed]);
  const accentText = useMemo(
    () => getReadableAccentTextColor(activePalette.primary, darkMode),
    [activePalette.primary, darkMode]
  );

  // Configurator State
  const [selectedTypes, setSelectedTypes] = useState<FaqQuestionType[]>([
    'mcq',
    'msq',
    'tf',
    'ar',
    'fib',
    'qna',
    'case_study',
  ]);
  const [faqCount, setFaqCount] = useState<number>(8);
  const [difficultyMix, setDifficultyMix] = useState<FaqDifficultyMix>('balanced');
  const [codingLanguage, setCodingLanguage] = useState<string>('auto');

  // Session & Interactive Answer State
  const [session, setSession] = useState<SourceFaqSession | null>(initialSession);
  const [viewMode, setViewMode] = useState<'configure' | 'session'>(
    initialSession ? 'session' : 'configure'
  );
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [generateError, setGenerateError] = useState<string>('');
  const faqAbortRef = useRef<AbortController | null>(null);

  // Per-question user responses & reveal state
  const [mcqDrafts, setMcqDrafts] = useState<Record<string, number>>({});
  const [msqDrafts, setMsqDrafts] = useState<Record<string, number[]>>({});
  const [tfDrafts, setTfDrafts] = useState<Record<string, boolean>>({});
  const [fibDrafts, setFibDrafts] = useState<Record<string, string[]>>({});
  const [submittedObjective, setSubmittedObjective] = useState<Record<string, boolean>>({});

  const [qnaNotes, setQnaNotes] = useState<Record<string, string>>({});
  const [qnaRevealed, setQnaRevealed] = useState<Record<string, boolean>>({});
  const [caseSubRevealed, setCaseSubRevealed] = useState<Record<string, boolean>>({});

  // Floating Horizontal Eclipse Agent Dock (stays synchronized directly below Quiz without closing Quiz)
  interface QuizEclipseMessage {
    id: string;
    role: 'user' | 'model';
    content: string;
    questionLabel?: string;
  }
  const [eclipseDockOpen, setEclipseDockOpen] = useState<boolean>(false);
  const [eclipseMessages, setEclipseMessages] = useState<QuizEclipseMessage[]>([]);
  const [eclipseInput, setEclipseInput] = useState<string>('');
  const [eclipseLoading, setEclipseLoading] = useState<boolean>(false);
  const [eclipseFocusedTopic, setEclipseFocusedTopic] = useState<string>('');
  const eclipseMessagesEndRef = useRef<HTMLDivElement | null>(null);
  const eclipseRequestTokenRef = useRef<number>(0);
  const eclipseInputRef = useRef<HTMLTextAreaElement | null>(null);

  // Coding IDE & Hidden Tests State
  const [codingCodeMap, setCodingCodeMap] = useState<Record<string, string>>({});
  const [codingLangMap, setCodingLangMap] = useState<Record<string, string>>({});
  const [sampleEvalMap, setSampleEvalMap] = useState<Record<string, CodingTestCaseEvaluation>>({});
  const [hiddenEvalMap, setHiddenEvalMap] = useState<Record<string, CodingTestCaseEvaluation>>({});
  const [evalRunningId, setEvalRunningId] = useState<string | null>(null);
  const [evalProgressText, setEvalProgressText] = useState<string>('');
  const [inspectedHiddenIndex, setInspectedHiddenIndex] = useState<Record<string, number | null>>({});
  const [optimalRevealed, setOptimalRevealed] = useState<Record<string, boolean>>({});

  // Footer export feedback
  const [copiedMd, setCopiedMd] = useState(false);
  const [savedSourcesFlag, setSavedSourcesFlag] = useState(false);
  const [sentOneNoteFlag, setSentOneNoteFlag] = useState(false);

  const resetInteractionMaps = useCallback((nextSession: SourceFaqSession | null) => {
    setActiveIndex(0);
    setMcqDrafts({});
    setMsqDrafts({});
    setTfDrafts({});
    setFibDrafts({});
    setSubmittedObjective({});
    setQnaNotes({});
    setQnaRevealed({});
    setCaseSubRevealed({});
    setSampleEvalMap({});
    setHiddenEvalMap({});
    setInspectedHiddenIndex({});
    setOptimalRevealed({});
    setCopiedMd(false);
    setSavedSourcesFlag(false);
    setSentOneNoteFlag(false);

    if (nextSession) {
      const initCode: Record<string, string> = {};
      const initLang: Record<string, string> = {};
      nextSession.questions.forEach((q) => {
        if (q.type === 'coding') {
          initCode[q.id] = q.starterCode || '';
          initLang[q.id] = q.codingLanguage || q.optimalSolution?.language || 'python';
        }
      });
      setCodingCodeMap(initCode);
      setCodingLangMap(initLang);
    } else {
      setCodingCodeMap({});
      setCodingLangMap({});
    }
  }, []);

  // Sync incoming initialSession when modal opens or switches saved creation
  useEffect(() => {
    if (!isOpen) {
      eclipseRequestTokenRef.current += 1;
      setEclipseLoading(false);
      setEclipseDockOpen(false);
      return;
    }
    setGenerateError('');
    setEclipseDockOpen(false);
    setEclipseMessages([]);
    setEclipseInput('');
    setEclipseFocusedTopic('');
    if (initialSession) {
      setSession(initialSession);
      setViewMode('session');
      resetInteractionMaps(initialSession);
    } else {
      setSession(null);
      setViewMode('configure');
      resetInteractionMaps(null);
    }
  }, [isOpen, initialSession, resetInteractionMaps]);

  // Capture Escape when floating horizontal Eclipse dock is open so Esc dismisses Eclipse first without closing Quiz
  useEffect(() => {
    if (!isOpen || !eclipseDockOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        eclipseRequestTokenRef.current += 1;
        setEclipseLoading(false);
        setEclipseDockOpen(false);
      }
    };
    window.addEventListener('keydown', handleEsc, true);
    return () => window.removeEventListener('keydown', handleEsc, true);
  }, [isOpen, eclipseDockOpen]);

  useEffect(() => {
    if (eclipseDockOpen) {
      eclipseMessagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [eclipseDockOpen, eclipseMessages, eclipseLoading]);

  const toggleQuestionType = (t: FaqQuestionType) => {
    setSelectedTypes((prev) => {
      if (prev.includes(t)) {
        if (prev.length === 1) return prev;
        return prev.filter((item) => item !== t);
      }
      return [...prev, t];
    });
  };

  // Abort any running FAQ generation when modal closes
  useEffect(() => {
    if (!isOpen && faqAbortRef.current) {
      faqAbortRef.current.abort();
      faqAbortRef.current = null;
      setIsGenerating(false);
    }
  }, [isOpen]);

  const handleStopGenerate = useCallback(() => {
    if (faqAbortRef.current) {
      faqAbortRef.current.abort();
      faqAbortRef.current = null;
    }
    setIsGenerating(false);
  }, []);

  const handleStartGenerate = async () => {
    if (isGenerating || activeSources.length === 0) return;
    faqAbortRef.current?.abort();
    const controller = new AbortController();
    faqAbortRef.current = controller;
    setGenerateError('');
    setIsGenerating(true);
    try {
      const generated = await onGenerateFaq(
        {
          types: selectedTypes,
          count: faqCount,
          difficultyMix,
          codingLanguage,
        },
        controller.signal
      );
      if (controller.signal.aborted) return;
      if (!generated?.questions?.length) {
        throw new Error('No questions were returned by the model. Please try again.');
      }
      setSession(generated);
      resetInteractionMaps(generated);
      setViewMode('session');
    } catch (err) {
      if (controller.signal.aborted || isAbortError(err)) {
        return;
      }
      setGenerateError(
        err instanceof Error ? err.message : 'Unable to generate Quiz right now.'
      );
    } finally {
      if (faqAbortRef.current === controller) {
        faqAbortRef.current = null;
      }
      setIsGenerating(false);
    }
  };

  const activeQuestion: FaqQuestionItem | null =
    session && session.questions[activeIndex] ? session.questions[activeIndex] : null;

  const buildQuestionContextSummary = useCallback((q: FaqQuestionItem) => {
    const typeLabel = FAQ_TYPE_META[q.type]?.label || q.type.toUpperCase();
    const lines: string[] = [`Question Type: ${typeLabel} · Topic: ${q.topic}`];
    if (q.type === 'ar') {
      if (q.assertion) lines.push(`Assertion (A): ${q.assertion}`);
      if (q.reason) lines.push(`Reason (R): ${q.reason}`);
    }
    if (q.casePassage) lines.push(`Scenario:\n${q.casePassage.slice(0, 1200)}`);
    if (q.codingTitle) lines.push(`Coding Problem: ${q.codingTitle}`);
    if (q.prompt) lines.push(`Prompt:\n${q.prompt}`);
    if (q.options && q.options.length > 0 && (q.type === 'mcq' || q.type === 'msq' || q.type === 'ar')) {
      lines.push(
        `Options:\n${q.options
          .map((opt, idx) => `${String.fromCharCode(65 + idx)}. ${opt}`)
          .join('\n')}`
      );
    }
    if (q.subQuestions && q.subQuestions.length > 0) {
      lines.push(
        `Sub-questions:\n${q.subQuestions.map((sq, idx) => `${idx + 1}. ${sq.prompt}`).join('\n')}`
      );
    }
    return lines.join('\n\n');
  }, []);

  const sendInlineEclipseMessage = useCallback(
    async (
      rawUserPrompt: string,
      opts?: {
        displayUserText?: string;
        questionRef?: FaqQuestionItem | null;
        extraInstruction?: string;
      }
    ) => {
      const trimmed = rawUserPrompt.trim();
      if (!trimmed) return;
      const targetQuestion = opts?.questionRef ?? activeQuestion;
      const qLabel = targetQuestion
        ? `Q${(session?.questions.findIndex((item) => item.id === targetQuestion.id) ?? activeIndex) + 1} · ${targetQuestion.topic}`
        : workspaceTitle;

      const userMsg: QuizEclipseMessage = {
        id: `eq-u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'user',
        content: opts?.displayUserText || trimmed,
        questionLabel: qLabel,
      };

      const nextHistory: Array<{ role: 'user' | 'assistant'; content: string }> = eclipseMessages
        .slice(-8)
        .map((m) => ({
          role: m.role === 'model' ? 'assistant' : 'user',
          content: m.content,
        }));

      setEclipseDockOpen(true);
      setEclipseFocusedTopic(qLabel);
      setEclipseMessages((prev) => [...prev, userMsg]);
      setEclipseInput('');
      setEclipseLoading(true);

      const reqToken = ++eclipseRequestTokenRef.current;

      try {
        const questionContext = targetQuestion ? buildQuestionContextSummary(targetQuestion) : '';
        const compositePrompt = questionContext
          ? `[Active Quiz Question Context]\n${questionContext}\n\n[Student Request]\n${trimmed}`
          : trimmed;

        const res = await callGeminiChat({
          message: compositePrompt,
          rawUserMessage: trimmed,
          model: selectedModelId || 'gemini-3.5-flash-lite',
          enableThinking: true,
          sources: activeSources.map((s) => ({ title: s.title, content: s.content })),
          history: nextHistory,
          systemInstructionExtra: [
            `You are ${eclipseName}, integrated directly below an active interactive Quiz ("${workspaceTitle}").`,
            'Give crisp, high-clarity, source-grounded tutoring in clean Markdown/KaTeX.',
            'Explain the core intuition, step-by-step reasoning, and common pitfalls cleanly without unnecessary filler.',
            opts?.extraInstruction || '',
          ]
            .filter(Boolean)
            .join(' '),
          agentContext: {
            agentName: eclipseName,
            surface: 'eclipse',
            workspaceName: workspaceTitle,
            activeModel: selectedModelId,
            hasSources: activeSources.length > 0,
            hasOneNote: false,
          },
        });

        if (eclipseRequestTokenRef.current !== reqToken) return;
        const replyText =
          (res.reply || '').trim() ||
          res.error ||
          'Unable to reach Eclipse right now. Please try again.';
        setEclipseMessages((prev) => [
          ...prev,
          {
            id: `eq-m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            role: 'model',
            content: replyText,
            questionLabel: qLabel,
          },
        ]);
      } catch (err) {
        if (eclipseRequestTokenRef.current !== reqToken) return;
        setEclipseMessages((prev) => [
          ...prev,
          {
            id: `eq-e-${Date.now()}`,
            role: 'model',
            content:
              err instanceof Error
                ? `⚠️ ${err.message}`
                : '⚠️ Unable to generate a response right now.',
            questionLabel: qLabel,
          },
        ]);
      } finally {
        if (eclipseRequestTokenRef.current === reqToken) {
          setEclipseLoading(false);
        }
      }
    },
    [
      activeIndex,
      activeQuestion,
      activeSources,
      buildQuestionContextSummary,
      eclipseMessages,
      eclipseName,
      selectedModelId,
      session?.questions,
      workspaceTitle,
    ]
  );

  const handleStopEclipse = useCallback(() => {
    eclipseRequestTokenRef.current += 1;
    setEclipseLoading(false);
  }, []);

  // Open floating horizontal Eclipse Agent directly below the Quiz without closing Quiz
  const handleAskEclipseForQuestion = useCallback(
    (q: FaqQuestionItem, style: 'full' | 'hint' | 'steps' = 'full') => {
      const qNum = (session?.questions.findIndex((item) => item.id === q.id) ?? activeIndex) + 1;
      const typeLabel = FAQ_TYPE_META[q.type]?.label || q.type.toUpperCase();
      const requestLine =
        style === 'hint'
          ? `Give me a concise directional hint for Q${qNum} (${typeLabel}: ${q.topic}) without immediately giving away the final answer.`
          : style === 'steps'
          ? `Break down Q${qNum} (${typeLabel}: ${q.topic}) step by step and point out the key trap to watch out for.`
          : `Walk me through Q${qNum} (${typeLabel}: ${q.topic}) — explain the core intuition, reasoning, and key pitfalls clearly.`;
      void sendInlineEclipseMessage(requestLine, {
        displayUserText:
          style === 'hint'
            ? `Hint for Q${qNum} · ${q.topic}`
            : style === 'steps'
            ? `Step-by-step for Q${qNum} · ${q.topic}`
            : `Explain Q${qNum} · ${q.topic}`,
        questionRef: q,
        extraInstruction:
          style === 'hint'
            ? 'Provide only a helpful conceptual nudge / hint — DO NOT reveal the final option or exact blank answer.'
            : undefined,
      });
    },
    [activeIndex, sendInlineEclipseMessage, session?.questions]
  );

  const normalizeBlankAnswer = (raw: string): string =>
    raw
      .trim()
      .toLowerCase()
      .replace(/[`'".,;:!?()[\]{}]/g, '')
      .replace(/\s+/g, ' ');

  const isBlankSlotCorrect = useCallback((q: FaqQuestionItem, slotIdx: number, userVal: string): boolean => {
    const cleanedUser = normalizeBlankAnswer(userVal);
    if (!cleanedUser) return false;
    const expectedList = q.blankAnswers && q.blankAnswers.length > 0 ? q.blankAnswers : q.answer ? [q.answer] : [];
    const primaryExpected = expectedList[slotIdx] ?? expectedList[0] ?? '';
    const acceptable = q.acceptableAnswers?.[slotIdx] || [];
    const candidates = [primaryExpected, ...acceptable].map(normalizeBlankAnswer).filter(Boolean);
    return candidates.includes(cleanedUser);
  }, []);

  const isQuestionCorrect = useCallback(
    (q: FaqQuestionItem): boolean | null => {
      if (q.type === 'coding') {
        const he = hiddenEvalMap[q.id];
        if (!he) return null;
        return !he.compileError && he.total > 0 && he.passedCount === he.total;
      }
      if (!submittedObjective[q.id]) return null;
      if (q.type === 'mcq' || q.type === 'ar') {
        return mcqDrafts[q.id] === (q.correctIndex ?? 0);
      }
      if (q.type === 'tf') {
        return tfDrafts[q.id] === Boolean(q.correctBoolean);
      }
      if (q.type === 'fib') {
        const expectedCount = Math.max(1, (q.blankAnswers || []).length);
        const userValues = fibDrafts[q.id] || [];
        for (let i = 0; i < expectedCount; i++) {
          if (!isBlankSlotCorrect(q, i, userValues[i] || '')) return false;
        }
        return true;
      }
      if (q.type === 'msq') {
        const picked = [...(msqDrafts[q.id] || [])].sort((a, b) => a - b);
        const expected = [...(q.correctIndices || [])].sort((a, b) => a - b);
        return (
          picked.length === expected.length &&
          picked.every((val, idx) => val === expected[idx])
        );
      }
      return null;
    },
    [submittedObjective, mcqDrafts, tfDrafts, fibDrafts, msqDrafts, hiddenEvalMap, isBlankSlotCorrect]
  );

  const sessionStats = useMemo(() => {
    if (!session) return { graded: 0, correct: 0 };
    let graded = 0;
    let correct = 0;
    session.questions.forEach((q) => {
      const verdict = isQuestionCorrect(q);
      if (verdict !== null) {
        graded += 1;
        if (verdict) correct += 1;
      }
    });
    return { graded, correct };
  }, [session, isQuestionCorrect]);

  const handleRunSampleTests = async (q: FaqQuestionItem) => {
    if (evalRunningId) return;
    const cases = q.sampleTestCases || [];
    if (!cases.length) return;
    const code = codingCodeMap[q.id] ?? q.starterCode ?? '';
    const lang = codingLangMap[q.id] || q.codingLanguage || 'python';
    setEvalRunningId(`sample:${q.id}`);
    setEvalProgressText(`Running ${cases.length} sample tests...`);
    try {
      const res = await evaluateCodeAgainstTestCases(code, lang, cases, (done, total) => {
        setEvalProgressText(`Running sample ${done}/${total}...`);
      });
      setSampleEvalMap((prev) => ({ ...prev, [q.id]: res }));
    } finally {
      setEvalRunningId(null);
      setEvalProgressText('');
    }
  };

  const handleRunHiddenTests = async (q: FaqQuestionItem) => {
    if (evalRunningId) return;
    const cases = (q.hiddenTestCases || []).slice(0, 12);
    if (!cases.length) return;
    const code = codingCodeMap[q.id] ?? q.starterCode ?? '';
    const lang = codingLangMap[q.id] || q.codingLanguage || 'python';
    setEvalRunningId(`hidden:${q.id}`);
    setEvalProgressText(`Checking against ${cases.length} hidden test cases...`);
    setInspectedHiddenIndex((prev) => ({ ...prev, [q.id]: null }));
    try {
      const res = await evaluateCodeAgainstTestCases(code, lang, cases, (done, total) => {
        setEvalProgressText(`Evaluating hidden test ${done}/${total}...`);
      });
      setHiddenEvalMap((prev) => ({ ...prev, [q.id]: res }));
    } finally {
      setEvalRunningId(null);
      setEvalProgressText('');
    }
  };

  const sessionMarkdown = useMemo(
    () => (session ? serializeFaqSessionToMarkdown(session) : ''),
    [session]
  );

  if (typeof document === 'undefined') return null;

  const surfacePanelClass = darkMode
    ? 'bg-slate-950/92 border-white/15 text-slate-100 shadow-2xl shadow-black/75'
    : 'bg-white/95 border-slate-200/90 text-slate-900 shadow-2xl shadow-slate-900/15';

  const subtleCardClass = darkMode
    ? 'bg-white/[0.03] border-white/10'
    : 'bg-slate-50/80 border-slate-200/90';

  const mutedTextClass = darkMode ? 'text-slate-400' : 'text-slate-600';

  const renderConfigurator = () => (
    <motion.div
      key="configure"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.24, ease: MODAL_EASE }}
      className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 sm:p-6 space-y-6"
    >
      {/* Question Type Matrix */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider">Question Types</h4>
            <p className={`text-xs mt-0.5 ${mutedTextClass}`}>
              Choose formats to mix across {activeSources.length} grounded source
              {activeSources.length === 1 ? '' : 's'}
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setSelectedTypes(ALL_FAQ_TYPES)}
              className={`px-2.5 py-1 rounded-lg border font-medium transition cursor-pointer ${
                darkMode
                  ? 'border-white/10 bg-white/5 hover:bg-white/10 text-slate-200'
                  : 'border-slate-200 bg-slate-100 hover:bg-slate-200 text-slate-800'
              }`}
            >
              Select All ({ALL_FAQ_TYPES.length})
            </button>
            <button
              type="button"
              onClick={() =>
                setSelectedTypes(['mcq', 'msq', 'tf', 'ar', 'fib', 'qna', 'case_study'])
              }
              className={`px-2.5 py-1 rounded-lg border font-medium transition cursor-pointer ${
                darkMode
                  ? 'border-white/10 bg-white/5 hover:bg-white/10 text-slate-300'
                  : 'border-slate-200 bg-white hover:bg-slate-100 text-slate-700'
              }`}
            >
              Conceptual Focus
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {ALL_FAQ_TYPES.map((t) => {
            const meta = FAQ_TYPE_META[t];
            const isSelected = selectedTypes.includes(t);
            return (
              <motion.button
                key={t}
                type="button"
                whileTap={{ scale: 0.985 }}
                onClick={() => toggleQuestionType(t)}
                aria-pressed={isSelected}
                className={`relative text-left p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                  isSelected
                    ? darkMode
                      ? 'bg-white/[0.08] border-white/30'
                      : 'bg-slate-900/[0.04] border-slate-400'
                    : darkMode
                    ? 'bg-white/[0.02] border-white/10 hover:border-white/20 text-slate-400'
                    : 'bg-white border-slate-200 hover:border-slate-300 text-slate-600'
                }`}
                style={
                  isSelected
                    ? {
                        borderColor: `${activePalette.primary}80`,
                        boxShadow: `inset 0 0 0 1px ${activePalette.primary}25`,
                      }
                    : undefined
                }
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-xs font-bold font-mono tracking-wide"
                    style={isSelected ? { color: accentText } : undefined}
                  >
                    {meta.shortLabel}
                  </span>
                  <span
                    className={`w-4 h-4 rounded flex items-center justify-center border transition-colors ${
                      isSelected ? 'text-slate-950 border-transparent' : darkMode ? 'border-white/20' : 'border-slate-300'
                    }`}
                    style={isSelected ? { backgroundColor: activePalette.primary } : undefined}
                  >
                    {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                  </span>
                </div>
                <div>
                  <div
                    className={`text-xs font-semibold ${
                      isSelected
                        ? darkMode
                          ? 'text-white'
                          : 'text-slate-900'
                        : ''
                    }`}
                  >
                    {meta.label}
                  </div>
                  <p className={`text-[11px] leading-snug mt-0.5 ${mutedTextClass}`}>
                    {meta.description}
                  </p>
                </div>
              </motion.button>
            );
          })}
        </div>
      </div>

      {/* Size of Quiz + Topic Coverage Mix */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Size of Quiz */}
        <div className={`rounded-xl border p-4 space-y-3.5 ${subtleCardClass}`}>
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider">Size of Quiz</h4>
              <p className={`text-xs mt-0.5 ${mutedTextClass}`}>
                Adjust count in steps or pick a preset (1–50)
              </p>
            </div>
            <div
              className="px-2.5 py-1 rounded-lg border text-xs font-mono font-bold tabular-nums"
              style={{
                borderColor: `${activePalette.primary}45`,
                backgroundColor: `${activePalette.primary}14`,
                color: accentText,
              }}
            >
              {faqCount} {faqCount === 1 ? 'Question' : 'Questions'}
            </div>
          </div>

          {/* Primary Segmented Incrementation Bar: -5 | -1 | [Count] | +1 | +5 */}
          <div className="flex items-center gap-2">
            <div
              className={`flex-1 grid grid-cols-5 rounded-xl border overflow-hidden divide-x ${
                darkMode
                  ? 'border-white/15 bg-slate-900/85 divide-white/10'
                  : 'border-slate-300 bg-white divide-slate-200'
              }`}
            >
              <button
                type="button"
                disabled={faqCount <= 1}
                onClick={() => setFaqCount((c) => Math.max(1, c - 5))}
                aria-label="Decrease by 5 questions"
                className={`py-2 text-xs font-mono font-bold transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                  darkMode ? 'hover:bg-white/10 text-slate-300' : 'hover:bg-slate-100 text-slate-700'
                }`}
              >
                -5
              </button>
              <button
                type="button"
                disabled={faqCount <= 1}
                onClick={() => setFaqCount((c) => Math.max(1, c - 1))}
                aria-label="Decrease by 1 question"
                className={`py-2 flex items-center justify-center transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                  darkMode ? 'hover:bg-white/10 text-slate-200' : 'hover:bg-slate-100 text-slate-800'
                }`}
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <div className="flex items-center justify-center">
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={faqCount}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val)) {
                      setFaqCount(Math.min(50, Math.max(1, Math.round(val))));
                    }
                  }}
                  aria-label="Custom Quiz count"
                  className="w-full py-2 text-center bg-transparent text-xs font-mono font-bold focus:outline-none tabular-nums"
                  style={{ color: accentText }}
                />
              </div>
              <button
                type="button"
                disabled={faqCount >= 50}
                onClick={() => setFaqCount((c) => Math.min(50, c + 1))}
                aria-label="Increase by 1 question"
                className={`py-2 flex items-center justify-center transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                  darkMode ? 'hover:bg-white/10 text-slate-200' : 'hover:bg-slate-100 text-slate-800'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={faqCount >= 50}
                onClick={() => setFaqCount((c) => Math.min(50, c + 5))}
                aria-label="Increase by 5 questions"
                className={`py-2 text-xs font-mono font-bold transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                  darkMode ? 'hover:bg-white/10 text-slate-300' : 'hover:bg-slate-100 text-slate-700'
                }`}
              >
                +5
              </button>
            </div>
          </div>

          {/* Fine Range Scrubber */}
          <div className="flex items-center gap-2.5">
            <span className={`text-[10px] font-mono tabular-nums ${mutedTextClass}`}>1</span>
            <input
              type="range"
              min={1}
              max={50}
              step={1}
              value={faqCount}
              onChange={(e) => setFaqCount(Number(e.target.value))}
              aria-label="Quiz question count slider"
              className="flex-1 h-1.5 rounded-full appearance-none cursor-pointer"
              style={{
                accentColor: activePalette.primary,
                background: `linear-gradient(to right, ${activePalette.primary} 0%, ${activePalette.primary} ${Math.round(
                  ((faqCount - 1) / 49) * 100
                )}%, ${darkMode ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.12)'} ${Math.round(
                  ((faqCount - 1) / 49) * 100
                )}%, ${darkMode ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.12)'} 100%)`,
              }}
            />
            <span className={`text-[10px] font-mono tabular-nums ${mutedTextClass}`}>50</span>
          </div>

          {/* Evenly Distributed Quick Presets */}
          <div className="grid grid-cols-6 gap-1.5">
            {SIZE_PRESETS.map((preset) => {
              const active = faqCount === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setFaqCount(preset)}
                  className={`py-1.5 rounded-lg border text-xs font-mono font-bold transition cursor-pointer tabular-nums text-center ${
                    active
                      ? 'text-slate-950 border-transparent shadow-xs'
                      : darkMode
                      ? 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/10'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                  style={active ? { backgroundColor: activePalette.primary } : undefined}
                >
                  {preset}
                </button>
              );
            })}
          </div>
        </div>

        {/* Difficulty & Topic Breadth */}
        <div className={`rounded-xl border p-4 space-y-3 ${subtleCardClass}`}>
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider">Topic & Difficulty Mix</h4>
            <p className={`text-xs mt-0.5 ${mutedTextClass}`}>
              Covers vast &amp; hard synthesis alongside easy essentials with zero duplicates
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {DIFFICULTY_MIX_OPTIONS.map((opt) => {
              const active = difficultyMix === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDifficultyMix(opt.id)}
                  title={opt.hint}
                  className={`p-2.5 rounded-lg border text-left transition cursor-pointer ${
                    active
                      ? darkMode
                        ? 'bg-white/[0.09] text-white'
                        : 'bg-slate-900/[0.05] text-slate-950'
                      : darkMode
                      ? 'bg-white/[0.02] border-white/10 text-slate-400 hover:border-white/20'
                      : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                  }`}
                  style={
                    active ? { borderColor: `${activePalette.primary}90` } : undefined
                  }
                >
                  <div className="text-xs font-semibold leading-tight">{opt.label}</div>
                  <div className={`text-[10.5px] leading-snug mt-1 ${mutedTextClass}`}>
                    {opt.hint}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Coding IDE Language Selector (when Coding Questions enabled) */}
      <AnimatePresence initial={false}>
        {selectedTypes.includes('coding') && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2, ease: MODAL_EASE }}
            className="overflow-hidden"
          >
            <div className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3 ${subtleCardClass}`}>
              <div className="flex items-center gap-2.5">
                <div
                  className="p-2 rounded-lg"
                  style={{ backgroundColor: `${activePalette.primary}1a`, color: accentText }}
                >
                  <Code2 className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold">Coding Challenge IDE &amp; 12 Hidden Tests</h4>
                  <p className={`text-[11px] ${mutedTextClass}`}>
                    Includes Problem Spec, Operations, Sample Cases, Open VS Code IDE &amp; 12 verified hidden test cases
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className={`text-xs font-medium ${mutedTextClass}`}>Language:</span>
                <select
                  value={codingLanguage}
                  onChange={(e) => setCodingLanguage(e.target.value)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-semibold focus:outline-none cursor-pointer ${
                    darkMode
                      ? 'bg-slate-900 border-white/15 text-slate-100'
                      : 'bg-white border-slate-300 text-slate-900'
                  }`}
                >
                  {CODING_LANG_OPTIONS.map((langOpt) => (
                    <option key={langOpt.id} value={langOpt.id}>
                      {langOpt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {generateError && (
        <div
          role="alert"
          className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
            darkMode
              ? 'bg-rose-500/10 border-rose-500/35 text-rose-200'
              : 'bg-rose-50 border-rose-300 text-rose-900'
          }`}
        >
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <div className="leading-relaxed">{generateError}</div>
        </div>
      )}

      {/* Grounded Sources Note & Generate CTA */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
        <div className={`text-xs flex items-center gap-2 min-w-0 ${mutedTextClass}`}>
          <BookOpen className="w-3.5 h-3.5 shrink-0" style={{ color: accentText }} />
          <span className="truncate">
            Grounded strictly in {activeSources.length} active source
            {activeSources.length === 1 ? '' : 's'}
            {activeSources.length > 0 ? ` (${activeSources[0].title}${activeSources.length > 1 ? ` +${activeSources.length - 1} more` : ''})` : ''}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {isGenerating && (
            <button
              type="button"
              onClick={handleStopGenerate}
              className="px-4 py-2.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/45 text-rose-300 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
              title="Stop Quiz generation"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Stop</span>
            </button>
          )}
          <button
            type="button"
            disabled={isGenerating || activeSources.length === 0}
            onClick={() => void handleStartGenerate()}
            style={{
              background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
            }}
            className="px-5 py-2.5 rounded-xl text-slate-950 font-bold text-xs shadow-lg flex items-center gap-2 hover:opacity-95 active:scale-[0.98] transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Building {faqCount} Quiz Questions...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Generate Quiz ({faqCount})</span>
              </>
            )}
          </button>
        </div>
      </div>
    </motion.div>
  );

  const renderObjectiveOptions = (q: FaqQuestionItem) => {
    const isMulti = q.type === 'msq';
    const isSubmitted = Boolean(submittedObjective[q.id]);
    const selectedSingle = mcqDrafts[q.id];
    const selectedMulti = msqDrafts[q.id] || [];
    const expectedSet = new Set(q.correctIndices || []);
    const canSubmit = isMulti ? selectedMulti.length > 0 : selectedSingle !== undefined;
    const verdict = isQuestionCorrect(q);

    return (
      <div className="space-y-4">
        {q.type === 'ar' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className={`p-3.5 rounded-xl border ${subtleCardClass}`}>
              <div className="text-[11px] font-bold uppercase tracking-wider mb-1.5" style={{ color: accentText }}>
                Assertion (A)
              </div>
              <div className="text-xs sm:text-sm leading-relaxed">
                <MarkdownRenderer content={q.assertion || ''} darkMode={darkMode} />
              </div>
            </div>
            <div className={`p-3.5 rounded-xl border ${subtleCardClass}`}>
              <div className="text-[11px] font-bold uppercase tracking-wider mb-1.5" style={{ color: accentText }}>
                Reason (R)
              </div>
              <div className="text-xs sm:text-sm leading-relaxed">
                <MarkdownRenderer content={q.reason || ''} darkMode={darkMode} />
              </div>
            </div>
          </div>
        )}

        <div className="space-y-2">
          {isMulti && (
            <div className={`text-xs font-medium ${mutedTextClass}`}>
              Select all options that apply, then verify your answer.
            </div>
          )}

          {(q.options || []).map((opt, idx) => {
            const letter = String.fromCharCode(65 + idx);
            const isPicked = isMulti ? selectedMulti.includes(idx) : selectedSingle === idx;
            const isRightOption = isMulti
              ? expectedSet.has(idx)
              : idx === (q.correctIndex ?? 0);

            let stateClasses = darkMode
              ? 'bg-white/[0.03] border-white/12 hover:bg-white/[0.07] hover:border-white/25'
              : 'bg-white border-slate-200 hover:border-slate-400 hover:bg-slate-50';

            if (!isSubmitted && isPicked) {
              stateClasses = darkMode
                ? 'bg-white/[0.09] border-white/40'
                : 'bg-slate-900/[0.05] border-slate-600';
            } else if (isSubmitted) {
              if (isRightOption && isPicked) {
                stateClasses = darkMode
                  ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-100'
                  : 'bg-emerald-50 border-emerald-500 text-emerald-950';
              } else if (isRightOption && !isPicked) {
                stateClasses = darkMode
                  ? 'bg-emerald-500/10 border-emerald-400/40 text-emerald-200'
                  : 'bg-emerald-50/70 border-emerald-400 text-emerald-900';
              } else if (!isRightOption && isPicked) {
                stateClasses = darkMode
                  ? 'bg-rose-500/15 border-rose-400/50 text-rose-100'
                  : 'bg-rose-50 border-rose-500 text-rose-950';
              } else {
                stateClasses = darkMode
                  ? 'bg-white/[0.02] border-white/5 opacity-60'
                  : 'bg-slate-50 border-slate-200 opacity-65';
              }
            }

            return (
              <motion.button
                key={idx}
                type="button"
                whileTap={{ scale: isSubmitted ? 1 : 0.99 }}
                disabled={isSubmitted}
                onClick={() => {
                  if (isSubmitted) return;
                  if (isMulti) {
                    setMsqDrafts((prev) => {
                      const cur = prev[q.id] || [];
                      return {
                        ...prev,
                        [q.id]: cur.includes(idx) ? cur.filter((x) => x !== idx) : [...cur, idx],
                      };
                    });
                  } else {
                    setMcqDrafts((prev) => ({ ...prev, [q.id]: idx }));
                  }
                }}
                style={
                  !isSubmitted && isPicked ? { borderColor: activePalette.primary } : undefined
                }
                className={`w-full p-3.5 rounded-xl border text-left transition-all flex items-start gap-3 ${
                  isSubmitted ? 'cursor-default' : 'cursor-pointer'
                } ${stateClasses}`}
              >
                <span
                  className={`w-6 h-6 rounded-md border flex items-center justify-center text-xs font-mono font-bold shrink-0 mt-0.5 transition-colors ${
                    isSubmitted && isRightOption
                      ? 'bg-emerald-500 text-white border-emerald-500'
                      : isSubmitted && isPicked && !isRightOption
                      ? 'bg-rose-500 text-white border-rose-500'
                      : !isSubmitted && isPicked
                      ? 'text-slate-950 border-transparent'
                      : darkMode
                      ? 'bg-white/5 border-white/15 text-slate-300'
                      : 'bg-slate-100 border-slate-300 text-slate-700'
                  }`}
                  style={
                    !isSubmitted && isPicked
                      ? { backgroundColor: activePalette.primary }
                      : undefined
                  }
                >
                  {isSubmitted && isRightOption ? (
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  ) : isSubmitted && isPicked && !isRightOption ? (
                    <X className="w-3.5 h-3.5 stroke-[3]" />
                  ) : (
                    letter
                  )}
                </span>

                <div className="flex-1 min-w-0 text-xs sm:text-sm leading-relaxed">
                  <MarkdownRenderer content={opt} darkMode={darkMode} />
                </div>

                {isSubmitted && isRightOption && !isPicked && (
                  <span className="text-[11px] font-semibold text-emerald-400 shrink-0 mt-0.5">
                    Expected
                  </span>
                )}
              </motion.button>
            );
          })}
        </div>

        {/* Action Row + Dual-Coded Verification Feedback */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          {!isSubmitted ? (
            <button
              type="button"
              disabled={!canSubmit}
              onClick={() => setSubmittedObjective((prev) => ({ ...prev, [q.id]: true }))}
              style={{
                background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
              }}
              className="px-4 py-2 rounded-xl text-slate-950 font-bold text-xs shadow transition hover:opacity-95 active:scale-[0.98] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Check Answer</span>
            </button>
          ) : (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, ease: MODAL_EASE }}
              className="w-full space-y-3"
            >
              <div
                className={`p-3.5 rounded-xl border space-y-2 ${
                  verdict
                    ? darkMode
                      ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-100'
                      : 'bg-emerald-50 border-emerald-300 text-emerald-950'
                    : darkMode
                    ? 'bg-rose-500/10 border-rose-500/35 text-rose-100'
                    : 'bg-rose-50 border-rose-300 text-rose-950'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold">
                    {verdict ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>Correct</span>
                      </>
                    ) : (
                      <>
                        <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                        <span>
                          Incorrect — Correct{' '}
                          {isMulti
                            ? `Options: ${(q.correctIndices || [])
                                .map((i) => String.fromCharCode(65 + i))
                                .join(', ')}`
                            : `Option: ${String.fromCharCode(65 + (q.correctIndex ?? 0))}`}
                        </span>
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSubmittedObjective((prev) => ({ ...prev, [q.id]: false }));
                    }}
                    className={`text-[11px] font-medium px-2 py-0.5 rounded transition cursor-pointer ${
                      darkMode ? 'hover:bg-white/10 text-slate-300' : 'hover:bg-black/5 text-slate-700'
                    }`}
                  >
                    Retry
                  </button>
                </div>

                {q.explanation && (
                  <div className="text-xs sm:text-sm leading-relaxed pt-1 border-t border-current/10">
                    <MarkdownRenderer content={q.explanation} darkMode={darkMode} />
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </div>
      </div>
    );
  };

  const renderTrueFalse = (q: FaqQuestionItem) => {
    const picked = tfDrafts[q.id];
    const isSubmitted = Boolean(submittedObjective[q.id]);
    const verdict = isQuestionCorrect(q);

    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {([true, false] as const).map((boolVal) => {
            const label = boolVal ? 'True' : 'False';
            const isPicked = picked === boolVal;
            const isExpected = Boolean(q.correctBoolean) === boolVal;

            let cls = darkMode
              ? 'bg-white/[0.03] border-white/15 hover:bg-white/[0.08]'
              : 'bg-white border-slate-200 hover:border-slate-400';
            if (isSubmitted) {
              if (isExpected) {
                cls = darkMode
                  ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-100'
                  : 'bg-emerald-50 border-emerald-500 text-emerald-950';
              } else if (isPicked && !isExpected) {
                cls = darkMode
                  ? 'bg-rose-500/15 border-rose-400/50 text-rose-100'
                  : 'bg-rose-50 border-rose-500 text-rose-950';
              } else {
                cls = darkMode ? 'bg-white/[0.02] border-white/5 opacity-60' : 'bg-slate-50 opacity-65';
              }
            }

            return (
              <motion.button
                key={label}
                type="button"
                whileTap={{ scale: isSubmitted ? 1 : 0.98 }}
                disabled={isSubmitted}
                onClick={() => {
                  setTfDrafts((prev) => ({ ...prev, [q.id]: boolVal }));
                  setSubmittedObjective((prev) => ({ ...prev, [q.id]: true }));
                }}
                className={`p-4 rounded-xl border font-bold text-sm flex items-center justify-between transition cursor-pointer disabled:cursor-default ${cls}`}
              >
                <span>{label}</span>
                {isSubmitted && isExpected && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                )}
                {isSubmitted && isPicked && !isExpected && (
                  <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                )}
              </motion.button>
            );
          })}
        </div>

        {isSubmitted && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: MODAL_EASE }}
            className={`p-3.5 rounded-xl border space-y-2 ${
              verdict
                ? darkMode
                  ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-100'
                  : 'bg-emerald-50 border-emerald-300 text-emerald-950'
                : darkMode
                ? 'bg-rose-500/10 border-rose-500/35 text-rose-100'
                : 'bg-rose-50 border-rose-300 text-rose-950'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold">
                {verdict ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Correct ({q.correctBoolean ? 'True' : 'False'})</span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>Incorrect — Expected {q.correctBoolean ? 'True' : 'False'}</span>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSubmittedObjective((prev) => ({ ...prev, [q.id]: false }))}
                className={`text-[11px] font-medium px-2 py-0.5 rounded transition cursor-pointer ${
                  darkMode ? 'hover:bg-white/10 text-slate-300' : 'hover:bg-black/5 text-slate-700'
                }`}
              >
                Retry
              </button>
            </div>
            {q.explanation && (
              <div className="text-xs sm:text-sm leading-relaxed pt-1 border-t border-current/10">
                <MarkdownRenderer content={q.explanation} darkMode={darkMode} />
              </div>
            )}
          </motion.div>
        )}
      </div>
    );
  };

  const renderFillInBlank = (q: FaqQuestionItem) => {
    const expectedList =
      q.blankAnswers && q.blankAnswers.length > 0 ? q.blankAnswers : q.answer ? [q.answer] : ['answer'];
    const draftValues = fibDrafts[q.id] || [];
    const isSubmitted = Boolean(submittedObjective[q.id]);
    const verdict = isQuestionCorrect(q);
    const canSubmit = expectedList.every((_, idx) => Boolean((draftValues[idx] || '').trim()));

    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {expectedList.map((expectedAns, slotIdx) => {
            const val = draftValues[slotIdx] || '';
            const slotRight = isSubmitted ? isBlankSlotCorrect(q, slotIdx, val) : null;
            return (
              <div key={slotIdx} className="space-y-1.5">
                <label
                  htmlFor={`quiz-fib-${q.id}-${slotIdx}`}
                  className={`block text-[11px] font-mono font-bold uppercase tracking-wider ${mutedTextClass}`}
                >
                  {expectedList.length > 1 ? `Blank ${slotIdx + 1}` : 'Your Answer'}
                </label>
                <input
                  id={`quiz-fib-${q.id}-${slotIdx}`}
                  type="text"
                  disabled={isSubmitted}
                  value={val}
                  onChange={(e) => {
                    const next = [...draftValues];
                    next[slotIdx] = e.target.value;
                    setFibDrafts((prev) => ({ ...prev, [q.id]: next }));
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && canSubmit && !isSubmitted) {
                      e.preventDefault();
                      setSubmittedObjective((prev) => ({ ...prev, [q.id]: true }));
                    }
                  }}
                  placeholder={`Type exact term${expectedList.length > 1 ? ` #${slotIdx + 1}` : ''}...`}
                  className={`w-full rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm font-medium focus:outline-none transition ${
                    isSubmitted
                      ? slotRight
                        ? darkMode
                          ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-100'
                          : 'bg-emerald-50 border-emerald-500 text-emerald-950'
                        : darkMode
                        ? 'bg-rose-500/15 border-rose-400/50 text-rose-100'
                        : 'bg-rose-50 border-rose-500 text-rose-950'
                      : darkMode
                      ? 'bg-white/[0.04] border-white/15 text-slate-100 placeholder:text-slate-500 focus:border-white/35'
                      : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-slate-500'
                  }`}
                />
                {isSubmitted && !slotRight && (
                  <div className="text-[11px] font-medium text-emerald-400">
                    Expected: <span className="font-mono font-bold">{expectedAns}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          {!isSubmitted ? (
            <button
              type="button"
              disabled={!canSubmit}
              onClick={() => setSubmittedObjective((prev) => ({ ...prev, [q.id]: true }))}
              style={{
                background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
              }}
              className="px-4 py-2 rounded-xl text-slate-950 font-bold text-xs shadow transition hover:opacity-95 active:scale-[0.98] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Check Blank{expectedList.length > 1 ? 's' : ''}</span>
            </button>
          ) : (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, ease: MODAL_EASE }}
              className="w-full"
            >
              <div
                className={`p-3.5 rounded-xl border space-y-2 ${
                  verdict
                    ? darkMode
                      ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-100'
                      : 'bg-emerald-50 border-emerald-300 text-emerald-950'
                    : darkMode
                    ? 'bg-rose-500/10 border-rose-500/35 text-rose-100'
                    : 'bg-rose-50 border-rose-300 text-rose-950'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold">
                    {verdict ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>Correct</span>
                      </>
                    ) : (
                      <>
                        <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                        <span>Expected: {expectedList.join(' · ')}</span>
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSubmittedObjective((prev) => ({ ...prev, [q.id]: false }))}
                    className={`text-[11px] font-medium px-2 py-0.5 rounded transition cursor-pointer ${
                      darkMode ? 'hover:bg-white/10 text-slate-300' : 'hover:bg-black/5 text-slate-700'
                    }`}
                  >
                    Retry
                  </button>
                </div>
                {q.explanation && (
                  <div className="text-xs sm:text-sm leading-relaxed pt-1 border-t border-current/10">
                    <MarkdownRenderer content={q.explanation} darkMode={darkMode} />
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </div>
      </div>
    );
  };

  const renderQna = (q: FaqQuestionItem) => {
    const isRevealed = Boolean(qnaRevealed[q.id]);
    return (
      <div className="space-y-4">
        <textarea
          rows={3}
          value={qnaNotes[q.id] || ''}
          onChange={(e) => setQnaNotes((prev) => ({ ...prev, [q.id]: e.target.value }))}
          placeholder="Optional scratchpad: outline your answer before revealing..."
          className={`w-full rounded-xl border p-3 text-xs sm:text-sm leading-relaxed focus:outline-none transition resize-y ${
            darkMode
              ? 'bg-white/[0.03] border-white/12 text-slate-100 placeholder:text-slate-500 focus:border-white/30'
              : 'bg-white border-slate-200 text-slate-900 placeholder:text-slate-400 focus:border-slate-400'
          }`}
        />

        {/* Answer Reveal Button Directly Below */}
        <div>
          <button
            type="button"
            onClick={() => setQnaRevealed((prev) => ({ ...prev, [q.id]: !isRevealed }))}
            className={`px-4 py-2 rounded-xl border text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
              isRevealed
                ? darkMode
                  ? 'bg-white/10 border-white/25 text-white'
                  : 'bg-slate-200 border-slate-300 text-slate-900'
                : 'text-slate-950 border-transparent shadow-sm hover:opacity-95'
            }`}
            style={
              !isRevealed
                ? { background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})` }
                : undefined
            }
          >
            {isRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{isRevealed ? 'Hide Answer' : 'Reveal Answer'}</span>
          </button>
        </div>

        <AnimatePresence initial={false}>
          {isRevealed && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.24, ease: MODAL_EASE }}
              className="overflow-hidden"
            >
              <div className={`p-4 rounded-xl border space-y-3 ${subtleCardClass}`}>
                <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: accentText }}>
                  Source-Grounded Answer
                </div>
                <div className="text-xs sm:text-sm leading-relaxed">
                  <MarkdownRenderer
                    content={q.answer || q.explanation || ''}
                    darkMode={darkMode}
                  />
                </div>
                {q.keyPoints && q.keyPoints.length > 0 && (
                  <div className="pt-2 border-t border-white/10 space-y-1.5">
                    <div className={`text-[11px] font-bold uppercase tracking-wider ${mutedTextClass}`}>
                      Key Takeaways
                    </div>
                    <ul className="space-y-1 text-xs sm:text-sm list-disc pl-4">
                      {q.keyPoints.map((kp, kIdx) => (
                        <li key={kIdx}>{kp}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  };

  const renderCaseStudy = (q: FaqQuestionItem) => {
    const subs = q.subQuestions || [];
    const allOpen = subs.length > 0 && subs.every((sq) => Boolean(caseSubRevealed[sq.id]));

    return (
      <div className="space-y-4">
        {q.casePassage && (
          <div className={`p-4 rounded-xl border space-y-2 ${subtleCardClass}`}>
            <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: accentText }}>
              Scenario Brief
            </div>
            <div className="text-xs sm:text-sm leading-relaxed">
              <MarkdownRenderer
                content={q.casePassage}
                darkMode={darkMode}
              />
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          <h5 className={`text-xs font-bold uppercase tracking-wider ${mutedTextClass}`}>
            Analysis Questions ({subs.length})
          </h5>
          {subs.length > 1 && (
            <button
              type="button"
              onClick={() => {
                const nextState: Record<string, boolean> = {};
                subs.forEach((sq) => {
                  nextState[sq.id] = !allOpen;
                });
                setCaseSubRevealed((prev) => ({ ...prev, ...nextState }));
              }}
              className={`text-xs font-semibold px-2.5 py-1 rounded-lg border transition cursor-pointer ${
                darkMode
                  ? 'border-white/15 bg-white/5 hover:bg-white/10 text-slate-200'
                  : 'border-slate-200 bg-white hover:bg-slate-100 text-slate-800'
              }`}
            >
              {allOpen ? 'Hide All Answers' : 'Reveal All Answers'}
            </button>
          )}
        </div>

        <div className="space-y-3">
          {subs.map((sq, sIdx) => {
            const revealed = Boolean(caseSubRevealed[sq.id]);
            return (
              <div key={sq.id} className={`p-4 rounded-xl border space-y-3 ${subtleCardClass}`}>
                <div className="text-xs sm:text-sm font-semibold leading-relaxed">
                  <span className="font-mono mr-2" style={{ color: accentText }}>
                    Part {sIdx + 1}.
                  </span>
                  {sq.prompt}
                </div>

                {/* Individual Answer Reveal Directly Below Sub-Question */}
                <div>
                  <button
                    type="button"
                    onClick={() =>
                      setCaseSubRevealed((prev) => ({ ...prev, [sq.id]: !revealed }))
                    }
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                      revealed
                        ? darkMode
                          ? 'bg-white/10 border-white/20 text-slate-200'
                          : 'bg-slate-200 border-slate-300 text-slate-900'
                        : darkMode
                        ? 'bg-white/5 border-white/15 hover:bg-white/10 text-slate-100'
                        : 'bg-white border-slate-300 hover:bg-slate-100 text-slate-900'
                    }`}
                  >
                    {revealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{revealed ? 'Hide Answer' : 'Reveal Answer'}</span>
                  </button>
                </div>

                <AnimatePresence initial={false}>
                  {revealed && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.22, ease: MODAL_EASE }}
                      className="overflow-hidden"
                    >
                      <div
                        className={`p-3.5 rounded-lg border text-xs sm:text-sm leading-relaxed ${
                          darkMode ? 'bg-slate-900/70 border-white/10' : 'bg-white border-slate-200'
                        }`}
                      >
                        <MarkdownRenderer
                          content={sq.answer}
                          darkMode={darkMode}
                        />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderCodingChallenge = (q: FaqQuestionItem) => {
    const userCode = codingCodeMap[q.id] ?? q.starterCode ?? '';
    const userLang = codingLangMap[q.id] || q.codingLanguage || 'python';
    const sampleEval = sampleEvalMap[q.id];
    const hiddenEval = hiddenEvalMap[q.id];
    const hiddenCount = (q.hiddenTestCases || []).slice(0, 12).length || 12;
    const isEvalBusy = Boolean(evalRunningId);
    const showOptimal = Boolean(optimalRevealed[q.id]);
    const selectedHiddenIdx = inspectedHiddenIndex[q.id] ?? null;

    return (
      <div className="space-y-4">
        {/* Operations, Input/Output Spec & Constraints */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {q.operations && q.operations.length > 0 && (
            <div className={`p-3.5 rounded-xl border space-y-1.5 ${subtleCardClass}`}>
              <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: accentText }}>
                Operations to Perform
              </div>
              <ul className="space-y-1 text-xs leading-relaxed list-disc pl-4">
                {q.operations.map((op, oIdx) => (
                  <li key={oIdx}>{op}</li>
                ))}
              </ul>
            </div>
          )}

          <div className={`p-3.5 rounded-xl border space-y-2.5 ${subtleCardClass}`}>
            {q.inputFormat && (
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: accentText }}>
                  Input Format
                </div>
                <p className="text-xs leading-relaxed mt-0.5">{q.inputFormat}</p>
              </div>
            )}
            {q.outputFormat && (
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: accentText }}>
                  Output Format
                </div>
                <p className="text-xs leading-relaxed mt-0.5">{q.outputFormat}</p>
              </div>
            )}
            {q.constraints && q.constraints.length > 0 && (
              <div>
                <div className={`text-[11px] font-bold uppercase tracking-wider ${mutedTextClass}`}>
                  Constraints
                </div>
                <div className="text-xs font-mono mt-0.5 space-y-0.5">
                  {q.constraints.map((c, cIdx) => (
                    <div key={cIdx}>• {c}</div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Visible Sample Test Cases */}
        {q.sampleTestCases && q.sampleTestCases.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h5 className={`text-xs font-bold uppercase tracking-wider ${mutedTextClass}`}>
                Sample Test Cases ({q.sampleTestCases.length})
              </h5>
              <button
                type="button"
                disabled={isEvalBusy}
                onClick={() => void handleRunSampleTests(q)}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 ${
                  darkMode
                    ? 'bg-white/5 border-white/15 hover:bg-white/10 text-slate-200'
                    : 'bg-white border-slate-300 hover:bg-slate-100 text-slate-800'
                }`}
              >
                {evalRunningId === `sample:${q.id}` ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Play className="w-3 h-3" />
                )}
                <span>Test Samples</span>
              </button>
            </div>

            {sampleEval?.compileError && (
              <pre className="p-3 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-300 text-xs font-mono whitespace-pre-wrap">
                {sampleEval.compileError}
              </pre>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {q.sampleTestCases.map((tc, tIdx) => {
                const res = sampleEval?.cases[tIdx];
                return (
                  <div
                    key={tIdx}
                    className={`p-3 rounded-xl border space-y-2 font-mono text-xs ${
                      res
                        ? res.passed
                          ? 'border-emerald-500/40 bg-emerald-500/[0.06]'
                          : 'border-rose-500/40 bg-rose-500/[0.06]'
                        : subtleCardClass
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-sans">
                      <span className="text-[11px] font-bold uppercase tracking-wide">
                        Sample {tIdx + 1}
                      </span>
                      {res && (
                        <span
                          className={`text-[11px] font-bold flex items-center gap-1 ${
                            res.passed ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {res.passed ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5" />
                          )}
                          <span>{res.passed ? 'Passed' : 'Failed'}</span>
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <div className={`text-[10px] font-sans uppercase mb-1 ${mutedTextClass}`}>
                          Input
                        </div>
                        <pre
                          className={`p-2 rounded-lg text-[11px] whitespace-pre-wrap break-all m-0 ${
                            darkMode ? 'bg-black/35' : 'bg-slate-900 text-slate-100'
                          }`}
                        >
                          {tc.input || '(empty)'}
                        </pre>
                      </div>
                      <div>
                        <div className={`text-[10px] font-sans uppercase mb-1 ${mutedTextClass}`}>
                          Expected Output
                        </div>
                        <pre
                          className={`p-2 rounded-lg text-[11px] whitespace-pre-wrap break-all m-0 ${
                            darkMode ? 'bg-black/35' : 'bg-slate-900 text-slate-100'
                          }`}
                        >
                          {tc.expectedOutput || '(empty)'}
                        </pre>
                      </div>
                    </div>
                    {res && !res.passed && (
                      <div>
                        <div className="text-[10px] font-sans uppercase text-rose-400 mb-1">
                          Your Output
                        </div>
                        <pre className="p-2 rounded-lg text-[11px] whitespace-pre-wrap break-all m-0 bg-rose-950/50 text-rose-200">
                          {res.actualOutput || res.stderr || '(no output)'}
                        </pre>
                      </div>
                    )}
                    {tc.explanation && (
                      <p className={`text-[11px] font-sans leading-snug ${mutedTextClass}`}>
                        {tc.explanation}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Open VS Code IDE */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h5 className={`text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 ${mutedTextClass}`}>
              <Code2 className="w-3.5 h-3.5" style={{ color: accentText }} />
              <span>Open IDE (VS Code Shortcuts · Integrated Terminal)</span>
            </h5>
            {q.starterCode !== undefined && (
              <button
                type="button"
                onClick={() =>
                  setCodingCodeMap((prev) => ({ ...prev, [q.id]: q.starterCode || '' }))
                }
                className={`text-[11px] font-semibold px-2 py-1 rounded-lg border flex items-center gap-1 transition cursor-pointer ${
                  darkMode
                    ? 'border-white/15 bg-white/5 hover:bg-white/10 text-slate-300'
                    : 'border-slate-200 bg-white hover:bg-slate-100 text-slate-700'
                }`}
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Starter</span>
              </button>
            )}
          </div>

          <CodeEditor
            value={userCode}
            onChange={(val) => setCodingCodeMap((prev) => ({ ...prev, [q.id]: val }))}
            language={userLang}
            onLanguageChange={(nextLang) =>
              setCodingLangMap((prev) => ({ ...prev, [q.id]: nextLang }))
            }
            darkMode={darkMode}
            minHeight={220}
          />
        </div>

        {/* Evaluation Toolbar: Check 12 Hidden Test Cases + Reveal Optimal Solution */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isEvalBusy}
              onClick={() => void handleRunHiddenTests(q)}
              style={{
                background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
              }}
              className="px-4 py-2 rounded-xl text-slate-950 font-bold text-xs shadow transition hover:opacity-95 active:scale-[0.98] cursor-pointer disabled:opacity-50 flex items-center gap-2"
            >
              {evalRunningId === `hidden:${q.id}` ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{evalProgressText || `Evaluating ${hiddenCount} Hidden Tests...`}</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Check Against {hiddenCount} Hidden Test Cases</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                setOptimalRevealed((prev) => ({ ...prev, [q.id]: !showOptimal }))
              }
              className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                showOptimal
                  ? darkMode
                    ? 'bg-white/15 border-white/30 text-white'
                    : 'bg-slate-200 border-slate-400 text-slate-950'
                  : darkMode
                  ? 'bg-white/5 border-white/15 hover:bg-white/10 text-slate-200'
                  : 'bg-white border-slate-300 hover:bg-slate-100 text-slate-800'
              }`}
            >
              {showOptimal ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>{showOptimal ? 'Hide Optimal Answer' : 'Reveal Optimal Answer'}</span>
            </button>
          </div>

          <span className={`text-[11px] font-mono ${mutedTextClass}`}>
            {hiddenCount} hidden test cases · Hidden by default
          </span>
        </div>

        {/* 12 Hidden Test Case Results (Hidden Details Unless Inspected on Failure) */}
        {hiddenEval && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: MODAL_EASE }}
            className={`p-4 rounded-xl border space-y-3 ${
              !hiddenEval.compileError &&
              hiddenEval.total > 0 &&
              hiddenEval.passedCount === hiddenEval.total
                ? darkMode
                  ? 'bg-emerald-500/10 border-emerald-500/35'
                  : 'bg-emerald-50 border-emerald-300'
                : subtleCardClass
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold">
                {!hiddenEval.compileError && hiddenEval.passedCount === hiddenEval.total ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span className={darkMode ? 'text-emerald-200' : 'text-emerald-900'}>
                      All {hiddenEval.total} Hidden Test Cases Passed
                    </span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>
                      {hiddenEval.compileError
                        ? 'Compilation / Execution Error'
                        : `Passed ${hiddenEval.passedCount} / ${hiddenEval.total} Hidden Test Cases`}
                    </span>
                  </>
                )}
              </div>
              <span className={`text-[11px] font-mono tabular-nums ${mutedTextClass}`}>
                {hiddenEval.runtimeLabel} · {hiddenEval.durationMs}ms
              </span>
            </div>

            {hiddenEval.compileError ? (
              <pre className="p-3 rounded-lg bg-black/40 border border-rose-500/30 text-rose-300 text-xs font-mono whitespace-pre-wrap m-0">
                {hiddenEval.compileError}
              </pre>
            ) : (
              <>
                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                  {hiddenEval.cases.map((tcRes, idx) => {
                    const activeInspect = selectedHiddenIdx === idx;
                    return (
                      <button
                        key={tcRes.index}
                        type="button"
                        onClick={() =>
                          setInspectedHiddenIndex((prev) => ({
                            ...prev,
                            [q.id]: activeInspect ? null : idx,
                          }))
                        }
                        title={
                          tcRes.passed
                            ? `Hidden Test #${tcRes.index}: Passed (inputs kept hidden)`
                            : `Hidden Test #${tcRes.index}: Failed — click to view diagnostic`
                        }
                        className={`py-2 px-2 rounded-lg border text-xs font-mono font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                          tcRes.passed
                            ? darkMode
                              ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                              : 'bg-emerald-100 border-emerald-300 text-emerald-800'
                            : activeInspect
                            ? 'bg-rose-500/30 border-rose-400 text-white'
                            : darkMode
                            ? 'bg-rose-500/15 border-rose-500/35 text-rose-300 hover:bg-rose-500/25'
                            : 'bg-rose-100 border-rose-300 text-rose-800 hover:bg-rose-200'
                        }`}
                      >
                        {tcRes.passed ? (
                          <Check className="w-3 h-3 stroke-[3]" />
                        ) : (
                          <X className="w-3 h-3 stroke-[3]" />
                        )}
                        <span>#{tcRes.index}</span>
                      </button>
                    );
                  })}
                </div>

                {selectedHiddenIdx !== null &&
                  hiddenEval.cases[selectedHiddenIdx] &&
                  !hiddenEval.cases[selectedHiddenIdx].passed && (
                    <div
                      className={`p-3 rounded-lg border text-xs font-mono space-y-2 ${
                        darkMode
                          ? 'bg-slate-900/80 border-rose-500/30'
                          : 'bg-white border-rose-300'
                      }`}
                    >
                      <div className="font-sans font-bold text-rose-400">
                        Diagnostic · Hidden Test #{hiddenEval.cases[selectedHiddenIdx].index}
                        {hiddenEval.cases[selectedHiddenIdx].timedOut ? ' (Timed Out)' : ''}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <div className={`text-[10px] font-sans uppercase mb-1 ${mutedTextClass}`}>
                            Expected Output
                          </div>
                          <pre
                            className={`p-2 rounded text-[11px] whitespace-pre-wrap break-all m-0 ${
                              darkMode ? 'bg-black/40' : 'bg-slate-900 text-slate-100'
                            }`}
                          >
                            {hiddenEval.cases[selectedHiddenIdx].expectedOutput || '(empty)'}
                          </pre>
                        </div>
                        <div>
                          <div className="text-[10px] font-sans uppercase text-rose-400 mb-1">
                            Your Output
                          </div>
                          <pre className="p-2 rounded text-[11px] whitespace-pre-wrap break-all m-0 bg-rose-950/60 text-rose-200">
                            {hiddenEval.cases[selectedHiddenIdx].actualOutput ||
                              hiddenEval.cases[selectedHiddenIdx].stderr ||
                              '(no output)'}
                          </pre>
                        </div>
                      </div>
                    </div>
                  )}
              </>
            )}
          </motion.div>
        )}

        {/* Reveal Optimal Solution Drawer */}
        <AnimatePresence initial={false}>
          {showOptimal && q.optimalSolution && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.24, ease: MODAL_EASE }}
              className="overflow-hidden"
            >
              <div className={`p-4 rounded-xl border space-y-3 ${subtleCardClass}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider" style={{ color: accentText }}>
                      Optimal Reference Solution
                    </div>
                    {(q.optimalSolution.timeComplexity || q.optimalSolution.spaceComplexity) && (
                      <div className={`text-[11px] font-mono mt-0.5 ${mutedTextClass}`}>
                        {q.optimalSolution.timeComplexity
                          ? `Time: ${q.optimalSolution.timeComplexity}`
                          : ''}
                        {q.optimalSolution.timeComplexity && q.optimalSolution.spaceComplexity
                          ? ' · '
                          : ''}
                        {q.optimalSolution.spaceComplexity
                          ? `Space: ${q.optimalSolution.spaceComplexity}`
                          : ''}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCodingCodeMap((prev) => ({
                        ...prev,
                        [q.id]: q.optimalSolution?.code || '',
                      }));
                      if (q.optimalSolution?.language) {
                        setCodingLangMap((prev) => ({
                          ...prev,
                          [q.id]: q.optimalSolution!.language,
                        }));
                      }
                    }}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition cursor-pointer ${
                      darkMode
                        ? 'bg-white/5 border-white/15 hover:bg-white/15 text-slate-200'
                        : 'bg-white border-slate-300 hover:bg-slate-100 text-slate-800'
                    }`}
                  >
                    Load into IDE
                  </button>
                </div>

                {q.optimalSolution.explanation && (
                  <div className="text-xs sm:text-sm leading-relaxed">
                    <MarkdownRenderer
                      content={q.optimalSolution.explanation}
                      darkMode={darkMode}
                    />
                  </div>
                )}

                <pre
                  className={`p-3.5 rounded-xl border overflow-x-auto font-mono text-xs leading-relaxed m-0 ${
                    darkMode
                      ? 'bg-[#141722] border-slate-700/80'
                      : 'bg-slate-900 border-slate-800 text-slate-100'
                  }`}
                >
                  <code>
                    {renderHighlightedTokens(
                      q.optimalSolution.code,
                      q.optimalSolution.language || userLang,
                      true
                    )}
                  </code>
                </pre>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  };

  const renderSession = () => {
    if (!session || !activeQuestion) return null;
    const typeMeta = FAQ_TYPE_META[activeQuestion.type];
    const diffLabel =
      activeQuestion.difficulty.charAt(0).toUpperCase() + activeQuestion.difficulty.slice(1);

    return (
      <motion.div
        key="session"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -8 }}
        transition={{ duration: 0.24, ease: MODAL_EASE }}
        className="flex-1 min-h-0 flex flex-col overflow-hidden"
      >
        {/* Question Strip & Session Progress Metadata (Plain unboxed typography) */}
        <div
          className={`px-5 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 shrink-0 ${
            darkMode ? 'border-white/10 bg-white/[0.02]' : 'border-slate-200 bg-slate-50/70'
          }`}
        >
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 max-w-full">
            {session.questions.map((qItem, idx) => {
              const isActive = idx === activeIndex;
              const verdict = isQuestionCorrect(qItem);
              const isRevealed =
                qItem.type === 'qna'
                  ? Boolean(qnaRevealed[qItem.id])
                  : qItem.type === 'case_study'
                  ? Boolean(qItem.subQuestions?.some((sq) => caseSubRevealed[sq.id]))
                  : false;

              let btnStyle = darkMode
                ? 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100';

              if (isActive) {
                btnStyle = 'text-slate-950 border-transparent shadow-xs font-bold';
              } else if (verdict === true) {
                btnStyle = darkMode
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-emerald-50 border-emerald-300 text-emerald-800';
              } else if (verdict === false) {
                btnStyle = darkMode
                  ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                  : 'bg-rose-50 border-rose-300 text-rose-800';
              } else if (isRevealed) {
                btnStyle = darkMode
                  ? 'bg-cyan-500/15 border-cyan-500/35 text-cyan-200'
                  : 'bg-sky-50 border-sky-300 text-sky-800';
              }

              return (
                <button
                  key={qItem.id}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  style={isActive ? { backgroundColor: activePalette.primary } : undefined}
                  className={`min-w-[2rem] h-7 px-2 rounded-lg border text-[11px] font-mono transition cursor-pointer flex items-center justify-center gap-1 shrink-0 ${btnStyle}`}
                  title={`Question ${idx + 1}: ${FAQ_TYPE_META[qItem.type]?.shortLabel || qItem.type}`}
                >
                  <span>{idx + 1}</span>
                </button>
              );
            })}
          </div>

          <div className={`text-[11px] font-mono tabular-nums shrink-0 ${mutedTextClass}`}>
            Question {activeIndex + 1} of {session.questions.length}
            {sessionStats.graded > 0 ? ` · Verified ${sessionStats.correct}/${sessionStats.graded}` : ''}
          </div>
        </div>

        {/* Active Question Workspace */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 sm:p-6">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeQuestion.id}
              initial={{ opacity: 0, x: 12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -12 }}
              transition={{ duration: 0.2, ease: MODAL_EASE }}
              className="space-y-4 max-w-4xl mx-auto"
            >
              {/* Plain Metadata Line (Zero Pill Clutter) + Ask Eclipse Button */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-mono flex flex-wrap items-center gap-2">
                  <span className="font-bold uppercase tracking-wider" style={{ color: accentText }}>
                    {typeMeta?.label || activeQuestion.type}
                  </span>
                  <span className={mutedTextClass}>·</span>
                  <span className={mutedTextClass}>{diffLabel}</span>
                  <span className={mutedTextClass}>·</span>
                  <span className="font-semibold">{activeQuestion.topic}</span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleAskEclipseForQuestion(activeQuestion)}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shrink-0 hover:scale-[1.02] active:scale-[0.98] ${
                      eclipseDockOpen
                        ? darkMode
                          ? 'bg-white/[0.12] border-white/30 text-white'
                          : 'bg-slate-900/[0.08] border-slate-400 text-slate-950 shadow-xs'
                        : darkMode
                        ? 'bg-white/[0.06] hover:bg-white/[0.12] border-white/15 text-slate-100'
                        : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-900 shadow-xs'
                    }`}
                    style={{ borderColor: `${activePalette.primary}${eclipseDockOpen ? 'aa' : '55'}` }}
                    title={`Open ${eclipseName} directly below Quiz without closing your session`}
                  >
                    <EclipseMoonIcon size={14} />
                    <span>Ask {eclipseName}</span>
                  </button>
                </div>
              </div>

              {/* Prompt Title & Statement */}
              <div className="space-y-2">
                {activeQuestion.type === 'coding' && activeQuestion.codingTitle && (
                  <h4 className="text-base sm:text-lg font-bold tracking-tight">
                    {activeQuestion.codingTitle}
                  </h4>
                )}
                {activeQuestion.prompt && (
                  <div className="text-sm sm:text-[15px] font-medium leading-relaxed">
                    <MarkdownRenderer
                      content={activeQuestion.prompt}
                      darkMode={darkMode}
                    />
                  </div>
                )}
              </div>

              {/* Question Body by Type */}
              {(activeQuestion.type === 'mcq' ||
                activeQuestion.type === 'msq' ||
                activeQuestion.type === 'ar') &&
                renderObjectiveOptions(activeQuestion)}

              {activeQuestion.type === 'tf' && renderTrueFalse(activeQuestion)}
              {activeQuestion.type === 'fib' && renderFillInBlank(activeQuestion)}
              {activeQuestion.type === 'qna' && renderQna(activeQuestion)}
              {activeQuestion.type === 'case_study' && renderCaseStudy(activeQuestion)}
              {activeQuestion.type === 'coding' && renderCodingChallenge(activeQuestion)}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Bottom Navigation + Document Export Footer */}
        <div
          className={`px-5 py-3 border-t flex flex-wrap items-center justify-between gap-2.5 shrink-0 ${
            darkMode ? 'border-white/10 bg-slate-900/75' : 'border-slate-200 bg-slate-50/90'
          }`}
        >
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={activeIndex === 0}
              onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
              className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                darkMode
                  ? 'bg-white/5 border-white/15 hover:bg-white/10 text-slate-200'
                  : 'bg-white border-slate-300 hover:bg-slate-100 text-slate-800'
              }`}
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Prev</span>
            </button>
            <button
              type="button"
              disabled={activeIndex >= session.questions.length - 1}
              onClick={() =>
                setActiveIndex((i) => Math.min(session.questions.length - 1, i + 1))
              }
              className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                darkMode
                  ? 'bg-white/5 border-white/15 hover:bg-white/10 text-slate-200'
                  : 'bg-white border-slate-300 hover:bg-slate-100 text-slate-800'
              }`}
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {onPreviewPdf && (
              <button
                type="button"
                onClick={() => onPreviewPdf(session, sessionMarkdown)}
                className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                  darkMode
                    ? 'bg-white/5 border-white/15 hover:bg-white/10 text-slate-200'
                    : 'bg-white border-slate-300 hover:bg-slate-100 text-slate-800'
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-sky-400" />
                <span className="hidden sm:inline">Preview PDF</span>
              </button>
            )}
            {onDownloadPdf && (
              <button
                type="button"
                onClick={() => onDownloadPdf(session, sessionMarkdown)}
                className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                  darkMode
                    ? 'bg-white/5 border-white/15 hover:bg-white/10 text-slate-200'
                    : 'bg-white border-slate-300 hover:bg-slate-100 text-slate-800'
                }`}
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Download PDF</span>
              </button>
            )}
            {onSendToOneNote && (
              <button
                type="button"
                onClick={() => {
                  onSendToOneNote(session, sessionMarkdown);
                  setSentOneNoteFlag(true);
                }}
                className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                  sentOneNoteFlag
                    ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-400'
                    : darkMode
                    ? 'bg-white/5 border-white/15 hover:bg-white/10 text-slate-200'
                    : 'bg-white border-slate-300 hover:bg-slate-100 text-slate-800'
                }`}
              >
                <NotebookPen className="w-3.5 h-3.5 text-amber-400" />
                <span className="hidden sm:inline">
                  {sentOneNoteFlag ? 'Sent to Aether-Note' : 'Aether-Note'}
                </span>
              </button>
            )}
            {onSaveToSources && (
              <button
                type="button"
                disabled={savedSourcesFlag}
                onClick={() => {
                  onSaveToSources(session, sessionMarkdown);
                  setSavedSourcesFlag(true);
                }}
                className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                  savedSourcesFlag
                    ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-400'
                    : darkMode
                    ? 'bg-white/5 border-white/15 hover:bg-white/10 text-slate-200'
                    : 'bg-white border-slate-300 hover:bg-slate-100 text-slate-800'
                }`}
              >
                {savedSourcesFlag ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Save className="w-3.5 h-3.5" style={{ color: accentText }} />
                )}
                <span className="hidden sm:inline">
                  {savedSourcesFlag ? 'Saved' : 'Save Source'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(sessionMarkdown).catch(() => {});
                setCopiedMd(true);
                setTimeout(() => setCopiedMd(false), 1800);
              }}
              className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                darkMode
                  ? 'bg-white/5 border-white/15 hover:bg-white/10 text-slate-200'
                  : 'bg-white border-slate-300 hover:bg-slate-100 text-slate-800'
              }`}
            >
              {copiedMd ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedMd ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        </div>
      </motion.div>
    );
  };

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: isLowEndMode ? 0.08 : blurTimings.outSec, ease: 'easeOut' }}
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label="Quiz Studio Lab"
          className={`fixed inset-0 z-[140] bg-black/75 ${isLowEndMode ? '' : 'backdrop-blur-md'} flex flex-col items-center justify-center gap-3 p-3 sm:p-5 overflow-hidden`}
        >
          {/* Selected Quiz Modal Card */}
          <motion.div
            initial={{ opacity: 0, scale: 0.965, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.965, y: 10 }}
            transition={{ duration: 0.24, ease: MODAL_EASE }}
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-5xl rounded-2xl border flex flex-col overflow-hidden transition-[max-height] duration-300 ease-out ${
              eclipseDockOpen ? 'max-h-[54dvh] sm:max-h-[56dvh]' : 'max-h-[90dvh]'
            } ${surfacePanelClass}`}
          >
            {/* Modal Top Header */}
            <div
              className={`px-5 py-3.5 border-b flex items-center justify-between gap-3 shrink-0 ${
                darkMode ? 'border-white/10 bg-white/[0.02]' : 'border-slate-200 bg-slate-50/70'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="p-2 rounded-xl shrink-0"
                  style={{ backgroundColor: `${activePalette.primary}20`, color: accentText }}
                >
                  <HelpCircle className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold truncate">
                    {viewMode === 'session' && session ? session.title : `${workspaceTitle} — Quiz Lab`}
                  </h3>
                  <p className={`text-[11px] truncate ${mutedTextClass}`}>
                    {viewMode === 'session' && session
                      ? `${session.questions.length} Questions · ${session.sourceCount} Grounded Sources${session.modelUsed ? ` · ${session.modelUsed}` : ''}`
                      : 'Interactive MCQ, MSQ, T/F, A&R, Fill in the Blank, QnA, Case Study & Coding IDE'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {viewMode === 'session' && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        if (eclipseDockOpen) {
                          setEclipseDockOpen(false);
                        } else if (activeQuestion) {
                          if (eclipseMessages.length === 0) {
                            handleAskEclipseForQuestion(activeQuestion);
                          } else {
                            setEclipseDockOpen(true);
                          }
                        } else {
                          setEclipseDockOpen(true);
                        }
                      }}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                        eclipseDockOpen
                          ? darkMode
                            ? 'border-white/30 bg-white/15 text-white'
                            : 'border-slate-400 bg-slate-200 text-slate-950'
                          : darkMode
                          ? 'border-white/15 bg-white/5 hover:bg-white/10 text-slate-200'
                          : 'border-slate-300 bg-white hover:bg-slate-100 text-slate-800'
                      }`}
                      title={`Toggle ${eclipseName} below Quiz`}
                    >
                      <EclipseMoonIcon size={14} />
                      <span className="hidden sm:inline">{eclipseName}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setViewMode('configure')}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                        darkMode
                          ? 'border-white/15 bg-white/5 hover:bg-white/10 text-slate-200'
                          : 'border-slate-300 bg-white hover:bg-slate-100 text-slate-800'
                      }`}
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Configure New</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close Quiz Lab"
                  className={`p-1.5 rounded-xl border transition cursor-pointer ${
                    darkMode
                      ? 'border-white/10 text-slate-400 hover:text-white hover:bg-white/10'
                      : 'border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Body View Switcher (Configurator vs Active Session Lab) */}
            <AnimatePresence mode="wait" initial={false}>
              {viewMode === 'configure' ? renderConfigurator() : renderSession()}
            </AnimatePresence>
          </motion.div>

          {/* Floating Horizontal Eclipse Agent Block — Opens Directly Below Quiz Without Closing It */}
          <AnimatePresence>
            {eclipseDockOpen && (
              <motion.div
                key="quiz-eclipse-floating-dock"
                initial={{ opacity: 0, y: 18, scale: 0.975 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 16, scale: 0.975 }}
                transition={{ duration: isLowEndMode ? 0.12 : 0.28, ease: MODAL_EASE }}
                onClick={(e) => e.stopPropagation()}
                role="region"
                aria-label={`${eclipseName} Quiz Assistant`}
                className={`w-full max-w-5xl rounded-2xl border overflow-hidden liquid-glass flex flex-col md:flex-row items-stretch h-[31dvh] min-h-[210px] max-h-[290px] ${
                  darkMode
                    ? 'bg-slate-950/92 border-white/20 text-slate-100 shadow-2xl shadow-black/80'
                    : 'bg-white/95 border-slate-200/95 text-slate-900 shadow-2xl shadow-slate-900/15'
                }`}
                style={{
                  borderColor: `${activePalette.primary}45`,
                  boxShadow: `0 20px 50px -12px rgba(0,0,0,0.55), 0 0 0 1px ${activePalette.primary}22`,
                }}
              >
                {/* Left Horizontal Column: Eclipse Identity, Current Q Sync & Controls */}
                <div
                  className={`md:w-60 shrink-0 px-4 py-3 border-b md:border-b-0 md:border-r flex md:flex-col items-center md:items-stretch justify-between gap-2.5 ${
                    darkMode ? 'border-white/10 bg-white/[0.03]' : 'border-slate-200/80 bg-slate-50/80'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="p-2 rounded-xl border shrink-0 flex items-center justify-center"
                      style={{
                        backgroundColor: `${activePalette.primary}1a`,
                        borderColor: `${activePalette.primary}45`,
                      }}
                    >
                      <EclipseMoonIcon size={18} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold truncate">{eclipseName}</span>
                        <span className={`text-[10px] ${mutedTextClass}`}>· Live</span>
                      </div>
                      <p className={`text-[11px] truncate ${mutedTextClass}`}>
                        {activeQuestion
                          ? `Q${activeIndex + 1} · ${activeQuestion.topic}`
                          : eclipseFocusedTopic || workspaceTitle}
                      </p>
                    </div>
                  </div>

                  <div className="flex md:flex-col items-center md:items-stretch gap-1.5 shrink-0">
                    {activeQuestion && (
                      <button
                        type="button"
                        disabled={eclipseLoading}
                        onClick={() => handleAskEclipseForQuestion(activeQuestion, 'full')}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold text-left truncate transition cursor-pointer disabled:opacity-45 ${
                          darkMode
                            ? 'border-white/12 bg-white/5 hover:bg-white/10 text-slate-200'
                            : 'border-slate-200 bg-white hover:bg-slate-100 text-slate-800'
                        }`}
                        title="Ask Eclipse about the currently selected Quiz question"
                      >
                        Explain Q{activeIndex + 1}
                      </button>
                    )}
                    <div className="flex items-center gap-1.5">
                      {eclipseMessages.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            handleStopEclipse();
                            setEclipseMessages([]);
                          }}
                          className={`flex-1 px-2 py-1.5 rounded-lg border text-[11px] font-medium flex items-center justify-center gap-1 transition cursor-pointer ${
                            darkMode
                              ? 'border-white/10 bg-white/[0.03] hover:bg-white/10 text-slate-300'
                              : 'border-slate-200 bg-white hover:bg-slate-100 text-slate-700'
                          }`}
                          title="Clear messages"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span className="hidden md:inline">Clear</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          handleStopEclipse();
                          setEclipseDockOpen(false);
                        }}
                        aria-label={`Close ${eclipseName} panel`}
                        className={`flex-1 px-2 py-1.5 rounded-lg border text-[11px] font-medium flex items-center justify-center gap-1 transition cursor-pointer ${
                          darkMode
                            ? 'border-white/10 bg-white/[0.03] hover:bg-white/10 text-slate-300'
                            : 'border-slate-200 bg-white hover:bg-slate-100 text-slate-700'
                        }`}
                      >
                        <X className="w-3 h-3" />
                        <span>Hide</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Middle Horizontal Column: Streaming Conversation Thread */}
                <div className="flex-1 min-w-0 min-h-0 overflow-y-auto overscroll-contain p-3.5 space-y-2.5">
                  {eclipseMessages.length === 0 ? (
                    <div className={`h-full flex items-center justify-center text-center text-xs px-4 ${mutedTextClass}`}>
                      Ask {eclipseName} for intuition, hints, or step-by-step explanations while your Quiz remains open above.
                    </div>
                  ) : (
                    eclipseMessages.map((msg) => (
                      <motion.div
                        key={msg.id}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.18, ease: MODAL_EASE }}
                        className={`rounded-xl px-3 py-2 border text-xs leading-relaxed ${
                          msg.role === 'user'
                            ? darkMode
                              ? 'bg-white/[0.06] border-white/15 text-slate-100 ml-8'
                              : 'bg-slate-100 border-slate-300 text-slate-900 ml-8'
                            : darkMode
                            ? 'bg-white/[0.03] border-white/10 text-slate-200 mr-4'
                            : 'bg-white border-slate-200 text-slate-800 mr-4 shadow-xs'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span
                            className="text-[10.5px] font-bold"
                            style={{ color: msg.role === 'model' ? accentText : undefined }}
                          >
                            {msg.role === 'model' ? eclipseName : 'You'}
                          </span>
                          {msg.questionLabel && (
                            <span className={`text-[10px] truncate ${mutedTextClass}`}>
                              {msg.questionLabel}
                            </span>
                          )}
                        </div>
                        {msg.role === 'model' ? (
                          <div className="text-xs leading-relaxed">
                            <MarkdownRenderer content={msg.content} darkMode={darkMode} />
                          </div>
                        ) : (
                          <p className="m-0 text-xs">{msg.content}</p>
                        )}
                      </motion.div>
                    ))
                  )}

                  {eclipseLoading && (
                    <div
                      className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs ${
                        darkMode
                          ? 'bg-white/[0.03] border-white/10 text-slate-300'
                          : 'bg-slate-50 border-slate-200 text-slate-700'
                      }`}
                    >
                      <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: activePalette.primary }} />
                      <span>{eclipseName} is thinking...</span>
                    </div>
                  )}
                  <div ref={eclipseMessagesEndRef} />
                </div>

                {/* Right Horizontal Column: Quick Prompts & Message Input */}
                <div
                  className={`md:w-72 shrink-0 p-3 border-t md:border-t-0 md:border-l flex flex-col justify-between gap-2 ${
                    darkMode ? 'border-white/10 bg-white/[0.02]' : 'border-slate-200/80 bg-slate-50/60'
                  }`}
                >
                  {activeQuestion && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={eclipseLoading}
                        onClick={() => handleAskEclipseForQuestion(activeQuestion, 'hint')}
                        className={`flex-1 px-2 py-1 rounded-lg border text-[11px] font-medium transition cursor-pointer disabled:opacity-45 ${
                          darkMode
                            ? 'border-white/12 bg-white/5 hover:bg-white/10 text-slate-300'
                            : 'border-slate-200 bg-white hover:bg-slate-100 text-slate-700'
                        }`}
                      >
                        Hint Only
                      </button>
                      <button
                        type="button"
                        disabled={eclipseLoading}
                        onClick={() => handleAskEclipseForQuestion(activeQuestion, 'steps')}
                        className={`flex-1 px-2 py-1 rounded-lg border text-[11px] font-medium transition cursor-pointer disabled:opacity-45 ${
                          darkMode
                            ? 'border-white/12 bg-white/5 hover:bg-white/10 text-slate-300'
                            : 'border-slate-200 bg-white hover:bg-slate-100 text-slate-700'
                        }`}
                      >
                        Step-by-Step
                      </button>
                    </div>
                  )}

                  <textarea
                    ref={eclipseInputRef}
                    rows={2}
                    value={eclipseInput}
                    onChange={(e) => setEclipseInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        if (!eclipseLoading && eclipseInput.trim()) {
                          void sendInlineEclipseMessage(eclipseInput);
                        }
                      }
                    }}
                    placeholder={`Ask ${eclipseName} a follow-up...`}
                    className={`w-full flex-1 min-h-[54px] resize-none rounded-xl border px-3 py-2 text-xs leading-relaxed focus:outline-none transition ${
                      darkMode
                        ? 'bg-white/[0.04] border-white/15 text-slate-100 placeholder:text-slate-500 focus:border-white/30'
                        : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-slate-500'
                    }`}
                  />

                  <div className="flex items-center justify-end gap-1.5">
                    {eclipseLoading ? (
                      <button
                        type="button"
                        onClick={handleStopEclipse}
                        className="w-full py-1.5 px-3 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/45 text-rose-300 font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                      >
                        <Square className="w-3 h-3 fill-current" />
                        <span>Stop</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!eclipseInput.trim()}
                        onClick={() => void sendInlineEclipseMessage(eclipseInput)}
                        style={{
                          background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                        }}
                        className="w-full py-1.5 px-3 rounded-xl text-slate-950 font-bold text-xs shadow flex items-center justify-center gap-1.5 hover:opacity-95 active:scale-[0.98] transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                        <span>Ask {eclipseName}</span>
                      </button>
                    )}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
