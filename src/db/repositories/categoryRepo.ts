import { db } from '@/db/database';
import type { Category, CategoryIconName } from '@/types/models';
import { measureDbQuery } from '@/utils/diagnostics';

export const categoryRepo = {
  async list(): Promise<Category[]> {
    return measureDbQuery('categories.list', async () => {
      const all = await db.categories.orderBy('order').toArray();
      return all.filter((c) => !c.deletedAt);
    });
  },

  async create(input: { name: string; color: string; icon: CategoryIconName }): Promise<Category> {
    const existing = await this.list();
    const maxOrder = existing.reduce((max, c) => Math.max(max, c.order), 0);
    const now = new Date().toISOString();
    const category: Category = {
      id: crypto.randomUUID(),
      name: input.name.trim() || 'دسته جدید',
      color: input.color || '#818cf8',
      icon: input.icon || 'Layers',
      order: maxOrder + 1,
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    };
    await db.categories.add(category);
    return category;
  },

  async update(
    id: string,
    patch: Partial<Pick<Category, 'name' | 'color' | 'icon' | 'order'>>
  ): Promise<void> {
    await db.categories.update(id, {
      ...patch,
      updatedAt: new Date().toISOString()
    });
  },

  async softDelete(id: string): Promise<boolean> {
    const active = await this.list();
    if (active.length <= 1) return false;
    const fallback = active.find((c) => c.id !== id);
    if (!fallback) return false;

    const now = new Date().toISOString();
    await db.transaction('rw', [db.categories, db.tasks, db.projects, db.habits], async () => {
      await db.categories.update(id, { deletedAt: now, updatedAt: now });
      await db.tasks.where('categoryId').equals(id).modify({ categoryId: fallback.id, updatedAt: now });
      await db.projects.where('categoryId').equals(id).modify({ categoryId: fallback.id, updatedAt: now });
      await db.habits.where('categoryId').equals(id).modify({ categoryId: fallback.id, updatedAt: now });
    });
    return true;
  }
};
