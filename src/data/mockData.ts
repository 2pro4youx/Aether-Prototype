import {
  ColorPalette,
  CustomPaletteConfig,
  StudyDay,
  TaskItem,
  PlannerEntry,
  NotebookSource,
  OneNoteNotebook,
  LibraryItem,
  SubjectAnalytics,
  AuditLog,
  GeminiConversation,
  Workspace,
} from '../types';

export const PALETTES: ColorPalette[] = [
  {
    id: 'titanium-mono',
    name: 'Titanium Monochrome',
    description: 'Ultra-pure silver steel with surgical contrast',
    primary: '#94a3b8',
    accent: '#e2e8f0',
    gradient: 'from-slate-400 via-slate-600 to-zinc-900',
    bgDark: '#0a0a0c',
    textAccent: 'text-slate-300',
  },
  {
    id: 'gold-obsidian',
    name: 'Imperial Gold & Obsidian',
    description: 'Bespoke crimson & auric gold with deep interstellar obsidian slate',
    primary: '#f59e0b',
    accent: '#dc2626',
    gradient: 'from-amber-500 via-amber-600 to-red-600',
    bgDark: '#090d16',
    textAccent: 'text-amber-400',
  },
  {
    id: 'crimson-velvet',
    name: 'Crimson Velvet',
    description: 'Deep ruby reds with rose gold highlights',
    primary: '#e11d48',
    accent: '#fb7185',
    gradient: 'from-rose-500 via-red-600 to-amber-500',
    bgDark: '#12070a',
    textAccent: 'text-rose-400',
  },
  {
    id: 'nordic-frost',
    name: 'Nordic Frost',
    description: 'Glacial cyan with crisp titanium blue',
    primary: '#06b6d4',
    accent: '#38bdf8',
    gradient: 'from-cyan-500 via-sky-600 to-blue-700',
    bgDark: '#071018',
    textAccent: 'text-cyan-400',
  },
  {
    id: 'emerald-solarium',
    name: 'Emerald Solarium',
    description: 'Botanical deep forest emerald with lime luminescence',
    primary: '#10b981',
    accent: '#34d399',
    gradient: 'from-emerald-500 via-teal-600 to-cyan-700',
    bgDark: '#05130f',
    textAccent: 'text-emerald-400',
  },
  {
    id: 'cyberpunk-amber',
    name: 'Cyberpunk Amber',
    description: 'Electric cadmium amber with high-contrast sulfur neon',
    primary: '#eab308',
    accent: '#f97316',
    gradient: 'from-yellow-400 via-amber-500 to-orange-600',
    bgDark: '#141005',
    textAccent: 'text-yellow-400',
  },
  {
    id: 'midnight-sapphire',
    name: 'Midnight Sapphire',
    description: 'Deep royal ultramarine with celestial cobalt shimmer',
    primary: '#3b82f6',
    accent: '#6366f1',
    gradient: 'from-blue-500 via-indigo-600 to-violet-800',
    bgDark: '#070b19',
    textAccent: 'text-blue-400',
  },
  {
    id: 'travertine-minimal',
    name: 'Travertine Minimal',
    description: 'Warm editorial sandstone and ivory with rich terracotta red accents',
    primary: '#c84b31',
    accent: '#8e2820',
    gradient: 'from-amber-200 via-rose-600 to-red-800',
    bgDark: '#140c0b',
    textAccent: 'text-rose-400',
  },
  {
    id: 'amethyst-royal',
    name: 'Amethyst Royal',
    description: 'Deep astral purple with imperial orchid accents',
    primary: '#a855f7',
    accent: '#d946ef',
    gradient: 'from-purple-500 via-fuchsia-600 to-pink-600',
    bgDark: '#12081c',
    textAccent: 'text-purple-400',
  },
  {
    id: 'tokyo-neon',
    name: 'Tokyo Neon Dawn',
    description: 'Vibrant magenta paired with electric turquoise and gold',
    primary: '#ec4899',
    accent: '#14b8a6',
    gradient: 'from-pink-500 via-purple-600 to-teal-400',
    bgDark: '#0e0817',
    textAccent: 'text-pink-400',
  },
  {
    id: 'autumn',
    name: 'Autumn',
    description: 'Crisp autumnal maple leaves, burnt sienna, and warm golden amber',
    primary: '#e05a1b',
    accent: '#b91c1c',
    gradient: 'from-amber-500 via-orange-600 to-red-700',
    bgDark: '#130804',
    textAccent: 'text-orange-400',
  },
  {
    id: 'oled-gradient',
    name: 'OLED Pitch',
    description: 'True #000000 AMOLED void with luminous silver-cyan refraction shimmer',
    primary: '#e2e8f0',
    accent: '#38bdf8',
    gradient: 'from-slate-100 via-sky-400 to-indigo-500',
    bgDark: '#000000',
    textAccent: 'text-sky-300',
  },
];

export const SOLID_PALETTES: ColorPalette[] = [
  {
    id: 'solid-titanium',
    name: 'Solid Titanium',
    description: 'Architectural brushed silver steel mono palette',
    primary: '#94a3b8',
    accent: '#94a3b8',
    gradient: 'from-slate-400 to-slate-400',
    bgDark: '#0a0a0c',
    textAccent: 'text-slate-300',
    isSolid: true,
  },
  {
    id: 'solid-amber',
    name: 'Solid Amber',
    description: 'Pure monocolor auric gold with deep obsidian canvas',
    primary: '#f59e0b',
    accent: '#f59e0b',
    gradient: 'from-amber-500 to-amber-500',
    bgDark: '#090d16',
    textAccent: 'text-amber-400',
    isSolid: true,
  },
  {
    id: 'solid-crimson',
    name: 'Solid Crimson',
    description: 'Unblended jewel-toned crimson across every surface',
    primary: '#e11d48',
    accent: '#e11d48',
    gradient: 'from-rose-600 to-rose-600',
    bgDark: '#12070a',
    textAccent: 'text-rose-400',
    isSolid: true,
  },
  {
    id: 'solid-cyan',
    name: 'Solid Glacier',
    description: 'Single-hue frost cyan with crisp Arctic precision',
    primary: '#06b6d4',
    accent: '#06b6d4',
    gradient: 'from-cyan-500 to-cyan-500',
    bgDark: '#071018',
    textAccent: 'text-cyan-400',
    isSolid: true,
  },
  {
    id: 'solid-emerald',
    name: 'Solid Emerald',
    description: 'Botanical pure emerald with calm obsidian framing',
    primary: '#10b981',
    accent: '#10b981',
    gradient: 'from-emerald-500 to-emerald-500',
    bgDark: '#05130f',
    textAccent: 'text-emerald-400',
    isSolid: true,
  },
  {
    id: 'solid-gold',
    name: 'Solid Cadmium',
    description: 'High-clarity electric gold without multi-stop fades',
    primary: '#eab308',
    accent: '#eab308',
    gradient: 'from-yellow-500 to-yellow-500',
    bgDark: '#141005',
    textAccent: 'text-yellow-400',
    isSolid: true,
  },
  {
    id: 'solid-sapphire',
    name: 'Solid Sapphire',
    description: 'Uniform cobalt ultramarine for distraction-free focus',
    primary: '#3b82f6',
    accent: '#3b82f6',
    gradient: 'from-blue-500 to-blue-500',
    bgDark: '#070b19',
    textAccent: 'text-blue-400',
    isSolid: true,
  },
  {
    id: 'solid-terracotta',
    name: 'Solid Terracotta',
    description: 'Flat editorial clay vermilion on warm charcoal slate',
    primary: '#c84b31',
    accent: '#c84b31',
    gradient: 'from-orange-700 to-orange-700',
    bgDark: '#140c0b',
    textAccent: 'text-rose-400',
    isSolid: true,
  },
  {
    id: 'solid-amethyst',
    name: 'Solid Amethyst',
    description: 'Saturated royal violet with unified monocolor glow',
    primary: '#a855f7',
    accent: '#a855f7',
    gradient: 'from-purple-500 to-purple-500',
    bgDark: '#12081c',
    textAccent: 'text-purple-400',
    isSolid: true,
  },
  {
    id: 'solid-magenta',
    name: 'Solid Magenta',
    description: 'Crisp monochrome rose magenta with midnight contrast',
    primary: '#ec4899',
    accent: '#ec4899',
    gradient: 'from-pink-500 to-pink-500',
    bgDark: '#0e0817',
    textAccent: 'text-pink-400',
    isSolid: true,
  },
  {
    id: 'solid-sienna',
    name: 'Solid Sienna',
    description: 'Warm solid autumnal tangerine over deep espresso slate',
    primary: '#e05a1b',
    accent: '#e05a1b',
    gradient: 'from-orange-600 to-orange-600',
    bgDark: '#130804',
    textAccent: 'text-orange-400',
    isSolid: true,
  },
  {
    id: 'oled-solid',
    name: 'OLED Black',
    description: 'Absolute true #000000 pitch canvas with crisp pure alabaster accents',
    primary: '#f8fafc',
    accent: '#f8fafc',
    gradient: 'from-white to-slate-200',
    bgDark: '#000000',
    textAccent: 'text-white',
    isSolid: true,
  },
];

export const DEFAULT_CUSTOM_PALETTE_CONFIG: CustomPaletteConfig = {
  name: 'Custom Studio',
  primary: '#6366f1',
  accent: '#ec4899',
  bgDark: '#0a0914',
};

export const DEFAULT_CUSTOM_SOLID_PALETTE_CONFIG: CustomPaletteConfig = {
  name: 'Solid Studio',
  primary: '#3b82f6',
  accent: '#3b82f6',
  bgDark: '#090d16',
  isSolid: true,
};

const GRADIENT_TO_SOLID_PAIR: Record<string, string> = {
  'gold-obsidian': 'solid-amber',
  'crimson-velvet': 'solid-crimson',
  'nordic-frost': 'solid-cyan',
  'emerald-solarium': 'solid-emerald',
  'cyberpunk-amber': 'solid-gold',
  'midnight-sapphire': 'solid-sapphire',
  'travertine-minimal': 'solid-terracotta',
  'amethyst-royal': 'solid-amethyst',
  'tokyo-neon': 'solid-magenta',
  'titanium-mono': 'solid-titanium',
  autumn: 'solid-sienna',
  'oled-gradient': 'oled-solid',
};

const SOLID_TO_GRADIENT_PAIR: Record<string, string> = Object.fromEntries(
  Object.entries(GRADIENT_TO_SOLID_PAIR).map(([g, s]) => [s, g])
);

export function isSolidPaletteId(id: string): boolean {
  return (
    id === 'custom-solid' ||
    id.startsWith('custom-solid:') ||
    SOLID_PALETTES.some((p) => p.id === id)
  );
}

export function getCounterpartPaletteId(id: ColorPalette['id'], targetSolid: boolean): ColorPalette['id'] {
  if (targetSolid) {
    if (isSolidPaletteId(id)) return id;
    if (id === 'custom') return 'custom-solid';
    if (id.startsWith('custom:')) return 'custom-solid';
    return (GRADIENT_TO_SOLID_PAIR[id] || SOLID_PALETTES[0].id) as ColorPalette['id'];
  }
  if (!isSolidPaletteId(id)) return id;
  if (id === 'custom-solid' || id.startsWith('custom-solid:')) return 'custom';
  return (SOLID_TO_GRADIENT_PAIR[id] || PALETTES[0].id) as ColorPalette['id'];
}

export function buildCustomPalette(
  config: CustomPaletteConfig,
  id: ColorPalette['id'] = 'custom'
): ColorPalette {
  const solid = Boolean(config.isSolid) || id === 'custom-solid' || id.startsWith('custom-solid:');
  const effectiveAccent = solid ? config.primary : config.accent;
  const cursorColor =
    config.cursorColor && /^#[0-9A-Fa-f]{3,8}$/.test(config.cursorColor.trim())
      ? config.cursorColor.trim()
      : undefined;
  const cursorAccent =
    config.cursorAccent && /^#[0-9A-Fa-f]{3,8}$/.test(config.cursorAccent.trim())
      ? config.cursorAccent.trim()
      : undefined;
  return {
    id,
    name: config.name.trim() || (solid ? 'Custom Solid Theme' : 'Custom Theme'),
    description: solid
      ? `Custom solid ${config.primary.toUpperCase()} studio palette`
      : `Custom ${config.primary.toUpperCase()} & ${effectiveAccent.toUpperCase()} studio palette`,
    primary: config.primary,
    accent: effectiveAccent,
    gradient: '',
    bgDark: config.bgDark,
    textAccent: '',
    ...(cursorColor ? { cursorColor } : {}),
    ...(cursorAccent ? { cursorAccent } : {}),
    isSolid: solid,
  };
}

// Generate 365 days of clean real-time study activity (52 weeks x 7 days), initialized with 0 dummy hours
export function generateYearStudyData(dailyHoursMap: Record<string, number> = {}): StudyDay[] {
  const days: StudyDay[] = [];
  const today = new Date();

  for (let i = 364; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const dateStr = `${yyyy}-${mm}-${dd}`;

    const rawHours = dailyHoursMap[dateStr] || 0;
    const hours = +rawHours.toFixed(2);
    let count = 0;
    if (hours >= 4.5) count = 4;
    else if (hours >= 2.5) count = 3;
    else if (hours >= 1.0) count = 2;
    else if (hours > 0) count = 1;

    days.push({
      date: dateStr,
      count,
      hours,
    });
  }
  return days;
}

// Generate full calendar-year study matrix data (Jan 1 -> Dec 31) for any selected year
export function generateCalendarYearStudyData(
  dailyHoursMap: Record<string, number> = {},
  year: number
): StudyDay[] {
  const days: StudyDay[] = [];
  const start = new Date(year, 0, 1);
  const end = new Date(year, 11, 31);

  for (let cur = new Date(start); cur <= end; cur.setDate(cur.getDate() + 1)) {
    const yyyy = cur.getFullYear();
    const mm = String(cur.getMonth() + 1).padStart(2, '0');
    const dd = String(cur.getDate()).padStart(2, '0');
    const dateStr = `${yyyy}-${mm}-${dd}`;

    const rawHours = dailyHoursMap[dateStr] || 0;
    const hours = +rawHours.toFixed(2);
    let count = 0;
    if (hours >= 4.5) count = 4;
    else if (hours >= 2.5) count = 3;
    else if (hours >= 1.0) count = 2;
    else if (hours > 0) count = 1;

    days.push({
      date: dateStr,
      count,
      hours,
    });
  }
  return days;
}

export const INITIAL_TASKS: TaskItem[] = [];

export const INITIAL_PLANNERS: PlannerEntry[] = [];

export const INITIAL_SOURCES: NotebookSource[] = [];

export const INITIAL_ONENOTE_NOTEBOOKS: OneNoteNotebook[] = [];

export const INITIAL_LIBRARY: LibraryItem[] = [];

export const INITIAL_SUBJECT_ANALYTICS: SubjectAnalytics[] = [];

export const INITIAL_AUDIT_LOGS: AuditLog[] = [];

export const INITIAL_GEMINI_CONVERSATIONS: GeminiConversation[] = [];

export const INITIAL_WORKSPACES: Workspace[] = [];


