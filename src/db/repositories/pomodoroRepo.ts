import { db } from '@/db/database';
import type { PomodoroLog } from '@/types/models';
import { measureDbQuery } from '@/utils/diagnostics';
import { getTodayISO } from '@/utils/jalaliDate';

export const pomodoroRepo = {
  async listActive(): Promise<PomodoroLog[]> {
    return measureDbQuery('pomodoro.listActive', async () => {
      const all = await db.pomodoroLogs.toArray();
      return all.filter((l) => !l.deletedAt);
    });
  },

  async listForRange(startISO: string, endISO: string): Promise<PomodoroLog[]> {
    return measureDbQuery(`pomodoro.range(${startISO}..${endISO})`, async () => {
      return db.pomodoroLogs
        .where('dateISO')
        .between(startISO, endISO, true, true)
        .filter((l) => !l.deletedAt)
        .toArray();
    });
  },

  async logSession(params: {
    taskId: string | null;
    categoryId: string | null;
    minutes: number;
    dateISO?: string;
  }): Promise<PomodoroLog> {
    const now = new Date().toISOString();
    const dateISO = params.dateISO ?? getTodayISO();
    let resolvedCategoryId = params.categoryId;

    const log: PomodoroLog = {
      id: crypto.randomUUID(),
      taskId: params.taskId,
      categoryId: resolvedCategoryId,
      dateISO,
      minutes: Math.max(1, Math.round(params.minutes)),
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    };

    await db.transaction('rw', [db.pomodoroLogs, db.tasks], async () => {
      if (params.taskId) {
        const task = await db.tasks.get(params.taskId);
        if (task && !task.deletedAt) {
          if (!resolvedCategoryId) {
            log.categoryId = task.categoryId;
          }
          await db.tasks.update(task.id, {
            actualMinutes: (task.actualMinutes || 0) + log.minutes,
            updatedAt: now
          });
        }
      }
      await db.pomodoroLogs.add(log);
    });

    return log;
  }
};
