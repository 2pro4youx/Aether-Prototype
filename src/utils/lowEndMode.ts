import { useState, useEffect, useCallback } from 'react';

const STORAGE_KEY = 'aether_low_end_mode_v1';
const AUTO_APPLIED_KEY = 'aether_low_end_auto_applied_v1';
const GPU_PROMPT_ANSWERED_KEY = 'aether_gpu_prompt_answered_v1';
const GPU_TIER_CHOICE_KEY = 'aether_gpu_tier_choice_v1';
export const LOW_END_MODE_CHANGE_EVENT = 'aether-low-end-mode-change';
export const GPU_PROMPT_OPEN_EVENT = 'aether-open-gpu-prompt';
export const LOW_END_MODE_ATTR = 'data-low-end-mode';

export type GpuTierChoice = 'nasa-gpu' | 'integrated-laptop';

export interface LowEndHardwareReport {
  isLowEnd: boolean;
  reasons: string[];
  cpuCores?: number;
  memoryGb?: number;
  gpuRenderer?: string;
  autoApplied: boolean;
}

let cachedHardwareReport: LowEndHardwareReport | null = null;

function probeGpuRenderer(): string | undefined {
  if (typeof document === 'undefined') return undefined;
  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (canvas.getContext('webgl') as WebGLRenderingContext | null) ||
      (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);
    if (!gl) return 'Unavailable (No WebGL)';
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    if (debugInfo) {
      const renderer = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
      if (typeof renderer === 'string' && renderer.trim()) {
        return renderer.trim();
      }
    }
    const basicRenderer = gl.getParameter(gl.RENDERER);
    return typeof basicRenderer === 'string' && basicRenderer.trim()
      ? basicRenderer.trim()
      : undefined;
  } catch {
    return undefined;
  }
}

export function detectLowEndHardware(): LowEndHardwareReport {
  if (cachedHardwareReport) {
    return cachedHardwareReport;
  }

  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { isLowEnd: false, reasons: [], autoApplied: false };
  }

  const reasons: string[] = [];
  const cpuCores =
    typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency > 0
      ? navigator.hardwareConcurrency
      : undefined;
  const navExt = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean; effectiveType?: string };
  };
  const memoryGb =
    typeof navExt.deviceMemory === 'number' && navExt.deviceMemory > 0
      ? navExt.deviceMemory
      : undefined;
  const gpuRenderer = probeGpuRenderer();
  const prefersReducedMotion = Boolean(
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  const saveData = Boolean(navExt.connection?.saveData);

  const gpuLower = (gpuRenderer || '').toLowerCase();
  const isSoftwareGpu =
    /swiftshader|llvmpipe|softpipe|software|mesa offscreen|microsoft basic render|unavailable \(no webgl\)/.test(
      gpuLower
    );
  const isLegacyIntegratedGpu =
    /intel.*(hd|uhd) graphics\s*[2-6]\d\d|celeron|pentium|gma\s*\d|mali-4|mali-t|adreno\s*[2-4]\d\d|powervr|vivante/.test(
      gpuLower
    );
  const isModernDiscreteOrAppleGpu =
    /nvidia|geforce|rtx|gtx|radeon rx|radeon pro|apple m[1-9]|apple gpu|arc\s+a\d|intel\(r\) iris xe/.test(
      gpuLower
    );

  if (isSoftwareGpu) {
    reasons.push('Software / CPU-only WebGL renderer');
  }
  if (typeof cpuCores === 'number' && cpuCores <= 4) {
    reasons.push(`${cpuCores} CPU threads`);
  }
  if (typeof memoryGb === 'number' && memoryGb <= 4) {
    reasons.push(`${memoryGb} GB device memory`);
  }
  if (isLegacyIntegratedGpu && !isModernDiscreteOrAppleGpu) {
    reasons.push('Entry integrated GPU');
  }
  if (prefersReducedMotion) {
    reasons.push('System reduced-motion preference');
  }
  if (saveData) {
    reasons.push('Browser data-saver mode');
  }

  let isLowEnd = false;
  if (isSoftwareGpu || prefersReducedMotion) {
    isLowEnd = true;
  } else if (typeof memoryGb === 'number' && memoryGb <= 2) {
    isLowEnd = true;
  } else if (typeof cpuCores === 'number' && cpuCores <= 2) {
    isLowEnd = true;
  } else if (
    !isModernDiscreteOrAppleGpu &&
    ((typeof cpuCores === 'number' && cpuCores <= 4 && typeof memoryGb === 'number' && memoryGb <= 4) ||
      (isLegacyIntegratedGpu && ((typeof memoryGb === 'number' && memoryGb <= 4) || (typeof cpuCores === 'number' && cpuCores <= 4))))
  ) {
    isLowEnd = true;
  }

  let autoApplied = false;
  try {
    autoApplied = window.localStorage.getItem(AUTO_APPLIED_KEY) === 'true';
  } catch {
    autoApplied = false;
  }

  cachedHardwareReport = {
    isLowEnd,
    reasons,
    cpuCores,
    memoryGb,
    gpuRenderer,
    autoApplied,
  };
  return cachedHardwareReport;
}

export function syncLowEndModeDom(enabled: boolean): void {
  if (typeof document === 'undefined') return;
  if (enabled) {
    document.documentElement.setAttribute(LOW_END_MODE_ATTR, 'true');
  } else {
    document.documentElement.removeAttribute(LOW_END_MODE_ATTR);
  }
}

export function initializeLowEndModeFromHardware(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const existing = window.localStorage.getItem(STORAGE_KEY);
    if (existing !== null) {
      return existing === 'true' || existing === '1';
    }
    const report = detectLowEndHardware();
    window.localStorage.setItem(STORAGE_KEY, report.isLowEnd ? 'true' : 'false');
    window.localStorage.setItem(AUTO_APPLIED_KEY, report.isLowEnd ? 'true' : 'false');
    cachedHardwareReport = { ...report, autoApplied: report.isLowEnd };
    return report.isLowEnd;
  } catch {
    return false;
  }
}

export function getLowEndMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) {
      return initializeLowEndModeFromHardware();
    }
    return raw === 'true' || raw === '1';
  } catch {
    return false;
  }
}

// Synchronize root DOM attribute immediately on module load (auto-detects hardware if unset)
syncLowEndModeDom(initializeLowEndModeFromHardware());

export function setLowEndMode(enabled: boolean): boolean {
  const next = Boolean(enabled);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? 'true' : 'false');
      window.localStorage.setItem(AUTO_APPLIED_KEY, 'false');
      if (cachedHardwareReport) {
        cachedHardwareReport = { ...cachedHardwareReport, autoApplied: false };
      }
    } catch {
      // ignore storage quota errors
    }
    syncLowEndModeDom(next);
    window.dispatchEvent(new CustomEvent<boolean>(LOW_END_MODE_CHANGE_EVENT, { detail: next }));
  }
  return next;
}

export function getLowEndHardwareReport(): LowEndHardwareReport {
  return detectLowEndHardware();
}

export function hasAnsweredGpuPrompt(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(GPU_PROMPT_ANSWERED_KEY) === 'true';
  } catch {
    return true;
  }
}

export function getStoredGpuTierChoice(): GpuTierChoice | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = window.localStorage.getItem(GPU_TIER_CHOICE_KEY);
    return val === 'nasa-gpu' || val === 'integrated-laptop' ? val : null;
  } catch {
    return null;
  }
}

export function applyGpuPromptChoice(choice: GpuTierChoice): boolean {
  const enableLowEnd = choice === 'integrated-laptop';
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(GPU_PROMPT_ANSWERED_KEY, 'true');
      window.localStorage.setItem(GPU_TIER_CHOICE_KEY, choice);
    } catch {
      // ignore storage quota errors
    }
  }
  return setLowEndMode(enableLowEnd);
}

export function markGpuPromptAnswered(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GPU_PROMPT_ANSWERED_KEY, 'true');
  } catch {
    // ignore storage quota errors
  }
}

export function openGpuHardwarePrompt(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(GPU_PROMPT_OPEN_EVENT));
}

/**
 * React hook keeping any component live-synced with global Low-End Mode (Beta).
 */
export function useLowEndMode(): [boolean, (enabled: boolean) => void] {
  const [lowEndMode, setLowEndModeState] = useState<boolean>(() => getLowEndMode());

  useEffect(() => {
    const syncState = (val: boolean) => {
      syncLowEndModeDom(val);
      setLowEndModeState(val);
    };

    const onChange = (e: Event) => {
      const detail = (e as CustomEvent<boolean>).detail;
      if (typeof detail === 'boolean') {
        syncState(detail);
      } else {
        syncState(getLowEndMode());
      }
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        syncState(getLowEndMode());
      }
    };

    window.addEventListener(LOW_END_MODE_CHANGE_EVENT, onChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(LOW_END_MODE_CHANGE_EVENT, onChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const updateLowEndMode = useCallback((next: boolean) => {
    const applied = setLowEndMode(next);
    setLowEndModeState(applied);
  }, []);

  return [lowEndMode, updateLowEndMode];
}
