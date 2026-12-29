import { computeLifeBalance } from '@/engines/intelligence/lifeBalanceEngine';
import { getProjectedTasksForDate } from '@/engines/recurrenceEngine';
import type { Category, Habit, PomodoroLog, Task } from '@/types/models';
import { formatJalaliMonthDay, getLastNDaysISO, getTodayISO, getWeekdayFull } from '@/utils/jalaliDate';
import { formatMinutesPersian, toPersianDigits } from '@/utils/persianDigits';

export interface WeeklyIntelligenceReport {
  startISO: string;
  endISO: string;
  plannedCount: number;
  completedCount: number;
  completionRatePct: number;
  focusMinutes: number;
  rolloverTotal: number;
  bestDayLabel: string | null;
  weakestPillarName: string | null;
  highlights: string[];
  markdown: string;
}

export function generateWeeklyIntelligenceReport(params: {
  tasks: Task[];
  categories: Category[];
  habits: Habit[];
  logs: PomodoroLog[];
  todayISO?: string;
}): WeeklyIntelligenceReport {
  const { tasks, categories, habits, logs, todayISO = getTodayISO() } = params;
  const days = getLastNDaysISO(7, todayISO);
  const startISO = days[0];
  const endISO = days[days.length - 1];

  let plannedCount = 0;
  let completedCount = 0;
  let rolloverTotal = 0;
  let bestDayLabel: string | null = null;
  let bestDayScore = -1;

  for (const iso of days) {
    const projected = getProjectedTasksForDate(tasks, iso);
    const done = projected.filter((t) => t.completed);
    plannedCount += projected.length;
    completedCount += done.length;
    for (const t of projected) {
      rolloverTotal += t.rolloverCount || 0;
    }
    if (done.length > bestDayScore) {
      bestDayScore = done.length;
      bestDayLabel = `${getWeekdayFull(iso)} (${formatJalaliMonthDay(iso)})`;
    }
  }

  const completionRatePct = plannedCount > 0 ? Math.round((completedCount / plannedCount) * 100) : 0;
  const focusMinutes = logs
    .filter((l) => !l.deletedAt && l.dateISO >= startISO && l.dateISO <= endISO)
    .reduce((sum, l) => sum + l.minutes, 0);

  const balance = computeLifeBalance({ categories, tasks, habits, logs, todayISO, lookbackDays: 7 });
  const weakestPillarName = balance.weakestPillar?.subject ?? null;

  const highlights: string[] = [
    `نرخ تکمیل کارهای هفته: ${toPersianDigits(completionRatePct)}٪ (${toPersianDigits(completedCount)} از ${toPersianDigits(plannedCount)} کار)`,
    `مجموع تمرکز ثبت‌شده در پومودورو: ${formatMinutesPersian(focusMinutes)}`,
    bestDayLabel
      ? `پربازده‌ترین روز هفته: ${bestDayLabel} با ${toPersianDigits(Math.max(0, bestDayScore))} کار تکمیل‌شده`
      : 'داده‌ای برای انتخاب روز برتر ثبت نشده است'
  ];

  if (weakestPillarName) {
    highlights.push(`دستهٔ نیازمند توجه بیشتر در توازن زندگی: «${weakestPillarName}»`);
  }
  if (rolloverTotal > 0) {
    highlights.push(`مجموع انتقال کارهای معوقه: ${toPersianDigits(rolloverTotal)} بار`);
  }

  const markdown = [
    `# گزارش هفتگی ALTA`,
    `> بازهٔ زمانی: ${formatJalaliMonthDay(startISO)} تا ${formatJalaliMonthDay(endISO)}`,
    '',
    '## شاخص‌های کلیدی عملکرد',
    `- نرخ تکمیل: **${toPersianDigits(completionRatePct)}٪** (${toPersianDigits(completedCount)} از ${toPersianDigits(plannedCount)} کار)`,
    `- زمان تمرکز عمیق: **${formatMinutesPersian(focusMinutes)}**`,
    `- شاخص توازن زندگی: **${toPersianDigits(balance.balanceIndex)}٪**`,
    `- انتقال کارهای معوقه: **${toPersianDigits(rolloverTotal)} بار**`,
    '',
    '## نکات و پیشنهادهای تحلیلی',
    ...highlights.map((h) => `- ${h}`),
    '',
    '## وضعیت ستون‌های زندگی (۱۴ روزه و هفتگی)',
    ...balance.pillars.map(
      (p) => `- **${p.subject}**: امتیاز ${toPersianDigits(p.score)}٪ (${toPersianDigits(p.completedTasks)} کار، ${formatMinutesPersian(p.focusMinutes)} تمرکز)`
    )
  ].join('\n');

  return {
    startISO,
    endISO,
    plannedCount,
    completedCount,
    completionRatePct,
    focusMinutes,
    rolloverTotal,
    bestDayLabel,
    weakestPillarName,
    highlights,
    markdown
  };
}
