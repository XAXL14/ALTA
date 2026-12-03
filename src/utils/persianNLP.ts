import type { Category, TaskPriority } from '@/types/models';
import { buildRRuleString } from '@/engines/recurrenceEngine';
import { minutesToTimeString, timeStringToMinutes } from '@/engines/timeBlockLayout';
import {
  PERSIAN_WEEKDAYS_SAT_START,
  addDaysISO,
  getJalaliParts,
  getNextSaturdayISO,
  getSatWeekIndex,
  getTodayISO
} from '@/utils/jalaliDate';
import { toEnglishDigits, toPersianDigits } from '@/utils/persianDigits';

export interface NLPChip {
  key: string;
  label: string;
  color?: string;
}

export interface ParsedQuickTask {
  title: string;
  dateISO: string | null;
  startTime: string | null;
  endTime: string | null;
  estimatedMinutes: number;
  priority: TaskPriority;
  isUrgent: boolean;
  isImportant: boolean;
  rrule: string | null;
  categoryId: string | null;
  tags: string[];
  chips: NLPChip[];
}

export function parsePersianTaskText(
  rawInput: string,
  categories: Category[],
  todayISO = getTodayISO()
): ParsedQuickTask | null {
  const original = rawInput.trim();
  if (!original) return null;

  let working = toEnglishDigits(original);
  let dateISO: string | null = null;
  let startTime: string | null = null;
  let endTime: string | null = null;
  let estimatedMinutes = 30;
  let priority: TaskPriority = 'medium';
  let isUrgent = false;
  let isImportant = false;
  let rrule: string | null = null;
  let categoryId: string | null = null;
  const tags: string[] = [];
  const chips: NLPChip[] = [];

  // 1. Parse #hashtags and match category names
  const hashtagRegex = /#([\p{L}\p{N}_\-]+)/gu;
  const hashMatches = Array.from(working.matchAll(hashtagRegex));
  for (const m of hashMatches) {
    const tagText = m[1];
    const matchedCat = categories.find(
      (c) => c.name === tagText || c.name.includes(tagText) || tagText.includes(c.name)
    );
    if (matchedCat && !categoryId) {
      categoryId = matchedCat.id;
      chips.push({ key: `cat-${matchedCat.id}`, label: `#${matchedCat.name}`, color: matchedCat.color });
    } else {
      tags.push(`#${tagText}`);
      chips.push({ key: `tag-${tagText}`, label: `#${tagText}` });
    }
    working = working.replace(m[0], ' ');
  }

  // 2. Priority tokens (!1, !2, !3, فوری, مهم)
  if (/(?:^|\s)!1(?=\s|$)/.test(working) || /(?:^|\s)(فوری|مهم)(?=\s|$)/.test(working)) {
    priority = 'high';
    isUrgent = true;
    isImportant = true;
    working = working.replace(/(?:^|\s)(?:!1|فوری|مهم)(?=\s|$)/g, ' ');
    chips.push({ key: 'prio', label: 'اولویت بالا', color: '#f87171' });
  } else if (/(?:^|\s)!2(?=\s|$)/.test(working)) {
    priority = 'medium';
    working = working.replace(/(?:^|\s)!2(?=\s|$)/g, ' ');
    chips.push({ key: 'prio', label: 'اولویت متوسط', color: '#fbbf24' });
  } else if (/(?:^|\s)!3(?=\s|$)/.test(working) || /(?:^|\s)کم[‌\s]?اهمیت(?=\s|$)/.test(working)) {
    priority = 'low';
    working = working.replace(/(?:^|\s)(?:!3|کم[‌\s]?اهمیت)(?=\s|$)/g, ' ');
    chips.push({ key: 'prio', label: 'اولویت پایین', color: '#34d399' });
  }

  // 3. Relative dates
  if (/(?:^|\s)پس[‌\s]+فردا(?=\s|$)/.test(working)) {
    dateISO = addDaysISO(todayISO, 2);
    working = working.replace(/(?:^|\s)پس[‌\s]+فردا(?=\s|$)/g, ' ');
    chips.push({ key: 'date', label: 'پس‌فردا', color: '#38bdf8' });
  } else if (/(?:^|\s)فردا(?=\s|$)/.test(working)) {
    dateISO = addDaysISO(todayISO, 1);
    working = working.replace(/(?:^|\s)فردا(?=\s|$)/g, ' ');
    chips.push({ key: 'date', label: 'فردا', color: '#38bdf8' });
  } else if (/(?:^|\s)امروز(?=\s|$)/.test(working)) {
    dateISO = todayISO;
    working = working.replace(/(?:^|\s)امروز(?=\s|$)/g, ' ');
    chips.push({ key: 'date', label: 'امروز', color: '#38bdf8' });
  } else if (/(?:^|\s)شنبه\s+(?:آینده|بعدی)(?=\s|$)/.test(working)) {
    dateISO = getNextSaturdayISO(todayISO);
    working = working.replace(/(?:^|\s)شنبه\s+(?:آینده|بعدی)(?=\s|$)/g, ' ');
    chips.push({ key: 'date', label: 'شنبه آینده', color: '#38bdf8' });
  }

  // 4. Time parsing: supports "ساعت ۱۸:۳۰ ... تا ۲۰:۰۰", "18:30 تا 20:00", "ساعت ۱۸"
  const rangeSameRegex =
    /(?:ساعت\s*)?([01]?\d|2[0-3])[:.]([0-5]\d)\s*(?:تا|-|الی)\s*(?:ساعت\s*)?([01]?\d|2[0-3])[:.]([0-5]\d)/;
  const rangeMatch = working.match(rangeSameRegex);

  if (rangeMatch) {
    startTime = `${String(Number(rangeMatch[1])).padStart(2, '0')}:${rangeMatch[2]}`;
    endTime = `${String(Number(rangeMatch[3])).padStart(2, '0')}:${rangeMatch[4]}`;
    working = working.replace(rangeMatch[0], ' ');
  } else {
    const startRegex = /(?:^|\s)(?:ساعت\s*)?([01]?\d|2[0-3])[:.]([0-5]\d)(?=\s|$)/;
    const startMatch = working.match(startRegex);
    if (startMatch) {
      startTime = `${String(Number(startMatch[1])).padStart(2, '0')}:${startMatch[2]}`;
      working = working.replace(startMatch[0], ' ');
    } else {
      const hourOnlyRegex = /(?:^|\s)ساعت\s*([01]?\d|2[0-3])(?=\s|$)/;
      const hourMatch = working.match(hourOnlyRegex);
      if (hourMatch) {
        startTime = `${String(Number(hourMatch[1])).padStart(2, '0')}:00`;
        working = working.replace(hourMatch[0], ' ');
      }
    }

    if (startTime) {
      const endRegex = /(?:^|\s)(?:تا|الی)\s*(?:ساعت\s*)?([01]?\d|2[0-3])(?:[:.]([0-5]\d))?(?=\s|$)/;
      const endMatch = working.match(endRegex);
      if (endMatch) {
        const eh = String(Number(endMatch[1])).padStart(2, '0');
        const em = endMatch[2] ?? '00';
        endTime = `${eh}:${em}`;
        working = working.replace(endMatch[0], ' ');
      }
    }
  }

  if (startTime) {
    const startMin = timeStringToMinutes(startTime) ?? 0;
    let endMin = endTime ? timeStringToMinutes(endTime) : null;
    if (endMin === null || endMin <= startMin) {
      endMin = Math.min(23 * 60 + 59, startMin + 60);
      endTime = minutesToTimeString(endMin);
    }
    estimatedMinutes = Math.max(15, endMin - startMin);
    if (!dateISO) {
      dateISO = todayISO;
      chips.push({ key: 'date-auto', label: 'امروز', color: '#38bdf8' });
    }
    chips.push({
      key: 'time',
      label: `${toPersianDigits(startTime)} تا ${toPersianDigits(endTime)}`,
      color: '#a78bfa'
    });
  }

  // 5. Recurrence phrases (هر روز، هر هفته، هر ماه)
  const targetRefISO = dateISO ?? todayISO;
  if (/(?:^|\s)هر\s*روز(?=\s|$)/.test(working)) {
    rrule = buildRRuleString({ freq: 'DAILY' });
    working = working.replace(/(?:^|\s)هر\s*روز(?=\s|$)/g, ' ');
    if (!dateISO) dateISO = todayISO;
    chips.push({ key: 'rec', label: 'هر روز', color: '#818cf8' });
  } else if (/(?:^|\s)هر\s*هفته(?=\s|$)/.test(working)) {
    const dayCode = PERSIAN_WEEKDAYS_SAT_START[getSatWeekIndex(targetRefISO)]?.rruleCode ?? 'SA';
    rrule = buildRRuleString({ freq: 'WEEKLY', byDays: [dayCode] });
    working = working.replace(/(?:^|\s)هر\s*هفته(?=\s|$)/g, ' ');
    if (!dateISO) dateISO = todayISO;
    chips.push({ key: 'rec', label: 'هر هفته', color: '#818cf8' });
  } else if (/(?:^|\s)هر\s*ماه(?=\s|$)/.test(working)) {
    const { jd } = getJalaliParts(targetRefISO);
    rrule = buildRRuleString({ freq: 'MONTHLY', monthDay: jd });
    working = working.replace(/(?:^|\s)هر\s*ماه(?=\s|$)/g, ' ');
    if (!dateISO) dateISO = todayISO;
    chips.push({ key: 'rec', label: 'هر ماه', color: '#818cf8' });
  }

  const title = working.replace(/\s+/g, ' ').trim() || original;

  return {
    title,
    dateISO,
    startTime,
    endTime,
    estimatedMinutes,
    priority,
    isUrgent,
    isImportant,
    rrule,
    categoryId,
    tags,
    chips
  };
}
