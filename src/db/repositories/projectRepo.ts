import { db } from '@/db/database';
import type { Project } from '@/types/models';
import { measureDbQuery } from '@/utils/diagnostics';

export const projectRepo = {
  async list(): Promise<Project[]> {
    return measureDbQuery('projects.list', async () => {
      const all = await db.projects.toArray();
      return all.filter((p) => !p.deletedAt);
    });
  },

  async create(input: {
    name: string;
    categoryId: string;
    color: string;
    description?: string;
  }): Promise<Project> {
    const now = new Date().toISOString();
    const project: Project = {
      id: crypto.randomUUID(),
      name: input.name.trim() || 'پروژه جدید',
      categoryId: input.categoryId,
      color: input.color,
      description: input.description?.trim() ?? '',
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    };
    await db.projects.add(project);
    return project;
  },

  async update(
    id: string,
    patch: Partial<Pick<Project, 'name' | 'categoryId' | 'color' | 'description'>>
  ): Promise<void> {
    await db.projects.update(id, {
      ...patch,
      updatedAt: new Date().toISOString()
    });
  },

  async softDelete(id: string): Promise<void> {
    const now = new Date().toISOString();
    await db.transaction('rw', [db.projects, db.tasks], async () => {
      await db.projects.update(id, { deletedAt: now, updatedAt: now });
      await db.tasks.where('projectId').equals(id).modify({ projectId: null, updatedAt: now });
    });
  }
};
