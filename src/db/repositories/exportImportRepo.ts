import { db } from '@/db/database';
import { withTaskDerivedFields } from '@/db/normalizeTask';
import type { AppSettings, PlannerBackupPayload } from '@/types/models';
import { formatJalaliFull, getTodayISO } from '@/utils/jalaliDate';
import { toPersianDigits } from '@/utils/persianDigits';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const settingsRepo = {
  async get(): Promise<AppSettings> {
    const existing = await db.settings.get('singleton');
    if (existing) {
      return {
        performanceMode: 'auto',
        ...existing
      };
    }
    const fallback: AppSettings = {
      id: 'singleton',
      theme: 'dark',
      density: 'comfortable',
      performanceMode: 'auto',
      dailyCapacityHours: 7,
      pomodoroWorkMinutes: 25,
      pomodoroShortBreakMinutes: 5,
      pomodoroLongBreakMinutes: 15,
      ambientSound: 'silent',
      soundChimeEnabled: true,
      seededSampleData: false,
      updatedAt: new Date().toISOString()
    };
    await db.settings.put(fallback);
    return fallback;
  },

  async update(patch: Partial<Omit<AppSettings, 'id'>>): Promise<AppSettings> {
    const current = await this.get();
    const updated: AppSettings = {
      ...current,
      ...patch,
      updatedAt: new Date().toISOString()
    };
    await db.settings.put(updated);
    return updated;
  }
};

export const exportImportRepo = {
  async exportJSON(): Promise<string> {
    const [categories, projects, tasks, habits, dailyNotes, pomodoroLogs, smartFilters, settings] =
      await Promise.all([
        db.categories.toArray(),
        db.projects.toArray(),
        db.tasks.toArray(),
        db.habits.toArray(),
        db.dailyNotes.toArray(),
        db.pomodoroLogs.toArray(),
        db.smartFilters.toArray(),
        settingsRepo.get()
      ]);

    const payload: PlannerBackupPayload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      categories,
      projects,
      tasks,
      habits,
      dailyNotes,
      pomodoroLogs,
      smartFilters,
      settings
    };

    return JSON.stringify(payload, null, 2);
  },

  async importJSON(rawText: string): Promise<void> {
    const parsed: unknown = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('ساختار فایل JSON معتبر نیست.');
    }

    const data = parsed as Partial<PlannerBackupPayload>;
    if (!Array.isArray(data.categories) || !Array.isArray(data.tasks) || !Array.isArray(data.habits)) {
      throw new Error('فایل JSON فاقد جدول‌های اصلی دسته‌بندی، کارها یا عادت‌ها است.');
    }

    for (const task of data.tasks) {
      if (typeof task.id !== 'string' || typeof task.title !== 'string') {
        throw new Error('فرمت یکی از رکوردهای کارها معتبر نیست.');
      }
      if (task.dateISO !== null && task.dateISO !== undefined && !ISO_DATE_RE.test(task.dateISO)) {
        throw new Error('تاریخ کارها باید با فرمت استاندارد YYYY-MM-DD باشد.');
      }
    }

    for (const habit of data.habits) {
      if (typeof habit.id !== 'string' || !Array.isArray(habit.completedDates)) {
        throw new Error('فرمت یکی از رکوردهای عادت‌ها معتبر نیست.');
      }
      if ('streak' in (habit as unknown as Record<string, unknown>)) {
        delete (habit as unknown as Record<string, unknown>).streak;
      }
    }

    await db.transaction(
      'rw',
      [
        db.categories,
        db.projects,
        db.tasks,
        db.habits,
        db.dailyNotes,
        db.pomodoroLogs,
        db.smartFilters,
        db.settings
      ],
      async () => {
        await Promise.all([
          db.categories.clear(),
          db.projects.clear(),
          db.tasks.clear(),
          db.habits.clear(),
          db.dailyNotes.clear(),
          db.pomodoroLogs.clear(),
          db.smartFilters.clear()
        ]);

        if (data.categories?.length) await db.categories.bulkPut(data.categories);
        if (data.projects?.length) await db.projects.bulkPut(data.projects);
        if (data.tasks?.length) await db.tasks.bulkPut(data.tasks.map(withTaskDerivedFields));
        if (data.habits?.length) await db.habits.bulkPut(data.habits);
        if (data.dailyNotes?.length) await db.dailyNotes.bulkPut(data.dailyNotes);
        if (data.pomodoroLogs?.length) await db.pomodoroLogs.bulkPut(data.pomodoroLogs);
        if (data.smartFilters?.length) await db.smartFilters.bulkPut(data.smartFilters);
        if (data.settings) await db.settings.put({ performanceMode: 'auto', ...data.settings, id: 'singleton' });
      }
    );
  },

  async exportMarkdownSummary(dateISO = getTodayISO()): Promise<string> {
    const [categories, activeDayTasks, note] = await Promise.all([
      db.categories.toArray(),
      db.tasks.where('dateISO').equals(dateISO).filter((t) => !t.deletedAt).toArray(),
      db.dailyNotes.where('dateISO').equals(dateISO).first()
    ]);

    const catMap = new Map(categories.map((c) => [c.id, c.name]));

    const lines: string[] = [
      `# گزارش روزانه ALTA — ${formatJalaliFull(dateISO)}`,
      '',
      '## کارهای برنامه‌ریزی‌شده',
      ...activeDayTasks.map((t) => {
        const mark = t.completed ? 'x' : ' ';
        const cat = catMap.get(t.categoryId) ?? 'عمومی';
        const time = t.startTime ? ` (${toPersianDigits(t.startTime)}–${toPersianDigits(t.endTime ?? '')})` : '';
        return `- [${mark}] **${t.title}** — \`${cat}\`${time}`;
      }),
      '',
      '## یادداشت روزانه',
      note?.content || '_یادداشتی ثبت نشده است._'
    ];

    return lines.join('\n');
  },

  async clearSampleData(): Promise<void> {
    const now = new Date().toISOString();
    await db.transaction(
      'rw',
      [db.projects, db.tasks, db.habits, db.dailyNotes, db.pomodoroLogs, db.settings],
      async () => {
        await Promise.all([
          db.projects.clear(),
          db.tasks.clear(),
          db.habits.clear(),
          db.dailyNotes.clear(),
          db.pomodoroLogs.clear()
        ]);
        const current = await settingsRepo.get();
        await db.settings.put({
          ...current,
          seededSampleData: false,
          updatedAt: now
        });
      }
    );
  }
};
