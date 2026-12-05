import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { taskRepo } from '@/db/repositories/taskRepo';
import { mergeTasksWithOptimistic, useOptimisticStore } from '@/store/useOptimisticStore';
import type { Task } from '@/types/models';

export function useTasksForDateAndInbox(dateISO: string, enabled = true): Task[] {
  const base = useLiveQuery(
    () => (enabled && dateISO ? taskRepo.listForDateAndInbox(dateISO) : Promise.resolve([])),
    [dateISO, enabled],
    [],
  );
  const patches = useOptimisticStore((s) => s.patches);
  return useMemo(
    () =>
      mergeTasksWithOptimistic(
        base,
        patches,
        (t) => Boolean(t.rrule || t.dateISO === dateISO || t.dateISO === null)
      ),
    [base, patches, dateISO]
  );
}

export function useTasksForRangeAndInbox(startISO: string, endISO: string): Task[] {
  const base = useLiveQuery(
    () => taskRepo.listForRangeAndInbox(startISO, endISO),
    [startISO, endISO],
    []
  );
  const patches = useOptimisticStore((s) => s.patches);
  return useMemo(
    () =>
      mergeTasksWithOptimistic(
        base,
        patches,
        (t) =>
          Boolean(
            t.rrule ||
              t.dateISO === null ||
              (t.dateISO >= startISO && t.dateISO <= endISO)
          )
      ),
    [base, patches, startISO, endISO]
  );
}

export function useTasksForRange(startISO: string, endISO: string): Task[] {
  const base = useLiveQuery(
    () => taskRepo.listForDateRange(startISO, endISO),
    [startISO, endISO],
    []
  );
  const patches = useOptimisticStore((s) => s.patches);
  return useMemo(
    () =>
      mergeTasksWithOptimistic(
        base,
        patches,
        (t) => Boolean(t.rrule || (t.dateISO && t.dateISO >= startISO && t.dateISO <= endISO))
      ),
    [base, patches, startISO, endISO]
  );
}

export function usePendingTasks(limit = 500): Task[] {
  const base = useLiveQuery(() => taskRepo.listPendingActive(limit), [limit], []);
  const patches = useOptimisticStore((s) => s.patches);
  return useMemo(
    () => mergeTasksWithOptimistic(base, patches, (t) => !t.completed),
    [base, patches]
  );
}
