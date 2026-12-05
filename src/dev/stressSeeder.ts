import { db } from '@/db/database';
import { withTaskDerivedFields } from '@/db/normalizeTask';
import { buildRRuleString } from '@/engines/recurrenceEngine';
import type { DailyNote, EnergyLevel, Task, TaskPriority } from '@/types/models';
import { addDaysISO, getTodayISO } from '@/utils/jalaliDate';
import { toPersianDigits } from '@/utils/persianDigits';

export const STRESS_TEST_TAG = '#تست-فشار';

const SAMPLE_TITLES = [
  'مطالعه فصل طراحی الگوریتم‌ها و تحلیل پیچیدگی',
  'پیاده‌سازی ماژول همگام‌سازی و بازبینی کدها',
  'مرور نکات کلیدی پروژه شبکه‌های کامپیوتری',
  'تمرین تمرکز عمیق و خلاصه‌برداری مقاله علمی',
  'بررسی بودجه ماهانه و ثبت مخارج روزمره',
  'تمرین ورزشی هوازی و کشش عضلانی',
  'پاسخ به ایمیل‌های کاری و هماهنگی جلسه تیم',
  'بازبینی یادداشت‌های هفتگی و تنظیم اولویت‌ها'
];

const WEEKDAY_CODES = ['SA', 'SU', 'MO', 'TU', 'WE', 'TH', 'FR'] as const;

export async function seedStressDataset(): Promise<{
  tasksInserted: number;
  rulesInserted: number;
  durationMs: number;
}> {
  const t0 = performance.now();
  const categories = await db.categories.toArray();
  const activeCats = categories.filter((c) => !c.deletedAt);
  const catIds = activeCats.map((c) => c.id);
  const fallbackCat = catIds[0] ?? 'default';

  const now = new Date().toISOString();
  const todayISO = getTodayISO();
  const priorities: TaskPriority[] = ['high', 'medium', 'low'];
  const energies: EnergyLevel[] = ['deep', 'medium', 'light'];

  const tasksToInsert: Task[] = [];
  const notesToInsert: DailyNote[] = [];

  // 5,000 tasks across -180 .. +180 days
  for (let i = 0; i < 5000; i += 1) {
    const dayOffset = (i % 361) - 180;
    const dateISO = i % 25 === 0 ? null : addDaysISO(todayISO, dayOffset);
    const catId = catIds[i % catIds.length] ?? fallbackCat;
    const hour = 7 + (i % 14);
    const hasTime = i % 3 !== 0 && dateISO !== null;
    const startTime = hasTime ? `${String(hour).padStart(2, '0')}:00` : null;
    const endTime = hasTime ? `${String(hour + 1).padStart(2, '0')}:00` : null;
    const completed = dayOffset < -1 ? true : dayOffset === -1 ? i % 3 !== 0 : i % 7 === 0;

    tasksToInsert.push(
      withTaskDerivedFields({
        id: crypto.randomUUID(),
      title: `${SAMPLE_TITLES[i % SAMPLE_TITLES.length]} (${toPersianDigits(i + 1)})`,
      description: `توضیحات آزمایشی برای کار شماره ${toPersianDigits(i + 1)} در تست فشار`,
      categoryId: catId,
      projectId: null,
      subtasks:
        i % 5 === 0
          ? [
              { id: crypto.randomUUID(), title: 'گام اول بررسی', done: completed },
              { id: crypto.randomUUID(), title: 'گام دوم تکمیل', done: false }
            ]
          : [],
      dateISO,
      isAllDay: false,
      startTime,
      endTime,
      estimatedMinutes: hasTime ? 60 : 15 + ((i % 4) * 15),
      actualMinutes: completed ? 30 : 0,
      priority: priorities[i % priorities.length],
      energyLevel: energies[i % energies.length],
      isUrgent: i % 4 === 0,
      isImportant: i % 3 !== 0,
      isTop3: false,
      timeOfDay: i % 3 === 0 ? 'evening' : 'day',
      tags: [STRESS_TEST_TAG],
      locationOrLink: '',
      completed,
      completedAt: completed ? now : null,
      rolloverCount: 0,
      order: i + 1,
      rrule: null,
      recurrenceStartISO: null,
      recurrenceEndISO: null,
      completions: {},
      overrides: {},
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    }));
  }

  // 200 distinct RFC 5545 rrule master tasks
  for (let r = 0; r < 200; r += 1) {
    const catId = catIds[r % catIds.length] ?? fallbackCat;
    const freqMode = r % 3;
    const rrule =
      freqMode === 0
        ? buildRRuleString({ freq: 'DAILY', interval: (r % 3) + 1 })
        : freqMode === 1
          ? buildRRuleString({
              freq: 'WEEKLY',
              byDays: [WEEKDAY_CODES[r % 7], WEEKDAY_CODES[(r + 2) % 7]]
            })
          : buildRRuleString({ freq: 'MONTHLY', monthDay: (r % 28) + 1 });

    const startISO = addDaysISO(todayISO, -((r % 60) + 1));

    tasksToInsert.push(
      withTaskDerivedFields({
        id: crypto.randomUUID(),
      title: `روال تکرارشونده آزمایشی ${toPersianDigits(r + 1)}`,
      description: 'قانون تکرار استاندارد برای تست عملکرد رندر و پروجکشن',
      categoryId: catId,
      projectId: null,
      subtasks: [],
      dateISO: startISO,
      isAllDay: false,
      startTime: r % 4 === 0 ? `${String(8 + (r % 12)).padStart(2, '0')}:30` : null,
      endTime: r % 4 === 0 ? `${String(9 + (r % 12)).padStart(2, '0')}:00` : null,
      estimatedMinutes: 30,
      actualMinutes: 0,
      priority: priorities[r % 3],
      energyLevel: energies[r % 3],
      isUrgent: r % 5 === 0,
      isImportant: true,
      isTop3: false,
      timeOfDay: r % 2 === 0 ? 'day' : 'evening',
      tags: [STRESS_TEST_TAG],
      locationOrLink: '',
      completed: false,
      completedAt: null,
      rolloverCount: 0,
      order: 6000 + r,
      rrule,
      recurrenceStartISO: startISO,
      recurrenceEndISO: null,
      completions: {},
      overrides: {},
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    }));
  }

  // Seed 120 daily notes if missing for that date
  const existingNoteDates = new Set((await db.dailyNotes.toArray()).map((n) => n.dateISO));
  for (let d = 1; d <= 120; d += 1) {
    const iso = addDaysISO(todayISO, -d);
    if (!existingNoteDates.has(iso)) {
      notesToInsert.push({
        id: crypto.randomUUID(),
        dateISO: iso,
        content: `یادداشت ثبت‌شده در تست فشار برای روز ${toPersianDigits(d)} گذشته.\n- پیشرفت مناسب در کارها`,
        mood: ((d % 5) + 1) as DailyNote['mood'],
        linkedTaskIds: [],
        createdAt: now,
        updatedAt: now,
        deletedAt: null
      });
    }
  }

  const CHUNK_SIZE = 500;
  await db.transaction('rw', [db.tasks, db.dailyNotes], async () => {
    for (let start = 0; start < tasksToInsert.length; start += CHUNK_SIZE) {
      await db.tasks.bulkPut(tasksToInsert.slice(start, start + CHUNK_SIZE));
    }
    if (notesToInsert.length > 0) {
      await db.dailyNotes.bulkPut(notesToInsert);
    }
  });

  return {
    tasksInserted: 5000,
    rulesInserted: 200,
    durationMs: Math.round(performance.now() - t0)
  };
}

export async function clearStressDataset(): Promise<{ removedCount: number; durationMs: number }> {
  const t0 = performance.now();
  const allTasks = await db.tasks.toArray();
  const stressIds = allTasks.filter((t) => t.tags.includes(STRESS_TEST_TAG)).map((t) => t.id);

  await db.transaction('rw', [db.tasks, db.dailyNotes], async () => {
    if (stressIds.length > 0) {
      await db.tasks.bulkDelete(stressIds);
    }
    const allNotes = await db.dailyNotes.toArray();
    const stressNoteIds = allNotes
      .filter((n) => n.content.includes('تست فشار'))
      .map((n) => n.id);
    if (stressNoteIds.length > 0) {
      await db.dailyNotes.bulkDelete(stressNoteIds);
    }
  });

  return {
    removedCount: stressIds.length,
    durationMs: Math.round(performance.now() - t0)
  };
}
