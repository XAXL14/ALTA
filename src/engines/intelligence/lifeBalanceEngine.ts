import { getProjectedTasksForRange } from '@/engines/recurrenceEngine';
import type { Category, Habit, PomodoroLog, Task } from '@/types/models';
import { addDaysISO, getTodayISO } from '@/utils/jalaliDate';

export interface LifeBalancePillar {
  categoryId: string;
  subject: string;
  color: string;
  score: number; // 0..100 normalized
  completedTasks: number;
  focusMinutes: number;
}

export interface LifeBalanceReport {
  pillars: LifeBalancePillar[];
  weakestPillar: LifeBalancePillar | null;
  strongestPillar: LifeBalancePillar | null;
  balanceIndex: number; // 0..100 uniformity score
}

export function computeLifeBalance(params: {
  categories: Category[];
  tasks: Task[];
  habits: Habit[];
  logs: PomodoroLog[];
  todayISO?: string;
  lookbackDays?: number;
}): LifeBalanceReport {
  const { categories, tasks, habits, logs, todayISO = getTodayISO(), lookbackDays = 14 } = params;
  if (categories.length === 0) {
    return { pillars: [], weakestPillar: null, strongestPillar: null, balanceIndex: 100 };
  }

  const startISO = addDaysISO(todayISO, -(lookbackDays - 1));
  const projectedMap = getProjectedTasksForRange(tasks, startISO, todayISO);

  const stats = new Map<string, { tasksDone: number; focusMins: number; habitHits: number }>();
  for (const c of categories) {
    stats.set(c.id, { tasksDone: 0, focusMins: 0, habitHits: 0 });
  }

  for (const list of projectedMap.values()) {
    for (const t of list) {
      if (!t.completed) continue;
      const bucket = stats.get(t.categoryId);
      if (bucket) bucket.tasksDone += 1;
    }
  }

  for (const l of logs) {
    if (l.deletedAt || l.dateISO < startISO || l.dateISO > todayISO || !l.categoryId) continue;
    const bucket = stats.get(l.categoryId);
    if (bucket) bucket.focusMins += l.minutes;
  }

  for (const h of habits) {
    if (h.deletedAt) continue;
    const bucket = stats.get(h.categoryId);
    if (!bucket) continue;
    for (const d of h.completedDates) {
      if (d >= startISO && d <= todayISO) bucket.habitHits += 1;
    }
  }

  const rawPoints = categories.map((cat) => {
    const s = stats.get(cat.id) ?? { tasksDone: 0, focusMins: 0, habitHits: 0 };
    const raw = s.tasksDone * 12 + s.focusMins * 0.4 + s.habitHits * 10;
    return { cat, s, raw };
  });

  const maxRaw = Math.max(25, ...rawPoints.map((p) => p.raw));

  const pillars: LifeBalancePillar[] = rawPoints.map((p) => ({
    categoryId: p.cat.id,
    subject: p.cat.name,
    color: p.cat.color,
    score: Math.min(100, Math.round((p.raw / maxRaw) * 100)),
    completedTasks: p.s.tasksDone,
    focusMinutes: p.s.focusMins
  }));

  const sorted = [...pillars].sort((a, b) => a.score - b.score);
  const weakestPillar = sorted[0] ?? null;
  const strongestPillar = sorted[sorted.length - 1] ?? null;

  const mean = pillars.reduce((s, p) => s + p.score, 0) / Math.max(1, pillars.length);
  const avgDev = pillars.reduce((s, p) => s + Math.abs(p.score - mean), 0) / Math.max(1, pillars.length);
  const balanceIndex = Math.max(0, Math.min(100, Math.round(100 - avgDev * 1.4)));

  return {
    pillars,
    weakestPillar,
    strongestPillar,
    balanceIndex
  };
}
