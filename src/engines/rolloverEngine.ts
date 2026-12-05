import { db } from '@/db/database';
import { withTaskDerivedFields } from '@/db/normalizeTask';
import type { Task } from '@/types/models';
import { measureDbQuery } from '@/utils/diagnostics';
import { getTodayISO } from '@/utils/jalaliDate';

/**
 * Automatically rolls over unfinished past non-recurring tasks to todayISO,
 * increments rolloverCount, guards Top 3 daily limit (max 3), and persists
 * in a single bulkPut transaction instead of row-by-row updates.
 */
export async function runAutoRollover(todayISO = getTodayISO()): Promise<number> {
  return measureDbQuery('tasks.autoRollover', async () => {
    const pastCandidates = await db.tasks
      .where('dateISO')
      .below(todayISO)
      .filter((t) => !t.deletedAt && !t.rrule && !t.completed)
      .toArray();

    if (pastCandidates.length === 0) return 0;

    let todayTop3Count = await db.tasks
      .where('dateISO')
      .equals(todayISO)
      .filter((t) => !t.deletedAt && !t.rrule && t.isTop3)
      .count();

    const now = new Date().toISOString();
    const updatedTasks: Task[] = [];

    for (const task of pastCandidates) {
      let nextTop3 = task.isTop3;
      if (nextTop3) {
        if (todayTop3Count >= 3) {
          nextTop3 = false;
        } else {
          todayTop3Count += 1;
        }
      }

      updatedTasks.push(
        withTaskDerivedFields({
          ...task,
          dateISO: todayISO,
          rolloverCount: (task.rolloverCount || 0) + 1,
          isTop3: nextTop3,
          updatedAt: now
        })
      );
    }

    const CHUNK_SIZE = 500;
    await db.transaction('rw', db.tasks, async () => {
      for (let i = 0; i < updatedTasks.length; i += CHUNK_SIZE) {
        await db.tasks.bulkPut(updatedTasks.slice(i, i + CHUNK_SIZE));
      }
    });

    return updatedTasks.length;
  });
}
