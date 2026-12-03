import { db } from '@/db/database';
import { getTodayISO } from '@/utils/jalaliDate';

/**
 * Automatically rolls over unfinished past non-recurring tasks to todayISO,
 * increments rolloverCount, and guards Top 3 daily limit (max 3).
 */
export async function runAutoRollover(todayISO = getTodayISO()): Promise<number> {
  const allTasks = await db.tasks.toArray();
  const activeTasks = allTasks.filter((t) => !t.deletedAt);

  let todayTop3Count = activeTasks.filter(
    (t) => !t.rrule && t.dateISO === todayISO && t.isTop3
  ).length;

  const now = new Date().toISOString();
  const updates: Array<{ key: string; changes: Partial<(typeof activeTasks)[number]> }> = [];

  for (const task of activeTasks) {
    if (!task.rrule && task.dateISO && task.dateISO < todayISO && !task.completed) {
      let nextTop3 = task.isTop3;
      if (nextTop3) {
        if (todayTop3Count >= 3) {
          nextTop3 = false;
        } else {
          todayTop3Count += 1;
        }
      }

      updates.push({
        key: task.id,
        changes: {
          dateISO: todayISO,
          rolloverCount: (task.rolloverCount || 0) + 1,
          isTop3: nextTop3,
          updatedAt: now
        }
      });
    }
  }

  if (updates.length > 0) {
    await db.transaction('rw', db.tasks, async () => {
      for (const u of updates) {
        await db.tasks.update(u.key, u.changes);
      }
    });
  }

  return updates.length;
}
