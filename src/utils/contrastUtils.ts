import type { CSSProperties } from 'react';

function parseHexToRgb(hex: string): [number, number, number] | null {
  if (!hex || typeof hex !== 'string') return null;
  const cleaned = hex.trim().replace('#', '');
  const full =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function channelToLinear(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

/**
 * Returns WCAG relative luminance (0 = pure black, 1 = pure white) for a hex color.
 */
export function getRelativeLuminance(hex: string): number {
  const rgb = parseHexToRgb(hex);
  if (!rgb) return 0.25;
  const [r, g, b] = rgb;
  return (
    0.2126 * channelToLinear(r) +
    0.7152 * channelToLinear(g) +
    0.0722 * channelToLinear(b)
  );
}

/**
 * Computes a subtle, theme-preserving gradient style for user chat bubbles so that
 * light secondary/primary palette colors (e.g. Titanium Monochrome's silver accent)
 * stay vivid while off-white text remains effortlessly readable from edge to edge.
 */
export function getThemeBubbleDimStyle(
  primary: string,
  accent: string
): CSSProperties {
  const leftLum = getRelativeLuminance(primary);
  const rightLum = getRelativeLuminance(accent);

  // Subtle adaptive dimming scrim: nearly unnoticeable on deep tones, gently stronger on bright/pastel edges
  const leftDim = Math.round(
    Math.max(0.12, Math.min(0.56, 0.12 + Math.max(0, leftLum - 0.16) * 0.62)) * 100
  ) / 100;
  const rightDim = Math.round(
    Math.max(0.12, Math.min(0.58, 0.12 + Math.max(0, rightLum - 0.16) * 0.66)) * 100
  ) / 100;

  return {
    background: `linear-gradient(135deg, rgba(6, 10, 20, ${leftDim}) 0%, rgba(6, 10, 20, ${rightDim}) 100%), linear-gradient(135deg, ${primary} 0%, ${accent} 100%)`,
    color: '#f1f5f9',
    textShadow: '0 1px 2px rgba(2, 6, 23, 0.28)',
  };
}

/**
 * Ensures text styled with a palette's primary hex remains legible on light glass surfaces
 * (e.g. OLED Pitch/Black alabaster primaries in Light Mode).
 */
export function getReadableAccentTextColor(primaryHex: string, darkMode: boolean): string {
  if (darkMode) return '#ffffff';
  return getRelativeLuminance(primaryHex) > 0.62 ? '#0f172a' : primaryHex;
}

