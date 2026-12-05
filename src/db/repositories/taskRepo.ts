import { db } from '@/db/database';
import type { Subtask, Task, TaskOverride } from '@/types/models';
import { measureDbQuery } from '@/utils/diagnostics';
import { getTodayISO } from '@/utils/jalaliDate';

export interface CreateTaskInput {
  title: string;
  description?: string;
  categoryId: string;
  projectId?: string | null;
  subtasks?: Subtask[];
  dateISO?: string | null;
  isAllDay?: boolean;
  startTime?: string | null;
  endTime?: string | null;
  estimatedMinutes?: number;
  priority?: Task['priority'];
  energyLevel?: Task['energyLevel'];
  isUrgent?: boolean;
  isImportant?: boolean;
  isTop3?: boolean;
  timeOfDay?: Task['timeOfDay'];
  tags?: string[];
  locationOrLink?: string;
  rrule?: string | null;
  recurrenceStartISO?: string | null;
  recurrenceEndISO?: string | null;
}

export interface TaskMutationResult {
  task: Task;
  before: Task | null;
}

export const taskRepo = {
  async listActive(): Promise<Task[]> {
    return measureDbQuery('tasks.listActive', async () => {
      const all = await db.tasks.toArray();
      return all.filter((t) => !t.deletedAt);
    });
  },

  async getById(id: string): Promise<Task | null> {
    const t = await db.tasks.get(id);
    return t && !t.deletedAt ? t : null;
  },

  async countTop3ForDate(dateISO: string, excludeId?: string): Promise<number> {
    const active = await this.listActive();
    return active.filter((t) => {
      if (t.id === excludeId) return false;
      if (t.rrule) {
        return Boolean(t.overrides[dateISO]?.isTop3);
      }
      return t.dateISO === dateISO && t.isTop3;
    }).length;
  },

  async create(input: CreateTaskInput): Promise<TaskMutationResult> {
    const now = new Date().toISOString();
    const dateISO = input.dateISO === undefined ? getTodayISO() : input.dateISO;
    const isRecurring = Boolean(input.rrule);

    let isTop3 = Boolean(input.isTop3);
    if (isTop3 && dateISO && !isRecurring) {
      const top3Count = await this.countTop3ForDate(dateISO);
      if (top3Count >= 3) isTop3 = false;
    }

    const active = await this.listActive();
    const sameDayMaxOrder = active
      .filter((t) => t.dateISO === dateISO)
      .reduce((max, t) => Math.max(max, t.order), 0);

    const task: Task = {
      id: crypto.randomUUID(),
      title: input.title.trim() || 'کار بدون عنوان',
      description: input.description?.trim() ?? '',
      categoryId: input.categoryId,
      projectId: input.projectId ?? null,
      subtasks: input.subtasks ?? [],
      dateISO,
      isAllDay: Boolean(input.isAllDay),
      startTime: input.startTime ?? null,
      endTime: input.endTime ?? null,
      estimatedMinutes: Math.max(5, Number(input.estimatedMinutes ?? 30)),
      actualMinutes: 0,
      priority: input.priority ?? 'medium',
      energyLevel: input.energyLevel ?? 'medium',
      isUrgent: Boolean(input.isUrgent ?? input.priority === 'high'),
      isImportant: Boolean(input.isImportant ?? input.priority !== 'low'),
      isTop3,
      timeOfDay: input.timeOfDay ?? 'day',
      tags: input.tags ?? [],
      locationOrLink: input.locationOrLink?.trim() ?? '',
      completed: false,
      completedAt: null,
      rolloverCount: 0,
      order: sameDayMaxOrder + 1,
      rrule: input.rrule ?? null,
      recurrenceStartISO: isRecurring ? input.recurrenceStartISO ?? dateISO ?? getTodayISO() : null,
      recurrenceEndISO: isRecurring ? input.recurrenceEndISO ?? null : null,
      completions: {},
      overrides: {},
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    };

    await db.tasks.add(task);
    return { task, before: null };
  },

  async update(id: string, patch: Partial<Task>): Promise<TaskMutationResult | null> {
    const existing = await db.tasks.get(id);
    if (!existing || existing.deletedAt) return null;

    const before: Task = structuredClone(existing);
    const updated: Task = {
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString()
    };

    await db.tasks.put(updated);
    return { task: updated, before };
  },

  async softDelete(id: string): Promise<TaskMutationResult | null> {
    const existing = await db.tasks.get(id);
    if (!existing || existing.deletedAt) return null;

    const before: Task = structuredClone(existing);
    const now = new Date().toISOString();
    const updated: Task = {
      ...existing,
      deletedAt: now,
      updatedAt: now
    };
    await db.tasks.put(updated);
    return { task: updated, before };
  },

  async restoreSnapshot(snapshot: Task | null, deleteTargetId?: string): Promise<void> {
    if (snapshot) {
      await db.tasks.put(structuredClone(snapshot));
    } else if (deleteTargetId) {
      const now = new Date().toISOString();
      await db.tasks.update(deleteTargetId, { deletedAt: now, updatedAt: now });
    }
  },

  async toggleComplete(id: string, instanceDateISO: string): Promise<TaskMutationResult | null> {
    const existing = await db.tasks.get(id);
    if (!existing || existing.deletedAt) return null;

    const before: Task = structuredClone(existing);
    const now = new Date().toISOString();

    if (existing.rrule) {
      const nextCompletions = { ...existing.completions };
      if (nextCompletions[instanceDateISO]) {
        delete nextCompletions[instanceDateISO];
      } else {
        nextCompletions[instanceDateISO] = true;
      }
      const updated: Task = {
        ...existing,
        completions: nextCompletions,
        updatedAt: now
      };
      await db.tasks.put(updated);
      return { task: updated, before };
    }

    const nextDone = !existing.completed;
    const updated: Task = {
      ...existing,
      completed: nextDone,
      completedAt: nextDone ? now : null,
      updatedAt: now
    };
    await db.tasks.put(updated);
    return { task: updated, before };
  },

  async toggleTop3(
    id: string,
    instanceDateISO: string
  ): Promise<{ ok: boolean; reason?: 'limit_reached'; result?: TaskMutationResult }> {
    const existing = await db.tasks.get(id);
    if (!existing || existing.deletedAt) return { ok: false };

    const before: Task = structuredClone(existing);
    const now = new Date().toISOString();

    if (existing.rrule) {
      const current = Boolean(existing.overrides[instanceDateISO]?.isTop3);
      if (!current) {
        const count = await this.countTop3ForDate(instanceDateISO, id);
        if (count >= 3) return { ok: false, reason: 'limit_reached' };
      }
      const nextOverrides: Record<string, Partial<TaskOverride>> = {
        ...existing.overrides,
        [instanceDateISO]: {
          ...(existing.overrides[instanceDateISO] ?? {}),
          isTop3: !current
        }
      };
      const updated: Task = { ...existing, overrides: nextOverrides, updatedAt: now };
      await db.tasks.put(updated);
      return { ok: true, result: { task: updated, before } };
    }

    if (!existing.isTop3 && existing.dateISO) {
      const count = await this.countTop3ForDate(existing.dateISO, id);
      if (count >= 3) return { ok: false, reason: 'limit_reached' };
    }

    const updated: Task = { ...existing, isTop3: !existing.isTop3, updatedAt: now };
    await db.tasks.put(updated);
    return { ok: true, result: { task: updated, before } };
  },

  async updateScheduleOverride(
    id: string,
    instanceDateISO: string,
    patch: { startTime: string | null; endTime: string | null; estimatedMinutes: number }
  ): Promise<TaskMutationResult | null> {
    const existing = await db.tasks.get(id);
    if (!existing || existing.deletedAt) return null;

    const before: Task = structuredClone(existing);
    const now = new Date().toISOString();

    if (existing.rrule) {
      const updated: Task = {
        ...existing,
        overrides: {
          ...existing.overrides,
          [instanceDateISO]: {
            ...(existing.overrides[instanceDateISO] ?? {}),
            startTime: patch.startTime,
            endTime: patch.endTime,
            estimatedMinutes: patch.estimatedMinutes,
            isAllDay: false
          }
        },
        updatedAt: now
      };
      await db.tasks.put(updated);
      return { task: updated, before };
    }

    const updated: Task = {
      ...existing,
      dateISO: instanceDateISO,
      isAllDay: false,
      startTime: patch.startTime,
      endTime: patch.endTime,
      estimatedMinutes: patch.estimatedMinutes,
      updatedAt: now
    };
    await db.tasks.put(updated);
    return { task: updated, before };
  },

  async moveDayAndReorder(
    taskId: string,
    targetDateISO: string,
    orderedTaskIds: string[]
  ): Promise<TaskMutationResult | null> {
    const existing = await db.tasks.get(taskId);
    if (!existing || existing.deletedAt) return null;

    const before: Task = structuredClone(existing);
    const now = new Date().toISOString();

    await db.transaction('rw', db.tasks, async () => {
      if (!existing.rrule) {
        await db.tasks.update(taskId, { dateISO: targetDateISO, updatedAt: now });
      }
      for (let i = 0; i < orderedTaskIds.length; i += 1) {
        const tid = orderedTaskIds[i];
        const target = await db.tasks.get(tid);
        if (!target || target.deletedAt) continue;
        if (target.rrule) {
          await db.tasks.update(tid, {
            overrides: {
              ...target.overrides,
              [targetDateISO]: {
                ...(target.overrides[targetDateISO] ?? {}),
                order: i + 1
              }
            },
            updatedAt: now
          });
        } else {
          await db.tasks.update(tid, { order: i + 1, updatedAt: now });
        }
      }
    });

    const updated = await db.tasks.get(taskId);
    return updated ? { task: updated, before } : null;
  }
};
