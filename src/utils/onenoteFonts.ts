/**
 * Aether-Note Custom & Google Fonts Manager
 * Supports curated Google Fonts, user-imported Google Fonts (by name or CSS2 URL),
 * and uploaded font files (.ttf, .otf, .woff, .woff2 up to 4 MB) persisted in localStorage.
 */

export interface OneNoteFontOption {
  id: string;
  label: string;
  cssFamily: string;
  category: 'built-in' | 'curated-google' | 'google' | 'upload';
  googleFamily?: string;
  googleSpec?: string;
  hasNativeBold?: boolean;
  hasNativeItalic?: boolean;
  dataUrl?: string;
  format?: string;
  nativeScale?: number;
}

export interface CustomOneNoteFont {
  id: string;
  label: string;
  cssFamily: string;
  source: 'google' | 'upload';
  googleFamily?: string;
  dataUrl?: string;
  format?: string;
  nativeScale?: number;
  createdAt: number;
}

export interface FontStyleCapabilities {
  hasNativeBold: boolean;
  hasNativeItalic: boolean;
}

export const ONENOTE_FONTS_UPDATED_EVENT = 'aether-onenote-fonts-updated';
export const ONENOTE_RECALIBRATE_EVENT = 'aether-onenote-recalibrate';

const CUSTOM_FONTS_STORAGE_KEY = 'aether_onenote_custom_fonts_v1';
const MAX_UPLOAD_FONT_BYTES = 4 * 1024 * 1024; // 4 MB safety cap
const loadedGoogleFamilies = new Set<string>();
const loadedUploadedFontSigs = new Map<string, string>();
const loadedCustomGoogleFontSigs = new Map<string, string>();
const registeredNativeSizeFonts = new Set<string>();
const detectedFontCapabilities = new Map<string, FontStyleCapabilities>();
const cachedGoogleFontCss = new Map<string, { cssText: string; caps: FontStyleCapabilities }>();
const inFlightGoogleFontCss = new Map<
  string,
  Promise<{ cssText: string; caps: FontStyleCapabilities } | null>
>();
const latestPreviewRequestTokens = new Map<string, string>();

export function getCustomFontScaledFamilyName(fontId: string): string {
  return `AetherCF_${fontId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
}

export function isOneNoteFontNativeSizeCssActive(
  fontId: string | undefined,
  customFonts: CustomOneNoteFont[] = []
): boolean {
  if (!fontId || fontId === 'default') return false;
  if (registeredNativeSizeFonts.has(fontId)) return true;
  return customFonts.some((f) => f.id === fontId && registeredNativeSizeFonts.has(f.id));
}

function notifyFontReady(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(ONENOTE_FONTS_UPDATED_EVENT));
  window.dispatchEvent(new Event(ONENOTE_RECALIBRATE_EVENT));
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    document.fonts.ready.then(() => {
      window.dispatchEvent(new Event(ONENOTE_RECALIBRATE_EVENT));
    }).catch(() => {});
  }
}

export const BUILTIN_ONENOTE_FONTS: OneNoteFontOption[] = [
  {
    id: 'default',
    label: 'Default (UI Sans)',
    cssFamily: '',
    category: 'built-in',
    hasNativeBold: true,
    hasNativeItalic: true,
  },
  {
    id: 'sans',
    label: 'Clean Sans',
    cssFamily: "'Inter', 'Ubuntu', 'Cantarell', 'Noto Sans', 'Adwaita Sans', 'Liberation Sans', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    category: 'built-in',
    googleFamily: 'Inter',
    googleSpec: 'Inter:ital,wght@0,400;0,500;0,600;0,700;1,400;1,700',
    hasNativeBold: true,
    hasNativeItalic: true,
  },
  {
    id: 'serif',
    label: 'Editorial Serif',
    cssFamily: "Georgia, Cambria, 'Noto Serif', 'Liberation Serif', 'DejaVu Serif', 'Times New Roman', Times, serif",
    category: 'built-in',
    hasNativeBold: true,
    hasNativeItalic: true,
  },
  {
    id: 'mono',
    label: 'Code Mono',
    cssFamily: "'JetBrains Mono', 'Ubuntu Mono', 'Noto Sans Mono', 'DejaVu Sans Mono', 'Liberation Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
    category: 'built-in',
    googleFamily: 'JetBrains Mono',
    googleSpec: 'JetBrains+Mono:ital,wght@0,400..700;1,400..700',
    hasNativeBold: true,
    hasNativeItalic: true,
  },
  {
    id: 'cursive',
    label: 'Handwritten',
    cssFamily: "'Caveat', 'Segoe Print', 'Bradley Hand', 'URW Chancery L', 'Z01', cursive",
    category: 'curated-google',
    googleFamily: 'Caveat',
    googleSpec: 'Caveat:wght@400..700',
    hasNativeBold: true,
    hasNativeItalic: false,
  },
];

export const CURATED_GOOGLE_FONTS: OneNoteFontOption[] = [
  {
    id: 'g-inter',
    label: 'Inter',
    cssFamily: "'Inter', 'Ubuntu', 'Cantarell', 'Noto Sans', 'Liberation Sans', system-ui, sans-serif",
    category: 'curated-google',
    googleFamily: 'Inter',
    googleSpec: 'Inter:ital,wght@0,400;0,500;0,600;0,700;1,400;1,700',
    hasNativeBold: true,
    hasNativeItalic: true,
  },
  {
    id: 'g-plus-jakarta',
    label: 'Plus Jakarta Sans',
    cssFamily: "'Plus Jakarta Sans', 'Ubuntu', 'Cantarell', 'Noto Sans', 'Liberation Sans', system-ui, sans-serif",
    category: 'curated-google',
    googleFamily: 'Plus Jakarta Sans',
    googleSpec: 'Plus+Jakarta+Sans:ital,wght@0,400..700;1,400..700',
    hasNativeBold: true,
    hasNativeItalic: true,
  },
  {
    id: 'g-space-grotesk',
    label: 'Space Grotesk',
    cssFamily: "'Space Grotesk', 'Ubuntu', 'Cantarell', 'Noto Sans', system-ui, sans-serif",
    category: 'curated-google',
    googleFamily: 'Space Grotesk',
    googleSpec: 'Space+Grotesk:wght@400..700',
    hasNativeBold: true,
    hasNativeItalic: false,
  },
  {
    id: 'g-merriweather',
    label: 'Merriweather',
    cssFamily: "'Merriweather', 'Noto Serif', 'Liberation Serif', Georgia, serif",
    category: 'curated-google',
    googleFamily: 'Merriweather',
    googleSpec: 'Merriweather:ital,wght@0,400;0,700;0,900;1,400;1,700',
    hasNativeBold: true,
    hasNativeItalic: true,
  },
  {
    id: 'g-lora',
    label: 'Lora',
    cssFamily: "'Lora', 'Noto Serif', 'Liberation Serif', Georgia, serif",
    category: 'curated-google',
    googleFamily: 'Lora',
    googleSpec: 'Lora:ital,wght@0,400..700;1,400..700',
    hasNativeBold: true,
    hasNativeItalic: true,
  },
  {
    id: 'g-playfair',
    label: 'Playfair Display',
    cssFamily: "'Playfair Display', 'Noto Serif', 'Liberation Serif', Georgia, serif",
    category: 'curated-google',
    googleFamily: 'Playfair Display',
    googleSpec: 'Playfair+Display:ital,wght@0,400..700;1,400..700',
    hasNativeBold: true,
    hasNativeItalic: true,
  },
  {
    id: 'g-jetbrains-mono',
    label: 'JetBrains Mono',
    cssFamily: "'JetBrains Mono', 'Ubuntu Mono', 'Noto Sans Mono', 'DejaVu Sans Mono', 'Liberation Mono', ui-monospace, monospace",
    category: 'curated-google',
    googleFamily: 'JetBrains Mono',
    googleSpec: 'JetBrains+Mono:ital,wght@0,400..700;1,400..700',
    hasNativeBold: true,
    hasNativeItalic: true,
  },
  {
    id: 'g-fira-code',
    label: 'Fira Code',
    cssFamily: "'Fira Code', 'Ubuntu Mono', 'DejaVu Sans Mono', 'Liberation Mono', ui-monospace, monospace",
    category: 'curated-google',
    googleFamily: 'Fira Code',
    googleSpec: 'Fira+Code:wght@400..700',
    hasNativeBold: true,
    hasNativeItalic: false,
  },
  {
    id: 'g-patrick-hand',
    label: 'Patrick Hand',
    cssFamily: "'Patrick Hand', 'URW Chancery L', cursive",
    category: 'curated-google',
    googleFamily: 'Patrick Hand',
    googleSpec: 'Patrick+Hand',
    hasNativeBold: false,
    hasNativeItalic: false,
  },
  {
    id: 'g-lexend',
    label: 'Lexend (Reading)',
    cssFamily: "'Lexend', 'Ubuntu', 'Cantarell', 'Noto Sans', system-ui, sans-serif",
    category: 'curated-google',
    googleFamily: 'Lexend',
    googleSpec: 'Lexend:wght@400..700',
    hasNativeBold: true,
    hasNativeItalic: false,
  },
];

export function sanitizeFontFamilyName(raw: string): string {
  return raw
    .replace(/['"`\\;{}<>()]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 64);
}

/**
 * Extracts a clean Google Font family name from either a plain font name
 * (e.g. "Roboto Slab") or a Google Fonts URL (e.g. https://fonts.googleapis.com/css2?family=Roboto+Slab:wght@400;700&display=swap
 * or https://fonts.google.com/specimen/Roboto+Slab).
 */
export function parseGoogleFontInput(rawInput: string): { family: string; error?: string } {
  const trimmed = rawInput.trim();
  if (!trimmed) return { family: '', error: 'Enter a Google Font name or Google Fonts URL.' };

  // Handle Google Fonts CSS2 or Specimen URLs (strictly allowlisted to fonts.google.com / fonts.googleapis.com)
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const host = parsed.hostname.toLowerCase();
      if (host !== 'fonts.googleapis.com' && host !== 'fonts.google.com') {
        return {
          family: '',
          error: 'Only official Google Fonts URLs (fonts.google.com or fonts.googleapis.com) are allowed.',
        };
      }
      const familyParam = parsed.searchParams.get('family');
      if (familyParam) {
        const baseName = familyParam.split(':')[0].replace(/\+/g, ' ');
        const cleaned = sanitizeFontFamilyName(baseName);
        if (cleaned) return { family: cleaned };
      }
      const specimenMatch = parsed.pathname.match(/\/specimen\/([^/?#]+)/i);
      if (specimenMatch && specimenMatch[1]) {
        const cleaned = sanitizeFontFamilyName(decodeURIComponent(specimenMatch[1]).replace(/\+/g, ' '));
        if (cleaned) return { family: cleaned };
      }
      return { family: '', error: 'Could not find a font family name inside that Google Fonts URL.' };
    } catch {
      return { family: '', error: 'Invalid URL format. Paste a Google Fonts link or type a font name.' };
    }
  }

  const cleaned = sanitizeFontFamilyName(trimmed);
  if (!cleaned || cleaned.length < 2) {
    return { family: '', error: 'Please enter a valid Google Font name (e.g. "Poppins", "Newsreader").' };
  }
  return { family: cleaned };
}

function buildGoogleCssCandidates(
  family: string,
  explicitSpec?: string,
  knownCapabilities?: FontStyleCapabilities
): Array<{ href: string; caps: FontStyleCapabilities }> {
  const cleaned = sanitizeFontFamilyName(family);
  const encoded = encodeURIComponent(cleaned).replace(/%20/g, '+');
  return explicitSpec
    ? [
        {
          href: `https://fonts.googleapis.com/css2?family=${explicitSpec}&display=swap`,
          caps: knownCapabilities || { hasNativeBold: true, hasNativeItalic: true },
        },
        {
          href: `https://fonts.googleapis.com/css2?family=${encoded}&display=swap`,
          caps: { hasNativeBold: false, hasNativeItalic: false },
        },
      ]
    : [
        {
          href: `https://fonts.googleapis.com/css2?family=${encoded}:ital,wght@0,400;0,700;1,400;1,700&display=swap`,
          caps: { hasNativeBold: true, hasNativeItalic: true },
        },
        {
          href: `https://fonts.googleapis.com/css2?family=${encoded}:wght@400;700&display=swap`,
          caps: { hasNativeBold: true, hasNativeItalic: false },
        },
        {
          href: `https://fonts.googleapis.com/css2?family=${encoded}:ital,wght@0,400;1,400&display=swap`,
          caps: { hasNativeBold: false, hasNativeItalic: true },
        },
        {
          href: `https://fonts.googleapis.com/css2?family=${encoded}&display=swap`,
          caps: { hasNativeBold: false, hasNativeItalic: false },
        },
      ];
}

export async function fetchGoogleFontCssText(
  family: string,
  explicitSpec?: string,
  knownCapabilities?: FontStyleCapabilities
): Promise<{ cssText: string; caps: FontStyleCapabilities } | null> {
  const cleaned = sanitizeFontFamilyName(family);
  if (!cleaned) return null;
  const key = `${cleaned.toLowerCase()}::${explicitSpec || ''}`;
  const cached = cachedGoogleFontCss.get(key);
  if (cached) return cached;

  const existingPromise = inFlightGoogleFontCss.get(key);
  if (existingPromise) return existingPromise;

  const promise = (async () => {
    const candidates = buildGoogleCssCandidates(cleaned, explicitSpec, knownCapabilities);
    for (const entry of candidates) {
      try {
        const res = await fetch(entry.href, { mode: 'cors' });
        if (!res.ok) continue;
        const cssText = await res.text();
        if (cssText && cssText.includes('@font-face')) {
          const result = { cssText, caps: entry.caps };
          cachedGoogleFontCss.set(key, result);
          detectedFontCapabilities.set(cleaned.toLowerCase(), entry.caps);
          return result;
        }
      } catch {
        // Try next candidate
      }
    }
    return null;
  })().finally(() => {
    inFlightGoogleFontCss.delete(key);
  });

  inFlightGoogleFontCss.set(key, promise);
  return promise;
}

export function buildSizeAdjustedGoogleFontCss(
  cssText: string,
  targetFamilyName: string,
  nativeScale = 1
): string {
  const pct = Math.round(Math.min(2.0, Math.max(0.6, nativeScale)) * 100);
  const safeFamily = targetFamilyName.replace(/'/g, '');
  return cssText.replace(/@font-face\s*\{([^}]*)\}/gi, (_full, body: string) => {
    const cleanedBody = body
      .replace(/font-family\s*:\s*[^;]+;?/gi, '')
      .replace(/size-adjust\s*:\s*[^;]+;?/gi, '')
      .trim();
    const needsSemi = cleanedBody.length > 0 && !cleanedBody.endsWith(';');
    return `@font-face {\n  font-family: '${safeFamily}';\n  ${cleanedBody}${needsSemi ? ';' : ''}\n  size-adjust: ${pct}%;\n}`;
  });
}

export function removePreviewGoogleFontStyle(styleId = 'aether-gfont-import-preview'): void {
  if (typeof document === 'undefined') return;
  latestPreviewRequestTokens.delete(styleId);
  const el = document.getElementById(styleId);
  if (el) el.remove();
}

export function mountPreviewGoogleFontStyle(
  family: string,
  nativeScale = 1,
  previewFamilyName = 'AetherGooglePreviewFont',
  styleId = 'aether-gfont-import-preview',
  onReady?: (nativeSizeCssActive: boolean) => void
): void {
  if (typeof document === 'undefined') return;
  const cleaned = sanitizeFontFamilyName(family);
  if (!cleaned) {
    removePreviewGoogleFontStyle(styleId);
    onReady?.(false);
    return;
  }

  const pct = Math.round(Math.min(2.0, Math.max(0.6, nativeScale)) * 100);
  const token = `${cleaned.toLowerCase()}::${pct}::${previewFamilyName}`;
  latestPreviewRequestTokens.set(styleId, token);

  const applyCss = (cssText: string) => {
    if (latestPreviewRequestTokens.get(styleId) !== token) return;
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = buildSizeAdjustedGoogleFontCss(cssText, previewFamilyName, nativeScale);
    onReady?.(true);
  };

  const cacheKey = `${cleaned.toLowerCase()}::`;
  const cached = cachedGoogleFontCss.get(cacheKey);
  if (cached) {
    applyCss(cached.cssText);
    return;
  }

  void fetchGoogleFontCssText(cleaned).then((res) => {
    if (latestPreviewRequestTokens.get(styleId) !== token) return;
    if (res) {
      applyCss(res.cssText);
      notifyFontReady();
    } else {
      loadGoogleFontStylesheet(cleaned);
      onReady?.(false);
    }
  });
}

export function registerCustomGoogleFontFace(font: CustomOneNoteFont): void {
  if (typeof document === 'undefined' || !font.googleFamily) return;
  const cleaned = sanitizeFontFamilyName(font.googleFamily);
  if (!cleaned) return;
  const sig = String(font.nativeScale ?? 1);
  if (loadedCustomGoogleFontSigs.get(font.id) === sig && registeredNativeSizeFonts.has(font.id)) {
    return;
  }
  loadedCustomGoogleFontSigs.set(font.id, sig);

  const styleId = `aether-native-font-${font.id}`;
  const targetFamily = getCustomFontScaledFamilyName(font.id);
  const applyCss = (cssText: string) => {
    if (loadedCustomGoogleFontSigs.get(font.id) !== sig) return;
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = buildSizeAdjustedGoogleFontCss(cssText, targetFamily, font.nativeScale ?? 1);
    registeredNativeSizeFonts.add(font.id);
    notifyFontReady();
  };

  const cached = cachedGoogleFontCss.get(`${cleaned.toLowerCase()}::`);
  if (cached) {
    applyCss(cached.cssText);
    return;
  }

  void fetchGoogleFontCssText(cleaned).then((res) => {
    if (loadedCustomGoogleFontSigs.get(font.id) !== sig) return;
    if (res) {
      applyCss(res.cssText);
    } else {
      loadGoogleFontStylesheet(cleaned);
    }
  });
}

export function loadGoogleFontStylesheet(
  family: string,
  explicitSpec?: string,
  knownCapabilities?: FontStyleCapabilities
): void {
  if (typeof document === 'undefined') return;
  const cleaned = sanitizeFontFamilyName(family);
  const key = cleaned.toLowerCase();
  if (!cleaned || loadedGoogleFamilies.has(key)) return;

  loadedGoogleFamilies.add(key);

  const existing = document.querySelector(`link[data-aether-gfont="${key}"]`);
  if (existing) return;

  // Build resilient Google Fonts CSS2 fallback chain so fonts lacking italic or specific weights never 400
  const candidates = buildGoogleCssCandidates(cleaned, explicitSpec, knownCapabilities);

  const tryLoadIndex = (idx: number) => {
    const entry = candidates[idx];
    if (!entry) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = entry.href;
    link.setAttribute('data-aether-gfont', key);
    link.onload = () => {
      detectedFontCapabilities.set(key, entry.caps);
      notifyFontReady();
    };
    link.onerror = () => {
      link.remove();
      if (idx + 1 < candidates.length) {
        tryLoadIndex(idx + 1);
      } else {
        detectedFontCapabilities.set(key, { hasNativeBold: false, hasNativeItalic: false });
        notifyFontReady();
      }
    };
    document.head.appendChild(link);
  };

  tryLoadIndex(0);
}

export async function registerUploadedFontFace(font: CustomOneNoteFont): Promise<void> {
  if (typeof document === 'undefined' || !font.dataUrl) return;
  const sig = String(font.nativeScale ?? 1);
  if (loadedUploadedFontSigs.get(font.id) === sig && registeredNativeSizeFonts.has(font.id)) {
    return;
  }
  loadedUploadedFontSigs.set(font.id, sig);

  const faceFamily = sanitizeFontFamilyName(font.label);
  const scaledFamily = getCustomFontScaledFamilyName(font.id);
  const pct = Math.round(Math.min(2.0, Math.max(0.6, font.nativeScale ?? 1)) * 100);

  if (faceFamily) {
    // Single uploaded font files have one static weight/style, so enable clean synthetic bold & italic
    detectedFontCapabilities.set(faceFamily.toLowerCase(), {
      hasNativeBold: false,
      hasNativeItalic: false,
    });
  }

  try {
    const styleId = `aether-native-font-${font.id}`;
    let style = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!style) {
      style = document.createElement('style');
      style.id = styleId;
      document.head.appendChild(style);
    }
    const fmt = font.format ? ` format('${font.format}')` : '';
    const rules = [
      `@font-face { font-family: '${scaledFamily}'; src: url('${font.dataUrl}')${fmt}; size-adjust: ${pct}%; font-display: swap; }`,
      ...(faceFamily
        ? [
            `@font-face { font-family: '${faceFamily}'; src: url('${font.dataUrl}')${fmt}; size-adjust: ${pct}%; font-display: swap; }`,
          ]
        : []),
    ];
    style.textContent = rules.join('\n');
    registeredNativeSizeFonts.add(font.id);
    notifyFontReady();
  } catch {
    // Ignore DOM injection failures
  }
}

export function normalizeCustomFontNativeScale(raw: unknown): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined;
  const clamped = Math.round(Math.min(2.0, Math.max(0.6, raw)) * 100) / 100;
  return Math.abs(clamped - 1) < 0.005 ? undefined : clamped;
}

export function loadSavedCustomFonts(): CustomOneNoteFont[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CUSTOM_FONTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = parsed
      .filter(
        (item): item is CustomOneNoteFont =>
          item &&
          typeof item.id === 'string' &&
          typeof item.label === 'string' &&
          typeof item.cssFamily === 'string' &&
          (item.source === 'google' || item.source === 'upload')
      )
      .map((item) => {
        const nativeScale = normalizeCustomFontNativeScale(item.nativeScale);
        return nativeScale !== undefined ? { ...item, nativeScale } : { ...item, nativeScale: undefined };
      });
    for (const f of valid) {
      if (f.source === 'google' && f.googleFamily) {
        registerCustomGoogleFontFace(f);
      } else if (f.source === 'upload' && f.dataUrl) {
        void registerUploadedFontFace(f);
      }
    }
    return valid;
  } catch {
    return [];
  }
}

export function saveCustomFonts(fonts: CustomOneNoteFont[]): { ok: boolean; error?: string } {
  if (typeof window === 'undefined') return { ok: true };
  try {
    localStorage.setItem(CUSTOM_FONTS_STORAGE_KEY, JSON.stringify(fonts));
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: 'Browser local storage is full. Try removing an uploaded font or using a Google Font instead.',
    };
  }
}

export function createGoogleCustomFont(
  rawInput: string,
  nativeScale?: number
): { font?: CustomOneNoteFont; error?: string } {
  const parsed = parseGoogleFontInput(rawInput);
  if (parsed.error || !parsed.family) {
    return { error: parsed.error || 'Invalid Google Font.' };
  }
  const slug = parsed.family.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const normalizedScale = normalizeCustomFontNativeScale(nativeScale);
  const id = `custom-google-${slug}-${Date.now().toString(36)}`;
  const font: CustomOneNoteFont = {
    id,
    label: parsed.family,
    cssFamily: `'${parsed.family}', system-ui, sans-serif`,
    source: 'google',
    googleFamily: parsed.family,
    ...(normalizedScale !== undefined ? { nativeScale: normalizedScale } : {}),
    createdAt: Date.now(),
  };
  registerCustomGoogleFontFace(font);
  return { font };
}

export async function createUploadedCustomFont(
  file: File,
  customLabel?: string,
  nativeScale?: number
): Promise<{ font?: CustomOneNoteFont; error?: string }> {
  const lower = file.name.toLowerCase();
  const extMatch = lower.match(/\.(ttf|otf|woff2|woff)$/);
  if (!extMatch) {
    return { error: 'Unsupported font format. Please upload a .ttf, .otf, .woff, or .woff2 file.' };
  }
  if (file.size > MAX_UPLOAD_FONT_BYTES) {
    return { error: 'Font file exceeds the 4 MB limit. Please choose a smaller font file (e.g. .woff2).' };
  }

  const ext = extMatch[1];
  const formatMap: Record<string, string> = {
    ttf: 'truetype',
    otf: 'opentype',
    woff: 'woff',
    woff2: 'woff2',
  };

  const baseLabel = sanitizeFontFamilyName(
    customLabel?.trim() || file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ')
  );
  if (!baseLabel) {
    return { error: 'Please provide a valid display name for your uploaded font.' };
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read font file.'));
    reader.readAsDataURL(file);
  });

  if (!dataUrl.startsWith('data:')) {
    return { error: 'Failed to encode font file.' };
  }

  const slug = baseLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const normalizedScale = normalizeCustomFontNativeScale(nativeScale);
  const font: CustomOneNoteFont = {
    id: `custom-upload-${slug}-${Date.now().toString(36)}`,
    label: baseLabel,
    cssFamily: `'${baseLabel}', system-ui, sans-serif`,
    source: 'upload',
    dataUrl,
    format: formatMap[ext],
    ...(normalizedScale !== undefined ? { nativeScale: normalizedScale } : {}),
    createdAt: Date.now(),
  };

  await registerUploadedFontFace(font);
  return { font };
}

export function getAllOneNoteFonts(customFonts: CustomOneNoteFont[] = []): OneNoteFontOption[] {
  const mappedCustom: OneNoteFontOption[] = customFonts.map((f) => ({
    id: f.id,
    label: f.label,
    cssFamily: `'${getCustomFontScaledFamilyName(f.id)}', ${f.cssFamily}`,
    category: f.source,
    googleFamily: f.googleFamily,
    dataUrl: f.dataUrl,
    format: f.format,
    nativeScale: f.nativeScale,
  }));
  return [...BUILTIN_ONENOTE_FONTS, ...CURATED_GOOGLE_FONTS, ...mappedCustom];
}

export function ensureOneNoteFontLoaded(
  fontId: string | undefined,
  customFonts: CustomOneNoteFont[] = []
): void {
  if (!fontId || fontId === 'default') return;
  const customMatch = customFonts.find((c) => c.id === fontId);
  if (customMatch) {
    if (customMatch.source === 'google' && customMatch.googleFamily) {
      registerCustomGoogleFontFace(customMatch);
    } else if (customMatch.source === 'upload' && customMatch.dataUrl) {
      void registerUploadedFontFace(customMatch);
    }
    return;
  }
  const all = getAllOneNoteFonts(customFonts);
  const found = all.find((f) => f.id === fontId);
  if (!found) return;
  if (found.googleFamily) {
    const knownCaps =
      typeof found.hasNativeBold === 'boolean' && typeof found.hasNativeItalic === 'boolean'
        ? { hasNativeBold: found.hasNativeBold, hasNativeItalic: found.hasNativeItalic }
        : undefined;
    loadGoogleFontStylesheet(found.googleFamily, found.googleSpec, knownCaps);
  }
}

export function getOneNoteFontCapabilities(
  fontId: string | undefined,
  customFonts: CustomOneNoteFont[] = []
): { needsSynthBold: boolean; needsSynthItalic: boolean } {
  if (!fontId || fontId === 'default') {
    return { needsSynthBold: false, needsSynthItalic: false };
  }
  const all = getAllOneNoteFonts(customFonts);
  const found = all.find((f) => f.id === fontId);
  if (!found) {
    return { needsSynthBold: false, needsSynthItalic: false };
  }
  if (found.category === 'upload') {
    return { needsSynthBold: true, needsSynthItalic: true };
  }
  const lookupKey = (found.googleFamily || found.label).toLowerCase();
  const detected = detectedFontCapabilities.get(lookupKey);
  if (detected) {
    return {
      needsSynthBold: !detected.hasNativeBold,
      needsSynthItalic: !detected.hasNativeItalic,
    };
  }
  if (typeof found.hasNativeBold === 'boolean' || typeof found.hasNativeItalic === 'boolean') {
    return {
      needsSynthBold: found.hasNativeBold === false,
      needsSynthItalic: found.hasNativeItalic === false,
    };
  }
  // Custom Google font still loading or unknown: err on the side of crisp italic/bold synthesis until detected
  return { needsSynthBold: false, needsSynthItalic: false };
}

export function resolveOneNoteFontCss(
  fontId: string | undefined,
  customFonts: CustomOneNoteFont[] = []
): string | undefined {
  if (!fontId || fontId === 'default') return undefined;
  const all = getAllOneNoteFonts(customFonts);
  const found = all.find((f) => f.id === fontId);
  if (!found) return undefined;
  return found.cssFamily || undefined;
}

export function resolveOneNoteFontNativeScale(
  fontId: string | undefined,
  customFonts: CustomOneNoteFont[] = []
): number {
  if (!fontId || fontId === 'default') return 1;
  const all = getAllOneNoteFonts(customFonts);
  const found = all.find((f) => f.id === fontId);
  if (!found || typeof found.nativeScale !== 'number' || !Number.isFinite(found.nativeScale)) {
    return 1;
  }
  return Math.min(2.0, Math.max(0.6, found.nativeScale));
}
