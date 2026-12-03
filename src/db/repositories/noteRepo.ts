import { db } from '@/db/database';
import type { DailyNote } from '@/types/models';

export const noteRepo = {
  async getByDate(dateISO: string): Promise<DailyNote | null> {
    const found = await db.dailyNotes.where('dateISO').equals(dateISO).first();
    return found && !found.deletedAt ? found : null;
  },

  async listAll(): Promise<DailyNote[]> {
    const all = await db.dailyNotes.toArray();
    return all.filter((n) => !n.deletedAt).sort((a, b) => b.dateISO.localeCompare(a.dateISO));
  },

  async upsert(
    dateISO: string,
    patch: Partial<Pick<DailyNote, 'content' | 'mood' | 'linkedTaskIds'>>
  ): Promise<DailyNote> {
    const now = new Date().toISOString();
    const existing = await db.dailyNotes.where('dateISO').equals(dateISO).first();

    if (existing) {
      const updated: DailyNote = {
        ...existing,
        content: patch.content !== undefined ? patch.content : existing.content,
        mood: patch.mood !== undefined ? patch.mood : existing.mood,
        linkedTaskIds: patch.linkedTaskIds !== undefined ? patch.linkedTaskIds : existing.linkedTaskIds,
        deletedAt: null,
        updatedAt: now
      };
      await db.dailyNotes.put(updated);
      return updated;
    }

    const created: DailyNote = {
      id: crypto.randomUUID(),
      dateISO,
      content: patch.content ?? '',
      mood: patch.mood ?? 3,
      linkedTaskIds: patch.linkedTaskIds ?? [],
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    };
    await db.dailyNotes.add(created);
    return created;
  }
};
