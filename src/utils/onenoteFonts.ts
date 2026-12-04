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
  dataUrl?: string;
  format?: string;
}

export interface CustomOneNoteFont {
  id: string;
  label: string;
  cssFamily: string;
  source: 'google' | 'upload';
  googleFamily?: string;
  dataUrl?: string;
  format?: string;
  createdAt: number;
}

const CUSTOM_FONTS_STORAGE_KEY = 'aether_onenote_custom_fonts_v1';
const MAX_UPLOAD_FONT_BYTES = 4 * 1024 * 1024; // 4 MB safety cap
const loadedGoogleFamilies = new Set<string>();
const loadedUploadedFontIds = new Set<string>();

export const BUILTIN_ONENOTE_FONTS: OneNoteFontOption[] = [
  { id: 'default', label: 'Default (UI Sans)', cssFamily: '', category: 'built-in' },
  {
    id: 'sans',
    label: 'Clean Sans',
    cssFamily: "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    category: 'built-in',
  },
  {
    id: 'serif',
    label: 'Editorial Serif',
    cssFamily: "Georgia, Cambria, 'Times New Roman', Times, serif",
    category: 'built-in',
  },
  {
    id: 'mono',
    label: 'Code Mono',
    cssFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
    category: 'built-in',
  },
  {
    id: 'cursive',
    label: 'Handwritten',
    cssFamily: "'Caveat', 'Segoe Print', 'Bradley Hand', cursive",
    category: 'curated-google',
    googleFamily: 'Caveat',
  },
];

export const CURATED_GOOGLE_FONTS: OneNoteFontOption[] = [
  {
    id: 'g-inter',
    label: 'Inter',
    cssFamily: "'Inter', system-ui, sans-serif",
    category: 'curated-google',
    googleFamily: 'Inter',
  },
  {
    id: 'g-plus-jakarta',
    label: 'Plus Jakarta Sans',
    cssFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
    category: 'curated-google',
    googleFamily: 'Plus Jakarta Sans',
  },
  {
    id: 'g-space-grotesk',
    label: 'Space Grotesk',
    cssFamily: "'Space Grotesk', system-ui, sans-serif",
    category: 'curated-google',
    googleFamily: 'Space Grotesk',
  },
  {
    id: 'g-merriweather',
    label: 'Merriweather',
    cssFamily: "'Merriweather', Georgia, serif",
    category: 'curated-google',
    googleFamily: 'Merriweather',
  },
  {
    id: 'g-lora',
    label: 'Lora',
    cssFamily: "'Lora', Georgia, serif",
    category: 'curated-google',
    googleFamily: 'Lora',
  },
  {
    id: 'g-playfair',
    label: 'Playfair Display',
    cssFamily: "'Playfair Display', Georgia, serif",
    category: 'curated-google',
    googleFamily: 'Playfair Display',
  },
  {
    id: 'g-jetbrains-mono',
    label: 'JetBrains Mono',
    cssFamily: "'JetBrains Mono', ui-monospace, monospace",
    category: 'curated-google',
    googleFamily: 'JetBrains Mono',
  },
  {
    id: 'g-fira-code',
    label: 'Fira Code',
    cssFamily: "'Fira Code', ui-monospace, monospace",
    category: 'curated-google',
    googleFamily: 'Fira Code',
  },
  {
    id: 'g-patrick-hand',
    label: 'Patrick Hand',
    cssFamily: "'Patrick Hand', cursive",
    category: 'curated-google',
    googleFamily: 'Patrick Hand',
  },
  {
    id: 'g-lexend',
    label: 'Lexend (Reading)',
    cssFamily: "'Lexend', system-ui, sans-serif",
    category: 'curated-google',
    googleFamily: 'Lexend',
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

export function loadGoogleFontStylesheet(family: string): void {
  if (typeof document === 'undefined') return;
  const cleaned = sanitizeFontFamilyName(family);
  if (!cleaned || loadedGoogleFamilies.has(cleaned.toLowerCase())) return;

  loadedGoogleFamilies.add(cleaned.toLowerCase());
  const encoded = encodeURIComponent(cleaned).replace(/%20/g, '+');
  const href = `https://fonts.googleapis.com/css2?family=${encoded}:ital,wght@0,400;0,500;0,600;0,700;1,400;1,700&display=swap`;

  const existing = document.querySelector(`link[data-aether-gfont="${cleaned.toLowerCase()}"]`);
  if (existing) return;

  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  link.setAttribute('data-aether-gfont', cleaned.toLowerCase());
  document.head.appendChild(link);
}

export async function registerUploadedFontFace(font: CustomOneNoteFont): Promise<void> {
  if (typeof document === 'undefined' || !font.dataUrl) return;
  if (loadedUploadedFontIds.has(font.id)) return;
  loadedUploadedFontIds.add(font.id);

  try {
    const faceFamily = sanitizeFontFamilyName(font.label);
    if (!faceFamily) return;
    if (typeof FontFace !== 'undefined') {
      const face = new FontFace(faceFamily, `url(${font.dataUrl})`);
      const loaded = await face.load();
      document.fonts.add(loaded);
      return;
    }
  } catch {
    // Fallback to injected @font-face style tag below
  }

  try {
    const styleId = `aether-font-face-${font.id}`;
    if (document.getElementById(styleId)) return;
    const style = document.createElement('style');
    style.id = styleId;
    const faceFamily = sanitizeFontFamilyName(font.label);
    const fmt = font.format ? ` format('${font.format}')` : '';
    style.textContent = `@font-face { font-family: '${faceFamily}'; src: url('${font.dataUrl}')${fmt}; font-display: swap; }`;
    document.head.appendChild(style);
  } catch {
    // Ignore DOM injection failures
  }
}

export function loadSavedCustomFonts(): CustomOneNoteFont[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CUSTOM_FONTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = parsed.filter(
      (item): item is CustomOneNoteFont =>
        item &&
        typeof item.id === 'string' &&
        typeof item.label === 'string' &&
        typeof item.cssFamily === 'string' &&
        (item.source === 'google' || item.source === 'upload')
    );
    for (const f of valid) {
      if (f.source === 'google' && f.googleFamily) {
        loadGoogleFontStylesheet(f.googleFamily);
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

export function createGoogleCustomFont(rawInput: string): { font?: CustomOneNoteFont; error?: string } {
  const parsed = parseGoogleFontInput(rawInput);
  if (parsed.error || !parsed.family) {
    return { error: parsed.error || 'Invalid Google Font.' };
  }
  const slug = parsed.family.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const font: CustomOneNoteFont = {
    id: `custom-google-${slug}-${Date.now().toString(36)}`,
    label: parsed.family,
    cssFamily: `'${parsed.family}', system-ui, sans-serif`,
    source: 'google',
    googleFamily: parsed.family,
    createdAt: Date.now(),
  };
  loadGoogleFontStylesheet(parsed.family);
  return { font };
}

export async function createUploadedCustomFont(
  file: File,
  customLabel?: string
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
  const font: CustomOneNoteFont = {
    id: `custom-upload-${slug}-${Date.now().toString(36)}`,
    label: baseLabel,
    cssFamily: `'${baseLabel}', system-ui, sans-serif`,
    source: 'upload',
    dataUrl,
    format: formatMap[ext],
    createdAt: Date.now(),
  };

  await registerUploadedFontFace(font);
  return { font };
}

export function getAllOneNoteFonts(customFonts: CustomOneNoteFont[] = []): OneNoteFontOption[] {
  const mappedCustom: OneNoteFontOption[] = customFonts.map((f) => ({
    id: f.id,
    label: f.label,
    cssFamily: f.cssFamily,
    category: f.source,
    googleFamily: f.googleFamily,
    dataUrl: f.dataUrl,
    format: f.format,
  }));
  return [...BUILTIN_ONENOTE_FONTS, ...CURATED_GOOGLE_FONTS, ...mappedCustom];
}

export function ensureOneNoteFontLoaded(
  fontId: string | undefined,
  customFonts: CustomOneNoteFont[] = []
): void {
  if (!fontId || fontId === 'default') return;
  const all = getAllOneNoteFonts(customFonts);
  const found = all.find((f) => f.id === fontId);
  if (!found) return;
  if (found.googleFamily) {
    loadGoogleFontStylesheet(found.googleFamily);
  } else if (found.category === 'upload' && found.dataUrl) {
    const match = customFonts.find((c) => c.id === found.id);
    if (match) void registerUploadedFontFace(match);
  }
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
