import React, { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Plus,
  LayoutDashboard,
  Library,
  BarChart3,
  Settings,
  Layers,
  ArrowLeft,
  ChevronUp,
  ChevronDown,
  Bot,
  BookOpen,
  FileText,
  AppWindow,
  Bell,
  Search,
} from 'lucide-react';
import { HeaderConnectivityMoon } from './HeaderConnectivityMoon';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { AnimatePresence, motion } from 'motion/react';
import { ActiveTab, ColorPalette } from '../types';
import {
  getGeminiPersonalization,
  getAgentDisplayNames,
  PERSONALIZATION_EVENT,
} from '../utils/personalization';
import {
  NotificationCenterPopover,
  AppNotificationItem,
  NotificationScheduleFeed,
  buildLiveTabNotifications,
} from './NotificationCenterPopover';
import { TIMETABLE_PAUSE_EVENT, TIMETABLE_PAUSE_STORAGE_KEY } from '../utils/scheduleStatus';
import { getReadableAccentTextColor } from '../utils/contrastUtils';

export type StudioSurface = 'gemini' | 'notebooklm' | 'onenote';

interface HeaderProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onSlideExitWorkspace?: () => void;
  onDragBack?: () => void;
  canDragBack?: boolean;
  dragBackLabel?: string;
  onOpenCreate: () => void;
  onOpenNotebookLM: () => void;
  darkMode: boolean;
  activePalette: ColorPalette;
  isWorkspaceSelectorOpen?: boolean;
  isCreateStudioOpen?: boolean;
  isAuthenticated?: boolean;
  autoHideOnTopEdge?: boolean;
  isStageHidden?: boolean;
  onToggleMobileSettings?: () => void;
  isStudioMode?: boolean;
  workspaceMode?: 'full' | 'onenote-only';
  activeWorkspaceId?: string;
  activeStudioSurface?: StudioSurface;
  onSelectStudioSurface?: (surface: StudioSurface) => void;
  notifications?: AppNotificationItem[];
  scheduleFeed?: NotificationScheduleFeed;
  smoothScroll?: boolean;
  onOpenCommandPalette?: (mode?: 'search' | 'shortcuts') => void;
  isCommandPaletteOpen?: boolean;
  isOnline?: boolean;
  pendingOfflineCount?: number;
}

const NOTIF_READ_STORAGE_KEY = 'aether_header_notifications_read_v1';
const NOTIF_DISMISSED_STORAGE_KEY = 'aether_header_notifications_dismissed_v1';

function readStoredIdSet(key: string): Set<string> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return new Set<string>();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((v) => typeof v === 'string')) : new Set<string>();
  } catch {
    return new Set<string>();
  }
}

export const Header: React.FC<HeaderProps> = React.memo(({
  activeTab,
  onSelectTab,
  onSlideExitWorkspace,
  onDragBack,
  canDragBack = false,
  dragBackLabel,
  onOpenCreate,
  onOpenNotebookLM,
  darkMode,
  activePalette,
  isWorkspaceSelectorOpen = false,
  isCreateStudioOpen = false,
  isAuthenticated = true,
  autoHideOnTopEdge = false,
  isStageHidden = false,
  onToggleMobileSettings,
  isStudioMode = false,
  workspaceMode = 'full',
  activeWorkspaceId,
  activeStudioSurface = 'notebooklm',
  onSelectStudioSurface,
  notifications = [],
  scheduleFeed,
  smoothScroll = true,
  onOpenCommandPalette,
  isCommandPaletteOpen = false,
  isOnline: isOnlineProp,
  pendingOfflineCount = 0,
}) => {
  const hookOnline = useOnlineStatus();
  const isOnline = isOnlineProp ?? hookOnline;
  const isInitialMount = useRef(true);
  const [spinCount, setSpinCount] = useState(0);
  const [isEdgeRevealed, setIsEdgeRevealed] = useState(false);
  const [isNavHovered, setIsNavHovered] = useState(false);
  const [isPoppingOut, setIsPoppingOut] = useState(false);
  const [showLegacyBar, setShowLegacyBar] = useState(false);
  const [isDraggingExit, setIsDraggingExit] = useState(false);
  const [isDragExitReady, setIsDragExitReady] = useState(false);
  const [isMobileNotesDockRevealed, setIsMobileNotesDockRevealed] = useState(false);
  const [isMobileMoonVisible, setIsMobileMoonVisible] = useState(false);
  const mobileMoonTimerRef = useRef<number | null>(null);
  const [geminiAgentName, setGeminiAgentName] = useState<string>(
    () => getAgentDisplayNames(getGeminiPersonalization()).geminiName
  );

  useEffect(() => {
    const syncNames = () => {
      setGeminiAgentName(getAgentDisplayNames(getGeminiPersonalization()).geminiName);
    };
    window.addEventListener(PERSONALIZATION_EVENT, syncNames);
    return () => window.removeEventListener(PERSONALIZATION_EVENT, syncNames);
  }, []);
  const navHoveredRef = useRef(false);
  const draggingExitRef = useRef(false);
  const suppressNextClickRef = useRef(false);
  const mobileSwipeStartYRef = useRef<number | null>(null);
  const navRef = useRef<HTMLElement | null>(null);
  const workspaceContentRef = useRef<HTMLDivElement | null>(null);
  const mainCoreRef = useRef<HTMLDivElement | null>(null);
  const studiosSegmentRef = useRef<HTMLDivElement | null>(null);
  const notificationSegmentRef = useRef<HTMLDivElement | null>(null);
  const searchOnlySegmentRef = useRef<HTMLDivElement | null>(null);
  const notificationBellRef = useRef<HTMLButtonElement | null>(null);
  const [isNotificationOpen, setIsNotificationOpen] = useState(false);
  const [readNotifIds, setReadNotifIds] = useState<Set<string>>(() =>
    readStoredIdSet(NOTIF_READ_STORAGE_KEY)
  );
  const [dismissedNotifIds, setDismissedNotifIds] = useState<Set<string>>(() =>
    readStoredIdSet(NOTIF_DISMISSED_STORAGE_KEY)
  );
  const [measuredNavWidth, setMeasuredNavWidth] = useState<number | null>(null);
  const lastNavPointerRef = useRef<{ x: number; y: number } | null>(null);
  const dragContainerRef = useRef<HTMLDivElement | null>(null);
  const prevHiddenRef = useRef(false);
  const prevStudioModeRef = useRef(false);
  const lastPeekedSurfaceKeyRef = useRef<string | null>(null);
  const suppressNextSurfacePeekUntilRef = useRef<number>(0);
  const popOutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoExitTimerRef = useRef<number | null>(null);
  const autoExitGraceRef = useRef(false);

  const DRAG_EXIT_THRESHOLD = 44;
  const isInMobileAetherNotes = isStudioMode && activeStudioSurface === 'onenote';

  // Reset to Workspace Header whenever entering or leaving a Studio workspace context
  useEffect(() => {
    if (isStudioMode && !prevStudioModeRef.current) {
      setShowLegacyBar(false);
    } else if (!isStudioMode && prevStudioModeRef.current) {
      setShowLegacyBar(false);
    }
    prevStudioModeRef.current = isStudioMode;
  }, [isStudioMode]);

  // Auto-hide mobile bottom dock whenever entering Aether-Notes UI
  useEffect(() => {
    if (isInMobileAetherNotes) {
      setIsMobileNotesDockRevealed(false);
    }
  }, [isInMobileAetherNotes]);

  const startHeaderExitDrag = useCallback(
    (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      const startY = e.clientY;
      const startX = e.clientX;
      let dragActivated = false;
      let readyState = false;

      const applyVisualOffset = (rawDy: number) => {
        const clampedPositive = Math.max(0, rawDy);
        const dampened =
          clampedPositive <= DRAG_EXIT_THRESHOLD
            ? clampedPositive
            : DRAG_EXIT_THRESHOLD + (clampedPositive - DRAG_EXIT_THRESHOLD) * 0.35;
        const offset = Math.min(76, dampened);

        if (dragContainerRef.current) {
          dragContainerRef.current.style.transition = 'none';
          dragContainerRef.current.style.transform = `translate3d(0, ${offset.toFixed(1)}px, 0)`;
        }

        const nowReady = clampedPositive >= DRAG_EXIT_THRESHOLD;
        if (nowReady !== readyState) {
          readyState = nowReady;
          setIsDragExitReady(nowReady);
        }
      };

      const handlePointerMove = (moveEvent: PointerEvent) => {
        const dy = moveEvent.clientY - startY;
        const dx = Math.abs(moveEvent.clientX - startX);

        if (!dragActivated) {
          if (dy > 8 && dy > dx * 1.15) {
            dragActivated = true;
            draggingExitRef.current = true;
            suppressNextClickRef.current = true;
            setIsNotificationOpen(false);
            setIsDraggingExit(true);
          } else {
            return;
          }
        }

        applyVisualOffset(dy);
      };

      const cleanupAndFinish = (endEvent?: PointerEvent) => {
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerup', handlePointerUp);
        window.removeEventListener('pointercancel', handlePointerCancel);

        const finalDy = endEvent ? endEvent.clientY - startY : 0;
        const didExit = dragActivated && finalDy >= DRAG_EXIT_THRESHOLD;

        draggingExitRef.current = false;
        setIsDraggingExit(false);
        setIsDragExitReady(false);

        if (dragContainerRef.current) {
          dragContainerRef.current.style.transition = 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)';
          dragContainerRef.current.style.transform = 'translate3d(0, 0px, 0)';
        }

        if (didExit) {
          suppressNextClickRef.current = true;
          setShowLegacyBar(false);
          if (isStudioMode) {
            if (onSlideExitWorkspace) {
              onSlideExitWorkspace();
            } else {
              onSelectTab('dashboard');
            }
          } else if (onDragBack) {
            onDragBack();
          } else if (onSlideExitWorkspace) {
            onSlideExitWorkspace();
          } else {
            onSelectTab('dashboard');
          }
          window.setTimeout(() => {
            suppressNextClickRef.current = false;
          }, 120);
        } else if (suppressNextClickRef.current) {
          window.setTimeout(() => {
            suppressNextClickRef.current = false;
          }, 80);
        }
      };

      const handlePointerUp = (upEvent: PointerEvent) => cleanupAndFinish(upEvent);
      const handlePointerCancel = () => cleanupAndFinish();

      window.addEventListener('pointermove', handlePointerMove, { passive: true });
      window.addEventListener('pointerup', handlePointerUp);
      window.addEventListener('pointercancel', handlePointerCancel);
    },
    [isStudioMode, onDragBack, onSelectTab, onSlideExitWorkspace]
  );

  // Trigger blur spinning animation on '+' icon when theme palette changes via lander/home interactions
  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }
    setSpinCount((prev) => prev + 1);
  }, [activePalette.id]);

  // Attach pointer edge-reveal listeners when top-edge auto-hide is active
  useEffect(() => {
    if (!autoHideOnTopEdge) {
      if (autoExitTimerRef.current !== null) {
        window.clearTimeout(autoExitTimerRef.current);
        autoExitTimerRef.current = null;
      }
      autoExitGraceRef.current = false;
      lastPeekedSurfaceKeyRef.current = null;
      setIsEdgeRevealed(false);
      setIsNavHovered(false);
      navHoveredRef.current = false;
      return;
    }

    const handlePointerMove = (e: PointerEvent) => {
      if (draggingExitRef.current) return;
      const targetEl = e.target as HTMLElement | null;
      const isOverStudioSubHeader = Boolean(
        targetEl?.closest?.('[data-studio-sub-header="true"]')
      );
      if (e.clientY <= 124) {
        lastNavPointerRef.current = { x: e.clientX, y: e.clientY };
      } else {
        lastNavPointerRef.current = null;
      }
      if (e.clientY <= 12 && !isOverStudioSubHeader) {
        setIsEdgeRevealed(true);
      } else if (e.clientY > 124 && !navHoveredRef.current && !autoExitGraceRef.current) {
        setIsEdgeRevealed(false);
      }
    };

    const handlePointerLeaveWindow = () => {
      lastNavPointerRef.current = null;
      if (!navHoveredRef.current && !draggingExitRef.current && !autoExitGraceRef.current) {
        setIsEdgeRevealed(false);
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('mouseleave', handlePointerLeaveWindow);
    return () => {
      if (autoExitTimerRef.current !== null) {
        window.clearTimeout(autoExitTimerRef.current);
        autoExitTimerRef.current = null;
      }
      autoExitGraceRef.current = false;
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('mouseleave', handlePointerLeaveWindow);
    };
  }, [autoHideOnTopEdge]);

  useEffect(() => {
    const handleSuppressPeek = () => {
      suppressNextSurfacePeekUntilRef.current = Date.now() + 1800;
      if (autoExitTimerRef.current !== null) {
        window.clearTimeout(autoExitTimerRef.current);
        autoExitTimerRef.current = null;
      }
      autoExitGraceRef.current = false;
      if (!navHoveredRef.current && !draggingExitRef.current) {
        setIsEdgeRevealed(false);
      }
    };
    window.addEventListener('aether-suppress-workspace-header-peek', handleSuppressPeek);
    return () => {
      window.removeEventListener('aether-suppress-workspace-header-peek', handleSuppressPeek);
    };
  }, []);

  // Show header showcase peek when entering a workspace, switching workspaces,
  // or switching workspace windows (Aether Studio <-> Aether Notes <-> Gemini Workspace)
  useEffect(() => {
    if (!autoHideOnTopEdge) return;
    if (isWorkspaceSelectorOpen || isCreateStudioOpen) {
      if (autoExitTimerRef.current !== null) {
        window.clearTimeout(autoExitTimerRef.current);
        autoExitTimerRef.current = null;
      }
      autoExitGraceRef.current = false;
      setIsEdgeRevealed(false);
      setIsNavHovered(false);
      navHoveredRef.current = false;
      return;
    }

    const surfaceKey = `${activeWorkspaceId || ''}:${activeStudioSurface}`;
    if (lastPeekedSurfaceKeyRef.current === surfaceKey) return;
    lastPeekedSurfaceKeyRef.current = surfaceKey;

    if (isStudioMode) {
      setShowLegacyBar(false);
    }

    if (Date.now() <= suppressNextSurfacePeekUntilRef.current) {
      suppressNextSurfacePeekUntilRef.current = 0;
      if (autoExitTimerRef.current !== null) {
        window.clearTimeout(autoExitTimerRef.current);
        autoExitTimerRef.current = null;
      }
      autoExitGraceRef.current = false;
      if (!navHoveredRef.current && !draggingExitRef.current) {
        setIsEdgeRevealed(false);
      }
      return;
    }

    if (autoExitTimerRef.current !== null) {
      window.clearTimeout(autoExitTimerRef.current);
      autoExitTimerRef.current = null;
    }

    autoExitGraceRef.current = true;
    setIsEdgeRevealed(true);
    autoExitTimerRef.current = window.setTimeout(() => {
      autoExitTimerRef.current = null;
      autoExitGraceRef.current = false;
      const pointerAtTopEdge = Boolean(
        lastNavPointerRef.current && lastNavPointerRef.current.y <= 26
      );
      if (!navHoveredRef.current && !draggingExitRef.current && !pointerAtTopEdge) {
        setIsEdgeRevealed(false);
      }
    }, 1000);
  }, [
    autoHideOnTopEdge,
    activeWorkspaceId,
    activeStudioSurface,
    isStudioMode,
    isWorkspaceSelectorOpen,
    isCreateStudioOpen,
  ]);

  const prevOnlineStatusRef = useRef<boolean>(isOnline);

  useEffect(() => {
    return () => {
      if (mobileMoonTimerRef.current !== null) {
        window.clearTimeout(mobileMoonTimerRef.current);
      }
    };
  }, []);

  // When online/offline status changes, reveal the mobile connectivity Moon briefly
  // and pop open the docked desktop top header bar so the moon phase animation is clearly visible
  useEffect(() => {
    if (prevOnlineStatusRef.current === isOnline) return;
    prevOnlineStatusRef.current = isOnline;

    if (mobileMoonTimerRef.current !== null) {
      window.clearTimeout(mobileMoonTimerRef.current);
      mobileMoonTimerRef.current = null;
    }
    setIsMobileMoonVisible(true);
    mobileMoonTimerRef.current = window.setTimeout(() => {
      mobileMoonTimerRef.current = null;
      setIsMobileMoonVisible(false);
    }, 2500);

    if (!autoHideOnTopEdge) return;
    if (isWorkspaceSelectorOpen || isCreateStudioOpen) return;

    if (autoExitTimerRef.current !== null) {
      window.clearTimeout(autoExitTimerRef.current);
      autoExitTimerRef.current = null;
    }

    autoExitGraceRef.current = true;
    setIsEdgeRevealed(true);
    autoExitTimerRef.current = window.setTimeout(() => {
      autoExitTimerRef.current = null;
      autoExitGraceRef.current = false;
      const pointerAtTopEdge = Boolean(
        lastNavPointerRef.current && lastNavPointerRef.current.y <= 26
      );
      if (!navHoveredRef.current && !draggingExitRef.current && !pointerAtTopEdge) {
        setIsEdgeRevealed(false);
      }
    }, 2300);
  }, [isOnline, autoHideOnTopEdge, isWorkspaceSelectorOpen, isCreateStudioOpen]);

  const getTabStyle = (tab: ActiveTab) => {
    if (activeTab === tab) {
      return {
        backgroundColor: `${activePalette.primary}25`,
        borderColor: `${activePalette.primary}60`,
        color: darkMode ? '#ffffff' : activePalette.primary,
        boxShadow: `0 2px 10px ${activePalette.primary}20`,
      };
    }
    return {};
  };

  const getStudioTabStyle = (surface: StudioSurface) => {
    if (activeStudioSurface === surface) {
      return {
        backgroundColor: `${activePalette.primary}25`,
        borderColor: `${activePalette.primary}60`,
        color: darkMode ? '#ffffff' : activePalette.primary,
        boxShadow: `0 2px 10px ${activePalette.primary}20`,
      };
    }
    return {};
  };

  const isHeaderHidden =
    isWorkspaceSelectorOpen ||
    isCreateStudioOpen ||
    (autoHideOnTopEdge && !isEdgeRevealed && !isNavHovered && !isDraggingExit);

  // Clear stale spotlight coordinates when hidden and suppress phantom mid-flight hover glow while popping out
  useEffect(() => {
    if (popOutTimerRef.current) {
      clearTimeout(popOutTimerRef.current);
      popOutTimerRef.current = null;
    }

    if (isHeaderHidden) {
      setIsPoppingOut(false);
      if (navRef.current) {
        navRef.current.classList.remove('glow-hover-active');
        navRef.current.style.setProperty('--pointer-x', '-999px');
        navRef.current.style.setProperty('--pointer-y', '-999px');
      }
    } else if (prevHiddenRef.current) {
      setIsPoppingOut(true);
      if (navRef.current) {
        navRef.current.classList.remove('glow-hover-active');
        navRef.current.style.setProperty('--pointer-x', '-999px');
        navRef.current.style.setProperty('--pointer-y', '-999px');
      }
      popOutTimerRef.current = setTimeout(() => {
        setIsPoppingOut(false);
        popOutTimerRef.current = null;
      }, 340);
    }

    prevHiddenRef.current = isHeaderHidden;
    return () => {
      if (popOutTimerRef.current) {
        clearTimeout(popOutTimerRef.current);
        popOutTimerRef.current = null;
      }
    };
  }, [isHeaderHidden]);

  const isWorkspaceHeader = isStudioMode && !showLegacyBar;
  const canDragHeaderDown = isStudioMode || Boolean(canDragBack && onDragBack);
  // Visible on the main header bar (including Lander when logged in) when no workspace/studio bar is active
  const showNotificationBell = !isStudioMode && (activeTab !== 'lander' || isAuthenticated);
  const headerVariantKey = isWorkspaceHeader
    ? 'workspace'
    : isStudioMode
    ? 'main-studio'
    : showNotificationBell
    ? 'main-notif'
    : 'main';

  useEffect(() => {
    if (!isAuthenticated || isWorkspaceSelectorOpen || isCreateStudioOpen) {
      setIsNotificationOpen(false);
    }
  }, [isAuthenticated, isWorkspaceSelectorOpen, isCreateStudioOpen]);

  useEffect(() => {
    const onToggleNotif = () => {
      setIsNotificationOpen((prev) => !prev);
    };
    const onOpenNotif = () => {
      setIsNotificationOpen(true);
    };
    const onCloseNotif = () => {
      setIsNotificationOpen(false);
    };
    window.addEventListener('aether-toggle-notifications', onToggleNotif);
    window.addEventListener('aether-open-notifications', onOpenNotif);
    window.addEventListener('aether-close-notifications', onCloseNotif);
    return () => {
      window.removeEventListener('aether-toggle-notifications', onToggleNotif);
      window.removeEventListener('aether-open-notifications', onOpenNotif);
      window.removeEventListener('aether-close-notifications', onCloseNotif);
    };
  }, []);

  const [notifBadgeNow, setNotifBadgeNow] = useState<Date>(() => new Date());
  const [pauseRevision, setPauseRevision] = useState(0);

  useEffect(() => {
    const bumpPause = () => setPauseRevision((v) => v + 1);
    const onStorage = (e: StorageEvent) => {
      if (e.key === TIMETABLE_PAUSE_STORAGE_KEY || e.key === null) bumpPause();
    };
    window.addEventListener(TIMETABLE_PAUSE_EVENT, bumpPause);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(TIMETABLE_PAUSE_EVENT, bumpPause);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  useEffect(() => {
    if (!showNotificationBell) return;
    setNotifBadgeNow(new Date());
    const interval = window.setInterval(() => setNotifBadgeNow(new Date()), 30000);
    return () => window.clearInterval(interval);
  }, [showNotificationBell]);

  const allLiveNotificationIds = React.useMemo(() => {
    const generalIds = notifications
      .filter((n) => !n.tab || n.tab === 'general')
      .map((n) => n.id);
    const liveTabs = buildLiveTabNotifications(scheduleFeed, notifBadgeNow);
    return [
      ...generalIds,
      ...liveTabs.timetableItems.map((i) => i.id),
      ...liveTabs.examItems.map((i) => i.id),
      ...liveTabs.taskItems.map((i) => i.id),
    ];
  }, [notifications, scheduleFeed, notifBadgeNow, pauseRevision]);

  const unreadNotificationCount = React.useMemo(
    () =>
      allLiveNotificationIds.filter(
        (id) => !dismissedNotifIds.has(id) && !readNotifIds.has(id)
      ).length,
    [allLiveNotificationIds, dismissedNotifIds, readNotifIds]
  );

  // Immediately purge stored read/dismissed notification IDs belonging to deleted tasks, events, timetable slots, or exams
  useEffect(() => {
    const liveSet = new Set(allLiveNotificationIds);
    const shouldRetainId = (id: string) => {
      if (liveSet.has(id)) return true;
      return !/^(task|cal|tt|exam):/.test(id);
    };

    setReadNotifIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (shouldRetainId(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      });
      if (!changed) return prev;
      try {
        localStorage.setItem(NOTIF_READ_STORAGE_KEY, JSON.stringify(Array.from(next).slice(-250)));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });

    setDismissedNotifIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (shouldRetainId(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      });
      if (!changed) return prev;
      try {
        localStorage.setItem(
          NOTIF_DISMISSED_STORAGE_KEY,
          JSON.stringify(Array.from(next).slice(-250))
        );
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, [allLiveNotificationIds]);

  const handleMarkNotificationRead = useCallback((id: string) => {
    setReadNotifIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      try {
        localStorage.setItem(NOTIF_READ_STORAGE_KEY, JSON.stringify(Array.from(next).slice(-250)));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const handleMarkAllNotificationsRead = useCallback(
    (ids?: string[]) => {
      const targetIds = ids && ids.length > 0 ? ids : allLiveNotificationIds;
      setReadNotifIds((prev) => {
        const next = new Set(prev);
        targetIds.forEach((id) => next.add(id));
        try {
          localStorage.setItem(
            NOTIF_READ_STORAGE_KEY,
            JSON.stringify(Array.from(next).slice(-250))
          );
        } catch {
          // ignore storage quota errors
        }
        return next;
      });
    },
    [allLiveNotificationIds]
  );

  const handleDismissNotification = useCallback((id: string) => {
    setDismissedNotifIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      try {
        localStorage.setItem(
          NOTIF_DISMISSED_STORAGE_KEY,
          JSON.stringify(Array.from(next).slice(-250))
        );
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const handleClearAllNotifications = useCallback(
    (ids?: string[]) => {
      const targetIds = ids && ids.length > 0 ? ids : allLiveNotificationIds;
      setDismissedNotifIds((prev) => {
        const next = new Set(prev);
        targetIds.forEach((id) => next.add(id));
        try {
          localStorage.setItem(
            NOTIF_DISMISSED_STORAGE_KEY,
            JSON.stringify(Array.from(next).slice(-250))
          );
        } catch {
          // ignore storage quota errors
        }
        return next;
      });
    },
    [allLiveNotificationIds]
  );

  const handleCloseNotifications = useCallback(() => {
    setIsNotificationOpen(false);
  }, []);

  const measureActiveBarWidth = useCallback(() => {
    // Account for nav horizontal padding (px-5 = 20px * 2 = 40px) + 2px border safety
    const PILL_CHROME_PX = 42;
    if (isWorkspaceHeader) {
      const wsEl = workspaceContentRef.current;
      if (!wsEl) return;
      const w = wsEl.offsetWidth;
      if (w > 0) {
        const target = w + PILL_CHROME_PX;
        setMeasuredNavWidth((prev) => (prev === target ? prev : target));
      }
      return;
    }

    const coreEl = mainCoreRef.current;
    if (!coreEl) return;
    const coreW = coreEl.offsetWidth;
    if (coreW <= 0) return;

    const gapPx = typeof window !== 'undefined' && window.innerWidth >= 640 ? 12 : 8;
    const trailingEl = isStudioMode
      ? studiosSegmentRef.current
      : showNotificationBell
      ? notificationSegmentRef.current
      : searchOnlySegmentRef.current;
    const trailingW = trailingEl ? trailingEl.offsetWidth : 0;
    const target = coreW + (trailingW > 0 ? trailingW + gapPx : 0) + PILL_CHROME_PX;
    setMeasuredNavWidth((prev) => (prev === target ? prev : target));
  }, [isWorkspaceHeader, isStudioMode, showNotificationBell]);

  const syncNavSpotlight = useCallback(() => {
    const nav = navRef.current;
    if (!nav || isHeaderHidden) return;
    const ptr = lastNavPointerRef.current;
    if (!ptr) return;
    const rect = nav.getBoundingClientRect();
    if (
      rect.width > 0 &&
      ptr.x >= rect.left &&
      ptr.x <= rect.right &&
      ptr.y >= rect.top &&
      ptr.y <= rect.bottom
    ) {
      const lx = Math.round(ptr.x - rect.left);
      const ly = Math.round(ptr.y - rect.top);
      const nx = Math.max(0, Math.min(1, lx / (rect.width || 1)));
      const ny = Math.max(0, Math.min(1, ly / (rect.height || 1)));
      const shiftA = Math.round(
        ((1 - nx) * (1 - ny) * 96 +
          nx * (1 - ny) * 58 +
          (1 - nx) * ny * 34 +
          nx * ny * 6) / 6
      ) * 6;
      const shiftB = Math.round(
        ((1 - nx) * (1 - ny) * 14 +
          nx * (1 - ny) * 62 +
          (1 - nx) * ny * 76 +
          nx * ny * 98) / 6
      ) * 6;
      nav.style.setProperty('--pointer-x', `${lx}px`);
      nav.style.setProperty('--pointer-y', `${ly}px`);
      if (nav.dataset.lastShiftA !== String(shiftA)) {
        nav.dataset.lastShiftA = String(shiftA);
        nav.style.setProperty('--glow-shift-a', `${shiftA}%`);
        nav.style.setProperty('--glow-shift-b', `${shiftB}%`);
      }
    } else {
      nav.style.setProperty('--pointer-x', '-999px');
      nav.style.setProperty('--pointer-y', '-999px');
    }
  }, [isHeaderHidden]);

  // Synchronously measure pill target width & re-center spotlight glow when switching across any of the 3 header variants or after pop-out
  useLayoutEffect(() => {
    measureActiveBarWidth();
    if (!isPoppingOut) {
      syncNavSpotlight();
    }
    const raf = requestAnimationFrame(() => {
      measureActiveBarWidth();
      if (!isPoppingOut) {
        syncNavSpotlight();
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [headerVariantKey, activeTab, workspaceMode, isPoppingOut, isHeaderHidden, onOpenCommandPalette, measureActiveBarWidth, syncNavSpotlight]);

  // Observe active inner content & outer nav capsule so responsive resizing and morphing stay locked and centered
  useEffect(() => {
    const nav = navRef.current;
    const wsEl = workspaceContentRef.current;
    const coreEl = mainCoreRef.current;
    const studiosEl = studiosSegmentRef.current;
    const notifEl = notificationSegmentRef.current;
    const searchOnlyEl = searchOnlySegmentRef.current;
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      measureActiveBarWidth();
      syncNavSpotlight();
    });
    if (nav) ro.observe(nav);
    if (wsEl) ro.observe(wsEl);
    if (coreEl) ro.observe(coreEl);
    if (studiosEl) ro.observe(studiosEl);
    if (notifEl) ro.observe(notifEl);
    if (searchOnlyEl) ro.observe(searchOnlyEl);
    return () => ro.disconnect();
  }, [headerVariantKey, onOpenCommandPalette, measureActiveBarWidth, syncNavSpotlight]);

  if (!isAuthenticated) return null;

  const renderCommandPaletteButton = () =>
    onOpenCommandPalette ? (
      <motion.button
        type="button"
        whileHover={{ scale: 1.08 }}
        whileTap={{ scale: 0.9 }}
        transition={{ type: 'spring', stiffness: 520, damping: 32 }}
        onClick={() => onOpenCommandPalette('search')}
        style={
          isCommandPaletteOpen
            ? {
                backgroundColor: `${activePalette.primary}25`,
                borderColor: `${activePalette.primary}60`,
                color: getReadableAccentTextColor(activePalette.primary, darkMode),
                boxShadow: `0 2px 10px ${activePalette.primary}20`,
              }
            : undefined
        }
        className={`relative flex items-center justify-center w-8 h-8 rounded-full transition-colors shrink-0 border border-transparent cursor-pointer ${
          isCommandPaletteOpen
            ? ''
            : darkMode
            ? 'text-slate-300 hover:text-white hover:bg-white/5'
            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
        }`}
        title="Command Palette & Quick Jump (⌘K / Ctrl+K)"
        aria-label="Open Command Palette"
        aria-expanded={isCommandPaletteOpen}
      >
        <motion.span
          animate={
            isCommandPaletteOpen
              ? { scale: 1.12, rotate: -10 }
              : { scale: 1, rotate: 0 }
          }
          transition={{ type: 'spring', stiffness: 500, damping: 30 }}
          className="flex items-center justify-center pointer-events-none"
        >
          <Search className="w-3.5 h-3.5 shrink-0" />
        </motion.span>
      </motion.button>
    ) : null;

  return (
    <>

      {/* ================= ANDROID / MOBILE CHROME (< 768px ONLY) ================= */}
      {/* Portaled directly to document.body so parent transforms (.hyprland-slide) never break position: fixed */}
      {typeof document !== 'undefined' &&
        !isWorkspaceSelectorOpen &&
        !isCreateStudioOpen &&
        !isStageHidden &&
        createPortal(
          <>
            {/* Mobile icon-only connectivity Moon (hidden at rest; reveals briefly when connectivity changes) */}
            <AnimatePresence>
              {isMobileMoonVisible && (
                <motion.div
                  key="mobile-connectivity-moon"
                  initial={{ opacity: 0, scale: 0.72, y: -10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.76, y: -8 }}
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                  className="md:hidden fixed top-[calc(0.95rem+env(safe-area-inset-top,0px))] left-3 z-40 pointer-events-auto"
                >
                  <HeaderConnectivityMoon
                    isOnline={isOnline}
                    darkMode={darkMode}
                    accentColor={activePalette.primary}
                    pendingOfflineCount={pendingOfflineCount}
                    size={16}
                    tooltipSide="bottom"
                  />
                </motion.div>
              )}
            </AnimatePresence>

            {/* Mobile Command Palette Button (left of floating Settings) */}
            {onOpenCommandPalette && (
              <motion.button
                type="button"
                whileHover={{ scale: 1.06 }}
                whileTap={{ scale: 0.92 }}
                transition={{ type: 'spring', stiffness: 520, damping: 32 }}
                onClick={() => onOpenCommandPalette('search')}
                style={
                  isCommandPaletteOpen
                    ? {
                        backgroundColor: `${activePalette.primary}30`,
                        borderColor: `${activePalette.primary}80`,
                        color: darkMode ? '#ffffff' : activePalette.primary,
                        boxShadow: `0 8px 24px -4px ${activePalette.primary}55`,
                      }
                    : {
                        borderColor: darkMode ? 'rgba(255,255,255,0.18)' : 'rgba(148,163,184,0.4)',
                      }
                }
                className={`md:hidden fixed top-[calc(0.75rem+env(safe-area-inset-top,0px))] right-[4.25rem] z-40 w-11 h-11 rounded-2xl border backdrop-blur-2xl shadow-xl flex items-center justify-center transition-colors cursor-pointer ${
                  isCommandPaletteOpen
                    ? ''
                    : darkMode
                    ? 'bg-slate-950/88 text-slate-100 shadow-black/50'
                    : 'bg-white/92 text-slate-700 shadow-slate-400/25'
                }`}
                aria-label="Open Command Palette"
                aria-expanded={isCommandPaletteOpen}
                title="Command Palette & Quick Jump"
              >
                <motion.span
                  animate={
                    isCommandPaletteOpen
                      ? { scale: 1.1, rotate: -10 }
                      : { scale: 1, rotate: 0 }
                  }
                  transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                  className="flex items-center justify-center pointer-events-none"
                >
                  <Search className="w-5 h-5" />
                </motion.span>
              </motion.button>
            )}

            {/* Floating Settings Button (replaces mobile top header; click again to return to previous view) */}
            <button
              type="button"
              onClick={() => (onToggleMobileSettings ? onToggleMobileSettings() : onSelectTab('settings'))}
              style={
                activeTab === 'settings'
                  ? {
                      backgroundColor: `${activePalette.primary}30`,
                      borderColor: `${activePalette.primary}80`,
                      color: darkMode ? '#ffffff' : activePalette.primary,
                      boxShadow: `0 8px 24px -4px ${activePalette.primary}55`,
                    }
                  : {
                      borderColor: darkMode ? 'rgba(255,255,255,0.18)' : 'rgba(148,163,184,0.4)',
                    }
              }
              className={`md:hidden fixed top-[calc(0.75rem+env(safe-area-inset-top,0px))] right-3 z-40 w-11 h-11 rounded-2xl border backdrop-blur-2xl shadow-xl flex items-center justify-center active:scale-95 transition-all cursor-pointer ${
                activeTab === 'settings'
                  ? 'font-bold'
                  : darkMode
                  ? 'bg-slate-950/88 text-slate-100 shadow-black/50'
                  : 'bg-white/92 text-slate-700 shadow-slate-400/25'
              }`}
              aria-label={activeTab === 'settings' ? 'Return to previous view' : 'Settings'}
              title={activeTab === 'settings' ? 'Return to previous view' : 'Settings'}
            >
              <Settings
                className="w-5 h-5"
                style={activeTab === 'settings' ? { color: activePalette.primary } : undefined}
              />
            </button>

            {/* Sticky Bottom Navigation Dock (auto-hides in Aether-Notes on mobile until user reveals it) */}
            {activeTab !== 'settings' && (
              <>
                {/* Sleek bottom reveal pill when hidden in mobile Aether-Notes */}
                {isInMobileAetherNotes && !isMobileNotesDockRevealed && (
                  <button
                    type="button"
                    onClick={() => setIsMobileNotesDockRevealed(true)}
                    onTouchStart={(e) => {
                      mobileSwipeStartYRef.current = e.touches[0]?.clientY ?? null;
                    }}
                    onTouchMove={(e) => {
                      const startY = mobileSwipeStartYRef.current;
                      const currentY = e.touches[0]?.clientY;
                      if (startY !== null && currentY !== undefined && startY - currentY > 18) {
                        mobileSwipeStartYRef.current = null;
                        setIsMobileNotesDockRevealed(true);
                      }
                    }}
                    onTouchEnd={() => {
                      mobileSwipeStartYRef.current = null;
                    }}
                    style={{
                      borderColor: `${activePalette.primary}55`,
                      boxShadow: darkMode
                        ? `0 6px 20px rgba(0,0,0,0.6), 0 0 14px -3px ${activePalette.primary}40`
                        : `0 6px 18px rgba(15,23,42,0.14), 0 0 12px -3px ${activePalette.primary}30`,
                    }}
                    className={`md:hidden fixed bottom-[calc(0.45rem+env(safe-area-inset-bottom,0px))] left-1/2 -translate-x-1/2 z-40 px-4 py-1.5 rounded-full border backdrop-blur-xl flex items-center gap-1.5 text-[11px] font-semibold active:scale-95 transition-all cursor-pointer ${
                      darkMode
                        ? 'bg-slate-950/88 text-slate-200'
                        : 'bg-white/92 text-slate-700'
                    }`}
                    aria-label="Show navigation bar"
                  >
                    <span
                      className="w-6 h-1 rounded-full"
                      style={{ backgroundColor: activePalette.primary }}
                    />
                    <ChevronUp className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
                  </button>
                )}

                {/* Dismiss backdrop when mobile dock is revealed over Aether-Notes */}
                {isInMobileAetherNotes && isMobileNotesDockRevealed && (
                  <div
                    onClick={() => setIsMobileNotesDockRevealed(false)}
                    className="md:hidden fixed inset-0 z-[39] bg-black/20 backdrop-blur-[1px]"
                    aria-hidden="true"
                  />
                )}

                {(!isInMobileAetherNotes || isMobileNotesDockRevealed) && (
            <nav
              aria-label="Mobile Bottom Navigation"
              onTouchStart={(e) => {
                if (isInMobileAetherNotes) {
                  mobileSwipeStartYRef.current = e.touches[0]?.clientY ?? null;
                }
              }}
              onTouchMove={(e) => {
                if (!isInMobileAetherNotes) return;
                const startY = mobileSwipeStartYRef.current;
                const currentY = e.touches[0]?.clientY;
                if (startY !== null && currentY !== undefined && currentY - startY > 24) {
                  mobileSwipeStartYRef.current = null;
                  setIsMobileNotesDockRevealed(false);
                }
              }}
              onTouchEnd={() => {
                mobileSwipeStartYRef.current = null;
              }}
              className={`md:hidden fixed bottom-0 inset-x-0 z-40 pb-[env(safe-area-inset-bottom,0px)] border-t backdrop-blur-2xl shadow-2xl transition-all duration-300 ${
                darkMode
                  ? 'bg-slate-950/92 border-white/10 text-slate-300 shadow-black/60'
                  : 'bg-white/92 border-slate-200/90 text-slate-600 shadow-slate-400/25'
              }`}
            >
              {isInMobileAetherNotes && (
                <button
                  type="button"
                  onClick={() => setIsMobileNotesDockRevealed(false)}
                  className={`w-full py-1 flex items-center justify-center gap-1 text-[10px] font-medium border-b ${
                    darkMode
                      ? 'border-white/5 text-slate-400 hover:text-white'
                      : 'border-slate-200/70 text-slate-500 hover:text-slate-900'
                  }`}
                  aria-label="Hide navigation bar"
                >
                  <ChevronDown className="w-3 h-3" />
                  <span className="mobile-hide-icon-text">Hide Dock</span>
                </button>
              )}
              <div className="h-14 px-1.5 grid grid-cols-5 items-center max-w-lg mx-auto">
                {/* 1. Home / Dashboard */}
                <button
                  type="button"
                  onClick={() => onSelectTab('dashboard')}
                  aria-label="Dashboard"
                  title="Dashboard"
                  className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl active:scale-95 transition-transform"
                  style={
                    activeTab === 'dashboard'
                      ? { color: darkMode ? '#ffffff' : activePalette.primary }
                      : undefined
                  }
                >
                  <div
                    className="px-3.5 py-1.5 rounded-full transition-colors"
                    style={
                      activeTab === 'dashboard'
                        ? { backgroundColor: `${activePalette.primary}25` }
                        : undefined
                    }
                  >
                    <LayoutDashboard
                      className="w-4 h-4"
                      style={activeTab === 'dashboard' ? { color: activePalette.primary } : undefined}
                    />
                  </div>
                  <span className={`mobile-hide-icon-text text-[10px] leading-none ${activeTab === 'dashboard' ? 'font-bold' : 'font-medium'}`}>
                    Home
                  </span>
                </button>

                {/* 2. Library */}
                <button
                  type="button"
                  onClick={() => onSelectTab('library')}
                  aria-label="My Library"
                  title="My Library"
                  className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl active:scale-95 transition-transform"
                  style={
                    activeTab === 'library'
                      ? { color: darkMode ? '#ffffff' : activePalette.primary }
                      : undefined
                  }
                >
                  <div
                    className="px-3.5 py-1.5 rounded-full transition-colors"
                    style={
                      activeTab === 'library'
                        ? { backgroundColor: `${activePalette.primary}25` }
                        : undefined
                    }
                  >
                    <Library
                      className="w-4 h-4"
                      style={activeTab === 'library' ? { color: activePalette.primary } : undefined}
                    />
                  </div>
                  <span className={`mobile-hide-icon-text text-[10px] leading-none ${activeTab === 'library' ? 'font-bold' : 'font-medium'}`}>
                    Library
                  </span>
                </button>

                {/* 3. Center '+' Creation FAB */}
                <div className="flex items-center justify-center">
                  <button
                    type="button"
                    onClick={onOpenCreate}
                    style={{
                      background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                      boxShadow: `0 6px 18px -2px ${activePalette.primary}60`,
                    }}
                    className={`w-11 h-10 rounded-2xl text-slate-950 flex items-center justify-center border-2 active:scale-92 transition-transform ${
                      darkMode ? 'border-slate-950' : 'border-white'
                    }`}
                    aria-label="Create New Item"
                    title="Create New"
                  >
                    <Plus className="w-5 h-5 stroke-[3] text-slate-950" />
                  </button>
                </div>

                {/* 4. Workspaces (opens Workspaces selector) */}
                <button
                  type="button"
                  onClick={onOpenNotebookLM}
                  aria-label="Workspaces"
                  title="Workspaces"
                  className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl active:scale-95 transition-transform"
                  style={
                    isWorkspaceSelectorOpen || activeTab === 'notebooklm'
                      ? { color: darkMode ? '#ffffff' : activePalette.primary }
                      : undefined
                  }
                >
                  <div
                    className="px-3.5 py-1.5 rounded-full transition-colors"
                    style={
                      isWorkspaceSelectorOpen || activeTab === 'notebooklm'
                        ? { backgroundColor: `${activePalette.primary}25` }
                        : undefined
                    }
                  >
                    <Layers
                      className="w-4 h-4"
                      style={
                        isWorkspaceSelectorOpen || activeTab === 'notebooklm'
                          ? { color: activePalette.primary }
                          : undefined
                      }
                    />
                  </div>
                  <span
                    className={`mobile-hide-icon-text text-[10px] leading-none ${
                      isWorkspaceSelectorOpen || activeTab === 'notebooklm' ? 'font-bold' : 'font-medium'
                    }`}
                  >
                    Workspace
                  </span>
                </button>

                {/* 5. Analytics */}
                <button
                  type="button"
                  onClick={() => onSelectTab('analytics')}
                  aria-label="Analytics"
                  title="Analytics"
                  className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl active:scale-95 transition-transform"
                  style={
                    activeTab === 'analytics'
                      ? { color: darkMode ? '#ffffff' : activePalette.primary }
                      : undefined
                  }
                >
                  <div
                    className="px-3.5 py-1.5 rounded-full transition-colors"
                    style={
                      activeTab === 'analytics'
                        ? { backgroundColor: `${activePalette.primary}25` }
                        : undefined
                    }
                  >
                    <BarChart3
                      className="w-4 h-4"
                      style={activeTab === 'analytics' ? { color: activePalette.primary } : undefined}
                    />
                  </div>
                  <span className={`mobile-hide-icon-text text-[10px] leading-none ${activeTab === 'analytics' ? 'font-bold' : 'font-medium'}`}>
                    Stats
                  </span>
                </button>
              </div>
            </nav>
                )}
              </>
            )}
          </>,
          document.body
        )}

      {/* ================= DESKTOP FLOATING PILL HEADER (>= 768px) ================= */}
      {/* Portaled directly to document.body so parent transforms/fullscreen overlays (OneNote, Gemini, NotebookLM) never hide or trap it */}
      {typeof document !== 'undefined' &&
        createPortal(
          <>
            {autoHideOnTopEdge && !isWorkspaceSelectorOpen && !isCreateStudioOpen && (
              <div
                onPointerEnter={() => setIsEdgeRevealed(true)}
                className={`hidden md:flex fixed top-0 inset-x-0 h-3 z-[355] justify-center items-start pt-1 ${
                  isHeaderHidden ? 'pointer-events-auto' : 'pointer-events-none'
                }`}
                aria-hidden="true"
              >
                {isHeaderHidden && (
                  <div
                    className={`w-14 h-1 rounded-full transition-all duration-200 opacity-55 hover:opacity-100 hover:w-20 ${
                      darkMode ? 'bg-white/40 shadow-[0_0_8px_rgba(255,255,255,0.25)]' : 'bg-slate-900/25'
                    }`}
                  />
                )}
              </div>
            )}

            {/* Animate pure Y translation (no opacity/scale reduction) so frosted backdrop-filter stays live on every frame */}
            <motion.header
              initial={{ y: isHeaderHidden ? -112 : 0 }}
              animate={{
                y: isHeaderHidden ? -112 : 0,
              }}
              onAnimationComplete={() => {
                if (!isHeaderHidden && isPoppingOut) {
                  setIsPoppingOut(false);
                  syncNavSpotlight();
                }
              }}
              transition={
                isHeaderHidden
                  ? {
                      duration: 0.52,
                      ease: [0.22, 1, 0.36, 1],
                    }
                  : {
                      type: 'spring',
                      stiffness: 360,
                      damping: 32,
                      mass: 0.65,
                    }
              }
              className="fixed top-4 inset-x-0 z-[350] hidden md:flex justify-center items-start pointer-events-none px-4"
            >
              <div
                ref={dragContainerRef}
                onPointerEnter={() => {
                  navHoveredRef.current = true;
                  setIsNavHovered(true);
                  if (autoHideOnTopEdge) setIsEdgeRevealed(true);
                }}
                onPointerLeave={(e) => {
                  navHoveredRef.current = false;
                  setIsNavHovered(false);
                  if (
                    autoHideOnTopEdge &&
                    e.clientY > 124 &&
                    !draggingExitRef.current &&
                    !autoExitGraceRef.current
                  ) {
                    setIsEdgeRevealed(false);
                  }
                }}
                onClickCapture={(e) => {
                  if (suppressNextClickRef.current) {
                    e.preventDefault();
                    e.stopPropagation();
                  }
                }}
                className="flex flex-col items-center pointer-events-none select-none"
              >
              {/* Floating Pill Container with Frosted Liquid Glass - smoothly morphs width & crossfades across all 3 header states */}
              <motion.nav
                ref={navRef}
                aria-label={isWorkspaceHeader ? 'Workspace Navigation' : 'Main Navigation'}
                initial={false}
                animate={
                  measuredNavWidth !== null
                    ? { width: measuredNavWidth }
                    : undefined
                }
                transition={{
                  width: {
                    type: 'spring',
                    stiffness: 410,
                    damping: 35,
                    mass: 0.68,
                  },
                }}
                onPointerEnter={(e) => {
                  lastNavPointerRef.current = { x: e.clientX, y: e.clientY };
                  syncNavSpotlight();
                }}
                onPointerMove={(e) => {
                  lastNavPointerRef.current = { x: e.clientX, y: e.clientY };
                }}
                onPointerLeave={() => {
                  lastNavPointerRef.current = null;
                  if (navRef.current) {
                    navRef.current.classList.remove('glow-hover-active');
                    navRef.current.style.setProperty('--pointer-x', '-999px');
                    navRef.current.style.setProperty('--pointer-y', '-999px');
                  }
                }}
                onPointerDown={
                  canDragHeaderDown
                    ? (e) => {
                        lastNavPointerRef.current = { x: e.clientX, y: e.clientY };
                        startHeaderExitDrag(e);
                      }
                    : (e) => {
                        lastNavPointerRef.current = { x: e.clientX, y: e.clientY };
                      }
                }
                onFocusCapture={() => {
                  navHoveredRef.current = true;
                  setIsNavHovered(true);
                  if (autoHideOnTopEdge) setIsEdgeRevealed(true);
                }}
                onBlurCapture={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    navHoveredRef.current = false;
                    setIsNavHovered(false);
                    if (
                      autoHideOnTopEdge &&
                      !draggingExitRef.current &&
                      !autoExitGraceRef.current
                    ) {
                      setIsEdgeRevealed(false);
                    }
                  }
                }}
                style={
                  canDragHeaderDown && isDraggingExit
                    ? {
                        borderColor: isDragExitReady
                          ? `${activePalette.primary}95`
                          : `${activePalette.primary}55`,
                        boxShadow: isDragExitReady
                          ? `0 18px 42px -6px ${activePalette.primary}45`
                          : undefined,
                      }
                    : undefined
                }
                className={`${
                  isHeaderHidden ? 'pointer-events-none' : 'pointer-events-auto'
                } ${
                  isPoppingOut ? 'header-popping-out' : ''
                } relative rounded-full px-5 py-2 min-h-[60px] flex items-center justify-center shadow-2xl transition-[border-color,box-shadow,background-color] duration-200 liquid-glass no-lift overflow-hidden ${
                  canDragHeaderDown && isDraggingExit ? 'cursor-grabbing' : ''
                } ${
                  darkMode ? 'text-slate-200' : 'text-slate-800'
                }`}
              >
                <AnimatePresence mode="popLayout" initial={false}>
                  {isWorkspaceHeader ? (
                    <motion.div
                      key="workspace-header-bar"
                      ref={workspaceContentRef}
                      initial={{ opacity: 0, x: 14 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 14 }}
                      transition={{
                        duration: 0.18,
                        ease: [0.22, 1, 0.36, 1],
                      }}
                      className="flex items-center gap-2 sm:gap-3 w-max shrink-0"
                    >
                      {/* Connectivity Moon Indicator (left anchor, visible in Workspace header mode) */}
                      <HeaderConnectivityMoon
                        isOnline={isOnline}
                        darkMode={darkMode}
                        accentColor={activePalette.primary}
                        pendingOfflineCount={pendingOfflineCount}
                        size={16}
                        tooltipSide="bottom"
                      />

                      {/* Back arrow button to the left of Workspace button (click returns to main bar; drag header down exits to Dashboard) */}
                      <button
                        type="button"
                        onClick={() => setShowLegacyBar(true)}
                        className={`w-7 h-7 rounded-full flex items-center justify-center transition shrink-0 cursor-pointer border border-transparent ${
                          darkMode
                            ? 'text-slate-300 hover:text-white hover:bg-white/10'
                            : 'text-slate-600 hover:text-slate-950 hover:bg-slate-900/8'
                        }`}
                        title="Show main navigation bar (or drag header down to return to Dashboard)"
                        aria-label="Back to main navigation bar"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                      </button>

                      {/* Workspace anchor (in place of Aether Lander anchor) */}
                      <button
                        type="button"
                        onClick={onOpenNotebookLM}
                        className="header-adaptive-btn flex items-center gap-2 px-2 py-1 text-xs font-bold tracking-tight transition shrink-0 group rounded-full hover:bg-white/10 cursor-pointer"
                        title="View & switch active workspaces (drag header down to exit to Dashboard)"
                        aria-label="Workspace Switcher"
                      >
                        <div
                          className="w-5 h-5 rounded-full border border-white/30 bg-white/10 flex items-center justify-center shrink-0 shadow-inner group-hover:scale-105 transition-transform"
                          style={
                            isWorkspaceSelectorOpen
                              ? {
                                  backgroundColor: `${activePalette.primary}35`,
                                  borderColor: `${activePalette.primary}85`,
                                }
                              : undefined
                          }
                        >
                          <Layers className="w-3 h-3 text-white" />
                        </div>
                        <span
                          className={`hidden md:inline header-adaptive-label font-sans text-[11px] uppercase tracking-wider font-extrabold ${
                            darkMode ? 'text-white' : 'text-slate-900'
                          }`}
                        >
                          WORKSPACE
                        </span>
                      </button>

                      {/* Thin vertical divider matching original header */}
                      <div
                        className={`w-px h-3.5 shrink-0 rounded-full ${
                          darkMode ? 'bg-white/20' : 'bg-slate-900/15'
                        }`}
                        aria-hidden="true"
                      />

                      {/* Gemini Workspace */}
                      {workspaceMode !== 'onenote-only' && (
                        <button
                          type="button"
                          onClick={() => onSelectStudioSurface?.('gemini')}
                          className={`header-adaptive-btn relative flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 border border-transparent cursor-pointer ${
                            activeStudioSurface === 'gemini'
                              ? 'font-bold'
                              : darkMode
                              ? 'text-slate-300 hover:text-white hover:bg-white/5'
                              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                          }`}
                          style={
                            activeStudioSurface === 'gemini'
                              ? { color: darkMode ? '#ffffff' : activePalette.primary }
                              : undefined
                          }
                          title={`${geminiAgentName} Workspace`}
                          aria-label={`${geminiAgentName} Workspace`}
                        >
                          {activeStudioSurface === 'gemini' && (
                            <motion.span
                              layoutId="studio-header-active-pill"
                              transition={{ type: 'spring', stiffness: 460, damping: 34, mass: 0.7 }}
                              className="absolute inset-0 rounded-full border pointer-events-none"
                              style={getStudioTabStyle('gemini')}
                            />
                          )}
                          <Bot className="w-3.5 h-3.5 relative z-10 shrink-0" />
                          <span className="header-adaptive-label relative z-10">{geminiAgentName} Workspace</span>
                        </button>
                      )}

                      {/* Aether Studio */}
                      {workspaceMode !== 'onenote-only' && (
                        <button
                          type="button"
                          onClick={() => onSelectStudioSurface?.('notebooklm')}
                          className={`header-adaptive-btn relative flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 border border-transparent cursor-pointer ${
                            activeStudioSurface === 'notebooklm'
                              ? 'font-bold'
                              : darkMode
                              ? 'text-slate-300 hover:text-white hover:bg-white/5'
                              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                          }`}
                          style={
                            activeStudioSurface === 'notebooklm'
                              ? { color: darkMode ? '#ffffff' : activePalette.primary }
                              : undefined
                          }
                          title="Aether Studio"
                          aria-label="Aether Studio"
                        >
                          {activeStudioSurface === 'notebooklm' && (
                            <motion.span
                              layoutId="studio-header-active-pill"
                              transition={{ type: 'spring', stiffness: 460, damping: 34, mass: 0.7 }}
                              className="absolute inset-0 rounded-full border pointer-events-none"
                              style={getStudioTabStyle('notebooklm')}
                            />
                          )}
                          <BookOpen className="w-3.5 h-3.5 relative z-10 shrink-0" />
                          <span className="header-adaptive-label relative z-10">Aether Studio</span>
                        </button>
                      )}

                      {/* Aether Notes */}
                      <button
                        type="button"
                        onClick={() => onSelectStudioSurface?.('onenote')}
                        className={`header-adaptive-btn relative flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 border border-transparent cursor-pointer ${
                          activeStudioSurface === 'onenote'
                            ? 'font-bold'
                            : darkMode
                            ? 'text-slate-300 hover:text-white hover:bg-white/5'
                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                        }`}
                        style={
                          activeStudioSurface === 'onenote'
                            ? { color: darkMode ? '#ffffff' : activePalette.primary }
                            : undefined
                        }
                        title="Aether Notes"
                        aria-label="Aether Notes"
                      >
                        {activeStudioSurface === 'onenote' && (
                          <motion.span
                            layoutId="studio-header-active-pill"
                            transition={{ type: 'spring', stiffness: 460, damping: 34, mass: 0.7 }}
                            className="absolute inset-0 rounded-full border pointer-events-none"
                            style={getStudioTabStyle('onenote')}
                          />
                        )}
                        <FileText className="w-3.5 h-3.5 relative z-10 shrink-0" />
                        <span className="header-adaptive-label relative z-10">Aether Notes</span>
                      </button>

                      {onOpenCommandPalette && (
                        <>
                          <div
                            className={`w-px h-3.5 shrink-0 rounded-full ${
                              darkMode ? 'bg-white/20' : 'bg-slate-900/15'
                            }`}
                            aria-hidden="true"
                          />
                          {renderCommandPaletteButton()}
                        </>
                      )}
                    </motion.div>
                  ) : (
                    <motion.div
                      key="main-header-bar"
                      initial={{ opacity: 0, x: -14 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -14 }}
                      transition={{
                        duration: 0.18,
                        ease: [0.22, 1, 0.36, 1],
                      }}
                      className="flex items-center gap-2 sm:gap-3 w-max shrink-0"
                    >
                      {/* Core Main Navigation Items (measured independently so Variant 1 always snaps to exact width) */}
                      <div ref={mainCoreRef} className="flex items-center gap-2 sm:gap-3 w-max shrink-0">
                      {/* Connectivity Moon Indicator (on the left near Aether icon across all main header modes) */}
                      <HeaderConnectivityMoon
                        isOnline={isOnline}
                        darkMode={darkMode}
                        accentColor={activePalette.primary}
                        pendingOfflineCount={pendingOfflineCount}
                        size={16}
                        tooltipSide="bottom"
                      />

                      {/* Brand / Home anchor with adaptive crisp black (light) / white (dark) A icon */}
                      <button
                        onClick={() => onSelectTab('lander')}
                        className={`header-adaptive-btn flex items-center gap-2 px-2 py-1 text-xs font-bold tracking-tight transition shrink-0 group rounded-full cursor-pointer ${
                          darkMode ? 'hover:bg-white/10' : 'hover:bg-slate-900/5'
                        }`}
                        title="Return to Lander & Polygon Mesh"
                        aria-label="Aether Home"
                      >
                        <div
                          className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 shadow-inner group-hover:scale-105 transition-transform ${
                            darkMode
                              ? 'border-white/30 bg-white/10'
                              : 'border-slate-900/25 bg-slate-900/5'
                          }`}
                        >
                          <span
                            className={`text-[11px] font-black leading-none tracking-normal font-sans ${
                              darkMode ? 'text-white' : 'text-black'
                            }`}
                          >
                            A
                          </span>
                        </div>
                        <span
                          className={`hidden md:inline header-adaptive-label font-sans text-[11px] uppercase tracking-wider font-extrabold ${
                            darkMode ? 'text-white' : 'text-black'
                          }`}
                        >
                          AETHER
                        </span>
                      </button>

                      {/* Small thin line dividing Brand and Navigation links */}
                      <div
                        className={`w-px h-3.5 shrink-0 rounded-full ${
                          darkMode ? 'bg-white/20' : 'bg-slate-900/15'
                        }`}
                        aria-hidden="true"
                      />

                      {/* Dashboard Link */}
                      <button
                        onClick={() => onSelectTab('dashboard')}
                        style={
                          activeTab === 'dashboard'
                            ? { color: getReadableAccentTextColor(activePalette.primary, darkMode) }
                            : undefined
                        }
                        className={`header-adaptive-btn relative flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 border border-transparent cursor-pointer ${
                          activeTab === 'dashboard'
                            ? 'font-bold'
                            : darkMode
                            ? 'text-slate-300 hover:text-white hover:bg-white/5'
                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                        }`}
                        title="Dashboard"
                        aria-label="Dashboard"
                      >
                        {activeTab === 'dashboard' && (
                          <motion.span
                            layoutId="main-header-active-pill"
                            transition={{ type: 'spring', stiffness: 460, damping: 34, mass: 0.7 }}
                            className="absolute inset-0 rounded-full border pointer-events-none"
                            style={getTabStyle('dashboard')}
                          />
                        )}
                        <LayoutDashboard className="w-3.5 h-3.5 relative z-10 shrink-0" />
                        <span className="header-adaptive-label relative z-10">Dashboard</span>
                      </button>

                      {/* My Library Link */}
                      <button
                        onClick={() => onSelectTab('library')}
                        style={
                          activeTab === 'library'
                            ? { color: getReadableAccentTextColor(activePalette.primary, darkMode) }
                            : undefined
                        }
                        className={`header-adaptive-btn relative flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 border border-transparent cursor-pointer ${
                          activeTab === 'library'
                            ? 'font-bold'
                            : darkMode
                            ? 'text-slate-300 hover:text-white hover:bg-white/5'
                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                        }`}
                        title="My Library"
                        aria-label="My Library"
                      >
                        {activeTab === 'library' && (
                          <motion.span
                            layoutId="main-header-active-pill"
                            transition={{ type: 'spring', stiffness: 460, damping: 34, mass: 0.7 }}
                            className="absolute inset-0 rounded-full border pointer-events-none"
                            style={getTabStyle('library')}
                          />
                        )}
                        <Library className="w-3.5 h-3.5 relative z-10 shrink-0" />
                        <span className="header-adaptive-label relative z-10">My Library</span>
                      </button>

                      {/* DOMINATING '+' ICON (Gold/Palette and Black with Theme Change Blur Spinning Animation) */}
                      <div className="relative px-1 shrink-0 flex items-center justify-center">
                        {/* Animated Glow Aura when theme changes */}
                        <motion.div
                          key={`pulse-${spinCount}`}
                          initial={false}
                          animate={
                            spinCount > 0
                              ? {
                                  opacity: [0, 0.85, 0],
                                  scale: [0.9, 1.4, 1.65],
                                }
                              : { opacity: 0 }
                          }
                          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                          className="absolute inset-0 rounded-2xl pointer-events-none -z-10"
                          style={{
                            boxShadow: `0 0 24px 6px ${activePalette.primary}88`,
                          }}
                        />

                        <button
                          onClick={onOpenCreate}
                          style={{
                            background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                          }}
                          className={`group relative flex items-center justify-center w-11 h-11 rounded-2xl text-slate-950 shadow-lg hover:scale-105 active:scale-95 transition-all duration-200 border-2 focus:outline-none cursor-pointer ${
                            darkMode ? 'border-slate-950 shadow-black/40' : 'border-white shadow-slate-400/40'
                          }`}
                          title="Create new note, project, notebook, document, or planner"
                          aria-label="Create New Item"
                        >
                          {/* Concentric inner border matching outer 16px curve with 2px inset = 14px radius */}
                          <div className="absolute inset-0.5 rounded-[14px] border border-white/40 pointer-events-none" />
                          <motion.div
                            animate={
                              spinCount > 0
                                ? {
                                    rotate: spinCount * 360,
                                    filter: ['blur(0px)', 'blur(5px)', 'blur(0px)'],
                                    scale: [1, 1.22, 1],
                                  }
                                : { rotate: 0, filter: 'blur(0px)', scale: 1 }
                            }
                            whileHover={{ rotate: spinCount * 360 + 90 }}
                            transition={{
                              rotate: { duration: 0.42, ease: [0.16, 1, 0.3, 1] },
                              filter: { duration: 0.42, times: [0, 0.35, 1], ease: 'easeInOut' },
                              scale: { duration: 0.42, times: [0, 0.3, 1], ease: [0.16, 1, 0.3, 1] },
                            }}
                            className="flex items-center justify-center pointer-events-none"
                          >
                            <Plus className="w-6 h-6 stroke-[3] text-slate-950" />
                          </motion.div>
                        </button>
                      </div>

                      {/* Workspace Tab */}
                      <button
                        onClick={onOpenNotebookLM}
                        style={
                          activeTab === 'notebooklm'
                            ? { color: getReadableAccentTextColor(activePalette.primary, darkMode) }
                            : undefined
                        }
                        className={`header-adaptive-btn relative flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 border border-transparent cursor-pointer ${
                          activeTab === 'notebooklm'
                            ? 'font-bold'
                            : darkMode
                            ? 'text-slate-300 hover:text-white hover:bg-white/5'
                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                        }`}
                        title="Switch Workspaces & Open Knowledge Studio"
                        aria-label="Workspace"
                      >
                        {activeTab === 'notebooklm' && (
                          <motion.span
                            layoutId="main-header-active-pill"
                            transition={{ type: 'spring', stiffness: 460, damping: 34, mass: 0.7 }}
                            className="absolute inset-0 rounded-full border pointer-events-none"
                            style={getTabStyle('notebooklm')}
                          />
                        )}
                        <Layers className="w-3.5 h-3.5 text-white relative z-10 shrink-0" />
                        <span className="header-adaptive-label relative z-10">Workspace</span>
                      </button>

                      {/* Analytics Link */}
                      <button
                        onClick={() => onSelectTab('analytics')}
                        style={
                          activeTab === 'analytics'
                            ? { color: getReadableAccentTextColor(activePalette.primary, darkMode) }
                            : undefined
                        }
                        className={`header-adaptive-btn relative flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 border border-transparent cursor-pointer ${
                          activeTab === 'analytics'
                            ? 'font-bold'
                            : darkMode
                            ? 'text-slate-300 hover:text-white hover:bg-white/5'
                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                        }`}
                        title="Analytics"
                        aria-label="Analytics"
                      >
                        {activeTab === 'analytics' && (
                          <motion.span
                            layoutId="main-header-active-pill"
                            transition={{ type: 'spring', stiffness: 460, damping: 34, mass: 0.7 }}
                            className="absolute inset-0 rounded-full border pointer-events-none"
                            style={getTabStyle('analytics')}
                          />
                        )}
                        <BarChart3 className="w-3.5 h-3.5 relative z-10 shrink-0" />
                        <span className="header-adaptive-label relative z-10">Analytics</span>
                      </button>

                      {/* Settings Link */}
                      <button
                        onClick={() => onSelectTab('settings')}
                        style={
                          activeTab === 'settings'
                            ? { color: getReadableAccentTextColor(activePalette.primary, darkMode) }
                            : undefined
                        }
                        className={`header-adaptive-btn relative flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 border border-transparent cursor-pointer ${
                          activeTab === 'settings'
                            ? 'font-bold'
                            : darkMode
                            ? 'text-slate-300 hover:text-white hover:bg-white/5'
                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                        }`}
                        title="Settings"
                        aria-label="Settings"
                      >
                        {activeTab === 'settings' && (
                          <motion.span
                            layoutId="main-header-active-pill"
                            transition={{ type: 'spring', stiffness: 460, damping: 34, mass: 0.7 }}
                            className="absolute inset-0 rounded-full border pointer-events-none"
                            style={getTabStyle('settings')}
                          />
                        )}
                        <Settings className="w-3.5 h-3.5 relative z-10 shrink-0" />
                        <span className="header-adaptive-label relative z-10">Settings</span>
                      </button>
                      </div>

                      {/* Trailing right segment: Command Palette & Notification bell / Studios return across every top header */}
                      <AnimatePresence mode="popLayout" initial={false}>
                        {isStudioMode ? (
                          <motion.div
                            key="studios-return-segment"
                            ref={studiosSegmentRef}
                            initial={{ opacity: 0, x: -10 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: -10 }}
                            transition={{
                              duration: 0.16,
                              ease: [0.22, 1, 0.36, 1],
                            }}
                            className="flex items-center gap-1.5 sm:gap-2 shrink-0"
                          >
                            <div
                              className={`w-px h-3.5 shrink-0 rounded-full mr-0.5 sm:mr-1 ${
                                darkMode ? 'bg-white/20' : 'bg-slate-900/15'
                              }`}
                              aria-hidden="true"
                            />
                            {renderCommandPaletteButton()}
                            <button
                              type="button"
                              onClick={() => setShowLegacyBar(false)}
                              style={{
                                backgroundColor: `${activePalette.primary}20`,
                                borderColor: `${activePalette.primary}50`,
                                color: getReadableAccentTextColor(activePalette.primary, darkMode),
                              }}
                              className="header-adaptive-btn flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition whitespace-nowrap shrink-0 border cursor-pointer hover:brightness-110 active:scale-95"
                              title="Return to Studio Switcher header"
                              aria-label="Studios"
                            >
                              <AppWindow className="w-3.5 h-3.5 shrink-0" style={{ color: getReadableAccentTextColor(activePalette.primary, darkMode) }} />
                              <span className="header-adaptive-label">Studios</span>
                            </button>
                          </motion.div>
                        ) : showNotificationBell ? (
                          <motion.div
                            key="header-notification-segment"
                            ref={notificationSegmentRef}
                            initial={{ opacity: 0, x: -10 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: -10 }}
                            transition={{
                              duration: 0.16,
                              ease: [0.22, 1, 0.36, 1],
                            }}
                            className="flex items-center gap-1.5 sm:gap-2 shrink-0"
                          >
                            <div
                              className={`w-px h-3.5 shrink-0 rounded-full mr-0.5 sm:mr-1 ${
                                darkMode ? 'bg-white/20' : 'bg-slate-900/15'
                              }`}
                              aria-hidden="true"
                            />
                            {renderCommandPaletteButton()}
                            <button
                              ref={notificationBellRef}
                              type="button"
                              onClick={() => setIsNotificationOpen((prev) => !prev)}
                              style={
                                isNotificationOpen
                                  ? {
                                      backgroundColor: `${activePalette.primary}25`,
                                      borderColor: `${activePalette.primary}60`,
                                      color: getReadableAccentTextColor(activePalette.primary, darkMode),
                                      boxShadow: `0 2px 10px ${activePalette.primary}20`,
                                    }
                                  : undefined
                              }
                              className={`relative flex items-center justify-center w-8 h-8 rounded-full transition-colors shrink-0 border border-transparent cursor-pointer active:scale-95 ${
                                isNotificationOpen
                                  ? ''
                                  : darkMode
                                  ? 'text-slate-300 hover:text-white hover:bg-white/5'
                                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                              }`}
                              title="Notifications"
                              aria-label="Notifications"
                              aria-expanded={isNotificationOpen}
                            >
                              <Bell className="w-3.5 h-3.5 relative z-10" />
                              {unreadNotificationCount > 0 && (
                                <span
                                  className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full pointer-events-none"
                                  style={{
                                    backgroundColor: activePalette.primary,
                                    boxShadow: `0 0 8px ${activePalette.primary}`,
                                  }}
                                />
                              )}
                            </button>
                          </motion.div>
                        ) : onOpenCommandPalette ? (
                          <motion.div
                            key="header-search-only-segment"
                            ref={searchOnlySegmentRef}
                            initial={{ opacity: 0, x: -10 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: -10 }}
                            transition={{
                              duration: 0.16,
                              ease: [0.22, 1, 0.36, 1],
                            }}
                            className="flex items-center gap-1.5 sm:gap-2 shrink-0"
                          >
                            <div
                              className={`w-px h-3.5 shrink-0 rounded-full mr-0.5 sm:mr-1 ${
                                darkMode ? 'bg-white/20' : 'bg-slate-900/15'
                              }`}
                              aria-hidden="true"
                            />
                            {renderCommandPaletteButton()}
                          </motion.div>
                        ) : null}
                      </AnimatePresence>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.nav>

              {/* Subtle pull-to-return frosted hint while dragging header down */}
              <AnimatePresence>
                {canDragHeaderDown && isDraggingExit && (
                  <motion.div
                    initial={{ opacity: 0, y: -6, scale: 0.95 }}
                    animate={{ opacity: 1, y: 8, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.95 }}
                    transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold border backdrop-blur-xl shadow-lg pointer-events-none ${
                      darkMode
                        ? 'bg-slate-950/85 text-slate-200 border-white/15'
                        : 'bg-white/90 text-slate-700 border-slate-200'
                    }`}
                    style={
                      isDragExitReady
                        ? {
                            borderColor: `${activePalette.primary}80`,
                            color: darkMode ? '#ffffff' : activePalette.primary,
                          }
                        : undefined
                    }
                  >
                    {isStudioMode
                      ? isDragExitReady
                        ? `Release to return to ${dragBackLabel || 'Dashboard'}`
                        : 'Drag down to exit workspace'
                      : isDragExitReady
                      ? `Release to return to ${dragBackLabel || 'previous view'}`
                      : 'Drag down to go back'}
                  </motion.div>
                )}
              </AnimatePresence>
              </div>
            </motion.header>

            {isAuthenticated && (
              <NotificationCenterPopover
                isOpen={isNotificationOpen}
                onClose={handleCloseNotifications}
                anchorRef={notificationBellRef}
                notifications={notifications}
                scheduleFeed={scheduleFeed}
                readIds={readNotifIds}
                dismissedIds={dismissedNotifIds}
                onMarkRead={handleMarkNotificationRead}
                onMarkAllRead={handleMarkAllNotificationsRead}
                onDismiss={handleDismissNotification}
                onClearAll={handleClearAllNotifications}
                activePalette={activePalette}
                darkMode={darkMode}
                smoothScroll={smoothScroll}
              />
            )}
          </>,
          document.body
        )}
    </>
  );
});
