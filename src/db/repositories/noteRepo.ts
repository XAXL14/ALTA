import { db } from '@/db/database';
import type { DailyNote } from '@/types/models';
import { measureDbQuery } from '@/utils/diagnostics';

export const noteRepo = {
  async getByDate(dateISO: string): Promise<DailyNote | null> {
    return measureDbQuery(`notes.get(${dateISO})`, async () => {
      const found = await db.dailyNotes.where('dateISO').equals(dateISO).first();
      return found && !found.deletedAt ? found : null;
    });
  },

  async listRecent(limit = 366): Promise<DailyNote[]> {
    return measureDbQuery(`notes.listRecent(${limit})`, async () => {
      return db.dailyNotes
        .orderBy('dateISO')
        .reverse()
        .filter((n) => !n.deletedAt)
        .limit(limit)
        .toArray();
    });
  },

  async listAll(): Promise<DailyNote[]> {
    return this.listRecent(1000);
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
