import { create } from 'zustand';
import type { Task } from '@/types/models';

interface OptimisticStoreState {
  patches: Record<string, Task | null>;
  applyOptimistic: (tasks: Task[]) => Record<string, Task | null | undefined>;
  applyOptimisticDelete: (ids: string[]) => Record<string, Task | null | undefined>;
  clearOptimistic: (ids: string[]) => void;
  rollbackOptimistic: (previous: Record<string, Task | null | undefined>) => void;
}

export const useOptimisticStore = create<OptimisticStoreState>((set, get) => ({
  patches: {},

  applyOptimistic: (tasks) => {
    const prev: Record<string, Task | null | undefined> = {};
    const current = get().patches;
    const next = { ...current };
    for (const task of tasks) {
      prev[task.id] = Object.prototype.hasOwnProperty.call(current, task.id)
        ? current[task.id]
        : undefined;
      next[task.id] = task;
    }
    set({ patches: next });
    return prev;
  },

  applyOptimisticDelete: (ids) => {
    const prev: Record<string, Task | null | undefined> = {};
    const current = get().patches;
    const next = { ...current };
    for (const id of ids) {
      prev[id] = Object.prototype.hasOwnProperty.call(current, id) ? current[id] : undefined;
      next[id] = null;
    }
    set({ patches: next });
    return prev;
  },

  clearOptimistic: (ids) => {
    if (ids.length === 0) return;
    set((state) => {
      let changed = false;
      const next = { ...state.patches };
      for (const id of ids) {
        if (Object.prototype.hasOwnProperty.call(next, id)) {
          delete next[id];
          changed = true;
        }
      }
      return changed ? { patches: next } : state;
    });
  },

  rollbackOptimistic: (previous) => {
    set((state) => {
      const next = { ...state.patches };
      for (const [id, val] of Object.entries(previous)) {
        if (val === undefined) {
          delete next[id];
        } else {
          next[id] = val;
        }
      }
      return { patches: next };
    });
  }
}));

export function mergeTasksWithOptimistic(
  baseRows: Task[],
  patches: Record<string, Task | null>,
  matchesScope?: (task: Task) => boolean
): Task[] {
  const keys = Object.keys(patches);
  if (keys.length === 0) return baseRows;

  const seen = new Set<string>();
  const merged: Task[] = [];

  for (const row of baseRows) {
    seen.add(row.id);
    if (Object.prototype.hasOwnProperty.call(patches, row.id)) {
      const patched = patches[row.id];
      if (patched && !patched.deletedAt && (!matchesScope || matchesScope(patched))) {
        merged.push(patched);
      }
    } else if (!row.deletedAt) {
      merged.push(row);
    }
  }

  for (const id of keys) {
    if (seen.has(id)) continue;
    const patched = patches[id];
    if (patched && !patched.deletedAt && (!matchesScope || matchesScope(patched))) {
      merged.push(patched);
    }
  }

  return merged;
}
