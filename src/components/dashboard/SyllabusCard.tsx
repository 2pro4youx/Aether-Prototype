import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence, Reorder } from 'motion/react';
import {
  BookOpen,
  Plus,
  CheckCircle2,
  Circle,
  X,
  Pencil,
  CalendarDays,
  CalendarRange,
  ImagePlus,
  Sparkles,
  Loader2,
  RefreshCw,
  Square,
  Check,
  FileText,
  Upload,
  GripVertical,
} from 'lucide-react';
import {
  SyllabusCourse,
  SyllabusTopic,
  CalendarEventEntry,
  TimetableSlot,
  WeekdayShort,
  ColorPalette,
} from '../../types';
import { DashboardModal } from './DashboardModal';
import {
  getGoogleCalendarAccessToken,
  reauthorizeGoogleCalendar,
  pullGoogleCalendarEvents,
  mergeGoogleAndLocalEvents,
} from '../../utils/googleCalendarSync';
import { streamSyllabusFromImage, getActiveGeminiApiKey } from '../../utils/geminiClient';
import { isDashboardPageScrolling } from '../../hooks/useSmoothScroll';
import { applySubsetOrder } from './useCardListDrag';
import { SubCardReorderItem } from './SubCardReorderItem';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';

interface SyllabusCardProps {
  courses: SyllabusCourse[];
  onChangeCourses: (courses: SyllabusCourse[]) => void;
  activePalette: ColorPalette;
  darkMode: boolean;
  searchQuery?: string;
  cardTitle?: string;
  onEditTitle?: () => void;
  calendarEvents?: CalendarEventEntry[];
  timetableSlots?: TimetableSlot[];
  onChangeCalendarEvents?: (events: CalendarEventEntry[]) => void;
}

type ImportSourceTab = 'all' | 'timetable' | 'calendar';

interface ImportCourseCandidate {
  key: string;
  code: string;
  name: string;
  eventCount: number;
  timetableCount: number;
  calendarCount: number;
  fromTimetable: boolean;
  fromGoogleCalendar: boolean;
  fromLocalCalendar: boolean;
  timetableDays: WeekdayShort[];
  sampleTitle: string;
  alreadyAdded: boolean;
}

type LiveFeedMode = 'auto' | 'active';

interface LiveFeedState {
  status: 'streaming' | 'done' | 'error';
  fileName: string;
  previewUrl?: string;
  isPdf: boolean;
  statusMessage: string;
  coursesAdded: number;
  topicsAdded: number;
  queueIndex: number;
  queueTotal: number;
  mode: LiveFeedMode;
  targetCourseLabel?: string;
  error?: string;
}

const SKIP_TITLE_PATTERNS = [
  /^\[(?:task|deadline|reminder|todo)\]/i,
  /^(?:lunch|breakfast|dinner|break|recess|free|holiday|vacation|sleep|gym|workout|meeting|standup|sync|call|birthday|office hours|\(untitled event\))$/i,
];

function normalizeKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function findMatchingCourseIndex(
  list: SyllabusCourse[],
  code?: string,
  name?: string
): number {
  const normCode = code ? normalizeKey(code) : '';
  const normName = name ? normalizeKey(name) : '';

  if (normCode) {
    const byCode = list.findIndex((c) => {
      const cCode = c.code ? normalizeKey(c.code) : '';
      const cName = normalizeKey(c.name);
      return (cCode && cCode === normCode) || cName === normCode;
    });
    if (byCode !== -1) return byCode;
  }

  if (normName) {
    const byName = list.findIndex((c) => {
      const cCode = c.code ? normalizeKey(c.code) : '';
      const cName = normalizeKey(c.name);
      return (
        cName === normName ||
        (cCode && cCode === normName) ||
        (normName.length >= 5 && (cName.includes(normName) || normName.includes(cName)))
      );
    });
    if (byName !== -1) return byName;
  }

  return -1;
}

function parseCourseFromCalendarEvent(
  event: CalendarEventEntry
): { code: string; name: string } | null {
  let raw = (event.title || '').trim();
  if (!raw) return null;

  for (const pat of SKIP_TITLE_PATTERNS) {
    if (pat.test(raw)) return null;
  }

  // Strip common bracket prefixes like [Class], [Lecture], [Exam], [Lab], [Tutorial], [Study]
  raw = raw
    .replace(/^\[(?:class|lecture|lab|tutorial|study|exam|course|seminar|workshop)\]\s*/i, '')
    .trim();

  // Strip timetable slot prefix like "A11-MAT3003-LT-AB02-418-ALL"
  raw = raw.replace(/^[A-Z]{1,3}\d{1,2}\s*[-–—]\s*/i, '').trim();

  // Strip trailing slot-grid room/type tails like "-LT-AB02-418-ALL" or "-ALL"
  raw = raw.replace(/-(?:LT|LTP|P|L|T|TH|LO|ELA|ETH|SS|J)-.*$/i, '').trim();
  raw = raw.replace(/-ALL$/i, '').trim();

  // Strip trailing session kind suffixes like "(Lecture)", "(Lab)", " - Tutorial"
  raw = raw
    .replace(
      /\s*(?:\((?:lecture|lab|tutorial|study|class|exam|seminar|practical|workshop|session)\)|[-–—]\s*(?:lecture|lab|tutorial|study|class|exam|seminar|practical|workshop))$/i,
      ''
    )
    .trim();

  // Strip trailing room info in brackets like "[Room 304]" or "(AB02-418)"
  raw = raw.replace(/\s*(?:\[[^\]]{1,24}\]|\([A-Z]{1,4}\d{1,3}[-/]\d{1,4}\))$/i, '').trim();

  if (!raw || raw.length < 2) return null;
  for (const pat of SKIP_TITLE_PATTERNS) {
    if (pat.test(raw)) return null;
  }

  // Try matching standard course codes like "CS301", "MAT 3003", "ECE-204", "BIO101A"
  const codeMatch = raw.match(
    /^([A-Z]{2,6}\s?-?\d{3,4}[A-Z]?)\s*(?:[:\-–—|·]\s*(.+)|\(([^)]+)\)|\s+(.+))?$/i
  );

  let code = '';
  let name = raw;

  if (codeMatch) {
    code = codeMatch[1].replace(/\s+/g, '').toUpperCase();
    const rest = (codeMatch[2] || codeMatch[3] || codeMatch[4] || '').trim();
    if (rest && rest.length >= 2) {
      name = rest;
    } else {
      // Check if description provides a friendly course title
      const desc = (event.description || '').trim();
      const descCourseMatch = desc.match(/(?:course|subject|title)\s*[:\-]\s*([^\n\r]{3,70})/i);
      name = descCourseMatch?.[1]?.trim() || code;
    }
  } else {
    // Check if code appears in parentheses at the end: "Linear Algebra (MAT3003)"
    const trailingCode = raw.match(/^(.+?)\s*\(([A-Z]{2,6}\s?-?\d{3,4}[A-Z]?)\)$/i);
    if (trailingCode) {
      name = trailingCode[1].trim();
      code = trailingCode[2].replace(/\s+/g, '').toUpperCase();
    }
  }

  name = name.replace(/\s+/g, ' ').trim();
  if (!name) return null;

  return { code, name };
}

function parseCourseFromRawTitle(
  rawTitle: string,
  description?: string
): { code: string; name: string } | null {
  return parseCourseFromCalendarEvent({
    id: 'tmp',
    title: rawTitle,
    date: '',
    description,
  });
}

const WEEKDAY_ORDER: WeekdayShort[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function extractImportCourseCandidates(
  events: CalendarEventEntry[],
  slots: TimetableSlot[],
  existingCourses: SyllabusCourse[]
): ImportCourseCandidate[] {
  const map = new Map<string, ImportCourseCandidate>();

  const upsertCandidate = (params: {
    code: string;
    name: string;
    sampleTitle: string;
    kind: 'timetable' | 'google' | 'local';
    day?: WeekdayShort;
  }) => {
    const dedupKey = normalizeKey(params.code || params.name);
    if (!dedupKey) return;

    const existing = map.get(dedupKey);
    if (existing) {
      existing.eventCount += 1;
      if (params.kind === 'timetable') {
        existing.fromTimetable = true;
        existing.timetableCount += 1;
        if (params.day && !existing.timetableDays.includes(params.day)) {
          existing.timetableDays.push(params.day);
          existing.timetableDays.sort(
            (a, b) => WEEKDAY_ORDER.indexOf(a) - WEEKDAY_ORDER.indexOf(b)
          );
        }
      } else {
        existing.calendarCount += 1;
        if (params.kind === 'google') existing.fromGoogleCalendar = true;
        else existing.fromLocalCalendar = true;
      }

      // Prefer a richer descriptive name over a bare code
      if (
        existing.code &&
        normalizeKey(existing.name) === normalizeKey(existing.code) &&
        normalizeKey(params.name) !== normalizeKey(params.code)
      ) {
        existing.name = params.name;
      }
      if (!existing.code && params.code) {
        existing.code = params.code;
      }
    } else {
      const alreadyAdded =
        findMatchingCourseIndex(existingCourses, params.code, params.name) !== -1;
      map.set(dedupKey, {
        key: dedupKey,
        code: params.code,
        name: params.name,
        eventCount: 1,
        timetableCount: params.kind === 'timetable' ? 1 : 0,
        calendarCount: params.kind === 'timetable' ? 0 : 1,
        fromTimetable: params.kind === 'timetable',
        fromGoogleCalendar: params.kind === 'google',
        fromLocalCalendar: params.kind === 'local',
        timetableDays: params.day ? [params.day] : [],
        sampleTitle: params.sampleTitle,
        alreadyAdded,
      });
    }
  };

  for (const slot of slots) {
    const parsed = parseCourseFromRawTitle(slot.subject || '');
    if (!parsed) continue;
    upsertCandidate({
      code: parsed.code,
      name: parsed.name,
      sampleTitle: slot.subject,
      kind: 'timetable',
      day: slot.day,
    });
  }

  for (const ev of events) {
    const parsed = parseCourseFromCalendarEvent(ev);
    if (!parsed) continue;
    upsertCandidate({
      code: parsed.code,
      name: parsed.name,
      sampleTitle: ev.title,
      kind: ev.source === 'google' ? 'google' : 'local',
    });
  }

  return Array.from(map.values()).sort((a, b) => {
    if (a.alreadyAdded !== b.alreadyAdded) return a.alreadyAdded ? 1 : -1;
    if (a.fromTimetable !== b.fromTimetable) return a.fromTimetable ? -1 : 1;
    if (a.fromGoogleCalendar !== b.fromGoogleCalendar) return a.fromGoogleCalendar ? -1 : 1;
    if (a.eventCount !== b.eventCount) return b.eventCount - a.eventCount;
    return (a.code || a.name).localeCompare(b.code || b.name);
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export const SyllabusCard: React.FC<SyllabusCardProps> = React.memo(({
  courses,
  onChangeCourses,
  activePalette,
  darkMode,
  searchQuery = '',
  cardTitle,
  onEditTitle,
  calendarEvents = [],
  timetableSlots = [],
  onChangeCalendarEvents,
}) => {
  const isOnline = useOnlineStatus();
  const [selectedCourseId, setSelectedCourseId] = useState<string>(courses[0]?.id || '');
  const [showAddCourse, setShowAddCourse] = useState(false);
  const [editingCourseId, setEditingCourseId] = useState<string | null>(null);
  const [editingTopic, setEditingTopic] = useState<{
    courseId: string;
    topicId: string;
    title: string;
  } | null>(null);
  const [courseName, setCourseName] = useState('');
  const [courseCode, setCourseCode] = useState('');
  const [topicsInput, setTopicsInput] = useState('');
  const [inlineTopic, setInlineTopic] = useState('');

  // Calendar + Timetable import modal state
  const [showCalendarImport, setShowCalendarImport] = useState(false);
  const [importSourceTab, setImportSourceTab] = useState<ImportSourceTab>('all');
  const [selectedCandidateKeys, setSelectedCandidateKeys] = useState<Record<string, boolean>>({});
  const [editedCandidates, setEditedCandidates] = useState<
    Record<string, { code: string; name: string }>
  >({});
  const [calendarSyncing, setCalendarSyncing] = useState(false);
  const [calendarSyncMessage, setCalendarSyncMessage] = useState<{
    kind: 'info' | 'error';
    text: string;
  } | null>(null);

  // Live image-to-card generation feed state
  const [liveFeed, setLiveFeed] = useState<LiveFeedState | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [liveHighlightIds, setLiveHighlightIds] = useState<Record<string, boolean>>({});

  // Refs to prevent stale closures during rapid SSE streaming
  const coursesRef = useRef<SyllabusCourse[]>(courses);
  coursesRef.current = courses;

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const courseChipsScrollRef = useRef<HTMLDivElement | null>(null);
  const topicsScrollRef = useRef<HTMLDivElement | null>(null);
  const scanModeOverrideRef = useRef<LiveFeedMode | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const highlightTimersRef = useRef<number[]>([]);
  const seqRef = useRef(0);

  // Convert mouse wheel scroll to horizontal scroll over the course chips strip without hijacking active Dashboard page scroll
  useEffect(() => {
    const el = courseChipsScrollRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth + 1) return;
      const isHorizontalIntent = Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey;
      // While the outer Dashboard page is mid-scroll, never steal vertical wheel events
      if (!isHorizontalIntent && isDashboardPageScrolling()) return;
      const primaryDelta = Math.abs(e.deltaX) >= Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (primaryDelta === 0) return;
      e.preventDefault();
      e.stopPropagation();
      el.scrollLeft += primaryDelta;
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [courses.length]);

  const applyCoursesUpdate = useCallback(
    (updater: (prev: SyllabusCourse[]) => SyllabusCourse[]) => {
      const next = updater(coursesRef.current);
      coursesRef.current = next;
      onChangeCourses(next);
      return next;
    },
    [onChangeCourses]
  );

  const flashLiveHighlight = useCallback((id: string) => {
    setLiveHighlightIds((prev) => ({ ...prev, [id]: true }));
    const timer = window.setTimeout(() => {
      setLiveHighlightIds((prev) => {
        if (!prev[id]) return prev;
        const copy = { ...prev };
        delete copy[id];
        return copy;
      });
    }, 2600);
    highlightTimersRef.current.push(timer);
  }, []);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      highlightTimersRef.current.forEach((t) => window.clearTimeout(t));
      highlightTimersRef.current = [];
    };
  }, []);

  const activeCourse =
    courses.find((c) => c.id === selectedCourseId) || courses[0] || null;

  const importCandidates = useMemo(
    () => extractImportCourseCandidates(calendarEvents, timetableSlots, courses),
    [calendarEvents, timetableSlots, courses]
  );

  const timetableCandidateCount = useMemo(
    () => importCandidates.filter((c) => c.fromTimetable).length,
    [importCandidates]
  );

  const calendarCandidateCount = useMemo(
    () => importCandidates.filter((c) => c.fromGoogleCalendar || c.fromLocalCalendar).length,
    [importCandidates]
  );

  const visibleImportCandidates = useMemo(() => {
    if (importSourceTab === 'timetable') {
      return importCandidates.filter((c) => c.fromTimetable);
    }
    if (importSourceTab === 'calendar') {
      return importCandidates.filter((c) => c.fromGoogleCalendar || c.fromLocalCalendar);
    }
    return importCandidates;
  }, [importCandidates, importSourceTab]);

  const newImportCourseCount = useMemo(
    () => importCandidates.filter((c) => !c.alreadyAdded).length,
    [importCandidates]
  );

  // Keep candidate checkboxes and editable overrides synchronized when opening or after Google Calendar pull
  const syncCandidateSelectionFromList = useCallback(
    (candidates: ImportCourseCandidate[], preserveExisting = false) => {
      setSelectedCandidateKeys((prev) => {
        const next: Record<string, boolean> = preserveExisting ? { ...prev } : {};
        for (const cand of candidates) {
          if (!preserveExisting || !(cand.key in next)) {
            next[cand.key] = !cand.alreadyAdded;
          }
        }
        return next;
      });
      setEditedCandidates((prev) => {
        const next: Record<string, { code: string; name: string }> = preserveExisting
          ? { ...prev }
          : {};
        for (const cand of candidates) {
          if (!preserveExisting || !(cand.key in next)) {
            next[cand.key] = { code: cand.code, name: cand.name };
          }
        }
        return next;
      });
    },
    []
  );

  const openCalendarImportModal = (initialTab: ImportSourceTab = 'all') => {
    setCalendarSyncMessage(null);
    setImportSourceTab(initialTab);
    syncCandidateSelectionFromList(importCandidates, false);
    setShowCalendarImport(true);
  };

  useEffect(() => {
    if (showCalendarImport) {
      syncCandidateSelectionFromList(importCandidates, true);
    }
  }, [importCandidates, showCalendarImport, syncCandidateSelectionFromList]);

  const handleSyncGoogleCalendar = async () => {
    if (!onChangeCalendarEvents || calendarSyncing) return;
    if (!isOnline) {
      setCalendarSyncMessage({
        kind: 'error',
        text: 'Offline — syncing with Google Calendar requires an internet connection.',
      });
      return;
    }
    setCalendarSyncing(true);
    setCalendarSyncMessage(null);
    try {
      let token = getGoogleCalendarAccessToken();
      let freshlyAuthorized = false;
      if (!token) {
        token = await reauthorizeGoogleCalendar();
        freshlyAuthorized = true;
      }
      let pulled: CalendarEventEntry[];
      try {
        pulled = await pullGoogleCalendarEvents(token);
      } catch (err: any) {
        const msg = String(err?.message || '');
        if (!freshlyAuthorized && /expired|reconnect|401/i.test(msg)) {
          const freshToken = await reauthorizeGoogleCalendar();
          pulled = await pullGoogleCalendarEvents(freshToken);
        } else {
          throw err;
        }
      }

      const merged = mergeGoogleAndLocalEvents(calendarEvents, pulled);
      onChangeCalendarEvents(merged);

      const nextCandidates = extractImportCourseCandidates(
        merged,
        timetableSlots,
        coursesRef.current
      );
      syncCandidateSelectionFromList(nextCandidates, true);

      const calCoursesFound = nextCandidates.filter(
        (c) => c.fromGoogleCalendar || c.fromLocalCalendar
      ).length;

      setCalendarSyncMessage({
        kind: 'info',
        text: `Synced ${pulled.length} Google Calendar ${
          pulled.length === 1 ? 'event' : 'events'
        } · ${calCoursesFound} calendar ${calCoursesFound === 1 ? 'course' : 'courses'} found.`,
      });
    } catch (err: any) {
      setCalendarSyncMessage({
        kind: 'error',
        text: err?.message || 'Could not sync Google Calendar.',
      });
    } finally {
      setCalendarSyncing(false);
    }
  };

  const handleConfirmImportCalendarCourses = (e: React.FormEvent) => {
    e.preventDefault();
    const chosen = visibleImportCandidates.filter((c) => selectedCandidateKeys[c.key]);
    if (chosen.length === 0) return;

    let firstAddedId = '';
    applyCoursesUpdate((prev) => {
      const next = [...prev];
      const now = Date.now();
      chosen.forEach((cand, idx) => {
        const edited = editedCandidates[cand.key];
        const finalCode = (edited?.code ?? cand.code).trim().toUpperCase();
        const finalName = (edited?.name ?? cand.name).trim() || finalCode;
        if (!finalName) return;

        const existingIdx = findMatchingCourseIndex(next, finalCode, finalName);
        if (existingIdx !== -1) {
          if (!firstAddedId) firstAddedId = next[existingIdx].id;
          return;
        }

        const newId = `syl-imp-${now}-${idx}`;
        next.push({
          id: newId,
          code: finalCode || undefined,
          name: finalName,
          topics: [],
        });
        if (!firstAddedId) firstAddedId = newId;
        flashLiveHighlight(newId);
      });
      return next;
    });

    if (firstAddedId) {
      setSelectedCourseId(firstAddedId);
    }
    setShowCalendarImport(false);
  };

  const selectedImportCount = useMemo(
    () => visibleImportCandidates.filter((c) => selectedCandidateKeys[c.key]).length,
    [visibleImportCandidates, selectedCandidateKeys]
  );

  // Live Image/PDF-to-Card Generation Feed processor
  const processSyllabusFiles = useCallback(
    async (files: File[], modeOverride?: LiveFeedMode) => {
      const validFiles = files.filter(
        (f) => f.type.startsWith('image/') || f.type === 'application/pdf'
      );
      if (validFiles.length === 0) {
        setLiveFeed({
          status: 'error',
          fileName: files[0]?.name || 'Unsupported file',
          isPdf: false,
          statusMessage: 'Please upload an image (PNG, JPG, WebP) or PDF syllabus.',
          coursesAdded: 0,
          topicsAdded: 0,
          queueIndex: 1,
          queueTotal: 1,
          mode: modeOverride || 'auto',
          error: 'Only image and PDF files can be scanned into syllabus cards.',
        });
        return;
      }

      if (!isOnline) {
        setLiveFeed({
          status: 'error',
          fileName: validFiles[0]?.name || 'Syllabus scan',
          isPdf: Boolean(
            validFiles[0]?.type === 'application/pdf' ||
              validFiles[0]?.name.toLowerCase().endsWith('.pdf')
          ),
          statusMessage: 'Offline — AI syllabus scanning paused',
          coursesAdded: 0,
          topicsAdded: 0,
          queueIndex: 1,
          queueTotal: validFiles.length,
          mode: modeOverride || 'auto',
          error: 'Offline — AI syllabus scanning requires an internet connection. Manual courses & topics remain editable offline.',
        });
        return;
      }

      if (!getActiveGeminiApiKey().trim()) {
        setLiveFeed({
          status: 'error',
          fileName: validFiles[0]?.name || 'Syllabus scan',
          isPdf: Boolean(
            validFiles[0]?.type === 'application/pdf' ||
              validFiles[0]?.name.toLowerCase().endsWith('.pdf')
          ),
          statusMessage: 'AI syllabus scanning is disabled',
          coursesAdded: 0,
          topicsAdded: 0,
          queueIndex: 1,
          queueTotal: validFiles.length,
          mode: modeOverride || 'auto',
          error: 'AI syllabus scanning is disabled because no Gemini API key is configured. Add your key in Settings to enable AI scan.',
        });
        return;
      }

      // Abort any previous active scan
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      const requestedMode: LiveFeedMode = modeOverride ?? 'auto';
      const lockedActiveCourse =
        requestedMode === 'active'
          ? coursesRef.current.find((c) => c.id === selectedCourseId) ||
            coursesRef.current[0] ||
            null
          : null;
      const effectiveMode: LiveFeedMode = lockedActiveCourse ? 'active' : 'auto';
      const targetCourseLabel = lockedActiveCourse
        ? lockedActiveCourse.code
          ? `${lockedActiveCourse.code} · ${lockedActiveCourse.name}`
          : lockedActiveCourse.name
        : undefined;

      let totalCoursesCreated = 0;
      let totalTopicsCreated = 0;

      for (let i = 0; i < validFiles.length; i += 1) {
        if (controller.signal.aborted) break;
        const file = validFiles[i];
        const isPdf = file.type === 'application/pdf';

        let dataUrl = '';
        try {
          dataUrl = await readFileAsDataUrl(file);
        } catch (err: any) {
          setLiveFeed({
            status: 'error',
            fileName: file.name,
            isPdf,
            statusMessage: 'Could not read file.',
            coursesAdded: totalCoursesCreated,
            topicsAdded: totalTopicsCreated,
            queueIndex: i + 1,
            queueTotal: validFiles.length,
            mode: effectiveMode,
            targetCourseLabel,
            error: err?.message || 'Failed to read syllabus file.',
          });
          return;
        }

        const previewUrl = isPdf ? undefined : dataUrl;

        setLiveFeed({
          status: 'streaming',
          fileName: file.name,
          previewUrl,
          isPdf,
          statusMessage:
            validFiles.length > 1
              ? `Scanning image ${i + 1} of ${validFiles.length}...`
              : 'Connecting live syllabus vision feed...',
          coursesAdded: totalCoursesCreated,
          topicsAdded: totalTopicsCreated,
          queueIndex: i + 1,
          queueTotal: validFiles.length,
          mode: effectiveMode,
          targetCourseLabel,
        });

        try {
          await streamSyllabusFromImage({
            imageDataUrl: dataUrl,
            mimeType: file.type,
            targetCourseName: lockedActiveCourse?.name,
            targetCourseCode: lockedActiveCourse?.code,
            existingCourses: coursesRef.current.map((c) => ({
              code: c.code,
              name: c.name,
            })),
            signal: controller.signal,
            onStatus: (message) => {
              setLiveFeed((prev) =>
                prev
                  ? {
                      ...prev,
                      statusMessage: message,
                    }
                  : prev
              );
            },
            onCourse: (detected) => {
              if (controller.signal.aborted) return;
              if (effectiveMode === 'active' && lockedActiveCourse) {
                setSelectedCourseId(lockedActiveCourse.id);
                return;
              }

              let targetId = '';
              let wasCreated = false;
              applyCoursesUpdate((prev) => {
                const matchIdx = findMatchingCourseIndex(prev, detected.code, detected.name);
                if (matchIdx !== -1) {
                  targetId = prev[matchIdx].id;
                  return prev;
                }
                seqRef.current += 1;
                const newId = `syl-live-${Date.now()}-${seqRef.current}`;
                targetId = newId;
                wasCreated = true;
                return [
                  ...prev,
                  {
                    id: newId,
                    code: detected.code?.trim().toUpperCase() || undefined,
                    name: detected.name.trim() || detected.code?.trim() || 'Scanned Course',
                    topics: [],
                  },
                ];
              });

              if (targetId) {
                setSelectedCourseId(targetId);
                if (wasCreated) {
                  totalCoursesCreated += 1;
                  flashLiveHighlight(targetId);
                  setLiveFeed((prev) =>
                    prev
                      ? {
                          ...prev,
                          coursesAdded: totalCoursesCreated,
                          statusMessage: `Detected ${detected.code ? `${detected.code} · ` : ''}${detected.name}`,
                        }
                      : prev
                  );
                }
              }
            },
            onTopic: (detected) => {
              if (controller.signal.aborted) return;
              const cleanTitle = detected.title.trim();
              if (!cleanTitle) return;

              let courseIdToFocus = '';
              let createdTopicId = '';
              let createdCourseId = '';

              applyCoursesUpdate((prev) => {
                let targetIdx = -1;
                if (effectiveMode === 'active' && lockedActiveCourse) {
                  targetIdx = prev.findIndex((c) => c.id === lockedActiveCourse.id);
                }
                if (targetIdx === -1) {
                  targetIdx = findMatchingCourseIndex(
                    prev,
                    detected.courseCode,
                    detected.courseName
                  );
                }

                const next = [...prev];
                if (targetIdx === -1) {
                  seqRef.current += 1;
                  const newCourseId = `syl-live-${Date.now()}-${seqRef.current}`;
                  createdCourseId = newCourseId;
                  next.push({
                    id: newCourseId,
                    code: detected.courseCode?.trim().toUpperCase() || undefined,
                    name:
                      detected.courseName.trim() ||
                      detected.courseCode?.trim() ||
                      'Scanned Syllabus',
                    topics: [],
                  });
                  targetIdx = next.length - 1;
                }

                const targetCourse = next[targetIdx];
                courseIdToFocus = targetCourse.id;

                const normTitle = normalizeKey(cleanTitle);
                const alreadyExists = targetCourse.topics.some(
                  (t) => normalizeKey(t.title) === normTitle
                );
                if (alreadyExists) {
                  return next;
                }

                seqRef.current += 1;
                const newTopicId = `top-live-${Date.now()}-${seqRef.current}`;
                createdTopicId = newTopicId;
                const newTopic: SyllabusTopic = {
                  id: newTopicId,
                  title: cleanTitle,
                  completed: false,
                };
                next[targetIdx] = {
                  ...targetCourse,
                  topics: [...targetCourse.topics, newTopic],
                };
                return next;
              });

              if (createdCourseId) {
                totalCoursesCreated += 1;
                flashLiveHighlight(createdCourseId);
              }
              if (courseIdToFocus) {
                setSelectedCourseId(courseIdToFocus);
              }
              if (createdTopicId) {
                totalTopicsCreated += 1;
                flashLiveHighlight(createdTopicId);
                setLiveFeed((prev) =>
                  prev
                    ? {
                        ...prev,
                        coursesAdded: totalCoursesCreated,
                        topicsAdded: totalTopicsCreated,
                        statusMessage: `Added “${cleanTitle}”`,
                      }
                    : prev
                );
              }
            },
          });
        } catch (err: any) {
          if (err?.name === 'AbortError' || controller.signal.aborted) {
            setLiveFeed((prev) =>
              prev
                ? {
                    ...prev,
                    status: 'done',
                    statusMessage: `Stopped · ${totalCoursesCreated} ${
                      totalCoursesCreated === 1 ? 'course' : 'courses'
                    }, ${totalTopicsCreated} ${totalTopicsCreated === 1 ? 'topic' : 'topics'} kept.`,
                  }
                : prev
            );
            return;
          }

          setLiveFeed((prev) =>
            prev
              ? {
                  ...prev,
                  status: 'error',
                  error: err?.message || 'Failed to decode syllabus image.',
                  statusMessage: 'Scan interrupted',
                }
              : null
          );
          return;
        }
      }

      if (!controller.signal.aborted) {
        setLiveFeed((prev) =>
          prev
            ? {
                ...prev,
                status: 'done',
                coursesAdded: totalCoursesCreated,
                topicsAdded: totalTopicsCreated,
                statusMessage:
                  totalCoursesCreated > 0 || totalTopicsCreated > 0
                    ? `Live feed complete · ${totalCoursesCreated} new ${
                        totalCoursesCreated === 1 ? 'course' : 'courses'
                      }, ${totalTopicsCreated} ${totalTopicsCreated === 1 ? 'topic' : 'topics'}`
                    : 'Scan finished · no new syllabus cards detected (duplicates skipped).',
              }
            : prev
        );
      }
    },
    [applyCoursesUpdate, flashLiveHighlight, selectedCourseId]
  );

  const triggerFilePicker = (mode?: LiveFeedMode) => {
    if (!isOnline) return;
    scanModeOverrideRef.current = mode ?? null;
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    const override = scanModeOverrideRef.current ?? undefined;
    scanModeOverrideRef.current = null;
    if (files.length > 0) {
      void processSyllabusFiles(files, override);
    }
  };

  const handleStopLiveFeed = () => {
    abortControllerRef.current?.abort();
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (Array.from(e.dataTransfer.types || []).includes('Files')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      if (!isDragOver) setIsDragOver(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsDragOver(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    if (!Array.from(e.dataTransfer.types || []).includes('Files')) return;
    e.preventDefault();
    setIsDragOver(false);
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length > 0) {
      void processSyllabusFiles(files);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const items = Array.from(e.clipboardData?.items || []);
    const imageFiles: File[] = [];
    for (const item of items) {
      if (item.kind === 'file' && (item.type.startsWith('image/') || item.type === 'application/pdf')) {
        const f = item.getAsFile();
        if (f) imageFiles.push(f);
      }
    }
    if (imageFiles.length > 0) {
      e.preventDefault();
      void processSyllabusFiles(imageFiles);
    }
  };

  const totalTopics = courses.reduce((sum, c) => sum + c.topics.length, 0);
  const completedTopics = courses.reduce(
    (sum, c) => sum + c.topics.filter((t) => t.completed).length,
    0
  );
  const overallPct =
    totalTopics > 0 ? Math.round((completedTopics / totalTopics) * 100) : 0;

  const closeCourseModal = () => {
    setShowAddCourse(false);
    setEditingCourseId(null);
    setCourseName('');
    setCourseCode('');
    setTopicsInput('');
  };

  const openAddCourse = () => {
    setEditingCourseId(null);
    setCourseName('');
    setCourseCode('');
    setTopicsInput('');
    setShowAddCourse(true);
  };

  const openEditCourse = (course: SyllabusCourse) => {
    setEditingCourseId(course.id);
    setCourseName(course.name);
    setCourseCode(course.code || '');
    setTopicsInput('');
    setShowAddCourse(true);
  };

  const handleAddOrUpdateCourse = (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseName.trim()) return;

    if (editingCourseId) {
      applyCoursesUpdate((prev) =>
        prev.map((c) =>
          c.id === editingCourseId
            ? {
                ...c,
                name: courseName.trim(),
                code: courseCode.trim() || undefined,
              }
            : c
        )
      );
      closeCourseModal();
      return;
    }

    const rawLines = topicsInput
      .split(/\n|,/g)
      .map((s) => s.trim())
      .filter(Boolean);

    const newCourse: SyllabusCourse = {
      id: `syl-${Date.now()}`,
      name: courseName.trim(),
      code: courseCode.trim() || undefined,
      topics: rawLines.map((title, idx) => ({
        id: `top-${Date.now()}-${idx}`,
        title,
        completed: false,
      })),
    };

    applyCoursesUpdate((prev) => [...prev, newCourse]);
    setSelectedCourseId(newCourse.id);
    closeCourseModal();
  };

  const handleSaveTopicTitle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTopic || !editingTopic.title.trim()) return;
    applyCoursesUpdate((prev) =>
      prev.map((c) =>
        c.id === editingTopic.courseId
          ? {
              ...c,
              topics: c.topics.map((t) =>
                t.id === editingTopic.topicId ? { ...t, title: editingTopic.title.trim() } : t
              ),
            }
          : c
      )
    );
    setEditingTopic(null);
  };

  const handleAddTopicToCourse = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCourse || !inlineTopic.trim()) return;
    const items = inlineTopic
      .split(/\n|,/g)
      .map((s) => s.trim())
      .filter(Boolean);
    applyCoursesUpdate((prev) =>
      prev.map((c) =>
        c.id === activeCourse.id
          ? {
              ...c,
              topics: [
                ...c.topics,
                ...items.map((title, i) => ({
                  id: `top-${Date.now()}-${i}`,
                  title,
                  completed: false,
                })),
              ],
            }
          : c
      )
    );
    setInlineTopic('');
  };

  const handleToggleTopic = (courseId: string, topicId: string) => {
    applyCoursesUpdate((prev) =>
      prev.map((c) =>
        c.id === courseId
          ? {
              ...c,
              topics: c.topics.map((t) =>
                t.id === topicId ? { ...t, completed: !t.completed } : t
              ),
            }
          : c
      )
    );
  };

  const handleDeleteTopic = (courseId: string, topicId: string) => {
    applyCoursesUpdate((prev) =>
      prev.map((c) =>
        c.id === courseId
          ? { ...c, topics: c.topics.filter((t) => t.id !== topicId) }
          : c
      )
    );
  };

  const handleDeleteCourse = (courseId: string) => {
    const next = applyCoursesUpdate((prev) => prev.filter((c) => c.id !== courseId));
    if (selectedCourseId === courseId) {
      setSelectedCourseId(next[0]?.id || '');
    }
  };

  const isCourseCompleted = (c: SyllabusCourse) =>
    c.topics.length > 0 && c.topics.every((t) => t.completed);

  const orderedCourses = useMemo(() => {
    const activeList = courses.filter((c) => !isCourseCompleted(c));
    const completedList = courses.filter((c) => isCourseCompleted(c));
    return [...activeList, ...completedList];
  }, [courses]);

  const q = searchQuery.trim().toLowerCase();
  const visibleTopics = useMemo(() => {
    const base = (activeCourse?.topics || []).filter((t) =>
      !q ? true : t.title.toLowerCase().includes(q)
    );
    const pending = base.filter((t) => !t.completed);
    const done = base.filter((t) => t.completed);
    return [...pending, ...done];
  }, [activeCourse?.topics, q]);

  const handleReorderCourses = useCallback(
    (nextOrdered: SyllabusCourse[]) => {
      const nextCourseIds = nextOrdered.map((c) => c.id);
      applyCoursesUpdate((prev) => applySubsetOrder(prev, nextCourseIds));
    },
    [applyCoursesUpdate]
  );

  const handleReorderTopics = useCallback(
    (nextVisible: SyllabusTopic[]) => {
      if (!activeCourse) return;
      const targetCourseId = activeCourse.id;
      const nextTopicIds = nextVisible.map((t) => t.id);
      applyCoursesUpdate((prev) =>
        prev.map((c) =>
          c.id === targetCourseId
            ? { ...c, topics: applySubsetOrder(c.topics, nextTopicIds) }
            : c
        )
      );
    },
    [activeCourse, applyCoursesUpdate]
  );

  const canReorderCourses = orderedCourses.length >= 2;
  const canReorderTopics = visibleTopics.length >= 2;

  const coursePct =
    activeCourse && activeCourse.topics.length > 0
      ? Math.round(
          (activeCourse.topics.filter((t) => t.completed).length /
            activeCourse.topics.length) *
            100
        )
      : 0;

  return (
    <div
      className="relative flex flex-col gap-3.5 h-full min-h-0 outline-none"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onPaste={handlePaste}
      tabIndex={-1}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,application/pdf"
        multiple
        onChange={handleFileInputChange}
        className="hidden"
      />

      {/* Drag-and-drop overlay for instant live image-to-card generation */}
      <AnimatePresence>
        {isDragOver && (
          <motion.div
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.16 }}
            className="absolute inset-0 z-30 rounded-2xl border-2 border-dashed flex flex-col items-center justify-center gap-2 p-6 text-center backdrop-blur-md pointer-events-none"
            style={{
              borderColor: activePalette.primary,
              backgroundColor: darkMode ? 'rgba(9, 13, 24, 0.86)' : 'rgba(255, 255, 255, 0.88)',
            }}
          >
            <div
              className="w-11 h-11 rounded-2xl flex items-center justify-center shadow-lg"
              style={{
                background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
              }}
            >
              <Upload className="w-5 h-5 text-slate-950" />
            </div>
            <p className={`text-sm font-bold ${darkMode ? 'text-white' : 'text-slate-900'}`}>
              Drop syllabus image or PDF
            </p>
            <p className={`text-xs max-w-[240px] ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>
              Courses and topic cards will stream live into your tracker as Gemini reads the page.
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header */}
      <div className="flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <BookOpen className="w-4 h-4 shrink-0" style={{ color: activePalette.primary }} />
            {onEditTitle ? (
              <button
                type="button"
                onClick={onEditTitle}
                title="Click to rename card"
                className="min-w-0 text-left cursor-pointer hover:opacity-80 transition"
              >
                <h3
                  className={`text-base font-bold truncate ${
                    darkMode ? 'text-slate-100' : 'text-slate-900'
                  }`}
                >
                  {cardTitle || 'Syllabus Tracker'}
                </h3>
              </button>
            ) : (
              <h3
                className={`text-base font-bold truncate ${
                  darkMode ? 'text-slate-100' : 'text-slate-900'
                }`}
              >
                {cardTitle || 'Syllabus Tracker'}
              </h3>
            )}
          </div>
          <p
            className={`text-xs tabular-nums ${
              darkMode ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            {courses.length} {courses.length === 1 ? 'course' : 'courses'} · {completedTopics}/
            {totalTopics} topics ({overallPct}%)
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Import from Timetable or Calendar button */}
          <button
            type="button"
            onClick={() => openCalendarImportModal('all')}
            className={`adaptive-icon-btn relative h-8 px-2.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition hover:scale-[1.03] active:scale-95 shrink-0 ${
              darkMode
                ? 'bg-slate-900/50 border-white/10 text-slate-200 hover:border-white/25 hover:bg-slate-800/70'
                : 'bg-white/70 border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-white'
            }`}
            title="Import courses from Timetable or Calendar"
            aria-label="Import courses"
          >
            <CalendarRange className="w-3.5 h-3.5 shrink-0" style={{ color: activePalette.primary }} />
            <span className="adaptive-icon-label">Import</span>
            {newImportCourseCount > 0 && (
              <span
                className="px-1.5 py-0.2 rounded-md text-[10px] font-bold text-slate-950 tabular-nums leading-4"
                style={{ backgroundColor: activePalette.primary }}
              >
                {newImportCourseCount}
              </span>
            )}
          </button>

          {/* Live Image-to-Card Scan button */}
          <button
            type="button"
            disabled={!isOnline}
            onClick={() => triggerFilePicker('auto')}
            className={`adaptive-icon-btn h-8 px-2.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition hover:scale-[1.03] active:scale-95 shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
              liveFeed?.status === 'streaming'
                ? 'border-transparent text-slate-950'
                : darkMode
                ? 'bg-slate-900/50 border-white/10 text-slate-200 hover:border-white/25 hover:bg-slate-800/70'
                : 'bg-white/70 border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-white'
            }`}
            style={
              liveFeed?.status === 'streaming'
                ? {
                    background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                  }
                : undefined
            }
            title={
              !isOnline
                ? 'Offline — AI syllabus scanning requires an internet connection'
                : 'Live image/PDF to card feed (or drag & drop / Ctrl+V a syllabus screenshot)'
            }
            aria-label={liveFeed?.status === 'streaming' ? 'Live scan streaming' : 'Scan syllabus photo or PDF'}
          >
            {liveFeed?.status === 'streaming' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <ImagePlus className="w-3.5 h-3.5 shrink-0" style={{ color: activePalette.primary }} />
            )}
            <span className="adaptive-icon-label">
              {liveFeed?.status === 'streaming' ? 'Live' : 'Scan'}
            </span>
          </button>

          {/* Manual Add Course button */}
          <button
            type="button"
            onClick={openAddCourse}
            style={{
              background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
            }}
            className="w-8 h-8 rounded-xl text-slate-950 flex items-center justify-center font-bold shadow-md hover:scale-105 active:scale-95 transition shrink-0"
            title="Add course syllabus manually"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
          </button>
        </div>
      </div>

      {/* Live Image-to-Card Generation Feed Banner */}
      <AnimatePresence initial={false}>
        {liveFeed && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
            className={`shrink-0 rounded-xl border p-2.5 flex items-center gap-3 liquid-glass-tile ${
              liveFeed.status === 'error'
                ? darkMode
                  ? 'border-rose-500/40 bg-rose-950/25'
                  : 'border-rose-300 bg-rose-50/70'
                : ''
            }`}
            style={
              liveFeed.status === 'streaming'
                ? { borderColor: `${activePalette.primary}65` }
                : undefined
            }
          >
            {/* Thumbnail with animated live scan laser */}
            <div
              className={`relative w-11 h-11 rounded-lg overflow-hidden shrink-0 border flex items-center justify-center ${
                darkMode ? 'bg-slate-950/80 border-white/10' : 'bg-slate-100 border-slate-200'
              }`}
            >
              {liveFeed.previewUrl ? (
                <img
                  src={liveFeed.previewUrl}
                  alt={liveFeed.fileName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <FileText className="w-5 h-5" style={{ color: activePalette.primary }} />
              )}
              {liveFeed.status === 'streaming' && (
                <motion.div
                  initial={{ top: '0%' }}
                  animate={{ top: ['0%', '88%', '0%'] }}
                  transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
                  className="absolute left-0 right-0 h-0.5 shadow-sm"
                  style={{
                    backgroundColor: activePalette.primary,
                    boxShadow: `0 0 8px ${activePalette.primary}`,
                  }}
                />
              )}
            </div>

            {/* Live telemetry / progress info */}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                {liveFeed.status === 'streaming' ? (
                  <span
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider text-slate-950 shrink-0"
                    style={{ backgroundColor: activePalette.primary }}
                  >
                    <Sparkles className="w-2.5 h-2.5" />
                    Live
                  </span>
                ) : liveFeed.status === 'done' ? (
                  <CheckCircle2
                    className="w-3.5 h-3.5 shrink-0"
                    style={{ color: activePalette.primary }}
                  />
                ) : null}
                <span
                  className={`text-xs font-semibold truncate ${
                    darkMode ? 'text-slate-100' : 'text-slate-900'
                  }`}
                >
                  {liveFeed.fileName}
                </span>
                {liveFeed.queueTotal > 1 && (
                  <span
                    className={`text-[10px] font-mono tabular-nums shrink-0 ${
                      darkMode ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    {liveFeed.queueIndex}/{liveFeed.queueTotal}
                  </span>
                )}
              </div>
              <p
                className={`text-[11px] truncate mt-0.5 ${
                  liveFeed.status === 'error'
                    ? darkMode
                      ? 'text-rose-300'
                      : 'text-rose-700'
                    : darkMode
                    ? 'text-slate-400'
                    : 'text-slate-600'
                }`}
              >
                {liveFeed.error || liveFeed.statusMessage}
              </p>
              <div className="flex items-center gap-2 mt-1 flex-wrap">
                <span
                  className="text-[10px] font-mono tabular-nums font-semibold"
                  style={{ color: activePalette.primary }}
                >
                  +{liveFeed.coursesAdded} {liveFeed.coursesAdded === 1 ? 'course' : 'courses'} · +
                  {liveFeed.topicsAdded} {liveFeed.topicsAdded === 1 ? 'topic' : 'topics'}
                </span>
                {liveFeed.mode === 'active' && liveFeed.targetCourseLabel && (
                  <span
                    className={`text-[10px] truncate max-w-[160px] ${
                      darkMode ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    → {liveFeed.targetCourseLabel}
                  </span>
                )}
              </div>
            </div>

            {/* Feed Actions */}
            <div className="flex items-center gap-1 shrink-0">
              {liveFeed.status === 'streaming' ? (
                <button
                  type="button"
                  onClick={handleStopLiveFeed}
                  className={`adaptive-icon-btn px-2 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 border transition ${
                    darkMode
                      ? 'bg-rose-500/15 border-rose-500/35 text-rose-300 hover:bg-rose-500/25'
                      : 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100'
                  }`}
                  title="Stop live generation"
                  aria-label="Stop live generation"
                >
                  <Square className="w-2.5 h-2.5 shrink-0 fill-current" />
                  <span className="adaptive-icon-label">Stop</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={!isOnline}
                    onClick={() => triggerFilePicker()}
                    className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                      darkMode
                        ? 'bg-white/5 border-white/10 text-slate-200 hover:bg-white/10'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                    title={
                      !isOnline
                        ? 'Offline — AI syllabus scanning requires an internet connection'
                        : 'Scan another syllabus image or PDF'
                    }
                  >
                    Scan more
                  </button>
                  <button
                    type="button"
                    onClick={() => setLiveFeed(null)}
                    className={`p-1 rounded-lg transition ${
                      darkMode
                        ? 'text-slate-400 hover:text-white hover:bg-white/10'
                        : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                    }`}
                    title="Dismiss banner"
                    aria-label="Dismiss live feed banner"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Import Courses from Timetable or Calendar Modal */}
      <DashboardModal
        isOpen={showCalendarImport}
        onClose={() => setShowCalendarImport(false)}
        title="Import Courses from Timetable or Calendar"
        subtitle="Pull courses directly from your Timetable block or synced Calendar events."
        icon={<CalendarRange className="w-4 h-4" style={{ color: activePalette.primary }} />}
        activePalette={activePalette}
        darkMode={darkMode}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleConfirmImportCalendarCourses} className="space-y-3.5">
          {/* Source Filter Tabs: All / Timetable / Calendar */}
          <div
            className={`grid grid-cols-3 gap-1 p-1 rounded-xl border ${
              darkMode ? 'bg-slate-950/70 border-white/10' : 'bg-slate-100/90 border-slate-200'
            }`}
          >
            {(
              [
                { id: 'all' as const, label: 'All', count: importCandidates.length },
                { id: 'timetable' as const, label: 'Timetable', count: timetableCandidateCount },
                { id: 'calendar' as const, label: 'Calendar', count: calendarCandidateCount },
              ]
            ).map((tab) => {
              const active = importSourceTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setImportSourceTab(tab.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                    active
                      ? 'text-slate-950 shadow-xs'
                      : darkMode
                      ? 'text-slate-300 hover:text-white hover:bg-white/5'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                  }`}
                  style={
                    active
                      ? {
                          background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                        }
                      : undefined
                  }
                >
                  <span>{tab.label}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded text-[10px] font-bold tabular-nums ${
                      active
                        ? 'bg-slate-950/15 text-slate-950'
                        : darkMode
                        ? 'bg-white/10 text-slate-300'
                        : 'bg-slate-200/80 text-slate-700'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Top bar: Google Calendar Sync & Quick Select */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {importSourceTab !== 'timetable' && onChangeCalendarEvents ? (
              <button
                type="button"
                onClick={handleSyncGoogleCalendar}
                disabled={calendarSyncing || !isOnline}
                title={
                  !isOnline
                    ? 'Offline — syncing Google Calendar requires an internet connection'
                    : 'Sync courses from Google Calendar'
                }
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  darkMode
                    ? 'bg-slate-900/70 border-white/15 text-slate-100 hover:bg-slate-800'
                    : 'bg-slate-50 border-slate-300 text-slate-800 hover:bg-slate-100'
                }`}
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${calendarSyncing ? 'animate-spin' : ''}`}
                  style={{ color: activePalette.primary }}
                />
                {calendarSyncing ? 'Syncing Calendar...' : 'Sync Google Calendar'}
              </button>
            ) : (
              <span
                className={`text-xs ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}
              >
                {timetableSlots.length} timetable {timetableSlots.length === 1 ? 'slot' : 'slots'}
              </span>
            )}

            {visibleImportCandidates.length > 0 && (
              <div className="flex items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCandidateKeys((prev) => {
                      const next = { ...prev };
                      visibleImportCandidates.forEach((c) => {
                        next[c.key] = !c.alreadyAdded;
                      });
                      return next;
                    });
                  }}
                  className={`px-2 py-1 rounded-lg transition ${
                    darkMode
                      ? 'text-slate-300 hover:bg-white/10'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Select New
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCandidateKeys((prev) => {
                      const next = { ...prev };
                      visibleImportCandidates.forEach((c) => {
                        next[c.key] = true;
                      });
                      return next;
                    });
                  }}
                  className={`px-2 py-1 rounded-lg transition ${
                    darkMode
                      ? 'text-slate-300 hover:bg-white/10'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCandidateKeys((prev) => {
                      const next = { ...prev };
                      visibleImportCandidates.forEach((c) => {
                        next[c.key] = false;
                      });
                      return next;
                    });
                  }}
                  className={`px-2 py-1 rounded-lg transition ${
                    darkMode
                      ? 'text-slate-400 hover:bg-white/10'
                      : 'text-slate-500 hover:bg-slate-100'
                  }`}
                >
                  Clear
                </button>
              </div>
            )}
          </div>

          {calendarSyncMessage && (
            <div
              className={`px-3 py-2 rounded-xl text-xs border leading-relaxed ${
                calendarSyncMessage.kind === 'error'
                  ? darkMode
                    ? 'bg-rose-950/40 border-rose-500/35 text-rose-300'
                    : 'bg-rose-50 border-rose-200 text-rose-700'
                  : darkMode
                  ? 'bg-slate-900/70 border-white/10 text-slate-200'
                  : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              {calendarSyncMessage.text}
            </div>
          )}

          {/* Extracted Courses List */}
          {visibleImportCandidates.length > 0 ? (
            <div className="max-h-72 overflow-y-auto pr-1 space-y-2">
              {visibleImportCandidates.map((cand) => {
                const checked = Boolean(selectedCandidateKeys[cand.key]);
                const editVal = editedCandidates[cand.key] || {
                  code: cand.code,
                  name: cand.name,
                };
                return (
                  <div
                    key={cand.key}
                    className={`rounded-xl border p-2.5 transition ${
                      checked
                        ? darkMode
                          ? 'bg-slate-900/80 border-white/20'
                          : 'bg-white border-slate-300 shadow-xs'
                        : darkMode
                        ? 'bg-slate-950/45 border-white/8 opacity-75'
                        : 'bg-slate-50/70 border-slate-200 opacity-80'
                    }`}
                    style={
                      checked
                        ? { borderColor: `${activePalette.primary}55` }
                        : undefined
                    }
                  >
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedCandidateKeys((prev) => ({
                            ...prev,
                            [cand.key]: !prev[cand.key],
                          }))
                        }
                        className={`mt-1 w-4 h-4 rounded flex items-center justify-center border shrink-0 transition ${
                          checked
                            ? 'border-transparent text-slate-950'
                            : darkMode
                            ? 'border-white/25 bg-slate-950'
                            : 'border-slate-300 bg-white'
                        }`}
                        style={
                          checked
                            ? { backgroundColor: activePalette.primary }
                            : undefined
                        }
                        aria-label={`Select ${editVal.name}`}
                      >
                        {checked && <Check className="w-3 h-3 stroke-[3]" />}
                      </button>

                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="grid grid-cols-3 gap-2">
                          <input
                            type="text"
                            value={editVal.code}
                            onChange={(e) =>
                              setEditedCandidates((prev) => ({
                                ...prev,
                                [cand.key]: { ...editVal, code: e.target.value },
                              }))
                            }
                            placeholder="Code"
                            className={`px-2 py-1 rounded-lg text-xs font-mono border focus:outline-none ${
                              darkMode
                                ? 'bg-slate-950 border-white/10 text-slate-100 placeholder-slate-500'
                                : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
                            }`}
                          />
                          <input
                            type="text"
                            value={editVal.name}
                            onChange={(e) =>
                              setEditedCandidates((prev) => ({
                                ...prev,
                                [cand.key]: { ...editVal, name: e.target.value },
                              }))
                            }
                            placeholder="Course name"
                            className={`col-span-2 px-2 py-1 rounded-lg text-xs font-medium border focus:outline-none ${
                              darkMode
                                ? 'bg-slate-950 border-white/10 text-slate-100 placeholder-slate-500'
                                : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
                            }`}
                          />
                        </div>

                        <div className="flex items-center justify-between gap-2 text-[10px]">
                          <span
                            className={`truncate ${
                              darkMode ? 'text-slate-400' : 'text-slate-500'
                            }`}
                            title={cand.sampleTitle}
                          >
                            {cand.timetableDays.length > 0
                              ? `${cand.timetableDays.join(', ')} · “${cand.sampleTitle}”`
                              : `From “${cand.sampleTitle}”`}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            {cand.fromTimetable && (
                              <span
                                className={`px-1.5 py-0.5 rounded font-medium ${
                                  darkMode
                                    ? 'bg-amber-500/15 text-amber-300'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                Timetable
                              </span>
                            )}
                            {cand.fromGoogleCalendar && (
                              <span
                                className={`px-1.5 py-0.5 rounded font-medium ${
                                  darkMode
                                    ? 'bg-sky-500/15 text-sky-300'
                                    : 'bg-sky-100 text-sky-700'
                                }`}
                              >
                                Google Cal
                              </span>
                            )}
                            {!cand.fromGoogleCalendar && cand.fromLocalCalendar && (
                              <span
                                className={`px-1.5 py-0.5 rounded font-medium ${
                                  darkMode
                                    ? 'bg-white/8 text-slate-300'
                                    : 'bg-slate-200/70 text-slate-600'
                                }`}
                              >
                                Calendar
                              </span>
                            )}
                            <span
                              className={`tabular-nums ${
                                darkMode ? 'text-slate-400' : 'text-slate-500'
                              }`}
                            >
                              {cand.eventCount}×
                            </span>
                            {cand.alreadyAdded && (
                              <span
                                className="px-1.5 py-0.5 rounded font-semibold"
                                style={{
                                  backgroundColor: `${activePalette.primary}22`,
                                  color: activePalette.primary,
                                }}
                              >
                                Added
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div
              className={`rounded-xl border border-dashed py-8 px-4 text-center space-y-2 ${
                darkMode ? 'border-white/15 bg-slate-950/40' : 'border-slate-300 bg-slate-50'
              }`}
            >
              {importSourceTab === 'timetable' ? (
                <CalendarRange
                  className={`w-6 h-6 mx-auto ${darkMode ? 'text-slate-500' : 'text-slate-400'}`}
                />
              ) : (
                <CalendarDays
                  className={`w-6 h-6 mx-auto ${darkMode ? 'text-slate-500' : 'text-slate-400'}`}
                />
              )}
              <p className={`text-xs font-medium ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                {importSourceTab === 'timetable'
                  ? 'No courses found in your Timetable block yet.'
                  : importSourceTab === 'calendar'
                  ? 'No courses found in your Calendar yet.'
                  : 'No courses found in your Timetable or Calendar yet.'}
              </p>
              <p className={`text-[11px] ${darkMode ? 'text-slate-500' : 'text-slate-500'}`}>
                {importSourceTab === 'timetable'
                  ? 'Scan or add classes in your Timetable card and they will appear here automatically.'
                  : 'Sync Google Calendar above or add classes in your Timetable / Calendar block to import them here.'}
              </p>
            </div>
          )}

          <div className="pt-2 flex items-center justify-between gap-2">
            <span className={`text-xs tabular-nums ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              {selectedImportCount} of {visibleImportCandidates.length} selected
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowCalendarImport(false)}
                className={`px-4 py-2 rounded-xl text-xs transition ${
                  darkMode ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={selectedImportCount === 0}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-950 shadow hover:opacity-90 transition disabled:opacity-40"
                style={{
                  background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                }}
              >
                Add Selected ({selectedImportCount})
              </button>
            </div>
          </div>
        </form>
      </DashboardModal>

      {/* Add / Edit Course Modal */}
      <DashboardModal
        isOpen={showAddCourse}
        onClose={closeCourseModal}
        title={editingCourseId ? 'Edit Course Details' : 'Add Course Syllabus'}
        subtitle={
          editingCourseId
            ? 'Update the course code or course title.'
            : 'Enter a course code, title, and syllabus units separated by commas or newlines.'
        }
        icon={
          editingCourseId ? (
            <Pencil className="w-4 h-4" style={{ color: activePalette.primary }} />
          ) : (
            <BookOpen className="w-4 h-4" style={{ color: activePalette.primary }} />
          )
        }
        activePalette={activePalette}
        darkMode={darkMode}
      >
        <form onSubmit={handleAddOrUpdateCourse} className="space-y-3.5">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label
                className={`block text-xs font-medium mb-1 ${
                  darkMode ? 'text-slate-300' : 'text-slate-700'
                }`}
              >
                Course Code
              </label>
              <input
                type="text"
                value={courseCode}
                onChange={(e) => setCourseCode(e.target.value)}
                placeholder="e.g. CS301"
                className={`w-full px-3 py-2 rounded-xl text-xs border focus:outline-none ${
                  darkMode
                    ? 'bg-slate-950 border-white/10 text-slate-100 placeholder-slate-500'
                    : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                }`}
              />
            </div>
            <div className="col-span-2">
              <label
                className={`block text-xs font-medium mb-1 ${
                  darkMode ? 'text-slate-300' : 'text-slate-700'
                }`}
              >
                Course Name
              </label>
              <input
                type="text"
                required
                autoFocus
                value={courseName}
                onChange={(e) => setCourseName(e.target.value)}
                placeholder="e.g. Algorithms & Data Structures"
                className={`w-full px-3 py-2 rounded-xl text-sm border focus:outline-none ${
                  darkMode
                    ? 'bg-slate-950 border-white/10 text-slate-100 placeholder-slate-500'
                    : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                }`}
                style={{ borderColor: `${activePalette.primary}40` }}
              />
            </div>
          </div>

          {!editingCourseId && (
            <div>
              <label
                className={`block text-xs font-medium mb-1 ${
                  darkMode ? 'text-slate-300' : 'text-slate-700'
                }`}
              >
                Syllabus Topics / Units (Optional)
              </label>
              <textarea
                rows={4}
                value={topicsInput}
                onChange={(e) => setTopicsInput(e.target.value)}
                placeholder="Paste syllabus units or chapters separated by commas or newlines..."
                className={`w-full px-3 py-2 rounded-xl text-xs border focus:outline-none resize-none ${
                  darkMode
                    ? 'bg-slate-950 border-white/10 text-slate-100 placeholder-slate-500'
                    : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                }`}
              />
            </div>
          )}

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={closeCourseModal}
              className={`px-4 py-2 rounded-xl text-xs transition ${
                darkMode ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl text-xs font-bold text-slate-950 shadow hover:opacity-90 transition"
              style={{
                background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
              }}
            >
              {editingCourseId ? 'Save Changes' : 'Add Course'}
            </button>
          </div>
        </form>
      </DashboardModal>

      {/* Edit Syllabus Topic Modal */}
      <DashboardModal
        isOpen={Boolean(editingTopic)}
        onClose={() => setEditingTopic(null)}
        title="Edit Syllabus Topic"
        subtitle="Update the topic or unit title for this course."
        icon={<Pencil className="w-4 h-4" style={{ color: activePalette.primary }} />}
        activePalette={activePalette}
        darkMode={darkMode}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveTopicTitle} className="space-y-3.5">
          <div>
            <label
              className={`block text-xs font-medium mb-1 ${
                darkMode ? 'text-slate-300' : 'text-slate-700'
              }`}
            >
              Topic / Unit Title
            </label>
            <input
              type="text"
              required
              autoFocus
              value={editingTopic?.title || ''}
              onChange={(e) =>
                setEditingTopic((prev) => (prev ? { ...prev, title: e.target.value } : prev))
              }
              className={`w-full px-3 py-2 rounded-xl text-sm border focus:outline-none ${
                darkMode
                  ? 'bg-slate-950 border-white/10 text-slate-100 placeholder-slate-500'
                  : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
              }`}
              style={{ borderColor: `${activePalette.primary}40` }}
            />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingTopic(null)}
              className={`px-4 py-2 rounded-xl text-xs transition ${
                darkMode ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl text-xs font-bold text-slate-950 shadow hover:opacity-90 transition"
              style={{
                background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
              }}
            >
              Save Topic
            </button>
          </div>
        </form>
      </DashboardModal>

      {/* Course Selector Chips & Active Course Body */}
      {courses.length > 0 && (
        <>
          <div
            ref={courseChipsScrollRef}
            className="relative overflow-x-auto overscroll-x-contain no-scrollbar -mx-3.5 md:-mx-5 px-3.5 md:px-5 -my-2 py-2 shrink-0"
          >
            <Reorder.Group
              as="div"
              axis="x"
              values={orderedCourses}
              onReorder={handleReorderCourses}
              layoutScroll
              className="flex items-center gap-1.5 w-max min-w-full"
            >
              <AnimatePresence mode="popLayout" initial={false}>
                {orderedCourses.map((c) => {
                  const active = activeCourse?.id === c.id;
                  const isLiveNew = Boolean(liveHighlightIds[c.id]);
                  const completedCourse = isCourseCompleted(c);
                  const chipLabel = c.code ? `${c.code} · ${c.name}` : c.name;
                  return (
                    <SubCardReorderItem
                      key={c.id}
                      value={c}
                      axis="x"
                      variant="chip"
                      disabled={!canReorderCourses}
                      activePalette={activePalette}
                      darkMode={darkMode}
                      className="shrink-0"
                    >
                      {({ isDragging, wasJustDragged }) => (
                        <button
                          type="button"
                          draggable={false}
                          onClick={() => {
                            if (wasJustDragged()) return;
                            setSelectedCourseId(c.id);
                          }}
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold border whitespace-nowrap transition-[border-color,background-color,color,box-shadow] duration-200 flex items-center gap-1.5 ${
                            isDragging
                              ? 'cursor-grabbing'
                              : canReorderCourses
                              ? 'cursor-grab active:cursor-grabbing'
                              : 'cursor-pointer'
                          } ${
                            completedCourse
                              ? ''
                              : active
                              ? ''
                              : darkMode
                              ? 'bg-slate-900/30 border-white/10 text-slate-400 hover:text-white'
                              : 'bg-white/40 border-slate-200 text-slate-600 hover:text-slate-900'
                          }`}
                          style={
                            completedCourse
                              ? {
                                  background: active
                                    ? `linear-gradient(135deg, ${activePalette.primary}2c, ${activePalette.accent}1f)`
                                    : `linear-gradient(135deg, ${activePalette.primary}18, ${activePalette.accent}12)`,
                                  borderColor: isDragging
                                    ? activePalette.primary
                                    : active
                                    ? `${activePalette.primary}75`
                                    : `${activePalette.primary}45`,
                                  color: activePalette.primary,
                                  boxShadow:
                                    isDragging || isLiveNew
                                      ? `0 0 14px ${activePalette.primary}55`
                                      : undefined,
                                }
                              : active
                              ? {
                                  backgroundColor: `${activePalette.primary}20`,
                                  borderColor: isDragging
                                    ? activePalette.primary
                                    : `${activePalette.primary}60`,
                                  color: activePalette.primary,
                                  boxShadow: isLiveNew
                                    ? `0 0 14px ${activePalette.primary}55`
                                    : undefined,
                                }
                              : isDragging
                              ? {
                                  borderColor: activePalette.primary,
                                }
                              : isLiveNew
                              ? {
                                  borderColor: `${activePalette.primary}75`,
                                  boxShadow: `0 0 12px ${activePalette.primary}45`,
                                }
                              : {}
                          }
                          title="Click to open · Drag to rearrange courses"
                        >
                          {completedCourse ? (
                            <CheckCircle2
                              className="w-3 h-3 shrink-0"
                              style={{ color: activePalette.primary }}
                            />
                          ) : isLiveNew ? (
                            <Sparkles
                              className="w-3 h-3 shrink-0"
                              style={{ color: activePalette.primary }}
                            />
                          ) : null}
                          <span>{chipLabel}</span>
                        </button>
                      )}
                    </SubCardReorderItem>
                  );
                })}
              </AnimatePresence>
            </Reorder.Group>
          </div>

          {activeCourse && (
            <div className="flex flex-col gap-2.5 flex-1 min-h-0">
              <div className="group/course flex items-center justify-between gap-2 shrink-0">
                <div
                  className={`flex-1 h-1.5 rounded-full overflow-hidden ${
                    darkMode ? 'bg-slate-800/80' : 'bg-slate-200'
                  }`}
                >
                  <div
                    className="h-full transition-all duration-300"
                    style={{
                      width: `${coursePct}%`,
                      background: `linear-gradient(to right, ${activePalette.primary}, ${activePalette.accent})`,
                    }}
                  />
                </div>
                <span
                  className={`text-xs font-mono tabular-nums ${
                    coursePct === 100 ? 'font-bold' : ''
                  }`}
                  style={{ color: activePalette.primary }}
                >
                  {coursePct}%
                </span>
                <button
                  type="button"
                  onClick={() => handleDeleteCourse(activeCourse.id)}
                  className={`p-1 rounded-lg opacity-60 group-hover/course:opacity-100 transition ${
                    darkMode
                      ? 'text-slate-400 hover:text-white hover:bg-white/10'
                      : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                  }`}
                  title="Remove course"
                  aria-label="Remove course"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => openEditCourse(activeCourse)}
                  className={`p-1 rounded-lg opacity-60 group-hover/course:opacity-100 transition ${
                    darkMode
                      ? 'text-slate-400 hover:text-white hover:bg-white/10'
                      : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                  }`}
                  title="Edit course"
                  aria-label="Edit course"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              </div>

              <form onSubmit={handleAddTopicToCourse} className="flex items-center gap-1.5 shrink-0">
                <input
                  type="text"
                  value={inlineTopic}
                  onChange={(e) => setInlineTopic(e.target.value)}
                  placeholder="Add syllabus topic or paste an image..."
                  className={`flex-1 min-w-0 px-3 py-1.5 rounded-xl text-xs border focus:outline-none ${
                    darkMode
                      ? 'bg-slate-950/60 border-white/10 text-slate-100 placeholder-slate-500'
                      : 'bg-white/70 border-slate-300 text-slate-900 placeholder-slate-400'
                  }`}
                />
                <button
                  type="button"
                  disabled={!isOnline}
                  onClick={() => triggerFilePicker('active')}
                  className={`p-1.5 rounded-xl border transition shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    darkMode
                      ? 'bg-slate-900/60 border-white/10 text-slate-300 hover:text-white hover:border-white/25'
                      : 'bg-white/80 border-slate-300 text-slate-600 hover:text-slate-900'
                  }`}
                  title={
                    !isOnline
                      ? 'Offline — AI syllabus scanning requires an internet connection'
                      : `Stream topics from an image directly into ${activeCourse.code || activeCourse.name}`
                  }
                  aria-label={`Scan syllabus image into ${activeCourse.name}`}
                >
                  <ImagePlus className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
                </button>
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-950 shrink-0"
                  style={{
                    background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                  }}
                >
                  Add
                </button>
              </form>

              <div
                ref={topicsScrollRef}
                data-dashboard-scroll="true"
                className="flex flex-col relative flex-1 min-h-0 overflow-y-auto overscroll-contain -mx-3.5 md:-mx-5 px-3.5 md:px-5 -my-2 py-2"
              >
                <Reorder.Group
                  as="div"
                  axis="y"
                  values={visibleTopics}
                  onReorder={handleReorderTopics}
                  layoutScroll
                  className="flex flex-col gap-1.5"
                >
                  <AnimatePresence mode="popLayout" initial={false}>
                    {visibleTopics.map((topic) => {
                      const isLiveNew = Boolean(liveHighlightIds[topic.id]);
                      return (
                        <SubCardReorderItem
                          key={topic.id}
                          value={topic}
                          axis="y"
                          disabled={!canReorderTopics}
                          activePalette={activePalette}
                          darkMode={darkMode}
                        >
                          {({ isDragging, wasJustDragged }) => (
                            <div
                              onClick={() => {
                                if (wasJustDragged()) return;
                                handleToggleTopic(activeCourse.id, topic.id);
                              }}
                              className={`group/item flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border transition-[border-color,background-color,box-shadow,opacity] duration-200 liquid-glass-tile ${
                                isDragging
                                  ? 'cursor-grabbing'
                                  : canReorderTopics
                                  ? 'cursor-grab active:cursor-grabbing'
                                  : 'cursor-pointer'
                              } ${topic.completed ? 'opacity-70' : ''}`}
                              style={
                                topic.completed
                                  ? {
                                      background: `linear-gradient(135deg, ${activePalette.primary}1a, ${activePalette.accent}12)`,
                                      borderColor: isDragging
                                        ? activePalette.primary
                                        : `${activePalette.primary}45`,
                                      ...(isLiveNew
                                        ? { boxShadow: `0 0 16px ${activePalette.primary}30` }
                                        : {}),
                                    }
                                  : isDragging
                                  ? { borderColor: activePalette.primary }
                                  : isLiveNew
                                  ? {
                                      borderColor: `${activePalette.primary}85`,
                                      boxShadow: `0 0 16px ${activePalette.primary}30`,
                                    }
                                  : undefined
                              }
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  data-subcard-grip="true"
                                  className={`shrink-0 touch-none cursor-grab active:cursor-grabbing transition ${
                                    isDragging
                                      ? 'opacity-100'
                                      : 'opacity-35 group-hover/item:opacity-80'
                                  } ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}
                                  title="Drag to rearrange"
                                >
                                  <GripVertical className="w-3.5 h-3.5" />
                                </span>
                            {topic.completed ? (
                              <CheckCircle2
                                className="w-4 h-4 shrink-0"
                                style={{ color: activePalette.primary }}
                              />
                            ) : (
                              <Circle
                                className={`w-4 h-4 shrink-0 ${
                                  darkMode ? 'text-slate-500' : 'text-slate-400'
                                }`}
                              />
                            )}
                            <span
                              className={`text-xs font-medium truncate ${
                                topic.completed
                                  ? darkMode
                                    ? 'line-through text-slate-200/85'
                                    : 'line-through text-slate-800/85'
                                  : ''
                              }`}
                            >
                              {topic.title}
                            </span>
                            {topic.completed && (
                              <span
                                className="text-[10px] font-semibold shrink-0"
                                style={{ color: activePalette.primary }}
                              >
                                Done
                              </span>
                            )}
                            {isLiveNew && (
                              <span
                                className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider text-slate-950 shrink-0"
                                style={{ backgroundColor: activePalette.primary }}
                              >
                                New
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1 shrink-0" data-no-drag="true">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteTopic(activeCourse.id, topic.id);
                              }}
                              className={`p-1 rounded opacity-60 group-hover/item:opacity-100 transition ${
                                darkMode
                                  ? 'text-slate-400 hover:text-white hover:bg-white/10'
                                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                              }`}
                              title="Remove topic"
                              aria-label="Remove topic"
                            >
                              <X className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingTopic({
                                  courseId: activeCourse.id,
                                  topicId: topic.id,
                                  title: topic.title,
                                });
                              }}
                              className={`p-1 rounded opacity-60 group-hover/item:opacity-100 transition ${
                                darkMode
                                  ? 'text-slate-400 hover:text-white hover:bg-white/10'
                                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                              }`}
                              title="Edit topic"
                              aria-label="Edit topic"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                          </div>
                            </div>
                          )}
                        </SubCardReorderItem>
                      );
                    })}
                  </AnimatePresence>
                </Reorder.Group>
                {visibleTopics.length === 0 && (
                  <div className="flex flex-col items-center justify-center text-center py-6 px-3 gap-2">
                    <p className={`text-xs ${darkMode ? 'text-slate-500' : 'text-slate-400'}`}>
                      No topics added in {activeCourse.name} yet.
                    </p>
                    <button
                      type="button"
                      disabled={!isOnline}
                      onClick={() => triggerFilePicker('active')}
                      title={
                        !isOnline
                          ? 'Offline — AI syllabus scanning requires an internet connection'
                          : `Scan syllabus image into ${activeCourse.code || activeCourse.name}`
                      }
                      className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold border flex items-center gap-1.5 transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                        darkMode
                          ? 'bg-slate-900/50 border-white/10 text-slate-200 hover:border-white/25'
                          : 'bg-white/70 border-slate-200 text-slate-700 hover:bg-white'
                      }`}
                    >
                      <ImagePlus className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
                      Scan syllabus image into {activeCourse.code || activeCourse.name}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* Empty State */}
      {courses.length === 0 && (
        <div className="flex flex-col items-center justify-center text-center py-8 px-4 gap-3 flex-1">
          <p className={`text-xs max-w-[300px] ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            Add courses manually, import them from your Timetable or Calendar, or drop a syllabus
            photo to stream cards live.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => openCalendarImportModal('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition ${
                darkMode
                  ? 'bg-slate-900/60 border-white/15 text-slate-100 hover:bg-slate-800'
                  : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
              }`}
            >
              <CalendarRange className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
              Import Timetable / Calendar
              {newImportCourseCount > 0 && (
                <span
                  className="px-1.5 py-0.2 rounded text-[10px] font-bold text-slate-950 tabular-nums"
                  style={{ backgroundColor: activePalette.primary }}
                >
                  {newImportCourseCount}
                </span>
              )}
            </button>
            <button
              type="button"
              disabled={!isOnline}
              onClick={() => triggerFilePicker('auto')}
              title={
                !isOnline
                  ? 'Offline — AI syllabus scanning requires an internet connection'
                  : 'Scan a syllabus photo or PDF with AI'
              }
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                darkMode
                  ? 'bg-slate-900/60 border-white/15 text-slate-100 hover:bg-slate-800'
                  : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
              }`}
            >
              <ImagePlus className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
              Live Image Scan
            </button>
            <button
              type="button"
              onClick={openAddCourse}
              className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-950 transition hover:opacity-90"
              style={{
                background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
              }}
            >
              Add Course
            </button>
          </div>
        </div>
      )}
    </div>
  );
});
