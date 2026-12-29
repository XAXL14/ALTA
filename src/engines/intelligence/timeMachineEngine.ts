import { getProjectedTasksForDate } from '@/engines/recurrenceEngine';
import type { DailyNote, Habit, PomodoroLog, ProjectedTask, Task } from '@/types/models';

export interface TimeMachineSnapshot {
  dateISO: string;
  tasks: ProjectedTask[];
  completedCount: number;
  totalCount: number;
  focusMinutes: number;
  completedHabits: string[];
  note: DailyNote | null;
}

export function buildHistoricalDaySnapshot(params: {
  dateISO: string;
  tasks: Task[];
  habits: Habit[];
  logs: PomodoroLog[];
  note: DailyNote | null;
}): TimeMachineSnapshot {
  const { dateISO, tasks, habits, logs, note } = params;
  const dayTasks = getProjectedTasksForDate(tasks, dateISO);
  const completedCount = dayTasks.filter((t) => t.completed).length;
  const focusMinutes = logs
    .filter((l) => !l.deletedAt && l.dateISO === dateISO)
    .reduce((sum, l) => sum + l.minutes, 0);
  const completedHabits = habits
    .filter((h) => !h.deletedAt && (h.completedDates ?? []).includes(dateISO))
    .map((h) => h.title);

  return {
    dateISO,
    tasks: dayTasks,
    completedCount,
    totalCount: dayTasks.length,
    focusMinutes,
    completedHabits,
    note
  };
}
