import { db } from '@/db/database';
import type { Habit } from '@/types/models';
import { measureDbQuery } from '@/utils/diagnostics';

export const habitRepo = {
  async listActive(): Promise<Habit[]> {
    return measureDbQuery('habits.listActive', async () => {
      const all = await db.habits.toArray();
      return all.filter((h) => !h.deletedAt);
    });
  },

  async create(input: {
    title: string;
    categoryId: string;
    color: string;
    targetDaysPerWeek: number;
  }): Promise<Habit> {
    const now = new Date().toISOString();
    const habit: Habit = {
      id: crypto.randomUUID(),
      title: input.title.trim() || 'عادت جدید',
      categoryId: input.categoryId,
      color: input.color,
      targetDaysPerWeek: Math.max(1, Math.min(7, input.targetDaysPerWeek)),
      completedDates: [],
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    };
    await db.habits.add(habit);
    return habit;
  },

  async update(
    id: string,
    patch: Partial<Pick<Habit, 'title' | 'color' | 'categoryId' | 'targetDaysPerWeek'>>
  ): Promise<void> {
    await db.habits.update(id, {
      ...patch,
      updatedAt: new Date().toISOString()
    });
  },

  async softDelete(id: string): Promise<void> {
    const now = new Date().toISOString();
    await db.habits.update(id, { deletedAt: now, updatedAt: now });
  },

  async toggleDate(habitId: string, dateISO: string): Promise<void> {
    const habit = await db.habits.get(habitId);
    if (!habit || habit.deletedAt) return;

    const set = new Set(habit.completedDates);
    if (set.has(dateISO)) {
      set.delete(dateISO);
    } else {
      set.add(dateISO);
    }

    await db.habits.update(habitId, {
      completedDates: Array.from(set).sort(),
      updatedAt: new Date().toISOString()
    });
  }
};
