import { create } from 'zustand';
import { taskRepo, type TaskMutationResult } from '@/db/repositories/taskRepo';
import type { Task } from '@/types/models';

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

interface UndoStoreState {
  undoStack: UndoEntry[];
  redoStack: UndoEntry[];
  toasts: ToastItem[];

  pushToast: (message: string, variant?: ToastItem['variant'], undoEntryId?: string) => void;
  dismissToast: (id: string) => void;
  recordTaskMutation: (label: string, res: TaskMutationResult, showUndoToast?: boolean) => void;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
}

export const useUndoStore = create<UndoStoreState>((set, get) => ({
  undoStack: [],
  redoStack: [],
  toasts: [],

  pushToast: (message, variant = 'info', undoEntryId) => {
    const id = crypto.randomUUID();
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, message, variant, undoEntryId }] }));
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 4800);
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
    get().pushToast(`اعمال دوباره انجام شد: ${entry.label}`, 'info');
  }
}));

if (typeof window !== 'undefined') {
  window.addEventListener('alta:db-error', (ev) => {
    const detail = (ev as CustomEvent<string>).detail;
    if (detail) {
      useUndoStore.getState().pushToast(detail, 'danger');
    }
  });
}
