import { create } from 'zustand';
import type { AccentPreset, AppSettings, AppView, PerformanceMode } from '@/types/models';
import { getTodayISO } from '@/utils/jalaliDate';
import {
  applyPerformanceAttributes,
  detectPrefersReducedMotion,
  resolvePerformanceMode
} from '@/utils/performanceMode';

export function applySurfaceCraftAttributes(params: {
  theme: 'dark' | 'light';
  accentPreset: AccentPreset;
  surfaceEffectsEnabled: boolean;
  surfaceDepth: number;
  resolvedPerformanceMode: 'quality' | 'performance';
}): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const isMatte = !params.surfaceEffectsEnabled || params.resolvedPerformanceMode === 'performance';
  const clampedDepth = Math.max(0, Math.min(100, Math.round(params.surfaceDepth)));

  root.setAttribute('data-accent', params.accentPreset);
  root.setAttribute('data-surface-effects', isMatte ? 'matte' : 'translucent');

  const blurPx = isMatte ? 0 : Math.round((clampedDepth / 100) * 14);
  // Strict legibility cap: never drop card opacity below 0.88 in dark or 0.90 in light
  const cardAlpha = isMatte ? 1 : Number((1 - (clampedDepth / 100) * 0.12).toFixed(2));
  const stickyAlpha = isMatte ? 0.98 : Number((0.96 - (clampedDepth / 100) * 0.1).toFixed(2));

  root.style.setProperty('--surface-blur', `${blurPx}px`);
  if (params.theme === 'dark') {
    root.style.setProperty('--bg-card-translucent', `rgba(18, 20, 26, ${cardAlpha})`);
    root.style.setProperty('--glass-bg', `rgba(7, 8, 10, ${stickyAlpha})`);
  } else {
    root.style.setProperty('--bg-card-translucent', `rgba(255, 255, 255, ${cardAlpha})`);
    root.style.setProperty('--glass-bg', `rgba(246, 247, 249, ${stickyAlpha})`);
  }
}

interface UiStoreState {
  activeView: AppView;
  selectedDateISO: string;
  weeklyAnchorISO: string;
  monthlyJy: number | null;
  monthlyJm: number | null;
  sidebarCollapsed: boolean;
  inspectorTaskId: string | null;
  inspectorDefaultDateISO: string | null;
  inspectorDefaultStartTime: string | null;
  inspectorOpen: boolean;
  commandPaletteOpen: boolean;
  morningPlanOpen: boolean;
  shutdownOpen: boolean;
  settingsOpen: boolean;
  theme: 'dark' | 'light';
  density: 'comfortable' | 'compact';
  accentPreset: AccentPreset;
  surfaceEffectsEnabled: boolean;
  surfaceDepth: number;
  performanceMode: PerformanceMode;
  resolvedPerformanceMode: 'quality' | 'performance';
  reducedMotion: boolean;
  lowFpsDetected: boolean;

  setActiveView: (view: AppView) => void;
  setSelectedDateISO: (iso: string) => void;
  setWeeklyAnchorISO: (iso: string) => void;
  setMonthlyPeriod: (jy: number, jm: number) => void;
  toggleSidebar: () => boolean;
  setSidebarCollapsed: (collapsed: boolean) => void;
  openNewTaskInspector: (opts?: { dateISO?: string | null; startTime?: string | null }) => void;
  openEditTaskInspector: (taskId: string) => void;
  closeInspector: () => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setMorningPlanOpen: (open: boolean) => void;
  setShutdownOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  setTheme: (theme: 'dark' | 'light') => void;
  setDensity: (density: 'comfortable' | 'compact') => void;
  setAccentPreset: (preset: AccentPreset) => void;
  setSurfaceEffectsEnabled: (enabled: boolean) => void;
  setSurfaceDepth: (depth: number) => void;
  setPerformanceMode: (mode: PerformanceMode) => void;
  reportLowFps: (isLow: boolean) => void;
  applySettingsAppearance: (settings: AppSettings) => void;
}

const initialPref: PerformanceMode = 'auto';
const initialResolved = resolvePerformanceMode(initialPref, false);
applyPerformanceAttributes(initialResolved);
applySurfaceCraftAttributes({
  theme: 'dark',
  accentPreset: 'cobalt',
  surfaceEffectsEnabled: true,
  surfaceDepth: 35,
  resolvedPerformanceMode: initialResolved
});

export const useUiStore = create<UiStoreState>((set, get) => ({
  activeView: 'today',
  selectedDateISO: getTodayISO(),
  weeklyAnchorISO: getTodayISO(),
  monthlyJy: null,
  monthlyJm: null,
  sidebarCollapsed: false,
  inspectorTaskId: null,
  inspectorDefaultDateISO: getTodayISO(),
  inspectorDefaultStartTime: null,
  inspectorOpen: false,
  commandPaletteOpen: false,
  morningPlanOpen: false,
  shutdownOpen: false,
  settingsOpen: false,
  theme: 'dark',
  density: 'comfortable',
  accentPreset: 'cobalt',
  surfaceEffectsEnabled: true,
  surfaceDepth: 35,
  performanceMode: initialPref,
  resolvedPerformanceMode: initialResolved,
  reducedMotion: detectPrefersReducedMotion(),
  lowFpsDetected: false,

  setActiveView: (view) => set({ activeView: view }),
  setSelectedDateISO: (iso) => set({ selectedDateISO: iso }),
  setWeeklyAnchorISO: (iso) => set({ weeklyAnchorISO: iso }),
  setMonthlyPeriod: (jy, jm) => set({ monthlyJy: jy, monthlyJm: jm }),
  toggleSidebar: () => {
    const next = !get().sidebarCollapsed;
    set({ sidebarCollapsed: next });
    return next;
  },
  setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),

  openNewTaskInspector: (opts) =>
    set({
      inspectorTaskId: null,
      inspectorDefaultDateISO: opts?.dateISO !== undefined ? opts.dateISO : get().selectedDateISO,
      inspectorDefaultStartTime: opts?.startTime ?? null,
      inspectorOpen: true
    }),
  openEditTaskInspector: (taskId) =>
    set({
      inspectorTaskId: taskId,
      inspectorOpen: true
    }),
  closeInspector: () => set({ inspectorOpen: false, inspectorTaskId: null }),

  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
  setMorningPlanOpen: (open) => set({ morningPlanOpen: open }),
  setShutdownOpen: (open) => set({ shutdownOpen: open }),
  setSettingsOpen: (open) => set({ settingsOpen: open }),
  setTheme: (theme) => {
    const root = document.documentElement;
    root.classList.remove('dark', 'light');
    root.classList.add(theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', theme === 'dark' ? '#07080A' : '#F6F7F9');
    const s = get();
    applySurfaceCraftAttributes({
      theme,
      accentPreset: s.accentPreset,
      surfaceEffectsEnabled: s.surfaceEffectsEnabled,
      surfaceDepth: s.surfaceDepth,
      resolvedPerformanceMode: s.resolvedPerformanceMode
    });
    set({ theme });
  },
  setDensity: (density) => set({ density }),
  setAccentPreset: (accentPreset) => {
    const s = get();
    applySurfaceCraftAttributes({
      theme: s.theme,
      accentPreset,
      surfaceEffectsEnabled: s.surfaceEffectsEnabled,
      surfaceDepth: s.surfaceDepth,
      resolvedPerformanceMode: s.resolvedPerformanceMode
    });
    set({ accentPreset });
  },
  setSurfaceEffectsEnabled: (surfaceEffectsEnabled) => {
    const s = get();
    applySurfaceCraftAttributes({
      theme: s.theme,
      accentPreset: s.accentPreset,
      surfaceEffectsEnabled,
      surfaceDepth: s.surfaceDepth,
      resolvedPerformanceMode: s.resolvedPerformanceMode
    });
    set({ surfaceEffectsEnabled });
  },
  setSurfaceDepth: (surfaceDepth) => {
    const clamped = Math.max(0, Math.min(100, Math.round(surfaceDepth)));
    const s = get();
    applySurfaceCraftAttributes({
      theme: s.theme,
      accentPreset: s.accentPreset,
      surfaceEffectsEnabled: s.surfaceEffectsEnabled,
      surfaceDepth: clamped,
      resolvedPerformanceMode: s.resolvedPerformanceMode
    });
    set({ surfaceDepth: clamped });
  },
  setPerformanceMode: (mode) => {
    const s = get();
    const resolved = resolvePerformanceMode(mode, s.lowFpsDetected);
    applyPerformanceAttributes(resolved);
    applySurfaceCraftAttributes({
      theme: s.theme,
      accentPreset: s.accentPreset,
      surfaceEffectsEnabled: s.surfaceEffectsEnabled,
      surfaceDepth: s.surfaceDepth,
      resolvedPerformanceMode: resolved
    });
    set({ performanceMode: mode, resolvedPerformanceMode: resolved });
  },
  reportLowFps: (isLow) => {
    const s = get();
    if (s.lowFpsDetected === isLow) return;
    const resolved = resolvePerformanceMode(s.performanceMode, isLow);
    applyPerformanceAttributes(resolved);
    applySurfaceCraftAttributes({
      theme: s.theme,
      accentPreset: s.accentPreset,
      surfaceEffectsEnabled: s.surfaceEffectsEnabled,
      surfaceDepth: s.surfaceDepth,
      resolvedPerformanceMode: resolved
    });
    set({ lowFpsDetected: isLow, resolvedPerformanceMode: resolved });
  },
  applySettingsAppearance: (settings) => {
    const resolved = resolvePerformanceMode(settings.performanceMode ?? 'auto', get().lowFpsDetected);
    const theme = settings.theme === 'light' ? 'light' : 'dark';
    const accentPreset = settings.accentPreset ?? 'cobalt';
    const surfaceEffectsEnabled = settings.surfaceEffectsEnabled ?? true;
    const surfaceDepth = settings.surfaceDepth ?? 35;

    const root = document.documentElement;
    root.classList.remove('dark', 'light');
    root.classList.add(theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', theme === 'dark' ? '#07080A' : '#F6F7F9');

    applyPerformanceAttributes(resolved);
    applySurfaceCraftAttributes({
      theme,
      accentPreset,
      surfaceEffectsEnabled,
      surfaceDepth,
      resolvedPerformanceMode: resolved
    });

    set({
      theme,
      density: settings.density,
      performanceMode: settings.performanceMode ?? 'auto',
      resolvedPerformanceMode: resolved,
      accentPreset,
      surfaceEffectsEnabled,
      surfaceDepth,
      sidebarCollapsed: Boolean(settings.railCollapsed)
    });
  }
}));
