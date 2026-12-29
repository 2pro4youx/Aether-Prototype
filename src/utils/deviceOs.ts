export type DesktopOs = 'windows' | 'linux' | 'macos' | 'other';

/**
 * Identifies desktop PC operating systems ('windows' | 'linux' | 'macos' | 'other')
 * while preventing Android phones/tablets (which report Linux in userAgent/platform)
 * and ChromeOS devices from being misclassified as desktop Linux.
 */
export function detectDesktopOs(): DesktopOs {
  if (typeof navigator === 'undefined') return 'other';

  const navAny = navigator as Navigator & {
    userAgentData?: { platform?: string; mobile?: boolean };
  };
  const ua = (navigator.userAgent || '').toLowerCase();
  const uadPlatform = (navAny.userAgentData?.platform || '').toLowerCase();
  const platform = (navigator.platform || '').toLowerCase();

  if (
    navAny.userAgentData?.mobile ||
    /android|iphone|ipad|ipod|blackberry|iemobile|opera mini|mobile/i.test(ua) ||
    (platform.includes('arm') && ua.includes('android')) ||
    (navigator.maxTouchPoints > 1 && /macintosh/i.test(ua))
  ) {
    return 'other';
  }

  if (
    uadPlatform.includes('windows') ||
    platform.startsWith('win') ||
    ua.includes('windows nt')
  ) {
    return 'windows';
  }

  if (
    uadPlatform.includes('mac') ||
    platform.startsWith('mac') ||
    ua.includes('macintosh') ||
    ua.includes('mac os x')
  ) {
    return 'macos';
  }

  if (
    !ua.includes('cros') &&
    !uadPlatform.includes('chrome') &&
    (uadPlatform.includes('linux') ||
      platform.includes('linux') ||
      ua.includes('linux') ||
      ua.includes('x11') ||
      ua.includes('wayland'))
  ) {
    return 'linux';
  }

  return 'other';
}

export function applyDesktopOsAttribute(): DesktopOs {
  const os = detectDesktopOs();
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.desktopOs = os;
  }
  return os;
}

export function getUiFontFamilyForOs(os: DesktopOs = detectDesktopOs()): string {
  if (os === 'linux') {
    return "'Plus Jakarta Sans', 'Ubuntu', 'Cantarell', 'Adwaita Sans', 'Noto Sans', 'Liberation Sans', 'DejaVu Sans', sans-serif";
  }
  return "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif";
}

export function getCodeFontFamilyForOs(os: DesktopOs = detectDesktopOs()): string {
  if (os === 'linux') {
    return "'JetBrains Mono', 'Ubuntu Mono', 'Noto Sans Mono', 'DejaVu Sans Mono', 'Liberation Mono', ui-monospace, monospace";
  }
  return "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace";
}
