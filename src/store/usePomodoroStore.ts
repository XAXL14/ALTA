import { create } from 'zustand';
import { pomodoroRepo } from '@/db/repositories/pomodoroRepo';
import { useNotificationStore } from '@/store/useNotificationStore';
import { useUndoStore } from '@/store/useUndoStore';
import type { AmbientSoundMode } from '@/types/models';
import { audioSynth } from '@/utils/audioSynth';
import { getTodayISO } from '@/utils/jalaliDate';
import { toPersianDigits } from '@/utils/persianDigits';
import { sendNativeNotification } from '@/utils/platform';

export type PomodoroMode = 'work' | 'shortBreak' | 'longBreak';
export type PomodoroStatus = 'idle' | 'running' | 'paused';

interface PomodoroStoreState {
  pomoMode: PomodoroMode;
  pomoStatus: PomodoroStatus;
  pomoDurationMinutes: number;
  pomoRemainingMs: number;
  pomoEndTimestampMs: number | null;
  pomoLinkedTaskId: string | null;
  pomoAmbient: AmbientSoundMode;
  pomoVolume: number;
  pomoSoundChimeEnabled: boolean;
  pomoWorkDefaults: { work: number; shortBreak: number; longBreak: number };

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
  setPomoVolume: (volume: number) => void;
  startPomodoro: () => void;
  pausePomodoro: () => void;
  resetPomodoro: () => void;
  tickPomodoro: () => Promise<void>;
}

export const usePomodoroStore = create<PomodoroStoreState>((set, get) => ({
  pomoMode: 'work',
  pomoStatus: 'idle',
  pomoDurationMinutes: 25,
  pomoRemainingMs: 25 * 60 * 1000,
  pomoEndTimestampMs: null,
  pomoLinkedTaskId: null,
  pomoAmbient: 'silent',
  pomoVolume: 0.75,
  pomoSoundChimeEnabled: true,
  pomoWorkDefaults: { work: 25, shortBreak: 5, longBreak: 15 },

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
      audioSynth.setVolume(get().pomoVolume);
      audioSynth.setAmbientMode(mode);
    } else {
      audioSynth.stopAmbient();
    }
  },

  setPomoVolume: (volume) => {
    const clamped = Math.max(0, Math.min(1, volume));
    audioSynth.setVolume(clamped);
    set({ pomoVolume: clamped });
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

    audioSynth.stopAmbient();
    audioSynth.playCompletionChime(state.pomoSoundChimeEnabled);

    const mins = state.pomoDurationMinutes;
    const pushToast = useUndoStore.getState().pushToast;
    if (state.pomoMode === 'work') {
      await pomodoroRepo.logSession({
        taskId: state.pomoLinkedTaskId,
        categoryId: null,
        minutes: mins,
        dateISO: getTodayISO()
      });
      const doneMsg = `جلسه ${toPersianDigits(mins)} دقیقه‌ای تمرکز با موفقیت ثبت شد.`;
      pushToast(doneMsg, 'success');
      useNotificationStore.getState().pushNotification({
        title: 'پایان جلسه تمرکز پومودورو',
        body: doneMsg,
        kind: 'success'
      });
      void sendNativeNotification('پایان جلسهٔ تمرکز در ALTA', doneMsg);
    } else {
      const breakMsg = 'زمان استراحت به پایان رسید. می‌توانید جلسهٔ تازهٔ تمرکز را آغاز کنید.';
      pushToast(breakMsg, 'info');
      void sendNativeNotification('پایان استراحت در ALTA', breakMsg);
    }

    set({
      pomoStatus: 'idle',
      pomoRemainingMs: mins * 60 * 1000,
      pomoEndTimestampMs: null
    });
  }
}));
