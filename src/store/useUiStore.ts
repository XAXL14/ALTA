import { create } from 'zustand';
import type { AppView, PerformanceMode } from '@/types/models';
import { getTodayISO } from '@/utils/jalaliDate';
import {
  applyPerformanceAttributes,
  detectPrefersReducedMotion,
  resolvePerformanceMode
} from '@/utils/performanceMode';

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
  performanceMode: PerformanceMode;
  resolvedPerformanceMode: 'quality' | 'performance';
  reducedMotion: boolean;
  lowFpsDetected: boolean;

  setActiveView: (view: AppView) => void;
  setSelectedDateISO: (iso: string) => void;
  setWeeklyAnchorISO: (iso: string) => void;
  setMonthlyPeriod: (jy: number, jm: number) => void;
  toggleSidebar: () => void;
  openNewTaskInspector: (opts?: { dateISO?: string | null; startTime?: string | null }) => void;
  openEditTaskInspector: (taskId: string) => void;
  closeInspector: () => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setMorningPlanOpen: (open: boolean) => void;
  setShutdownOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  setTheme: (theme: 'dark' | 'light') => void;
  setDensity: (density: 'comfortable' | 'compact') => void;
  setPerformanceMode: (mode: PerformanceMode) => void;
  reportLowFps: (isLow: boolean) => void;
}

const initialPref: PerformanceMode = 'auto';
const initialResolved = resolvePerformanceMode(initialPref, false);
applyPerformanceAttributes(initialResolved);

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
  performanceMode: initialPref,
  resolvedPerformanceMode: initialResolved,
  reducedMotion: detectPrefersReducedMotion(),
  lowFpsDetected: false,

  setActiveView: (view) => set({ activeView: view }),
  setSelectedDateISO: (iso) => set({ selectedDateISO: iso }),
  setWeeklyAnchorISO: (iso) => set({ weeklyAnchorISO: iso }),
  setMonthlyPeriod: (jy, jm) => set({ monthlyJy: jy, monthlyJm: jm }),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),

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
    if (metaTheme) metaTheme.setAttribute('content', theme === 'dark' ? '#000000' : '#f4f4f5');
    set({ theme });
  },
  setDensity: (density) => set({ density }),
  setPerformanceMode: (mode) => {
    const resolved = resolvePerformanceMode(mode, get().lowFpsDetected);
    applyPerformanceAttributes(resolved);
    set({ performanceMode: mode, resolvedPerformanceMode: resolved });
  },
  reportLowFps: (isLow) => {
    if (get().lowFpsDetected === isLow) return;
    const resolved = resolvePerformanceMode(get().performanceMode, isLow);
    applyPerformanceAttributes(resolved);
    set({ lowFpsDetected: isLow, resolvedPerformanceMode: resolved });
  }
}));
