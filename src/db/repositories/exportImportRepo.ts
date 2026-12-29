import { db } from '@/db/database';
import { applyVerifiedImport, validateImportJsonStrict } from '@/db/importGatekeeper';
import { signExportPayloadBridge, validateImportJsonBridge } from '@/bridge/nativeEngine';
import type { AppSettings, PlannerBackupPayload } from '@/types/models';
import { formatJalaliFull, getTodayISO } from '@/utils/jalaliDate';
import { toPersianDigits } from '@/utils/persianDigits';

export const settingsRepo = {
  async get(): Promise<AppSettings> {
    const existing = await db.settings.get('singleton');
    if (existing) {
      return {
        performanceMode: 'auto',
        accentPreset: 'cobalt',
        surfaceEffectsEnabled: true,
        surfaceDepth: 35,
        railCollapsed: false,
        ...existing
      };
    }
    const fallback: AppSettings = {
      id: 'singleton',
      theme: 'dark',
      density: 'comfortable',
      performanceMode: 'auto',
      accentPreset: 'cobalt',
      surfaceEffectsEnabled: true,
      surfaceDepth: 35,
      railCollapsed: false,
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
      version: 3,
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

    const envelope = await signExportPayloadBridge(payload, 3);
    return JSON.stringify(envelope, null, 2);
  },

  async importJSON(rawText: string, mode: 'merge' | 'replace' = 'replace'): Promise<void> {
    const validation =
      typeof window !== 'undefined'
        ? await validateImportJsonBridge(rawText)
        : validateImportJsonStrict(rawText);
    await applyVerifiedImport(validation, mode, { createSafetyBackup: false });
  },

  async exportMarkdownSummary(dateISO = getTodayISO()): Promise<string> {
    const [categories, activeDayTasks, note] = await Promise.all([
      db.categories.toArray(),
      db.tasks.where('dateISO').equals(dateISO).filter((t) => !t.deletedAt).toArray(),
      db.dailyNotes.where('dateISO').equals(dateISO).first()
    ]);

    const catMap = new Map(categories.map((c) => [c.id, c.name]));

    const lines: string[] = [
      `# گزارش روزانه ALTA (${formatJalaliFull(dateISO)})`,
      '',
      '## کارهای برنامه‌ریزی‌شده',
      ...activeDayTasks.map((t) => {
        const mark = t.completed ? 'x' : ' ';
        const cat = catMap.get(t.categoryId) ?? 'عمومی';
        const time = t.startTime ? ` (${toPersianDigits(t.startTime)} تا ${toPersianDigits(t.endTime ?? '')})` : '';
        return `- [${mark}] **${t.title}** · \`${cat}\`${time}`;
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
