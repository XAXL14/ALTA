import type { PerformanceMode } from '@/types/models';

export function detectHardwareLowEnd(): boolean {
  if (typeof navigator === 'undefined') return false;
  const cores = navigator.hardwareConcurrency ?? 8;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  return cores <= 4 || mem <= 4;
}

export function detectPrefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function resolvePerformanceMode(
  preference: PerformanceMode,
  lowFpsDetected = false
): 'quality' | 'performance' {
  if (preference === 'performance') return 'performance';
  if (preference === 'quality') return 'quality';
  if (lowFpsDetected || detectHardwareLowEnd() || detectPrefersReducedMotion()) {
    return 'performance';
  }
  return 'quality';
}

export function applyPerformanceAttributes(resolved: 'quality' | 'performance'): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-perf-mode', resolved);
}
