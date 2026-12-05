import {
  buildYearlyContributionGrid,
  computePeriodComparison,
  getHabitStats,
  type HeatmapDayCell,
  type PeriodComparisonSummary
} from '@/engines/habitEngine';
import { getProjectedTasksForRange } from '@/engines/recurrenceEngine';
import type { Category, Habit, PomodoroLog, ProjectedTask, Task } from '@/types/models';
import {
  formatJalaliMonthDay,
  getLastNDaysISO,
  getWeekdayFull
} from '@/utils/jalaliDate';

export interface AnalyticsDailyPoint {
  dateISO: string;
  name: string;
  fullLabel: string;
  انجام‌شده: number;
  کل: number;
}

export interface CategoryEstVsActualPoint {
  name: string;
  fullName: string;
  تخمینی: number;
  واقعی: number;
}

export interface DonutCategoryPoint {
  id: string;
  name: string;
  color: string;
  value: number;
}

export interface AnalyticsBundleResult {
  completionRate: number;
  completed7: number;
  planned7: number;
  totalFocusMinutes7: number;
  bestStreak: number;
  activeHabitCount: number;
  topCategoryId: string | null;
  dailySeries: AnalyticsDailyPoint[];
  categoryEstimateVsActual: CategoryEstVsActualPoint[];
  donutBreakdown: DonutCategoryPoint[];
  donutTotalMinutes: number;
  yearlyGrid: HeatmapDayCell[][];
  periodComparison: PeriodComparisonSummary;
}

export function computeRangeProjections(params: {
  tasks: Task[];
  startISO: string;
  endISO: string;
}): Array<[string, ProjectedTask[]]> {
  const map = getProjectedTasksForRange(params.tasks, params.startISO, params.endISO);
  return Array.from(map.entries());
}

export function computeAnalyticsBundle(params: {
  tasks: Task[];
  categories: Category[];
  habits: Habit[];
  logs: PomodoroLog[];
  todayISO: string;
  rangeDays?: number;
}): AnalyticsBundleResult {
  const { tasks, categories, habits, logs, todayISO, rangeDays = 7 } = params;
  const lastDays = getLastNDaysISO(rangeDays, todayISO);
  const startISO = lastDays[0];
  const endISO = lastDays[lastDays.length - 1];

  const rangeMap = getProjectedTasksForRange(tasks, startISO, endISO);

  let comp = 0;
  let plan = 0;
  const daily: AnalyticsDailyPoint[] = [];
  const estByCat = new Map<string, number>();
  const doneCountByCat = new Map<string, number>();

  for (const dayISO of lastDays) {
    const dayTasks = rangeMap.get(dayISO) ?? [];
    const done = dayTasks.filter((t) => t.completed);
    comp += done.length;
    plan += dayTasks.length;

    daily.push({
      dateISO: dayISO,
      name: getWeekdayFull(dayISO),
      fullLabel: `${getWeekdayFull(dayISO)} (${formatJalaliMonthDay(dayISO)})`,
      انجام‌شده: done.length,
      کل: dayTasks.length
    });

    for (const t of dayTasks) {
      estByCat.set(t.categoryId, (estByCat.get(t.categoryId) ?? 0) + t.estimatedMinutes);
      if (t.completed) {
        doneCountByCat.set(t.categoryId, (doneCountByCat.get(t.categoryId) ?? 0) + 1);
      }
    }
  }

  const logsInRange = logs.filter((l) => !l.deletedAt && l.dateISO >= startISO && l.dateISO <= endISO);
  const actualByCat = new Map<string, number>();
  let totalFocus = 0;

  for (const l of logsInRange) {
    totalFocus += l.minutes;
    const cid = l.categoryId ?? categories[0]?.id;
    if (cid) actualByCat.set(cid, (actualByCat.get(cid) ?? 0) + l.minutes);
  }

  let maxStreak = 0;
  let activeHabits = 0;
  for (const h of habits) {
    if (h.deletedAt) continue;
    const st = getHabitStats(h, todayISO);
    if (st.currentStreak > 0) activeHabits += 1;
    if (st.currentStreak > maxStreak) maxStreak = st.currentStreak;
  }

  const estVsAct: CategoryEstVsActualPoint[] = categories.map((cat) => ({
    name: cat.name.split(' ')[0] ?? cat.name,
    fullName: cat.name,
    تخمینی: estByCat.get(cat.id) ?? 0,
    واقعی: actualByCat.get(cat.id) ?? 0
  }));

  const useFocusForDonut = totalFocus > 0;
  const sourceMap = useFocusForDonut ? actualByCat : doneCountByCat;
  const rawDonut: DonutCategoryPoint[] = categories
    .map((cat) => ({
      id: cat.id,
      name: cat.name,
      color: cat.color,
      value: sourceMap.get(cat.id) ?? 0
    }))
    .filter((item) => item.value > 0);

  const donutTotal = rawDonut.reduce((s, d) => s + d.value, 0);
  const topItem = [...rawDonut].sort((a, b) => b.value - a.value)[0];
  const yearlyGrid = buildYearlyContributionGrid(habits, tasks, logs, todayISO);
  const periodComparison = computePeriodComparison(habits, tasks, logs, todayISO, 30);

  return {
    completionRate: plan > 0 ? Math.round((comp / plan) * 100) : 0,
    completed7: comp,
    planned7: plan,
    totalFocusMinutes7: totalFocus,
    bestStreak: maxStreak,
    activeHabitCount: activeHabits,
    topCategoryId: topItem?.id ?? null,
    dailySeries: daily,
    categoryEstimateVsActual: estVsAct,
    donutBreakdown: rawDonut,
    donutTotalMinutes: donutTotal,
    yearlyGrid,
    periodComparison
  };
}
