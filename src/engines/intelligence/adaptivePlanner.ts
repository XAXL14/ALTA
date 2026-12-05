import type { ProjectedTask, Task } from '@/types/models';
import {
  computeFreeTimeGaps,
  computeSideBySideTimeBlocks,
  minutesToTimeString,
  timeStringToMinutes
} from '@/engines/timeBlockLayout';
import { addDaysISO } from '@/utils/jalaliDate';

export type AdaptiveChangeKind = 'schedule_slot' | 'defer_tomorrow' | 'keep';

export interface AdaptivePlanChange {
  taskId: string;
  title: string;
  kind: AdaptiveChangeKind;
  beforeDateISO: string | null;
  afterDateISO: string | null;
  beforeStartTime: string | null;
  afterStartTime: string | null;
  afterEndTime: string | null;
  estimatedMinutes: number;
  reason: string;
}

export interface AdaptivePlanProposal {
  dateISO: string;
  tomorrowISO: string;
  beforeMinutes: number;
  afterMinutes: number;
  capacityMinutes: number;
  changes: AdaptivePlanChange[];
}

/**
 * Generates a deterministic Before/After adaptive plan proposal without mutating data.
 */
export function generateAdaptivePlanProposal(params: {
  dayTasks: ProjectedTask[];
  inboxTasks: Task[];
  dateISO: string;
  dailyCapacityHours: number;
}): AdaptivePlanProposal {
  const { dayTasks, inboxTasks, dateISO, dailyCapacityHours } = params;
  const capacityMinutes = Math.max(60, Math.round(dailyCapacityHours * 60));
  const tomorrowISO = addDaysISO(dateISO, 1);

  const pendingToday = dayTasks.filter((t) => !t.completed);
  const beforeMinutes = pendingToday.reduce((sum, t) => sum + t.estimatedMinutes, 0);

  const existingBlocks = computeSideBySideTimeBlocks(pendingToday);
  const freeGaps = computeFreeTimeGaps(existingBlocks).map((g) => ({
    startMin: timeStringToMinutes(g.startTime) ?? 480,
    endMin: timeStringToMinutes(g.endTime) ?? 1320
  }));

  const changes: AdaptivePlanChange[] = [];
  let runningMinutes = beforeMinutes;

  // 1. If overloaded, propose deferring lowest-priority non-Top3 non-recurring tasks to tomorrow
  const deferCandidates = [...pendingToday]
    .filter((t) => !t.isRecurring && !t.isTop3 && !t.startTime)
    .sort((a, b) => {
      const rank = { low: 0, medium: 1, high: 2 };
      return rank[a.priority] - rank[b.priority] || b.estimatedMinutes - a.estimatedMinutes;
    });

  const deferredIds = new Set<string>();
  for (const t of deferCandidates) {
    if (runningMinutes <= capacityMinutes) break;
    runningMinutes -= t.estimatedMinutes;
    deferredIds.add(t.masterId);
    changes.push({
      taskId: t.masterId,
      title: t.title,
      kind: 'defer_tomorrow',
      beforeDateISO: dateISO,
      afterDateISO: tomorrowISO,
      beforeStartTime: t.startTime,
      afterStartTime: null,
      afterEndTime: null,
      estimatedMinutes: t.estimatedMinutes,
      reason: 'کاهش اضافه‌بار ظرفیت امروز و انتقال به فردا'
    });
  }

  // 2. Assign free gaps to unscheduled pending high/Top3 today tasks (and high-priority inbox if headroom remains)
  const slotCandidates = pendingToday
    .filter((t) => !t.startTime && !deferredIds.has(t.masterId))
    .sort((a, b) => Number(b.isTop3) - Number(a.isTop3) || (a.priority === 'high' ? -1 : 1));

  for (const t of slotCandidates) {
    const dur = Math.max(15, Math.min(180, t.estimatedMinutes || 30));
    const gap = freeGaps.find((g) => g.endMin - g.startMin >= dur);
    if (!gap) continue;
    const afterStart = minutesToTimeString(gap.startMin);
    const afterEnd = minutesToTimeString(gap.startMin + dur);
    gap.startMin += dur + 15;
    changes.push({
      taskId: t.masterId,
      title: t.title,
      kind: 'schedule_slot',
      beforeDateISO: dateISO,
      afterDateISO: dateISO,
      beforeStartTime: null,
      afterStartTime: afterStart,
      afterEndTime: afterEnd,
      estimatedMinutes: dur,
      reason: 'جایگذاری خودکار در اولین بازه خالی متناسب با ظرفیت'
    });
  }

  // 3. Pull up to 2 high-priority inbox tasks if capacity headroom >= 45m
  if (runningMinutes + 45 <= capacityMinutes) {
    const highInbox = inboxTasks
      .filter((t) => !t.completed && (t.priority === 'high' || t.isUrgent))
      .slice(0, 2);
    for (const t of highInbox) {
      if (runningMinutes + t.estimatedMinutes > capacityMinutes) break;
      const gap = freeGaps.find((g) => g.endMin - g.startMin >= Math.max(15, t.estimatedMinutes));
      const start = gap ? minutesToTimeString(gap.startMin) : null;
      const end = gap ? minutesToTimeString(gap.startMin + Math.max(15, t.estimatedMinutes)) : null;
      if (gap) gap.startMin += Math.max(15, t.estimatedMinutes) + 15;
      runningMinutes += t.estimatedMinutes;
      changes.push({
        taskId: t.id,
        title: t.title,
        kind: 'schedule_slot',
        beforeDateISO: null,
        afterDateISO: dateISO,
        beforeStartTime: null,
        afterStartTime: start,
        afterEndTime: end,
        estimatedMinutes: t.estimatedMinutes,
        reason: 'انتقال کار اولویت بالا از صندوق به ظرفیت خالی امروز'
      });
    }
  }

  return {
    dateISO,
    tomorrowISO,
    beforeMinutes,
    afterMinutes: Math.max(0, runningMinutes),
    capacityMinutes,
    changes
  };
}
