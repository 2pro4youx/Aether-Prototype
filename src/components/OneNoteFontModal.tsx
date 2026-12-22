import React, { useState, useRef, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Type, Globe, UploadCloud, Trash2, Check, X, Sparkles, AlertCircle, Plus, RotateCcw, Sliders } from 'lucide-react';
import { ColorPalette } from '../types';
import {
  CustomOneNoteFont,
  OneNoteFontOption,
  getAllOneNoteFonts,
  createGoogleCustomFont,
  createUploadedCustomFont,
  ensureOneNoteFontLoaded,
  resolveOneNoteFontCss,
  parseGoogleFontInput,
  mountPreviewGoogleFontStyle,
  removePreviewGoogleFontStyle,
  isOneNoteFontNativeSizeCssActive,
  normalizeCustomFontNativeScale,
  ONENOTE_FONTS_UPDATED_EVENT,
} from '../utils/onenoteFonts';

export interface OneNoteTypographySettings {
  fontSizeScale: number; // 0.8 .. 2.0
  letterSpacingEm: number; // -0.06 .. 0.25
  wordSpacingEm: number; // -0.15 .. 0.6
}

interface OneNoteFontModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeFontId: string;
  onSelectFont: (fontId: string) => void;
  customFonts: CustomOneNoteFont[];
  onAddCustomFont: (font: CustomOneNoteFont) => { ok: boolean; error?: string } | void;
  onUpdateCustomFont?: (fontId: string, patch: Partial<CustomOneNoteFont>) => void;
  onDeleteCustomFont: (fontId: string) => void;
  typography?: OneNoteTypographySettings;
  onChangeTypography?: (patch: Partial<OneNoteTypographySettings>) => void;
  darkMode: boolean;
  activePalette: ColorPalette;
  scopeLabel?: string;
}

const QUICK_GOOGLE_SUGGESTIONS = [
  'Poppins',
  'DM Sans',
  'Newsreader',
  'Source Serif 4',
  'IBM Plex Mono',
  'Outfit',
  'Crimson Pro',
  'Architects Daughter',
];

export const OneNoteFontModal: React.FC<OneNoteFontModalProps> = ({
  isOpen,
  onClose,
  activeFontId,
  onSelectFont,
  customFonts,
  onAddCustomFont,
  onUpdateCustomFont,
  onDeleteCustomFont,
  typography,
  onChangeTypography,
  darkMode,
  activePalette,
  scopeLabel = 'Current Page',
}) => {
  const [tab, setTab] = useState<'all' | 'google' | 'upload'>('all');
  const [googleInput, setGoogleInput] = useState('');
  const [googleNativeScale, setGoogleNativeScale] = useState(1);
  const [uploadLabel, setUploadLabel] = useState('');
  const [uploadNativeScale, setUploadNativeScale] = useState(1);
  const [uploadPreviewLoaded, setUploadPreviewLoaded] = useState(false);
  const [uploadPreviewAsset, setUploadPreviewAsset] = useState<{ url: string; format?: string } | null>(
    null
  );
  const [googlePreviewSizeAdjustActive, setGooglePreviewSizeAdjustActive] = useState(false);
  const [, setFontsRevision] = useState(0);
  const [showNativeCalibratorInDock, setShowNativeCalibratorInDock] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastPreviewGoogleFamilyRef = useRef<string>('');

  const allFonts: OneNoteFontOption[] = getAllOneNoteFonts(customFonts);
  const activeFontOption = allFonts.find((f) => f.id === activeFontId) || allFonts[0];
  const activeFontCss = resolveOneNoteFontCss(activeFontId, customFonts);
  const activeNativeScale = activeFontOption?.nativeScale ?? 1;
  const activeNativeCssReady = isOneNoteFontNativeSizeCssActive(activeFontId, customFonts);
  const isCustomActiveFont =
    activeFontOption?.category === 'google' || activeFontOption?.category === 'upload';
  const fontSizeScale = typography?.fontSizeScale ?? 1;
  const letterSpacingEm = typography?.letterSpacingEm ?? 0;
  const wordSpacingEm = typography?.wordSpacingEm ?? 0;
  const hasTypographyTweaks =
    Math.abs(fontSizeScale - 1) > 0.005 ||
    Math.abs(letterSpacingEm) > 0.002 ||
    Math.abs(wordSpacingEm) > 0.002;

  const parsedGooglePreview = useMemo(() => {
    if (!googleInput.trim()) return { family: '' };
    return parseGoogleFontInput(googleInput);
  }, [googleInput]);

  useEffect(() => {
    if (!isOpen) return;
    const onFontsUpdated = () => setFontsRevision((v) => v + 1);
    window.addEventListener(ONENOTE_FONTS_UPDATED_EVENT, onFontsUpdated);
    return () => window.removeEventListener(ONENOTE_FONTS_UPDATED_EVENT, onFontsUpdated);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || tab !== 'google' || !parsedGooglePreview.family || parsedGooglePreview.error) {
      setGooglePreviewSizeAdjustActive(false);
      removePreviewGoogleFontStyle('aether-gfont-import-preview');
      lastPreviewGoogleFamilyRef.current = '';
      return;
    }
    const familyChanged =
      lastPreviewGoogleFamilyRef.current.toLowerCase() !== parsedGooglePreview.family.toLowerCase();
    lastPreviewGoogleFamilyRef.current = parsedGooglePreview.family;
    const runMount = () => {
      mountPreviewGoogleFontStyle(
        parsedGooglePreview.family,
        googleNativeScale,
        'AetherGooglePreviewFont',
        'aether-gfont-import-preview',
        (active) => setGooglePreviewSizeAdjustActive(active)
      );
    };
    if (!familyChanged) {
      runMount();
      return;
    }
    const timer = window.setTimeout(runMount, 200);
    return () => window.clearTimeout(timer);
  }, [isOpen, tab, parsedGooglePreview.family, parsedGooglePreview.error, googleNativeScale]);

  useEffect(() => {
    if (!isOpen || !selectedFile) {
      setUploadPreviewAsset(null);
      return;
    }
    const extMatch = selectedFile.name.toLowerCase().match(/\.(ttf|otf|woff2|woff)$/);
    const formatMap: Record<string, string> = {
      ttf: 'truetype',
      otf: 'opentype',
      woff: 'woff',
      woff2: 'woff2',
    };
    const objectUrl = URL.createObjectURL(selectedFile);
    setUploadPreviewAsset({
      url: objectUrl,
      format: extMatch ? formatMap[extMatch[1]] : undefined,
    });
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [isOpen, selectedFile]);

  useEffect(() => {
    const styleId = 'aether-upload-import-preview';
    if (!isOpen || tab !== 'upload' || !uploadPreviewAsset) {
      setUploadPreviewLoaded(false);
      const existing = document.getElementById(styleId);
      if (existing) existing.remove();
      return;
    }
    const pct = Math.round(Math.min(2.0, Math.max(0.6, uploadNativeScale)) * 100);
    const fmt = uploadPreviewAsset.format ? ` format('${uploadPreviewAsset.format}')` : '';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = `@font-face { font-family: 'AetherUploadPreviewFont'; src: url('${uploadPreviewAsset.url}')${fmt}; size-adjust: ${pct}%; font-display: swap; }`;
    setUploadPreviewLoaded(true);
  }, [isOpen, tab, uploadPreviewAsset, uploadNativeScale]);

  useEffect(() => {
    return () => {
      removePreviewGoogleFontStyle('aether-gfont-import-preview');
      const uploadEl = document.getElementById('aether-upload-import-preview');
      if (uploadEl) uploadEl.remove();
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setStatusMsg(null);
    // Preload curated & custom fonts so previews render accurately
    allFonts.forEach((f) => ensureOneNoteFontLoaded(f.id, customFonts));
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen]);

  if (!isOpen) return null;

  const handleAddGoogleFont = (overrideName?: string) => {
    const query = (overrideName ?? googleInput).trim();
    if (!query) {
      setStatusMsg({ type: 'error', text: 'Enter a Google Font name or paste a Google Fonts URL.' });
      return;
    }

    const { font, error } = createGoogleCustomFont(query, googleNativeScale);
    if (error || !font) {
      setStatusMsg({ type: 'error', text: error || 'Could not import Google Font.' });
      return;
    }

    // Avoid duplicate family labels; if re-importing an existing custom font, update its native scale cleanly
    const existing = allFonts.find(
      (f) => f.label.toLowerCase() === font.label.toLowerCase()
    );
    if (existing) {
      if (existing.category === 'google' && onUpdateCustomFont) {
        onUpdateCustomFont(existing.id, {
          nativeScale: normalizeCustomFontNativeScale(googleNativeScale),
        });
      }
      ensureOneNoteFontLoaded(existing.id, customFonts);
      onSelectFont(existing.id);
      const scalePct = Math.round(googleNativeScale * 100);
      setStatusMsg({
        type: 'success',
        text:
          existing.category === 'google' && onUpdateCustomFont
            ? `Updated "${existing.label}" (${scalePct}% native size) & applied to ${scopeLabel}.`
            : `Applied "${existing.label}" to ${scopeLabel}.`,
      });
      return;
    }

    const saveRes = onAddCustomFont(font);
    if (saveRes && !saveRes.ok) {
      setStatusMsg({ type: 'error', text: saveRes.error || 'Could not save font.' });
      return;
    }
    onSelectFont(font.id);
    const scalePct = Math.round(googleNativeScale * 100);
    setGoogleInput('');
    setGoogleNativeScale(1);
    setStatusMsg({
      type: 'success',
      text:
        scalePct !== 100
          ? `Imported & applied "${font.label}" (${scalePct}% native size)!`
          : `Imported & applied "${font.label}" from Google Fonts!`,
    });
    setTab('all');
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setStatusMsg({ type: 'error', text: 'Please select a .ttf, .otf, .woff, or .woff2 font file.' });
      return;
    }
    setIsUploading(true);
    setStatusMsg(null);
    try {
      const { font, error } = await createUploadedCustomFont(
        selectedFile,
        uploadLabel,
        uploadNativeScale
      );
      if (error || !font) {
        setStatusMsg({ type: 'error', text: error || 'Failed to load uploaded font.' });
        return;
      }
      const saveRes = onAddCustomFont(font);
      if (saveRes && !saveRes.ok) {
        setStatusMsg({ type: 'error', text: saveRes.error || 'Could not save uploaded font.' });
        return;
      }
      onSelectFont(font.id);
      const scalePct = Math.round(uploadNativeScale * 100);
      setSelectedFile(null);
      setUploadLabel('');
      setUploadNativeScale(1);
      setStatusMsg({
        type: 'success',
        text:
          scalePct !== 100
            ? `Uploaded & applied "${font.label}" (${scalePct}% native size)!`
            : `Uploaded & applied "${font.label}"!`,
      });
      setTab('all');
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not process font file.',
      });
    } finally {
      setIsUploading(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[260] flex items-center justify-center p-3 sm:p-6 bg-slate-950/70 backdrop-blur-md"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Aether-Note Font Manager"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-2xl rounded-2xl border shadow-2xl overflow-hidden flex flex-col max-h-[86dvh] ${
          darkMode
            ? 'bg-slate-900/95 border-white/15 text-slate-100'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
        style={{ borderColor: `${activePalette.primary}45` }}
      >
        {/* Header */}
        <div
          className={`flex items-center justify-between px-5 py-4 border-b shrink-0 ${
            darkMode ? 'border-white/10' : 'border-slate-200'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: `${activePalette.primary}20`,
                color: activePalette.primary,
              }}
            >
              <Type className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold truncate">
                Aether-Note Typography &amp; Custom Fonts
              </h3>
              <p className={`text-[11px] truncate ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                Applying to: <span className="font-semibold">{scopeLabel}</span> · Curated, Google Fonts &amp; local uploads
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className={`p-1.5 rounded-lg transition cursor-pointer ${
              darkMode
                ? 'text-slate-400 hover:text-white hover:bg-white/10'
                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
            }`}
            aria-label="Close Font Manager"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Strip */}
        <div
          className={`flex items-center gap-1.5 px-5 py-2.5 border-b shrink-0 ${
            darkMode ? 'border-white/10 bg-slate-950/40' : 'border-slate-200 bg-slate-50/80'
          }`}
        >
          {(
            [
              { id: 'all', label: `All Fonts (${allFonts.length})`, icon: Type },
              { id: 'google', label: 'Import Google Font', icon: Globe },
              { id: 'upload', label: 'Upload Font File', icon: UploadCloud },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setStatusMsg(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                  active
                    ? 'text-slate-950 shadow-sm'
                    : darkMode
                    ? 'text-slate-400 hover:text-white hover:bg-white/5'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                }`}
                style={
                  active
                    ? {
                        background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                      }
                    : undefined
                }
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Status Message */}
        {statusMsg && (
          <div
            className={`mx-5 mt-3 px-3 py-2 rounded-xl border text-xs flex items-center gap-2 shrink-0 ${
              statusMsg.type === 'error'
                ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
            }`}
          >
            {statusMsg.type === 'error' ? (
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Check className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{statusMsg.text}</span>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 custom-scrollbar">
          {tab === 'all' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {allFonts.map((font) => {
                const isSelected = activeFontId === font.id;
                const isCustom = font.category === 'google' || font.category === 'upload';
                return (
                  <div
                    key={font.id}
                    onClick={() => {
                      ensureOneNoteFontLoaded(font.id, customFonts);
                      onSelectFont(font.id);
                    }}
                    className={`group relative rounded-xl border p-3 cursor-pointer transition flex flex-col justify-between gap-2 ${
                      isSelected
                        ? darkMode
                          ? 'bg-white/10 border-white/30'
                          : 'bg-slate-100 border-slate-400'
                        : darkMode
                        ? 'bg-slate-950/50 border-white/10 hover:border-white/25 hover:bg-white/[0.04]'
                        : 'bg-slate-50/70 border-slate-200 hover:border-slate-300 hover:bg-white'
                    }`}
                    style={
                      isSelected ? { borderColor: activePalette.primary } : undefined
                    }
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold truncate">{font.label}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        {typeof font.nativeScale === 'number' && Math.abs(font.nativeScale - 1) > 0.005 && (
                          <span
                            className="text-[9px] font-mono px-1.5 py-0.5 rounded border"
                            style={{
                              borderColor: `${activePalette.primary}45`,
                              backgroundColor: `${activePalette.primary}14`,
                              color: activePalette.primary,
                            }}
                            title="Saved native font size ratio"
                          >
                            {Math.round(font.nativeScale * 100)}%
                          </span>
                        )}
                        <span
                          className={`text-[9px] font-mono uppercase px-1.5 py-0.5 rounded border ${
                            darkMode
                              ? 'border-white/10 bg-white/5 text-slate-400'
                              : 'border-slate-200 bg-white text-slate-500'
                          }`}
                        >
                          {font.category === 'upload'
                            ? 'Uploaded'
                            : font.category === 'google'
                            ? 'Google'
                            : font.category === 'curated-google'
                            ? 'Curated'
                            : 'System'}
                        </span>
                        {isCustom && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteCustomFont(font.id);
                            }}
                            className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-rose-500/15 transition cursor-pointer"
                            title="Remove custom font"
                            aria-label={`Remove ${font.label}`}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                        {isSelected && (
                          <Check
                            className="w-3.5 h-3.5 shrink-0"
                            style={{ color: activePalette.primary }}
                          />
                        )}
                      </div>
                    </div>

                    <p
                      className={`text-sm truncate ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}
                      style={{
                        ...(font.cssFamily ? { fontFamily: font.cssFamily } : {}),
                        ...(!isOneNoteFontNativeSizeCssActive(font.id, customFonts) &&
                        typeof font.nativeScale === 'number' &&
                        Math.abs(font.nativeScale - 1) > 0.005
                          ? { fontSize: `${Math.round(14 * font.nativeScale)}px` }
                          : {}),
                      }}
                    >
                      The quick brown fox jumps · 012345
                    </p>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'google' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <label className="block text-xs font-semibold">
                  Google Font Name or Official Google Fonts URL
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={googleInput}
                    onChange={(e) => setGoogleInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddGoogleFont();
                      }
                    }}
                    placeholder='e.g. "Roboto Slab" or https://fonts.google.com/specimen/Newsreader'
                    className={`flex-1 px-3.5 py-2.5 rounded-xl border text-xs focus:outline-none ${
                      darkMode
                        ? 'bg-slate-950/80 border-white/15 text-slate-100 placeholder-slate-500'
                        : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => handleAddGoogleFont()}
                    className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-950 flex items-center justify-center gap-1.5 cursor-pointer shrink-0 hover:opacity-90 transition"
                    style={{
                      background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                    }}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Import &amp; Apply</span>
                  </button>
                </div>
                <p className={`text-[11px] ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                  Only official Google Fonts (<code className="font-mono">fonts.google.com</code> /{' '}
                  <code className="font-mono">fonts.googleapis.com</code>) are loaded and saved locally in your browser.
                </p>
              </div>

              {/* Native Font Size Calibration Slider + Live Comparison */}
              <div
                className={`rounded-2xl border p-3.5 space-y-3 ${
                  darkMode
                    ? 'bg-slate-950/60 border-white/10'
                    : 'bg-slate-50/90 border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold">Native Font Size</span>
                      <span
                        className="text-[11px] font-mono font-bold px-1.5 py-0.5 rounded-md"
                        style={{
                          backgroundColor: `${activePalette.primary}20`,
                          color: activePalette.primary,
                        }}
                      >
                        {Math.round(googleNativeScale * 100)}%
                      </span>
                    </div>
                    <p className={`text-[11px] mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                      Normalize how large this font renders natively so it matches your other fonts everywhere.
                    </p>
                  </div>
                  {Math.abs(googleNativeScale - 1) > 0.005 && (
                    <button
                      type="button"
                      onClick={() => setGoogleNativeScale(1)}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold border transition cursor-pointer shrink-0 ${
                        darkMode
                          ? 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <RotateCcw className="w-2.5 h-2.5" />
                      <span>Reset 100%</span>
                    </button>
                  )}
                </div>

                <div className="space-y-1.5">
                  <input
                    type="range"
                    min={0.6}
                    max={2.0}
                    step={0.01}
                    value={googleNativeScale}
                    onChange={(e) => setGoogleNativeScale(parseFloat(e.target.value))}
                    className="w-full h-1.5 rounded-lg cursor-pointer"
                    style={{ accentColor: activePalette.primary }}
                    aria-label="Google font native size ratio"
                  />
                  <div className="flex items-center justify-between gap-1 flex-wrap">
                    {[0.75, 0.9, 1.0, 1.2, 1.4, 1.65, 1.9].map((preset) => {
                      const activePreset = Math.abs(googleNativeScale - preset) < 0.01;
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setGoogleNativeScale(preset)}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-mono transition cursor-pointer ${
                            activePreset
                              ? 'text-slate-950 font-bold'
                              : darkMode
                              ? 'text-slate-400 hover:text-white hover:bg-white/10'
                              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/70'
                          }`}
                          style={
                            activePreset ? { backgroundColor: activePalette.primary } : undefined
                          }
                        >
                          {Math.round(preset * 100)}%
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Visual baseline comparison against Default UI Sans + inline code */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div
                    className={`rounded-xl border px-3 py-2 ${
                      darkMode
                        ? 'bg-slate-900/70 border-white/10'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <p className="text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1">
                      Reference · UI Sans (100%)
                    </p>
                    <p
                      className={`truncate ${darkMode ? 'text-slate-200' : 'text-slate-800'}`}
                      style={{ fontSize: '14px', lineHeight: 1.5 }}
                    >
                      Quick fox ·{' '}
                      <code
                        className={`px-1 py-0.5 rounded font-mono text-[0.86em] ${
                          darkMode ? 'bg-white/10 text-amber-300' : 'bg-slate-200 text-amber-700'
                        }`}
                      >
                        (nodes)
                      </code>{' '}
                      · 0123
                    </p>
                  </div>
                  <div
                    className={`rounded-xl border px-3 py-2 ${
                      darkMode
                        ? 'bg-slate-900/70 border-white/10'
                        : 'bg-white border-slate-200'
                    }`}
                    style={{ borderColor: `${activePalette.primary}40` }}
                  >
                    <p className="text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1 truncate">
                      {parsedGooglePreview.family || 'Imported Font'} ({Math.round(googleNativeScale * 100)}%)
                    </p>
                    <p
                      className={`truncate ${darkMode ? 'text-slate-100' : 'text-slate-900'}`}
                      style={{
                        ...(parsedGooglePreview.family
                          ? {
                              fontFamily: `'AetherGooglePreviewFont', '${parsedGooglePreview.family}', system-ui, sans-serif`,
                            }
                          : activeFontCss
                          ? { fontFamily: activeFontCss }
                          : {}),
                        fontSize:
                          parsedGooglePreview.family && !googlePreviewSizeAdjustActive
                            ? `${Math.round(14 * googleNativeScale)}px`
                            : '14px',
                        lineHeight: 1.5,
                      }}
                    >
                      Quick fox ·{' '}
                      <code
                        className={`px-1 py-0.5 rounded font-mono text-[0.86em] ${
                          darkMode ? 'bg-white/10 text-amber-300' : 'bg-slate-200 text-amber-700'
                        }`}
                      >
                        (nodes)
                      </code>{' '}
                      · 0123
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-mono uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Sparkles className="w-3 h-3" style={{ color: activePalette.primary }} />
                  <span>Quick 1-Click Google Fonts</span>
                </p>
                <div className="flex flex-wrap gap-2">
                  {QUICK_GOOGLE_SUGGESTIONS.map((name) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => handleAddGoogleFont(name)}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-medium transition cursor-pointer ${
                        darkMode
                          ? 'bg-white/5 border-white/10 text-slate-200 hover:bg-white/10'
                          : 'bg-slate-100 border-slate-200 text-slate-800 hover:bg-slate-200'
                      }`}
                    >
                      + {name}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'upload' && (
            <form onSubmit={handleUploadSubmit} className="space-y-4">
              <input
                ref={fileInputRef}
                type="file"
                accept=".ttf,.otf,.woff,.woff2"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0] || null;
                  setSelectedFile(file);
                  if (file && !uploadLabel.trim()) {
                    setUploadLabel(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
                  }
                  setStatusMsg(null);
                }}
              />

              <div
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition space-y-2 ${
                  darkMode
                    ? 'border-white/20 bg-slate-950/50 hover:border-white/40'
                    : 'border-slate-300 bg-slate-50 hover:border-slate-400'
                }`}
              >
                <UploadCloud
                  className="w-8 h-8 mx-auto"
                  style={{ color: activePalette.primary }}
                />
                <p className="text-xs font-bold">
                  {selectedFile
                    ? `Selected: ${selectedFile.name} (${(selectedFile.size / 1024).toFixed(1)} KB)`
                    : 'Click to choose a font file (.ttf, .otf, .woff, .woff2)'}
                </p>
                <p className={`text-[11px] ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                  Stored locally in your browser (max 4 MB per font file)
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold">Font Display Name</label>
                <input
                  type="text"
                  value={uploadLabel}
                  onChange={(e) => setUploadLabel(e.target.value)}
                  placeholder="e.g. My Custom Mono"
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-xs focus:outline-none ${
                    darkMode
                      ? 'bg-slate-950/80 border-white/15 text-slate-100 placeholder-slate-500'
                      : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                  }`}
                />
              </div>

              {/* Native Font Size Calibration Slider + Live Comparison for Uploaded Fonts */}
              <div
                className={`rounded-2xl border p-3.5 space-y-3 ${
                  darkMode
                    ? 'bg-slate-950/60 border-white/10'
                    : 'bg-slate-50/90 border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold">Native Font Size</span>
                      <span
                        className="text-[11px] font-mono font-bold px-1.5 py-0.5 rounded-md"
                        style={{
                          backgroundColor: `${activePalette.primary}20`,
                          color: activePalette.primary,
                        }}
                      >
                        {Math.round(uploadNativeScale * 100)}%
                      </span>
                    </div>
                    <p className={`text-[11px] mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                      Normalize this uploaded font&apos;s natural size so it matches your other fonts everywhere.
                    </p>
                  </div>
                  {Math.abs(uploadNativeScale - 1) > 0.005 && (
                    <button
                      type="button"
                      onClick={() => setUploadNativeScale(1)}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold border transition cursor-pointer shrink-0 ${
                        darkMode
                          ? 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <RotateCcw className="w-2.5 h-2.5" />
                      <span>Reset 100%</span>
                    </button>
                  )}
                </div>

                <div className="space-y-1.5">
                  <input
                    type="range"
                    min={0.6}
                    max={2.0}
                    step={0.01}
                    value={uploadNativeScale}
                    onChange={(e) => setUploadNativeScale(parseFloat(e.target.value))}
                    className="w-full h-1.5 rounded-lg cursor-pointer"
                    style={{ accentColor: activePalette.primary }}
                    aria-label="Uploaded font native size ratio"
                  />
                  <div className="flex items-center justify-between gap-1 flex-wrap">
                    {[0.75, 0.9, 1.0, 1.2, 1.4, 1.65, 1.9].map((preset) => {
                      const activePreset = Math.abs(uploadNativeScale - preset) < 0.01;
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setUploadNativeScale(preset)}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-mono transition cursor-pointer ${
                            activePreset
                              ? 'text-slate-950 font-bold'
                              : darkMode
                              ? 'text-slate-400 hover:text-white hover:bg-white/10'
                              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/70'
                          }`}
                          style={
                            activePreset ? { backgroundColor: activePalette.primary } : undefined
                          }
                        >
                          {Math.round(preset * 100)}%
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Live side-by-side comparison */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div
                    className={`rounded-xl border px-3 py-2 ${
                      darkMode
                        ? 'bg-slate-900/70 border-white/10'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <p className="text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1">
                      Reference · UI Sans (100%)
                    </p>
                    <p
                      className={`truncate ${darkMode ? 'text-slate-200' : 'text-slate-800'}`}
                      style={{ fontSize: '14px', lineHeight: 1.5 }}
                    >
                      Quick fox ·{' '}
                      <code
                        className={`px-1 py-0.5 rounded font-mono text-[0.86em] ${
                          darkMode ? 'bg-white/10 text-amber-300' : 'bg-slate-200 text-amber-700'
                        }`}
                      >
                        (nodes)
                      </code>{' '}
                      · 0123
                    </p>
                  </div>
                  <div
                    className={`rounded-xl border px-3 py-2 ${
                      darkMode
                        ? 'bg-slate-900/70 border-white/10'
                        : 'bg-white border-slate-200'
                    }`}
                    style={{ borderColor: `${activePalette.primary}40` }}
                  >
                    <p className="text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1 truncate">
                      {uploadLabel.trim() || selectedFile?.name.replace(/\.[^.]+$/, '') || 'Uploaded Font'} ({Math.round(uploadNativeScale * 100)}%)
                    </p>
                    <p
                      className={`truncate ${darkMode ? 'text-slate-100' : 'text-slate-900'}`}
                      style={{
                        ...(uploadPreviewLoaded
                          ? { fontFamily: "'AetherUploadPreviewFont', system-ui, sans-serif" }
                          : activeFontCss
                          ? { fontFamily: activeFontCss }
                          : {}),
                        fontSize:
                          uploadPreviewLoaded || activeNativeCssReady
                            ? '14px'
                            : `${Math.round(14 * uploadNativeScale)}px`,
                        lineHeight: 1.5,
                      }}
                    >
                      Quick fox ·{' '}
                      <code
                        className={`px-1 py-0.5 rounded font-mono text-[0.86em] ${
                          darkMode ? 'bg-white/10 text-amber-300' : 'bg-slate-200 text-amber-700'
                        }`}
                      >
                        (nodes)
                      </code>{' '}
                      · 0123
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={!selectedFile || isUploading}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-950 flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed hover:opacity-90 transition"
                  style={{
                    background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                  }}
                >
                  <UploadCloud className="w-3.5 h-3.5" />
                  <span>{isUploading ? 'Loading Font...' : 'Upload & Apply Font'}</span>
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Live Typography Fine-Tuning Dock (Font Size, Character Spacing & Word Spacing) */}
        {onChangeTypography && (
          <div
            className={`px-5 py-3.5 border-t shrink-0 space-y-3 ${
              darkMode
                ? 'border-white/10 bg-slate-950/70'
                : 'border-slate-200 bg-slate-50/90'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Sliders className="w-3.5 h-3.5 shrink-0" style={{ color: activePalette.primary }} />
                <span className="text-[11px] font-bold uppercase tracking-wider truncate">
                  Font Size &amp; Spacing · {activeFontOption?.label || 'Default'}
                  {Math.abs(activeNativeScale - 1) > 0.005 ? ` (${Math.round(activeNativeScale * 100)}% native)` : ''}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {isCustomActiveFont && onUpdateCustomFont && (
                  <button
                    type="button"
                    onClick={() => setShowNativeCalibratorInDock((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-semibold border transition cursor-pointer ${
                      showNativeCalibratorInDock
                        ? 'text-slate-950 font-bold'
                        : darkMode
                        ? 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                    style={
                      showNativeCalibratorInDock
                        ? { backgroundColor: activePalette.primary, borderColor: activePalette.primary }
                        : undefined
                    }
                    title="Adjust this custom font's saved native baseline size"
                  >
                    <span>Native {Math.round(activeNativeScale * 100)}%</span>
                  </button>
                )}
                {hasTypographyTweaks && (
                  <button
                    type="button"
                    onClick={() =>
                      onChangeTypography({
                        fontSizeScale: 1,
                        letterSpacingEm: 0,
                        wordSpacingEm: 0,
                      })
                    }
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-semibold border transition cursor-pointer ${
                      darkMode
                        ? 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <RotateCcw className="w-2.5 h-2.5" />
                    <span>Reset</span>
                  </button>
                )}
              </div>
            </div>

            {showNativeCalibratorInDock && isCustomActiveFont && onUpdateCustomFont && (
              <div
                className={`px-3 py-2 rounded-xl border flex flex-wrap sm:flex-nowrap items-center gap-3 ${
                  darkMode
                    ? 'bg-slate-900/75 border-white/10'
                    : 'bg-white border-slate-200'
                }`}
              >
                <span className="text-[10.5px] font-semibold shrink-0">
                  Saved Native Size ({activeFontOption.label})
                </span>
                <input
                  type="range"
                  min={0.6}
                  max={2.0}
                  step={0.01}
                  value={activeNativeScale}
                  onChange={(e) =>
                    onUpdateCustomFont(activeFontOption.id, {
                      nativeScale: normalizeCustomFontNativeScale(parseFloat(e.target.value)),
                    })
                  }
                  className="flex-1 min-w-[120px] h-1.5 rounded-lg cursor-pointer"
                  style={{ accentColor: activePalette.primary }}
                  aria-label="Adjust active custom font native size"
                />
                <span className="text-[10.5px] font-mono font-bold shrink-0" style={{ color: activePalette.primary }}>
                  {Math.round(activeNativeScale * 100)}%
                </span>
                {Math.abs(activeNativeScale - 1) > 0.005 && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateCustomFont(activeFontOption.id, { nativeScale: undefined })
                    }
                    className={`px-1.5 py-0.5 rounded text-[9.5px] font-semibold border cursor-pointer shrink-0 ${
                      darkMode
                        ? 'border-white/15 text-slate-300 hover:bg-white/10'
                        : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    100%
                  </button>
                )}
              </div>
            )}

            {/* Live Preview Bar */}
            <div
              className={`px-3.5 py-2.5 rounded-xl border truncate ${
                darkMode
                  ? 'bg-slate-900/80 border-white/10 text-slate-100'
                  : 'bg-white border-slate-200 text-slate-900'
              }`}
              style={{
                ...(activeFontCss ? { fontFamily: activeFontCss } : {}),
                fontSize: `${Math.round(
                  14 * fontSizeScale * (activeNativeCssReady ? 1 : activeNativeScale)
                )}px`,
                letterSpacing: `${letterSpacingEm}em`,
                wordSpacing: `${wordSpacingEm}em`,
              }}
            >
              The quick brown fox jumps ·{' '}
              <code
                className={`px-1 py-0.5 rounded font-mono text-[0.86em] ${
                  darkMode ? 'bg-white/10 text-amber-300' : 'bg-slate-200 text-amber-700'
                }`}
              >
                (nodes)
              </code>{' '}
              · 012345
            </div>

            {/* Three Synchronized Sliders */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Font Size (up to 200%) */}
              <label className="block space-y-1">
                <div className="flex items-center justify-between text-[10.5px] font-semibold">
                  <span className={darkMode ? 'text-slate-300' : 'text-slate-700'}>Font Size</span>
                  <span className="font-mono" style={{ color: activePalette.primary }}>
                    {Math.round(fontSizeScale * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.8}
                  max={2.0}
                  step={0.02}
                  value={Math.min(2.0, Math.max(0.8, fontSizeScale))}
                  onChange={(e) =>
                    onChangeTypography({ fontSizeScale: parseFloat(e.target.value) })
                  }
                  className="w-full h-1.5 rounded-lg cursor-pointer accent-amber-400"
                  style={{ accentColor: activePalette.primary }}
                />
                <div className="flex items-center justify-between gap-1 pt-0.5">
                  {[0.85, 1.0, 1.25, 1.5, 1.75, 2.0].map((preset) => {
                    const isActivePreset = Math.abs(fontSizeScale - preset) < 0.015;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          onChangeTypography({ fontSizeScale: preset });
                        }}
                        className={`px-1 py-0.5 rounded text-[9.5px] font-mono transition cursor-pointer ${
                          isActivePreset
                            ? 'text-slate-950 font-bold'
                            : darkMode
                            ? 'text-slate-400 hover:text-white hover:bg-white/10'
                            : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                        }`}
                        style={
                          isActivePreset
                            ? { backgroundColor: activePalette.primary }
                            : undefined
                        }
                      >
                        {Math.round(preset * 100)}%
                      </button>
                    );
                  })}
                </div>
              </label>

              {/* Character Spacing */}
              <label className="block space-y-1">
                <div className="flex items-center justify-between text-[10.5px] font-semibold">
                  <span className={darkMode ? 'text-slate-300' : 'text-slate-700'}>Char Spacing</span>
                  <span className="font-mono" style={{ color: activePalette.primary }}>
                    {letterSpacingEm >= 0 ? `+${letterSpacingEm.toFixed(2)}` : letterSpacingEm.toFixed(2)}em
                  </span>
                </div>
                <input
                  type="range"
                  min={-0.06}
                  max={0.25}
                  step={0.01}
                  value={letterSpacingEm}
                  onChange={(e) =>
                    onChangeTypography({ letterSpacingEm: parseFloat(e.target.value) })
                  }
                  className="w-full h-1.5 rounded-lg cursor-pointer accent-amber-400"
                  style={{ accentColor: activePalette.primary }}
                />
              </label>

              {/* Word Spacing */}
              <label className="block space-y-1">
                <div className="flex items-center justify-between text-[10.5px] font-semibold">
                  <span className={darkMode ? 'text-slate-300' : 'text-slate-700'}>Word Spacing</span>
                  <span className="font-mono" style={{ color: activePalette.primary }}>
                    {wordSpacingEm >= 0 ? `+${wordSpacingEm.toFixed(2)}` : wordSpacingEm.toFixed(2)}em
                  </span>
                </div>
                <input
                  type="range"
                  min={-0.15}
                  max={0.6}
                  step={0.02}
                  value={wordSpacingEm}
                  onChange={(e) =>
                    onChangeTypography({ wordSpacingEm: parseFloat(e.target.value) })
                  }
                  className="w-full h-1.5 rounded-lg cursor-pointer accent-amber-400"
                  style={{ accentColor: activePalette.primary }}
                />
              </label>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
