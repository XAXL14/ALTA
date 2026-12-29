import type { Task } from '@/types/models';
import { diffDaysISO, getTodayISO } from '@/utils/jalaliDate';

export type DeadlineRiskLevel = 'critical' | 'watch' | 'healthy';

export interface DeadlineRiskItem {
  taskId: string;
  title: string;
  dateISO: string;
  daysLeft: number;
  remainingMinutes: number;
  risk: DeadlineRiskLevel;
  reason: string;
}

export function evaluateDeadlineRisks(params: {
  tasks: Task[];
  todayISO?: string;
  dailyCapacityHours?: number;
  horizonDays?: number;
}): DeadlineRiskItem[] {
  const { tasks, todayISO = getTodayISO(), dailyCapacityHours = 7, horizonDays = 7 } = params;
  const dailyAvailMins = Math.max(60, dailyCapacityHours * 60);
  const risks: DeadlineRiskItem[] = [];

  for (const t of tasks) {
    if (t.deletedAt || t.completed || !t.dateISO || t.rrule) continue;
    const daysLeft = diffDaysISO(todayISO, t.dateISO);
    if (daysLeft < 0 || daysLeft > horizonDays) continue;

    const subs = t.subtasks ?? [];
    const totalSubs = subs.length;
    const doneSubs = subs.filter((s) => s.done).length;
    const ratioLeft = totalSubs > 0 ? Math.max(0.2, 1 - doneSubs / totalSubs) : 1;
    const remainingMinutes = Math.round(t.estimatedMinutes * ratioLeft);

    const effectiveDaysWindow = Math.max(1, daysLeft + 1);
    const ratioToCapacity = remainingMinutes / (effectiveDaysWindow * dailyAvailMins * 0.4);

    let risk: DeadlineRiskLevel = 'healthy';
    let reason = 'زمان‌بندی امن تا موعد تحویل';

    if ((daysLeft === 0 && !t.startTime && t.priority === 'high') || ratioToCapacity > 0.75 || t.rolloverCount >= 2) {
      risk = 'critical';
      reason =
        t.rolloverCount >= 2
          ? 'تأخیر مکرر — نیازمند تثبیت فوری زمان در امروز'
          : daysLeft === 0
            ? 'سررسید امروز است و هنوز بلوک زمانی ندارد'
            : 'حجم کار باقی‌مانده نسبت به روزهای مانده فشرده است';
    } else if (daysLeft <= 2 && t.priority !== 'low') {
      risk = 'watch';
      reason = 'نزدیک به سررسید؛ پیش‌روی تدریجی پیشنهاد می‌شود';
    }

    if (risk !== 'healthy' || t.priority === 'high') {
      risks.push({
        taskId: t.id,
        title: t.title,
        dateISO: t.dateISO,
        daysLeft,
        remainingMinutes,
        risk,
        reason
      });
    }
  }

  const order = { critical: 0, watch: 1, healthy: 2 };
  return risks.sort((a, b) => order[a.risk] - order[b.risk] || a.daysLeft - b.daysLeft).slice(0, 8);
}
