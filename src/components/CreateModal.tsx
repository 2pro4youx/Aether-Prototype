import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Code2,
  FolderGit2,
  Folder,
  Star,
  BookOpen,
  FileCode,
  Calendar,
  Sparkles,
  Layers,
  ArrowRight,
  GraduationCap,
  Network,
  FlaskConical,
  Lock,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { ColorPalette } from '../types';
import { LiquidGlassSvgFilter } from './LiquidGlassFilter';

export type CreationItemType =
  | 'ide'
  | 'note'
  | 'project'
  | 'notebook'
  | 'document'
  | 'planner'
  | 'onenote'
  | 'flashcards'
  | 'mindmap'
  | 'lab';

export interface WorkspaceCreationDetails {
  name?: string;
  description?: string;
  targetFolder?: string;
}

interface CreateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreateItem: (type: CreationItemType, details?: WorkspaceCreationDetails) => void;
  targetFolder?: string | null;
  darkMode?: boolean;
  activePalette?: ColorPalette;
}

function getFolderLeafLabel(path: string): string {
  const parts = path.split('/').map((p) => p.trim()).filter(Boolean);
  return parts.length > 0 ? parts[parts.length - 1] : path;
}

export const CreateModal: React.FC<CreateModalProps> = ({
  isOpen,
  onClose,
  onCreateItem,
  targetFolder,
  darkMode = true,
  activePalette,
}) => {
  const [pendingWorkspaceType, setPendingWorkspaceType] = useState<'notebook' | 'onenote' | 'ide' | null>(null);
  const [workspaceTitle, setWorkspaceTitle] = useState('');
  const [workspaceDescription, setWorkspaceDescription] = useState('');
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  // Zero-recalc GPU ambient spotlight orbs for Creator Studio shells
  const mainOrbRef = useRef<HTMLDivElement | null>(null);
  const popupOrbRef = useRef<HTMLDivElement | null>(null);
  const orbStateRef = useRef<
    Record<
      'main' | 'popup',
      { rafId: number | null; el: HTMLElement | null; rect: DOMRect | null; lastX: number; lastY: number }
    >
  >({
    main: { rafId: null, el: null, rect: null, lastX: -9999, lastY: -9999 },
    popup: { rafId: null, el: null, rect: null, lastX: -9999, lastY: -9999 },
  });

  const handlePanelPointerMove = (
    key: 'main' | 'popup',
    orbRef: React.RefObject<HTMLDivElement | null>,
    e: React.PointerEvent<HTMLElement>
  ) => {
    if (e.pointerType === 'touch') return;
    const el = e.currentTarget;
    const clientX = e.clientX;
    const clientY = e.clientY;
    const st = orbStateRef.current[key];
    if (st.rafId !== null) return;
    st.rafId = requestAnimationFrame(() => {
      st.rafId = null;
      const orb = orbRef.current;
      if (!orb) return;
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
        const halfOrb = (orb.offsetWidth || 580) * 0.5;
        orb.style.transform = `translate3d(${x - halfOrb}px, ${y - halfOrb}px, 0)`;
        if (orb.style.opacity !== '1') {
          orb.style.opacity = '1';
        }
      }
    });
  };

  const handlePanelPointerLeave = (
    key: 'main' | 'popup',
    orbRef: React.RefObject<HTMLDivElement | null>
  ) => {
    const st = orbStateRef.current[key];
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
      orb.style.opacity = '0';
    }
  };

  useEffect(() => {
    if (!isOpen) {
      handlePanelPointerLeave('main', mainOrbRef);
      handlePanelPointerLeave('popup', popupOrbRef);
    }
    return () => {
      const st = orbStateRef.current;
      if (st.main.rafId !== null) cancelAnimationFrame(st.main.rafId);
      if (st.popup.rafId !== null) cancelAnimationFrame(st.popup.rafId);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      setPendingWorkspaceType(null);
      setWorkspaceTitle('');
      setWorkspaceDescription('');
    }
  }, [isOpen]);

  useEffect(() => {
    if (!pendingWorkspaceType) return;
    const timer = window.setTimeout(() => {
      titleInputRef.current?.focus();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [pendingWorkspaceType]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (pendingWorkspaceType) {
          setPendingWorkspaceType(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, pendingWorkspaceType]);

  const primaryColor = activePalette?.primary || '#f59e0b';
  const accentColor = activePalette?.accent || '#dc2626';

  const creationOptions = [
    {
      type: 'notebook' as const,
      title: 'Aether Studio Workspace',
      description:
        'Multi-source grounded AI workspace for ingesting PDFs, research papers, and generating audio podcast scripts.',
      icon: BookOpen,
      badge: 'Grounded AI',
      gradient: 'from-amber-500/20 to-red-500/20',
      border: 'border-amber-500/40',
      iconColor: 'text-amber-400',
      inDevelopment: false,
    },
    {
      type: 'onenote' as const,
      title: 'Aether-Note Multi-Tab Notebook',
      description:
        'Standalone hierarchical notebook (Notebooks > Color Sections > Pages) with rich block editing and no Aether Studio window.',
      icon: Layers,
      badge: 'Standalone',
      gradient: 'from-purple-500/20 to-indigo-500/20',
      border: 'border-purple-500/40',
      iconColor: 'text-purple-400',
      inDevelopment: false,
    },
    {
      type: 'ide' as const,
      title: 'Open IDE',
      description:
        'Standalone Aether Liquid Glass VS Code workspace with folders, drag-and-drop file explorer, import/export, and integrated terminal.',
      icon: Code2,
      badge: 'Standalone',
      gradient: 'from-sky-500/20 to-cyan-500/20',
      border: 'border-sky-500/40',
      iconColor: 'text-sky-400',
      inDevelopment: false,
    },
    {
      type: 'project' as const,
      title: 'Research Project',
      description:
        'Structured repository uniting citations, milestone goals, lab benchmarks, and teammate assets.',
      icon: FolderGit2,
      badge: 'In Development',
      gradient: 'from-slate-500/10 to-slate-600/10',
      border: 'border-white/10',
      iconColor: 'text-slate-400',
      inDevelopment: true,
    },
    {
      type: 'document' as const,
      title: 'Academic Document',
      description:
        'Polished editorial document formatted for literature reviews, conference submissions, or lab write-ups.',
      icon: FileCode,
      badge: 'In Development',
      gradient: 'from-slate-500/10 to-slate-600/10',
      border: 'border-white/10',
      iconColor: 'text-slate-400',
      inDevelopment: true,
    },
    {
      type: 'planner' as const,
      title: 'Study Planner & Sprint',
      description:
        'Time-blocked calendar agenda with hourly slots, task dependencies, and milestone velocity meters.',
      icon: Calendar,
      badge: 'In Development',
      gradient: 'from-slate-500/10 to-slate-600/10',
      border: 'border-white/10',
      iconColor: 'text-slate-400',
      inDevelopment: true,
    },
    {
      type: 'flashcards' as const,
      title: 'Active Recall & Resource Deck',
      description:
        'Spaced repetition flashcards with algorithmic review intervals and self-testing rubrics.',
      icon: GraduationCap,
      badge: 'In Development',
      gradient: 'from-slate-500/10 to-slate-600/10',
      border: 'border-white/10',
      iconColor: 'text-slate-400',
      inDevelopment: true,
    },
    {
      type: 'mindmap' as const,
      title: 'Interactive Concept Mindmap',
      description:
        'Spatial node-graph canvas for linking theories, theorem proofs, and source references visually.',
      icon: Network,
      badge: 'In Development',
      gradient: 'from-slate-500/10 to-slate-600/10',
      border: 'border-white/10',
      iconColor: 'text-slate-400',
      inDevelopment: true,
    },
    {
      type: 'lab' as const,
      title: 'Code & Math Execution Lab',
      description:
        'Live computational notebook pairing executable code cells, LaTeX derivations, and interactive charts.',
      icon: FlaskConical,
      badge: 'In Development',
      gradient: 'from-slate-500/10 to-slate-600/10',
      border: 'border-white/10',
      iconColor: 'text-slate-400',
      inDevelopment: true,
    },
  ];

  const selectedOption = pendingWorkspaceType
    ? creationOptions.find((opt) => opt.type === pendingWorkspaceType)
    : undefined;

  const handleSelectOption = (type: CreationItemType) => {
    if (type === 'notebook' || type === 'onenote' || type === 'ide') {
      setWorkspaceTitle('');
      setWorkspaceDescription('');
      setPendingWorkspaceType(type);
      return;
    }
    onCreateItem(type, { targetFolder: targetFolder || undefined });
    onClose();
  };

  const handleConfirmWorkspaceDetails = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingWorkspaceType || !workspaceTitle.trim()) return;
    onCreateItem(pendingWorkspaceType, {
      name: workspaceTitle.trim(),
      description: workspaceDescription.trim() || undefined,
      targetFolder: targetFolder || undefined,
    });
    setPendingWorkspaceType(null);
    onClose();
  };

  const isStarredTarget = targetFolder === 'Starred';
  const targetFolderLabel = targetFolder ? getFolderLeafLabel(targetFolder) : null;

  const modalContent = (
    <AnimatePresence>
      {isOpen && (
        <div
          data-lenis-prevent
          role="dialog"
          aria-modal="true"
          aria-labelledby="creation-studio-heading"
          className="fixed inset-0 z-[250] flex items-center justify-center p-3 sm:p-6 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] overflow-hidden select-none"
        >
          {/* Chromatic Liquid Glass Shader Filter Definition */}
          <LiquidGlassSvgFilter />

          {/* Frosted Acrylic Backdrop with Hardware-Accelerated Fade */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            onClick={onClose}
            className="fixed inset-0 bg-black/55 backdrop-blur-md cursor-pointer"
            aria-hidden="true"
          />

          {/* Frosted Liquid Glass Modal Window Card with Single-Pass Refraction & GPU Ambient Spotlight */}
          <motion.div
            initial={{ opacity: 0, scale: 0.93, y: 16 }}
            animate={{
              opacity: 1,
              scale: 1,
              y: 0,
            }}
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            onPointerMove={(e) => handlePanelPointerMove('main', mainOrbRef, e)}
            onPointerLeave={() => handlePanelPointerLeave('main', mainOrbRef)}
            data-lenis-prevent
            className={`creation-frost-panel relative z-10 flex flex-col overflow-hidden rounded-2xl sm:rounded-3xl w-full max-w-4xl max-h-[calc(100dvh-1.5rem)] sm:max-h-[90dvh] ${
              darkMode ? 'text-slate-100' : 'text-slate-900'
            }`}
            style={{
              willChange: 'transform, opacity',
            }}
          >
            {/* Single-Pass Liquid Glass Specular Rim Sheen (zero stacked blur passes) */}
            <div
              className="liquidglass pointer-events-none absolute inset-0 z-0"
              aria-hidden="true"
            />
            <div ref={mainOrbRef} className="creation-stage-glow-orb" aria-hidden="true" />

            {/* Pinned Header (always reachable on mobile without scrolling) */}
            <div
              className={`relative z-10 shrink-0 flex items-start justify-between gap-3 px-4 pt-4 pb-3.5 sm:px-6 sm:pt-6 sm:pb-4 md:px-8 md:pb-4 border-b ${
                darkMode ? 'border-white/10' : 'border-slate-200'
              }`}
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    className="flex items-center gap-2 text-[11px] sm:text-xs font-mono font-bold uppercase tracking-widest"
                    style={{ color: primaryColor }}
                  >
                    <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                    <span>Creation Studio</span>
                  </div>
                  {targetFolderLabel && (
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                        darkMode
                          ? 'bg-white/8 border-white/15 text-slate-200'
                          : 'bg-white/75 border-slate-300/80 text-slate-700'
                      }`}
                      style={{
                        borderColor: `${primaryColor}55`,
                      }}
                    >
                      {isStarredTarget ? (
                        <Star className="w-3 h-3 fill-current" style={{ color: primaryColor }} />
                      ) : (
                        <Folder className="w-3 h-3" style={{ color: primaryColor }} />
                      )}
                      <span>
                        {isStarredTarget ? 'Destination: Starred' : `In "${targetFolderLabel}"`}
                      </span>
                    </span>
                  )}
                </div>
                <h2
                  id="creation-studio-heading"
                  className={`text-xl sm:text-2xl md:text-3xl font-extrabold leading-tight ${
                    darkMode ? 'text-slate-100' : 'text-slate-900'
                  }`}
                >
                  What will you build today?
                </h2>
                <p
                  className={`text-xs sm:text-sm leading-snug ${
                    darkMode ? 'text-slate-400' : 'text-slate-600'
                  }`}
                >
                  Launch a grounded Aether Studio workspace, standalone Aether-Note notebook, or standalone Open IDE workspace — additional studios are in development.
                </p>
              </div>

              <button
                type="button"
                onClick={onClose}
                className={`shrink-0 p-2 rounded-xl transition cursor-pointer ${
                  darkMode
                    ? 'text-slate-400 hover:text-white hover:bg-white/5'
                    : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                }`}
                aria-label="Close Creation Studio"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Body for Creation Instruments (3x3 desktop, 2-col sm, 1-col mobile) */}
            <div
              data-lenis-prevent
              className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5 md:px-8 md:py-6"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                {creationOptions.map((opt) => {
                  const Icon = opt.icon;
                  const disabled = opt.inDevelopment;

                  return (
                    <div
                      key={opt.type}
                      role="button"
                      tabIndex={disabled ? -1 : 0}
                      aria-disabled={disabled}
                      onClick={() => {
                        if (disabled) return;
                        handleSelectOption(opt.type);
                      }}
                      onKeyDown={(e) => {
                        if (disabled) return;
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleSelectOption(opt.type);
                        }
                      }}
                      className={`p-4 sm:p-5 rounded-2xl border space-y-2.5 sm:space-y-3 flex flex-col justify-between liquid-glass-tile creator-studio-tile ${
                        disabled
                          ? `creator-studio-tile-disabled cursor-not-allowed grayscale ${
                              darkMode
                                ? 'border-white/10 opacity-45'
                                : 'border-slate-300/70 opacity-55'
                            }`
                          : `${opt.border} md:hover:-translate-y-0.5 active:scale-[0.99] cursor-pointer group`
                      }`}
                      style={
                        !disabled
                          ? {
                              backgroundImage:
                                opt.type === 'notebook'
                                  ? darkMode
                                    ? 'linear-gradient(145deg, rgba(245, 158, 11, 0.16) 0%, rgba(30, 41, 66, 0.48) 55%, rgba(220, 38, 38, 0.14) 100%)'
                                    : 'linear-gradient(145deg, rgba(255, 255, 255, 0.78) 0%, rgba(254, 243, 199, 0.52) 60%, rgba(254, 226, 226, 0.42) 100%)'
                                  : opt.type === 'ide'
                                  ? darkMode
                                    ? 'linear-gradient(145deg, rgba(56, 189, 248, 0.16) 0%, rgba(30, 41, 66, 0.48) 55%, rgba(34, 211, 238, 0.14) 100%)'
                                    : 'linear-gradient(145deg, rgba(255, 255, 255, 0.80) 0%, rgba(224, 242, 254, 0.58) 60%, rgba(207, 250, 254, 0.46) 100%)'
                                  : darkMode
                                  ? 'linear-gradient(145deg, rgba(168, 85, 247, 0.16) 0%, rgba(30, 41, 66, 0.48) 55%, rgba(99, 102, 241, 0.15) 100%)'
                                  : 'linear-gradient(145deg, rgba(255, 255, 255, 0.78) 0%, rgba(243, 232, 255, 0.55) 60%, rgba(224, 231, 255, 0.44) 100%)',
                            }
                          : undefined
                      }
                    >
                      <div className="space-y-2.5 sm:space-y-3 relative z-10">
                        <div className="flex items-center justify-between gap-2">
                          <div
                            className={`p-2 sm:p-2.5 rounded-xl border ${
                              disabled
                                ? darkMode
                                  ? 'bg-slate-900/60 border-white/10 text-slate-500'
                                  : 'bg-white/70 border-slate-200 text-slate-400'
                                : `${
                                    darkMode
                                      ? 'bg-slate-950/55 border-white/15 shadow-inner'
                                      : 'bg-white/85 border-white/90 shadow-sm'
                                  } ${opt.iconColor}`
                            }`}
                          >
                            <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
                          </div>
                          <span
                            className={`text-[10px] font-mono font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border shrink-0 ${
                              disabled
                                ? darkMode
                                  ? 'bg-slate-900/60 border-white/10 text-slate-500'
                                  : 'bg-white/80 border-slate-200 text-slate-500'
                                : darkMode
                                ? 'bg-slate-950/55 border-white/15 text-slate-200'
                                : 'bg-white/85 border-white/90 text-slate-800 shadow-xs'
                            }`}
                          >
                            {opt.badge}
                          </span>
                        </div>

                        <div>
                          <h3
                            className={`text-sm font-bold transition-colors ${
                              disabled
                                ? darkMode
                                  ? 'text-slate-400'
                                  : 'text-slate-600'
                                : darkMode
                                ? 'text-slate-100 group-hover:text-amber-300'
                                : 'text-slate-900 group-hover:text-amber-700'
                            }`}
                          >
                            {opt.title}
                          </h3>
                          <p
                            className={`text-xs leading-relaxed mt-1 ${
                              disabled
                                ? darkMode
                                  ? 'text-slate-500'
                                  : 'text-slate-500'
                                : darkMode
                                ? 'text-slate-300/90'
                                : 'text-slate-700 font-medium'
                            }`}
                          >
                            {opt.description}
                          </p>
                        </div>
                      </div>

                      {disabled ? (
                        <div
                          className={`relative z-10 pt-1.5 sm:pt-2 flex items-center justify-between text-xs font-mono ${
                            darkMode ? 'text-slate-500' : 'text-slate-400'
                          }`}
                        >
                          <span>Coming Soon</span>
                          <Lock className="w-3.5 h-3.5" />
                        </div>
                      ) : (
                        <div
                          className="relative z-10 pt-1.5 sm:pt-2 flex items-center justify-between text-xs font-semibold"
                          style={{ color: opt.type === 'ide' ? '#38bdf8' : primaryColor }}
                        >
                          <span>Configure & Create</span>
                          <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </motion.div>

          {/* Liquid Glass Popup Window for Selected Workspace Title & Description */}
          <AnimatePresence>
            {pendingWorkspaceType && selectedOption && (
              <div
                data-lenis-prevent
                role="dialog"
                aria-modal="true"
                aria-labelledby="workspace-details-heading"
                className="fixed inset-0 z-[260] flex items-center justify-center p-4"
              >
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2, ease: 'easeOut' }}
                  onClick={() => setPendingWorkspaceType(null)}
                  className="fixed inset-0 bg-black/55 backdrop-blur-md cursor-pointer"
                  aria-hidden="true"
                />

                <motion.div
                  initial={{ opacity: 0, scale: 0.92, y: 16, filter: 'blur(6px)' }}
                  animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
                  exit={{ opacity: 0, scale: 0.94, y: 12, filter: 'blur(4px)' }}
                  transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.72 }}
                  onClick={(e) => e.stopPropagation()}
                  onPointerMove={(e) => handlePanelPointerMove('popup', popupOrbRef, e)}
                  onPointerLeave={() => handlePanelPointerLeave('popup', popupOrbRef)}
                  className={`creation-frost-panel relative z-10 w-full max-w-md overflow-hidden rounded-3xl p-6 shadow-2xl ${
                    darkMode ? 'text-slate-100' : 'text-slate-900'
                  }`}
                  style={{
                    borderColor: `${primaryColor}68`,
                    boxShadow: darkMode
                      ? `0 28px 72px -14px rgba(0, 0, 0, 0.75), 0 0 36px ${primaryColor}28`
                      : `0 26px 64px -14px rgba(15, 23, 42, 0.22), 0 0 28px ${primaryColor}22`,
                    willChange: 'transform, opacity, filter',
                  }}
                >
                  {/* Single-Pass Liquid Glass Specular Rim Sheen */}
                  <div
                    className="liquidglass pointer-events-none absolute inset-0 z-0"
                    aria-hidden="true"
                  />
                  <div ref={popupOrbRef} className="creation-stage-glow-orb" aria-hidden="true" />

                  <div className="relative z-10 space-y-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="w-10 h-10 rounded-2xl flex items-center justify-center border shrink-0 shadow-md"
                          style={{
                            backgroundColor: `${primaryColor}22`,
                            borderColor: `${primaryColor}50`,
                            color: primaryColor,
                          }}
                        >
                          <selectedOption.icon className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className="text-[10px] font-mono font-bold uppercase tracking-widest"
                              style={{ color: primaryColor }}
                            >
                              {selectedOption.title}
                            </span>
                          </div>
                          <h3
                            id="workspace-details-heading"
                            className="text-base font-extrabold tracking-tight"
                          >
                            Name & Describe Workspace
                          </h3>
                          <p
                            className={`text-xs mt-0.5 ${
                              darkMode ? 'text-slate-400' : 'text-slate-600'
                            }`}
                          >
                            {targetFolderLabel
                              ? isStarredTarget
                                ? 'Will be pinned directly into Starred workspaces'
                                : `Will be saved inside "${targetFolderLabel}"`
                              : 'Set a custom title and research focus before launching'}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setPendingWorkspaceType(null)}
                        className={`shrink-0 p-1.5 rounded-xl transition cursor-pointer ${
                          darkMode
                            ? 'text-slate-400 hover:text-white hover:bg-white/10'
                            : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                        }`}
                        aria-label="Back to Creation Studio"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <form onSubmit={handleConfirmWorkspaceDetails} className="space-y-4">
                      <div>
                        <label
                          htmlFor="creation-workspace-title"
                          className={`block text-xs font-semibold mb-1.5 ${
                            darkMode ? 'text-slate-300' : 'text-slate-700'
                          }`}
                        >
                          Workspace Title
                        </label>
                        <input
                          id="creation-workspace-title"
                          ref={titleInputRef}
                          type="text"
                          value={workspaceTitle}
                          onChange={(e) => setWorkspaceTitle(e.target.value)}
                          placeholder={
                            pendingWorkspaceType === 'onenote'
                              ? 'e.g. Organic Chemistry Notes'
                              : pendingWorkspaceType === 'ide'
                              ? 'e.g. Algorithms & Systems Lab'
                              : 'e.g. Distributed Consensus Systems'
                          }
                          className={`w-full px-3.5 py-2.5 rounded-xl border text-xs transition focus:outline-none focus:ring-2 select-text ${
                            darkMode
                              ? 'bg-slate-950/60 border-white/15 text-white placeholder:text-slate-500'
                              : 'bg-white/80 border-slate-300 text-slate-900 placeholder:text-slate-400'
                          }`}
                          style={{
                            borderColor: `${primaryColor}58`,
                            ['--tw-ring-color' as string]: `${primaryColor}50`,
                          }}
                          autoFocus
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="creation-workspace-description"
                          className={`block text-xs font-semibold mb-1.5 ${
                            darkMode ? 'text-slate-300' : 'text-slate-700'
                          }`}
                        >
                          Description{' '}
                          <span className={darkMode ? 'text-slate-500 font-normal' : 'text-slate-400 font-normal'}>
                            (optional)
                          </span>
                        </label>
                        <textarea
                          id="creation-workspace-description"
                          rows={3}
                          value={workspaceDescription}
                          onChange={(e) => setWorkspaceDescription(e.target.value)}
                          placeholder={
                            pendingWorkspaceType === 'ide'
                              ? 'Outline project modules, languages, or synced Aether-Note code notebooks...'
                              : 'Outline key topics, study goals, or source context...'
                          }
                          className={`w-full px-3.5 py-2.5 rounded-xl border text-xs transition focus:outline-none focus:ring-2 resize-none select-text ${
                            darkMode
                              ? 'bg-slate-950/60 border-white/15 text-white placeholder:text-slate-500'
                              : 'bg-white/80 border-slate-300 text-slate-900 placeholder:text-slate-400'
                          }`}
                          style={{
                            borderColor: `${primaryColor}58`,
                            ['--tw-ring-color' as string]: `${primaryColor}50`,
                          }}
                        />
                      </div>

                      <div className="flex items-center justify-end gap-2.5 pt-1">
                        <button
                          type="button"
                          onClick={() => setPendingWorkspaceType(null)}
                          className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                            darkMode
                              ? 'border-white/12 text-slate-300 hover:bg-white/8'
                              : 'border-slate-300 text-slate-700 hover:bg-slate-100/80'
                          }`}
                        >
                          Back
                        </button>
                        <button
                          type="submit"
                          disabled={!workspaceTitle.trim()}
                          style={{
                            background: `linear-gradient(135deg, ${primaryColor}, ${accentColor})`,
                            boxShadow: workspaceTitle.trim()
                              ? `0 10px 26px -6px ${primaryColor}70`
                              : undefined,
                          }}
                          className="px-5 py-2 rounded-xl text-xs font-bold text-slate-950 shadow-lg hover:scale-[1.03] active:scale-[0.97] transition disabled:opacity-45 disabled:hover:scale-100 cursor-pointer flex items-center gap-1.5"
                        >
                          <span>Create Workspace</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </form>
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>
        </div>
      )}
    </AnimatePresence>
  );

  if (typeof document === 'undefined') return modalContent;
  return createPortal(modalContent, document.body);
};
