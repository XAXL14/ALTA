import type { Habit, PomodoroLog, Task } from '@/types/models';
import { addDaysISO, diffDaysISO, getSatWeekIndex, getTodayISO } from '@/utils/jalaliDate';

export interface HabitStats {
  currentStreak: number;
  longestStreak: number;
  totalCompleted: number;
  last7Completed: number;
  weeklyProgressPct: number;
}

export interface HeatmapDayCell {
  dateISO: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
}

/**
 * Dynamically computes current consecutive days streak from completedDates[].
 * Never persists a static streak integer.
 */
export function calculateCurrentStreak(completedDates: string[], referenceISO = getTodayISO()): number {
  if (completedDates.length === 0) return 0;
  const set = new Set(completedDates);
  const yesterdayISO = addDaysISO(referenceISO, -1);

  let cursor: string | null = null;
  if (set.has(referenceISO)) {
    cursor = referenceISO;
  } else if (set.has(yesterdayISO)) {
    cursor = yesterdayISO;
  } else {
    return 0;
  }

  let streak = 0;
  while (set.has(cursor)) {
    streak += 1;
    cursor = addDaysISO(cursor, -1);
  }
  return streak;
}

export function calculateLongestStreak(completedDates: string[]): number {
  if (completedDates.length === 0) return 0;
  const sorted = Array.from(new Set(completedDates)).sort();
  let best = 1;
  let current = 1;

  for (let i = 1; i < sorted.length; i += 1) {
    if (diffDaysISO(sorted[i - 1], sorted[i]) === 1) {
      current += 1;
      if (current > best) best = current;
    } else {
      current = 1;
    }
  }
  return best;
}

export function getHabitStats(habit: Habit, referenceISO = getTodayISO()): HabitStats {
  const dates = Array.isArray(habit.completedDates) ? habit.completedDates : [];
  const set = new Set(dates);
  let last7Completed = 0;
  for (let i = 0; i < 7; i += 1) {
    if (set.has(addDaysISO(referenceISO, -i))) {
      last7Completed += 1;
    }
  }
  const target = Math.max(1, habit.targetDaysPerWeek);
  return {
    currentStreak: calculateCurrentStreak(dates, referenceISO),
    longestStreak: calculateLongestStreak(dates),
    totalCompleted: dates.length,
    last7Completed,
    weeklyProgressPct: Math.min(100, Math.round((last7Completed / target) * 100))
  };
}

/**
 * Builds a 52-week (~364-370 day) Saturday-aligned contribution heatmap grid
 * combining habit completions, completed tasks, and Pomodoro logs.
 */
export function buildYearlyContributionGrid(
  habits: Habit[],
  tasks: Task[],
  logs: PomodoroLog[],
  endISO = getTodayISO()
): HeatmapDayCell[][] {
  const countsByDate = new Map<string, number>();

  const increment = (iso: string, amount = 1) => {
    countsByDate.set(iso, (countsByDate.get(iso) ?? 0) + amount);
  };

  for (const habit of habits) {
    if (habit.deletedAt) continue;
    for (const d of habit.completedDates ?? []) {
      increment(d, 1);
    }
  }

  for (const task of tasks) {
    if (task.deletedAt) continue;
    if (task.rrule) {
      for (const [iso, done] of Object.entries(task.completions ?? {})) {
        if (done) increment(iso, 1);
      }
    } else if (task.completed && task.dateISO) {
      increment(task.dateISO, 1);
    }
  }

  for (const log of logs) {
    if (log.deletedAt) continue;
    increment(log.dateISO, 1);
  }

  const endSatIdx = getSatWeekIndex(endISO);
  // Start 51 full weeks prior to current week's Saturday
  const currentWeekSatISO = addDaysISO(endISO, -endSatIdx);
  const startISO = addDaysISO(currentWeekSatISO, -51 * 7);

  const weeks: HeatmapDayCell[][] = [];
  let cursor = startISO;

  for (let w = 0; w < 52; w += 1) {
    const col: HeatmapDayCell[] = [];
    for (let d = 0; d < 7; d += 1) {
      const count = cursor <= endISO ? (countsByDate.get(cursor) ?? 0) : 0;
      const level: 0 | 1 | 2 | 3 | 4 =
        count === 0 ? 0 : count === 1 ? 1 : count <= 3 ? 2 : count <= 5 ? 3 : 4;
      col.push({ dateISO: cursor, count, level });
      cursor = addDaysISO(cursor, 1);
    }
    weeks.push(col);
  }

  return weeks;
}

export interface PeriodComparisonSummary {
  windowDays: number;
  currentActivities: number;
  previousActivities: number;
  deltaPct: number;
  currentFocusMinutes: number;
  previousFocusMinutes: number;
  dailyBuckets: Array<{ label: string; جاری: number; قبلی: number }>;
}

/**
 * Compares two contiguous windows (e.g., last 30 days vs preceding 30 days)
 * for two-period heatmap activity comparison.
 */
export function computePeriodComparison(
  habits: Habit[],
  tasks: Task[],
  logs: PomodoroLog[],
  endISO = getTodayISO(),
  windowDays = 30
): PeriodComparisonSummary {
  const currStart = addDaysISO(endISO, -(windowDays - 1));
  const prevEnd = addDaysISO(currStart, -1);
  const prevStart = addDaysISO(prevEnd, -(windowDays - 1));

  const countByISO = new Map<string, number>();
  const bump = (iso: string | null | undefined) => {
    if (!iso || iso < prevStart || iso > endISO) return;
    countByISO.set(iso, (countByISO.get(iso) ?? 0) + 1);
  };

  for (const h of habits) {
    if (h.deletedAt) continue;
    for (const d of h.completedDates ?? []) bump(d);
  }
  for (const t of tasks) {
    if (t.deletedAt) continue;
    if (t.rrule) {
      for (const [d, done] of Object.entries(t.completions ?? {})) {
        if (done) bump(d);
      }
    } else if (t.completed && t.dateISO) {
      bump(t.dateISO);
    }
  }

  let currentFocusMinutes = 0;
  let previousFocusMinutes = 0;
  for (const l of logs) {
    if (l.deletedAt) continue;
    bump(l.dateISO);
    if (l.dateISO >= currStart && l.dateISO <= endISO) currentFocusMinutes += l.minutes;
    else if (l.dateISO >= prevStart && l.dateISO <= prevEnd) previousFocusMinutes += l.minutes;
  }

  let currentActivities = 0;
  let previousActivities = 0;
  const dailyBuckets: Array<{ label: string; جاری: number; قبلی: number }> = [];

  for (let i = 0; i < windowDays; i += 1) {
    const cISO = addDaysISO(currStart, i);
    const pISO = addDaysISO(prevStart, i);
    const cVal = countByISO.get(cISO) ?? 0;
    const pVal = countByISO.get(pISO) ?? 0;
    currentActivities += cVal;
    previousActivities += pVal;
    dailyBuckets.push({ label: `روز ${i + 1}`, جاری: cVal, قبلی: pVal });
  }

  const deltaPct =
    previousActivities === 0
      ? currentActivities > 0
        ? 100
        : 0
      : Math.round(((currentActivities - previousActivities) / previousActivities) * 100);

  return {
    windowDays,
    currentActivities,
    previousActivities,
    deltaPct,
    currentFocusMinutes,
    previousFocusMinutes,
    dailyBuckets
  };
}
