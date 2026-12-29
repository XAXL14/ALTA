import { Frequency, RRule, type ByWeekday } from 'rrule';
import type { ProjectedTask, Task } from '@/types/models';
import { addDaysISO } from '@/utils/jalaliDate';
import { toPersianDigits } from '@/utils/persianDigits';

const RRULE_DAY_MAP: Record<string, ByWeekday> = {
  SA: RRule.SA,
  SU: RRule.SU,
  MO: RRule.MO,
  TU: RRule.TU,
  WE: RRule.WE,
  TH: RRule.TH,
  FR: RRule.FR
};

const PERSIAN_DAY_NAMES: Record<string, string> = {
  SA: 'شنبه',
  SU: 'یکشنبه',
  MO: 'دوشنبه',
  TU: 'سه‌شنبه',
  WE: 'چهارشنبه',
  TH: 'پنج‌شنبه',
  FR: 'جمعه'
};

function isoToUTCStart(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
}

function isoToUTCEnd(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 23, 59, 59, 999));
}

function utcDateToISO(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function buildRRuleString(params: {
  freq: 'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY';
  byDays?: string[];
  interval?: number;
  monthDay?: number;
}): string | null {
  if (params.freq === 'NONE') return null;

  const interval = Math.max(1, params.interval ?? 1);

  if (params.freq === 'DAILY') {
    const rule = new RRule({ freq: Frequency.DAILY, interval });
    return rule.toString().replace(/^RRULE:/, '');
  }

  if (params.freq === 'WEEKLY') {
    const weekdays = (params.byDays ?? [])
      .map((code) => RRULE_DAY_MAP[code])
      .filter((w): w is ByWeekday => Boolean(w));
    const rule = new RRule({
      freq: Frequency.WEEKLY,
      interval,
      byweekday: weekdays.length > 0 ? weekdays : [RRule.SA]
    });
    return rule.toString().replace(/^RRULE:/, '');
  }

  const rule = new RRule({
    freq: Frequency.MONTHLY,
    interval,
    bymonthday: params.monthDay ?? 1
  });
  return rule.toString().replace(/^RRULE:/, '');
}

export function parseRRuleSummary(rruleStr: string | null): {
  freq: 'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY';
  byDays: string[];
  interval: number;
  monthDay: number;
} {
  if (!rruleStr) {
    return { freq: 'NONE', byDays: [], interval: 1, monthDay: 1 };
  }
  try {
    const opts = RRule.parseString(rruleStr);
    const freq =
      opts.freq === Frequency.DAILY
        ? 'DAILY'
        : opts.freq === Frequency.WEEKLY
          ? 'WEEKLY'
          : opts.freq === Frequency.MONTHLY
            ? 'MONTHLY'
            : 'NONE';

    const byDays: string[] = [];
    if (Array.isArray(opts.byweekday)) {
      for (const wd of opts.byweekday) {
        const str = String(wd);
        if (str in PERSIAN_DAY_NAMES) byDays.push(str);
      }
    } else if (opts.byweekday) {
      const str = String(opts.byweekday);
      if (str in PERSIAN_DAY_NAMES) byDays.push(str);
    }

    const monthDay = Array.isArray(opts.bymonthday)
      ? Number(opts.bymonthday[0] ?? 1)
      : Number(opts.bymonthday ?? 1);

    return {
      freq,
      byDays,
      interval: Number(opts.interval ?? 1),
      monthDay
    };
  } catch {
    return { freq: 'NONE', byDays: [], interval: 1, monthDay: 1 };
  }
}

export function describeRRulePersian(rruleStr: string | null): string {
  const parsed = parseRRuleSummary(rruleStr);
  if (parsed.freq === 'NONE') return 'بدون تکرار';
  if (parsed.freq === 'DAILY') {
    return parsed.interval === 1 ? 'هر روز' : `هر ${toPersianDigits(parsed.interval)} روز`;
  }
  if (parsed.freq === 'WEEKLY') {
    const days = parsed.byDays.map((d) => PERSIAN_DAY_NAMES[d] ?? d).join('، ');
    return days ? `هفتگی (${days})` : 'هفتگی';
  }
  return `ماهانه (روز ${toPersianDigits(parsed.monthDay)})`;
}

const occurrenceCache = new Map<string, Set<string>>();

function getOccurrenceSetForRange(task: Task, rangeStartISO: string, rangeEndISO: string): Set<string> {
  if (!task.rrule) {
    const result = new Set<string>();
    if (task.dateISO && task.dateISO >= rangeStartISO && task.dateISO <= rangeEndISO) {
      result.add(task.dateISO);
    }
    return result;
  }

  const startBase = task.recurrenceStartISO || task.dateISO || rangeStartISO;
  if (rangeEndISO < startBase) return new Set<string>();
  if (task.recurrenceEndISO && rangeStartISO > task.recurrenceEndISO) return new Set<string>();

  const cacheKey = `${task.rrule}|${startBase}|${task.recurrenceEndISO ?? ''}|${rangeStartISO}|${rangeEndISO}`;
  let baseMatches = occurrenceCache.get(cacheKey);
  if (!baseMatches) {
    baseMatches = new Set<string>();
    try {
      const options = RRule.parseString(task.rrule);
      options.dtstart = isoToUTCStart(startBase);
      if (task.recurrenceEndISO) {
        options.until = isoToUTCEnd(task.recurrenceEndISO);
      }
      const rule = new RRule(options);
      const matches = rule.between(isoToUTCStart(rangeStartISO), isoToUTCEnd(rangeEndISO), true);
      for (const dt of matches) {
        baseMatches.add(utcDateToISO(dt));
      }
      if (occurrenceCache.size > 2000) occurrenceCache.clear();
      occurrenceCache.set(cacheKey, baseMatches);
    } catch {
      // Fallback gracefully on malformed rule
    }
  }

  if (!task.overrides || Object.keys(task.overrides).length === 0) {
    return baseMatches;
  }

  const result = new Set(baseMatches);
  for (const [overrideDate, ov] of Object.entries(task.overrides)) {
    if (
      overrideDate >= rangeStartISO &&
      overrideDate <= rangeEndISO &&
      ov.dateISO === overrideDate &&
      !ov.skipped
    ) {
      result.add(overrideDate);
    }
  }
  return result;
}

export function projectTaskForDate(task: Task, dateISO: string): ProjectedTask | null {
  if (task.deletedAt) return null;

  if (!task.rrule) {
    if (task.dateISO !== dateISO) return null;
    return {
      ...task,
      masterId: task.id,
      instanceDateISO: dateISO,
      isRecurring: false
    };
  }

  const override = task.overrides?.[dateISO];
  if (override?.skipped) return null;

  return {
    ...task,
    masterId: task.id,
    instanceDateISO: dateISO,
    isRecurring: true,
    title: override?.title ?? task.title,
    dateISO,
    isAllDay: override?.isAllDay ?? task.isAllDay,
    startTime: override?.startTime !== undefined ? override.startTime : task.startTime,
    endTime: override?.endTime !== undefined ? override.endTime : task.endTime,
    estimatedMinutes: override?.estimatedMinutes ?? task.estimatedMinutes,
    isTop3: override?.isTop3 ?? false,
    timeOfDay: override?.timeOfDay ?? task.timeOfDay,
    order: override?.order ?? task.order,
    completed: Boolean(task.completions?.[dateISO])
  };
}

export function sortProjectedTasks(a: ProjectedTask, b: ProjectedTask): number {
  if (a.completed !== b.completed) {
    return a.completed ? 1 : -1;
  }
  if (a.order !== b.order) {
    return a.order - b.order;
  }
  if (a.startTime && b.startTime) {
    return a.startTime.localeCompare(b.startTime);
  }
  if (a.startTime) return -1;
  if (b.startTime) return 1;
  return a.createdAt.localeCompare(b.createdAt);
}

export function getProjectedTasksForDate(tasks: Task[], dateISO: string): ProjectedTask[] {
  const out: ProjectedTask[] = [];
  for (const task of tasks) {
    if (task.deletedAt) continue;
    if (!task.rrule) {
      const projected = projectTaskForDate(task, dateISO);
      if (projected) out.push(projected);
    } else {
      const occurrences = getOccurrenceSetForRange(task, dateISO, dateISO);
      if (occurrences.has(dateISO)) {
        const projected = projectTaskForDate(task, dateISO);
        if (projected) out.push(projected);
      }
    }
  }
  return out.sort(sortProjectedTasks);
}

export function getProjectedTasksForRange(
  tasks: Task[],
  startISO: string,
  endISO: string
): Map<string, ProjectedTask[]> {
  const byDate = new Map<string, ProjectedTask[]>();
  let cursor = startISO;
  while (cursor <= endISO) {
    byDate.set(cursor, []);
    cursor = addDaysISO(cursor, 1);
  }

  for (const task of tasks) {
    if (task.deletedAt) continue;
    const occurrences = getOccurrenceSetForRange(task, startISO, endISO);
    for (const dateISO of occurrences) {
      const projected = projectTaskForDate(task, dateISO);
      if (projected) {
        const list = byDate.get(dateISO);
        if (list) list.push(projected);
      }
    }
  }

  for (const [iso, list] of byDate.entries()) {
    byDate.set(iso, list.sort(sortProjectedTasks));
  }
  return byDate;
}
