import { create } from 'zustand';
import { pomodoroRepo } from '@/db/repositories/pomodoroRepo';
import { taskRepo, type TaskMutationResult } from '@/db/repositories/taskRepo';
import type { AmbientSoundMode, AppView, SmartFilterRule, Task } from '@/types/models';
import { audioSynth } from '@/utils/audioSynth';
import { getTodayISO } from '@/utils/jalaliDate';
import { toPersianDigits } from '@/utils/persianDigits';
import { sendNativeNotification } from '@/utils/platform';

export type PomodoroMode = 'work' | 'shortBreak' | 'longBreak';
export type PomodoroStatus = 'idle' | 'running' | 'paused';

export interface UndoEntry {
  id: string;
  label: string;
  before: Task | null;
  after: Task | null;
}

export interface ToastItem {
  id: string;
  message: string;
  variant: 'info' | 'success' | 'warning' | 'danger';
  undoEntryId?: string;
}

interface AppStoreState {
  activeView: AppView;
  selectedDateISO: string;
  weeklyAnchorISO: string;
  monthlyJy: number | null;
  monthlyJm: number | null;
  sidebarCollapsed: boolean;
  activeCategoryFilterId: string | null;
  activeProjectId: string | null;
  activeSmartFilterRule: SmartFilterRule | null;
  searchQuery: string;
  calendarVisibleCategories: string[]; // empty means show all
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

  undoStack: UndoEntry[];
  redoStack: UndoEntry[];
  toasts: ToastItem[];

  // Drift-free Pomodoro runtime
  pomoMode: PomodoroMode;
  pomoStatus: PomodoroStatus;
  pomoDurationMinutes: number;
  pomoRemainingMs: number;
  pomoEndTimestampMs: number | null;
  pomoLinkedTaskId: string | null;
  pomoAmbient: AmbientSoundMode;
  pomoSoundChimeEnabled: boolean;
  pomoWorkDefaults: { work: number; shortBreak: number; longBreak: number };

  setActiveView: (view: AppView) => void;
  setSelectedDateISO: (iso: string) => void;
  setWeeklyAnchorISO: (iso: string) => void;
  setMonthlyPeriod: (jy: number, jm: number) => void;
  toggleSidebar: () => void;
  setActiveCategoryFilterId: (id: string | null) => void;
  setActiveProjectId: (id: string | null) => void;
  setActiveSmartFilterRule: (rule: SmartFilterRule | null) => void;
  setSearchQuery: (q: string) => void;
  toggleCalendarCategory: (categoryId: string, allCategoryIds: string[]) => void;
  resetCalendarCategories: () => void;

  openNewTaskInspector: (opts?: { dateISO?: string | null; startTime?: string | null }) => void;
  openEditTaskInspector: (taskId: string) => void;
  closeInspector: () => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setMorningPlanOpen: (open: boolean) => void;
  setShutdownOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  setTheme: (theme: 'dark' | 'light') => void;
  setDensity: (density: 'comfortable' | 'compact') => void;

  pushToast: (message: string, variant?: ToastItem['variant'], undoEntryId?: string) => void;
  dismissToast: (id: string) => void;

  recordTaskMutation: (label: string, res: TaskMutationResult, showUndoToast?: boolean) => void;
  undo: () => Promise<void>;
  redo: () => Promise<void>;

  syncPomodoroSettings: (opts: {
    work: number;
    shortBreak: number;
    longBreak: number;
    ambient: AmbientSoundMode;
    chime: boolean;
  }) => void;
  setPomoMode: (mode: PomodoroMode) => void;
  setPomoCustomMinutes: (minutes: number) => void;
  setPomoLinkedTask: (taskId: string | null) => void;
  setPomoAmbient: (mode: AmbientSoundMode) => void;
  startPomodoro: () => void;
  pausePomodoro: () => void;
  resetPomodoro: () => void;
  tickPomodoro: () => Promise<void>;
}

export const useAppStore = create<AppStoreState>((set, get) => ({
  activeView: 'today',
  selectedDateISO: getTodayISO(),
  weeklyAnchorISO: getTodayISO(),
  monthlyJy: null,
  monthlyJm: null,
  sidebarCollapsed: false,
  activeCategoryFilterId: null,
  activeProjectId: null,
  activeSmartFilterRule: null,
  searchQuery: '',
  calendarVisibleCategories: [],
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

  undoStack: [],
  redoStack: [],
  toasts: [],

  pomoMode: 'work',
  pomoStatus: 'idle',
  pomoDurationMinutes: 25,
  pomoRemainingMs: 25 * 60 * 1000,
  pomoEndTimestampMs: null,
  pomoLinkedTaskId: null,
  pomoAmbient: 'silent',
  pomoSoundChimeEnabled: true,
  pomoWorkDefaults: { work: 25, shortBreak: 5, longBreak: 15 },

  setActiveView: (view) => set({ activeView: view }),
  setSelectedDateISO: (iso) => set({ selectedDateISO: iso }),
  setWeeklyAnchorISO: (iso) => set({ weeklyAnchorISO: iso }),
  setMonthlyPeriod: (jy, jm) => set({ monthlyJy: jy, monthlyJm: jm }),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setActiveCategoryFilterId: (id) =>
    set({ activeCategoryFilterId: id, activeProjectId: null, activeSmartFilterRule: null }),
  setActiveProjectId: (id) =>
    set({ activeProjectId: id, activeCategoryFilterId: null, activeSmartFilterRule: null }),
  setActiveSmartFilterRule: (rule) =>
    set({ activeSmartFilterRule: rule, activeCategoryFilterId: null, activeProjectId: null }),
  setSearchQuery: (q) => set({ searchQuery: q }),

  toggleCalendarCategory: (categoryId, allCategoryIds) =>
    set((state) => {
      const base =
        state.calendarVisibleCategories.length === 0
          ? [...allCategoryIds]
          : [...state.calendarVisibleCategories];
      const exists = base.includes(categoryId);
      const next = exists ? base.filter((id) => id !== categoryId) : [...base, categoryId];
      if (next.length === 0 || next.length === allCategoryIds.length) {
        return { calendarVisibleCategories: [] };
      }
      return { calendarVisibleCategories: next };
    }),
  resetCalendarCategories: () => set({ calendarVisibleCategories: [] }),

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
    if (metaTheme) metaTheme.setAttribute('content', theme === 'dark' ? '#09090b' : '#f4f4f5');
    set({ theme });
  },
  setDensity: (density) => set({ density }),

  pushToast: (message, variant = 'info', undoEntryId) => {
    const id = crypto.randomUUID();
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, message, variant, undoEntryId }] }));
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 4500);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  recordTaskMutation: (label, res, showUndoToast = true) => {
    const entry: UndoEntry = {
      id: crypto.randomUUID(),
      label,
      before: res.before ? structuredClone(res.before) : null,
      after: structuredClone(res.task)
    };
    set((s) => ({
      undoStack: [...s.undoStack.slice(-29), entry],
      redoStack: []
    }));
    if (showUndoToast) {
      get().pushToast(label, 'success', entry.id);
    }
  },

  undo: async () => {
    const { undoStack } = get();
    if (undoStack.length === 0) return;
    const entry = undoStack[undoStack.length - 1];
    await taskRepo.restoreSnapshot(entry.before, entry.after?.id);
    set((s) => ({
      undoStack: s.undoStack.slice(0, -1),
      redoStack: [...s.redoStack, entry]
    }));
    get().pushToast(`بازگردانی انجام شد: ${entry.label}`, 'info');
  },

  redo: async () => {
    const { redoStack } = get();
    if (redoStack.length === 0) return;
    const entry = redoStack[redoStack.length - 1];
    await taskRepo.restoreSnapshot(entry.after, entry.before?.id);
    set((s) => ({
      redoStack: s.redoStack.slice(0, -1),
      undoStack: [...s.undoStack, entry]
    }));
    get().pushToast(`اعمال مجدد: ${entry.label}`, 'info');
  },

  syncPomodoroSettings: ({ work, shortBreak, longBreak, ambient, chime }) => {
    const state = get();
    const nextDefaults = { work, shortBreak, longBreak };
    const nextMins = nextDefaults[state.pomoMode];
    const shouldResetDuration = state.pomoStatus === 'idle';
    set({
      pomoWorkDefaults: nextDefaults,
      pomoAmbient: ambient,
      pomoSoundChimeEnabled: chime,
      ...(shouldResetDuration
        ? {
            pomoDurationMinutes: nextMins,
            pomoRemainingMs: nextMins * 60 * 1000
          }
        : {})
    });
  },

  setPomoMode: (mode) => {
    const mins = get().pomoWorkDefaults[mode];
    set({
      pomoMode: mode,
      pomoStatus: 'idle',
      pomoDurationMinutes: mins,
      pomoRemainingMs: mins * 60 * 1000,
      pomoEndTimestampMs: null
    });
  },

  setPomoCustomMinutes: (minutes) => {
    const clamped = Math.max(1, Math.min(180, Math.round(minutes)));
    set({
      pomoStatus: 'idle',
      pomoDurationMinutes: clamped,
      pomoRemainingMs: clamped * 60 * 1000,
      pomoEndTimestampMs: null
    });
  },

  setPomoLinkedTask: (taskId) => set({ pomoLinkedTaskId: taskId }),

  setPomoAmbient: (mode) => {
    set({ pomoAmbient: mode });
    if (get().pomoStatus === 'running') {
      audioSynth.setAmbientMode(mode);
    } else {
      audioSynth.stopAmbient();
    }
  },

  startPomodoro: () => {
    const { pomoStatus, pomoRemainingMs, pomoDurationMinutes, pomoAmbient } = get();
    if (pomoStatus === 'running') return;
    const ms = pomoRemainingMs > 0 ? pomoRemainingMs : pomoDurationMinutes * 60 * 1000;
    audioSynth.setAmbientMode(pomoAmbient);
    set({
      pomoStatus: 'running',
      pomoRemainingMs: ms,
      pomoEndTimestampMs: Date.now() + ms
    });
  },

  pausePomodoro: () => {
    const { pomoStatus, pomoEndTimestampMs } = get();
    if (pomoStatus !== 'running' || !pomoEndTimestampMs) return;
    audioSynth.stopAmbient();
    set({
      pomoStatus: 'paused',
      pomoRemainingMs: Math.max(0, pomoEndTimestampMs - Date.now()),
      pomoEndTimestampMs: null
    });
  },

  resetPomodoro: () => {
    const { pomoDurationMinutes } = get();
    audioSynth.stopAmbient();
    set({
      pomoStatus: 'idle',
      pomoRemainingMs: pomoDurationMinutes * 60 * 1000,
      pomoEndTimestampMs: null
    });
  },

  tickPomodoro: async () => {
    const state = get();
    if (state.pomoStatus !== 'running' || !state.pomoEndTimestampMs) return;
    const left = state.pomoEndTimestampMs - Date.now();
    if (left > 0) {
      set({ pomoRemainingMs: left });
      return;
    }

    // Session completed
    audioSynth.stopAmbient();
    audioSynth.playCompletionChime(state.pomoSoundChimeEnabled);

    const mins = state.pomoDurationMinutes;
    if (state.pomoMode === 'work') {
      await pomodoroRepo.logSession({
        taskId: state.pomoLinkedTaskId,
        categoryId: null,
        minutes: mins,
        dateISO: getTodayISO()
      });
      const doneMsg = `جلسه ${toPersianDigits(mins)} دقیقه‌ای تمرکز با موفقیت ثبت شد.`;
      state.pushToast(doneMsg, 'success');
      void sendNativeNotification('ALTA — پایان جلسه تمرکز', doneMsg);
    } else {
      const breakMsg = 'زمان استراحت به پایان رسید. آماده تمرکز مجدد!';
      state.pushToast(breakMsg, 'info');
      void sendNativeNotification('ALTA — پایان استراحت', breakMsg);
    }

    set({
      pomoStatus: 'idle',
      pomoRemainingMs: mins * 60 * 1000,
      pomoEndTimestampMs: null
    });
  }
}));
