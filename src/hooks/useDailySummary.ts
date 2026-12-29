import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { settingsRepo } from '@/db/repositories/exportImportRepo';
import { habitRepo } from '@/db/repositories/habitRepo';
import { pomodoroRepo } from '@/db/repositories/pomodoroRepo';
import { getProjectedTasksForDate } from '@/engines/recurrenceEngine';
import { useTasksForDateAndInbox } from '@/hooks/useScopedTasks';
import { mergeTasksWithOptimistic, useOptimisticStore } from '@/store/useOptimisticStore';
import type { Task } from '@/types/models';
import { getTodayISO } from '@/utils/jalaliDate';

export interface DailySummaryMetrics {
  dateISO: string;
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  taskProgressPct: number;
  scheduledMinutes: number;
  capacityMinutes: number;
  capacityPct: number;
  focusMinutes: number;
  focusTargetMinutes: number;
  focusProgressPct: number;
  habitsTotal: number;
  habitsCompleted: number;
  habitsProgressPct: number;
  inboxPending: number;
}

export function useDailySummary(dateISO = getTodayISO(), prefetchedTasks?: Task[]): DailySummaryMetrics {
  const patches = useOptimisticStore((s) => s.patches);
  const queried = useTasksForDateAndInbox(dateISO, !prefetchedTasks);
  const scopedTasks = useMemo(
    () =>
      prefetchedTasks
        ? mergeTasksWithOptimistic(
            prefetchedTasks,
            patches,
            (t) => Boolean(t.rrule || t.dateISO === dateISO || t.dateISO === null)
          )
        : queried,
    [prefetchedTasks, patches, dateISO, queried]
  );
  const habits = useLiveQuery(() => habitRepo.listActive(), [], []);
  const dayLogs = useLiveQuery(() => pomodoroRepo.listForRange(dateISO, dateISO), [dateISO], []);
  const settings = useLiveQuery(() => settingsRepo.get(), []);

  return useMemo(() => {
    const dayTasks = getProjectedTasksForDate(scopedTasks, dateISO);
    const totalTasks = dayTasks.length;
    const completedTasks = dayTasks.filter((t) => t.completed).length;
    const pendingTasks = totalTasks - completedTasks;
    const taskProgressPct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

    const scheduledMinutes = dayTasks
      .filter((t) => !t.completed)
      .reduce((sum, t) => sum + t.estimatedMinutes, 0);
    const capacityMinutes = (settings?.dailyCapacityHours ?? 7) * 60;
    const capacityPct = Math.min(100, Math.round((scheduledMinutes / Math.max(60, capacityMinutes)) * 100));

    const focusMinutes = dayLogs.reduce((sum, l) => sum + l.minutes, 0);
    const focusTargetMinutes = 120;
    const focusProgressPct = Math.min(100, Math.round((focusMinutes / focusTargetMinutes) * 100));

    const habitsTotal = habits.length;
    const habitsCompleted = habits.filter((h) => (h.completedDates ?? []).includes(dateISO)).length;
    const habitsProgressPct = habitsTotal > 0 ? Math.round((habitsCompleted / habitsTotal) * 100) : 0;

    const inboxPending = scopedTasks.filter(
      (t) => !t.deletedAt && !t.rrule && t.dateISO === null && !t.completed
    ).length;

    return {
      dateISO,
      totalTasks,
      completedTasks,
      pendingTasks,
      taskProgressPct,
      scheduledMinutes,
      capacityMinutes,
      capacityPct,
      focusMinutes,
      focusTargetMinutes,
      focusProgressPct,
      habitsTotal,
      habitsCompleted,
      habitsProgressPct,
      inboxPending
    };
  }, [scopedTasks, habits, dayLogs, settings?.dailyCapacityHours, dateISO]);
}
