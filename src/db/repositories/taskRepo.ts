import { db } from '@/db/database';
import { withTaskDerivedFields } from '@/db/normalizeTask';
import { normalizePersianClient, searchWorkspaceBridge } from '@/bridge/nativeEngine';
import { useOptimisticStore } from '@/store/useOptimisticStore';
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

export interface SidebarCountsSnapshot {
  inboxPending: number;
  todayPending: number;
  under15m: number;
  rolloverGt2: number;
  deepFocus: number;
  highPriority: number;
  unscheduled: number;
  categoryCounts: Record<string, number>;
  projectCounts: Record<string, number>;
  projectTotals: Record<string, number>;
  projectCompleted: Record<string, number>;
}

const pendingBatch = new Map<string, Task>();
let batchTimer: ReturnType<typeof setTimeout> | null = null;
let inflightResolvers: Array<{ resolve: () => void; reject: (err: unknown) => void }> = [];

function notifyDbError(message: string): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('alta:db-error', { detail: message }));
  }
}

function scheduleOptimisticCleanup(ids: string[]): void {
  setTimeout(() => {
    useOptimisticStore.getState().clearOptimistic(ids);
  }, 150);
}

async function flushPendingBatch(): Promise<void> {
  if (batchTimer) {
    clearTimeout(batchTimer);
    batchTimer = null;
  }
  if (pendingBatch.size === 0) return;
  const items = Array.from(pendingBatch.values());
  const resolvers = inflightResolvers;
  pendingBatch.clear();
  inflightResolvers = [];

  try {
    await db.transaction('rw', db.tasks, async () => {
      await db.tasks.bulkPut(items);
    });
    scheduleOptimisticCleanup(items.map((t) => t.id));
    for (const r of resolvers) r.resolve();
  } catch (err) {
    for (const r of resolvers) r.reject(err);
  }
}

export const taskRepo = {
  async listActive(): Promise<Task[]> {
    return measureDbQuery('tasks.listActive', async () => {
      const all = await db.tasks.toArray();
      return all.filter((t) => !t.deletedAt);
    });
  },

  async listForDateRange(startISO: string, endISO: string): Promise<Task[]> {
    return measureDbQuery(`tasks.range(${startISO}..${endISO})`, async () => {
      const [scheduled, recurring] = await Promise.all([
        db.tasks
          .where('dateISO')
          .between(startISO, endISO, true, true)
          .filter((t) => !t.deletedAt && !t.rrule)
          .toArray(),
        db.tasks.where('bucket').equals('recurring').toArray()
      ]);

      const byId = new Map<string, Task>();
      for (const t of scheduled) byId.set(t.id, t);
      for (const r of recurring) byId.set(r.id, r);
      return Array.from(byId.values());
    });
  },

  async listUpcomingPendingRange(startISO: string, endISO: string): Promise<Task[]> {
    return measureDbQuery(`tasks.upcomingPending(${startISO}..${endISO})`, async () => {
      const rows = await db.tasks
        .where('[dateISO+status]')
        .between([startISO, 'pending'], [endISO, 'pending'], true, true)
        .toArray();
      return rows.filter((t) => !t.rrule);
    });
  },

  async listInbox(): Promise<Task[]> {
    return measureDbQuery('tasks.listInbox', async () => {
      return db.tasks.where('bucket').equals('inbox').toArray();
    });
  },

  async listForDateAndInbox(dateISO: string): Promise<Task[]> {
    return this.listForRangeAndInbox(dateISO, dateISO);
  },

  async listForRangeAndInbox(startISO: string, endISO: string): Promise<Task[]> {
    const [ranged, inbox] = await Promise.all([
      this.listForDateRange(startISO, endISO),
      this.listInbox()
    ]);
    const byId = new Map<string, Task>();
    for (const t of ranged) byId.set(t.id, t);
    for (const t of inbox) byId.set(t.id, t);
    return Array.from(byId.values());
  },

  async listPendingActive(limit = 500): Promise<Task[]> {
    return measureDbQuery(`tasks.listPending(${limit})`, async () => {
      const rows = await db.tasks
        .where('status')
        .equals('pending')
        .filter((t) => !t.deletedAt)
        .limit(limit)
        .toArray();
      if (rows.length > 0) return rows;
      return db.tasks
        .filter((t) => !t.deletedAt && !t.completed)
        .limit(limit)
        .toArray();
    });
  },

  async listCompletedPaginated(offset: number, limit: number, query = ''): Promise<Task[]> {
    return measureDbQuery('tasks.listCompleted', async () => {
      const q = query.trim().toLowerCase();
      const rows = await db.tasks
        .where('status')
        .equals('completed')
        .filter((t) => {
          if (t.deletedAt) return false;
          if (!q) return true;
          return (
            t.title.toLowerCase().includes(q) ||
            (t.description ?? '').toLowerCase().includes(q) ||
            (t.tags ?? []).some((tg) => tg.toLowerCase().includes(q))
          );
        })
        .toArray();
      rows.sort((a, b) => (b.completedAt ?? b.updatedAt).localeCompare(a.completedAt ?? a.updatedAt));
      return rows.slice(offset, offset + limit);
    });
  },

  async searchTasks(query: string, limit = 80): Promise<Task[]> {
    return measureDbQuery('tasks.search', async () => {
      const q = normalizePersianClient(query);
      if (!q) {
        const pending = await this.listPendingActive(limit);
        return pending;
      }
      const candidates = await db.tasks.filter((t) => !t.deletedAt).limit(5000).toArray();
      const hits = await searchWorkspaceBridge(
        query,
        candidates.map((t) => ({
          id: t.id,
          kind: 'task',
          title: t.title,
          body: t.description ?? '',
          tags: t.tags ?? [],
          completed: t.completed
        })),
        limit
      );
      const byId = new Map(candidates.map((t) => [t.id, t]));
      return hits.map((h) => byId.get(h.id)).filter((t): t is Task => Boolean(t));
    });
  },

  async getSidebarCounts(todayISO: string): Promise<SidebarCountsSnapshot> {
    return measureDbQuery('tasks.sidebarCounts', async () => {
      const snap: SidebarCountsSnapshot = {
        inboxPending: 0,
        todayPending: 0,
        under15m: 0,
        rolloverGt2: 0,
        deepFocus: 0,
        highPriority: 0,
        unscheduled: 0,
        categoryCounts: {},
        projectCounts: {},
        projectTotals: {},
        projectCompleted: {}
      };

      const [categories, projects, inboxPending, todayPending] = await Promise.all([
        db.categories.toArray(),
        db.projects.toArray(),
        db.tasks.where('bucket').equals('inbox').count(),
        db.tasks.where('[dateISO+status]').equals([todayISO, 'pending']).count()
      ]);

      snap.inboxPending = inboxPending;
      snap.todayPending = todayPending;

      await Promise.all([
        ...categories
          .filter((c) => !c.deletedAt)
          .map(async (cat) => {
            snap.categoryCounts[cat.id] = await db.tasks
              .where('[categoryId+status]')
              .equals([cat.id, 'pending'])
              .count();
          }),
        ...projects
          .filter((p) => !p.deletedAt)
          .map(async (proj) => {
            const [pendingCnt, completedCnt] = await Promise.all([
              db.tasks.where('[projectId+status]').equals([proj.id, 'pending']).count(),
              db.tasks.where('[projectId+status]').equals([proj.id, 'completed']).count()
            ]);
            snap.projectCounts[proj.id] = pendingCnt;
            snap.projectCompleted[proj.id] = completedCnt;
            snap.projectTotals[proj.id] = pendingCnt + completedCnt;
          })
      ]);

      return snap;
    });
  },

  async getYearCompletionCounts(startISO: string, endISO: string): Promise<Record<string, number>> {
    return measureDbQuery(`tasks.yearCounts(${startISO}..${endISO})`, async () => {
      const counts: Record<string, number> = {};
      await db.tasks
        .where('[dateISO+status]')
        .between([startISO, 'completed'], [endISO, 'completed\uffff'], true, true)
        .eachPrimaryKey((pk) => {
          void pk;
        })
        .catch(() => undefined);

      await db.tasks
        .where('[dateISO+status]')
        .between([startISO, 'completed'], [endISO, 'completed\uffff'], true, true)
        .each((t) => {
          if (!t.deletedAt && t.completed && t.dateISO) {
            counts[t.dateISO] = (counts[t.dateISO] ?? 0) + 1;
          }
        });
      return counts;
    });
  },

  async getById(id: string): Promise<Task | null> {
    const optimistic = useOptimisticStore.getState().patches[id];
    if (optimistic !== undefined) {
      return optimistic && !optimistic.deletedAt ? optimistic : null;
    }
    const t = await db.tasks.get(id);
    return t && !t.deletedAt ? t : null;
  },

  async countTop3ForDate(dateISO: string, excludeId?: string): Promise<number> {
    const [dayTasks, recurringTasks] = await Promise.all([
      db.tasks
        .where('dateISO')
        .equals(dateISO)
        .filter((t) => !t.deletedAt && !t.rrule && t.isTop3 && t.id !== excludeId)
        .toArray(),
      db.tasks
        .where('rrule')
        .above('')
        .filter((t) => !t.deletedAt && t.id !== excludeId && Boolean(t.overrides[dateISO]?.isTop3))
        .toArray()
    ]);
    return dayTasks.length + recurringTasks.length;
  },

  queueBatchPut(tasks: Task[]): Promise<void> {
    const normalized = tasks.map(withTaskDerivedFields);
    for (const item of normalized) {
      pendingBatch.set(item.id, item);
    }
    return new Promise((resolve, reject) => {
      inflightResolvers.push({ resolve, reject });
      if (batchTimer) clearTimeout(batchTimer);
      batchTimer = setTimeout(() => {
        void flushPendingBatch();
      }, 65);
    });
  },

  async flushBatch(): Promise<void> {
    await flushPendingBatch();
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

    const existingSameDay = dateISO
      ? await db.tasks
          .where('dateISO')
          .equals(dateISO)
          .filter((t) => !t.deletedAt)
          .toArray()
      : await this.listInbox();
    const sameDayMaxOrder = existingSameDay.reduce((max, t) => Math.max(max, t.order), 0);

    const task: Task = withTaskDerivedFields({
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
    });

    const opt = useOptimisticStore.getState();
    const rollback = opt.applyOptimistic([task]);
    try {
      await db.tasks.add(task);
      scheduleOptimisticCleanup([task.id]);
      return { task, before: null };
    } catch (err) {
      opt.rollbackOptimistic(rollback);
      notifyDbError('ذخیرهٔ کار جدید انجام نشد. دوباره تلاش کنید.');
      throw err;
    }
  },

  async update(id: string, patch: Partial<Task>): Promise<TaskMutationResult | null> {
    const existing = await this.getById(id);
    if (!existing) return null;

    const before: Task = structuredClone(existing);
    const updated: Task = withTaskDerivedFields({
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString()
    });

    const opt = useOptimisticStore.getState();
    const rollback = opt.applyOptimistic([updated]);
    try {
      await db.tasks.put(updated);
      scheduleOptimisticCleanup([updated.id]);
      return { task: updated, before };
    } catch (err) {
      opt.rollbackOptimistic(rollback);
      notifyDbError('به‌روزرسانی کار انجام نشد؛ تغییرات به حالت قبلی برگشت.');
      throw err;
    }
  },

  async softDelete(id: string): Promise<TaskMutationResult | null> {
    const existing = await this.getById(id);
    if (!existing) return null;

    const before: Task = structuredClone(existing);
    const now = new Date().toISOString();
    const updated: Task = withTaskDerivedFields({
      ...existing,
      deletedAt: now,
      updatedAt: now
    });

    const opt = useOptimisticStore.getState();
    const rollback = opt.applyOptimisticDelete([id]);
    try {
      await db.tasks.put(updated);
      scheduleOptimisticCleanup([id]);
      return { task: updated, before };
    } catch (err) {
      opt.rollbackOptimistic(rollback);
      notifyDbError('حذف کار انجام نشد؛ مورد به جای قبلی برگشت.');
      throw err;
    }
  },

  async restoreSnapshot(snapshot: Task | null, deleteTargetId?: string): Promise<void> {
    await flushPendingBatch();
    if (snapshot) {
      const normalized = withTaskDerivedFields(structuredClone(snapshot));
      const opt = useOptimisticStore.getState();
      const rollback = opt.applyOptimistic([normalized]);
      try {
        await db.tasks.put(normalized);
        scheduleOptimisticCleanup([normalized.id]);
      } catch (err) {
        opt.rollbackOptimistic(rollback);
        notifyDbError('بازگردانی وضعیت انجام نشد. دوباره تلاش کنید.');
        throw err;
      }
    } else if (deleteTargetId) {
      const now = new Date().toISOString();
      const existing = await db.tasks.get(deleteTargetId);
      if (existing) {
        const deleted = withTaskDerivedFields({ ...existing, deletedAt: now, updatedAt: now });
        await db.tasks.put(deleted);
      }
    }
  },

  async toggleComplete(id: string, instanceDateISO: string): Promise<TaskMutationResult | null> {
    const existing = await this.getById(id);
    if (!existing) return null;

    const before: Task = structuredClone(existing);
    const now = new Date().toISOString();

    let updated: Task;
    if (existing.rrule) {
      const nextCompletions = { ...existing.completions };
      if (nextCompletions[instanceDateISO]) {
        delete nextCompletions[instanceDateISO];
      } else {
        nextCompletions[instanceDateISO] = true;
      }
      updated = withTaskDerivedFields({
        ...existing,
        completions: nextCompletions,
        updatedAt: now
      });
    } else {
      const nextDone = !existing.completed;
      updated = withTaskDerivedFields({
        ...existing,
        completed: nextDone,
        completedAt: nextDone ? now : null,
        updatedAt: now
      });
    }

    const opt = useOptimisticStore.getState();
    const rollback = opt.applyOptimistic([updated]);
    try {
      await this.queueBatchPut([updated]);
      return { task: updated, before };
    } catch (err) {
      opt.rollbackOptimistic(rollback);
      notifyDbError('ثبت وضعیت انجام کار ناموفق بود و به حالت قبلی برگشت.');
      throw err;
    }
  },

  async toggleTop3(
    id: string,
    instanceDateISO: string
  ): Promise<{ ok: boolean; reason?: 'limit_reached'; result?: TaskMutationResult }> {
    const existing = await this.getById(id);
    if (!existing) return { ok: false };

    const before: Task = structuredClone(existing);
    const now = new Date().toISOString();

    let updated: Task;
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
      updated = withTaskDerivedFields({ ...existing, overrides: nextOverrides, updatedAt: now });
    } else {
      if (!existing.isTop3 && existing.dateISO) {
        const count = await this.countTop3ForDate(existing.dateISO, id);
        if (count >= 3) return { ok: false, reason: 'limit_reached' };
      }
      updated = withTaskDerivedFields({ ...existing, isTop3: !existing.isTop3, updatedAt: now });
    }

    const opt = useOptimisticStore.getState();
    const rollback = opt.applyOptimistic([updated]);
    try {
      await db.tasks.put(updated);
      scheduleOptimisticCleanup([updated.id]);
      return { ok: true, result: { task: updated, before } };
    } catch (err) {
      opt.rollbackOptimistic(rollback);
      notifyDbError('تغییر وضعیت کار حیاتی انجام نشد.');
      throw err;
    }
  },

  async updateScheduleOverride(
    id: string,
    instanceDateISO: string,
    patch: { startTime: string | null; endTime: string | null; estimatedMinutes: number }
  ): Promise<TaskMutationResult | null> {
    const existing = await this.getById(id);
    if (!existing) return null;

    const before: Task = structuredClone(existing);
    const now = new Date().toISOString();

    const updated: Task = existing.rrule
      ? withTaskDerivedFields({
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
        })
      : withTaskDerivedFields({
          ...existing,
          dateISO: instanceDateISO,
          isAllDay: false,
          startTime: patch.startTime,
          endTime: patch.endTime,
          estimatedMinutes: patch.estimatedMinutes,
          updatedAt: now
        });

    const opt = useOptimisticStore.getState();
    const rollback = opt.applyOptimistic([updated]);
    try {
      await db.tasks.put(updated);
      scheduleOptimisticCleanup([updated.id]);
      return { task: updated, before };
    } catch (err) {
      opt.rollbackOptimistic(rollback);
      notifyDbError('زمان‌بندی کار ثبت نشد؛ تغییرات به حالت قبلی برگشت.');
      throw err;
    }
  },

  async moveDayAndReorder(
    taskId: string,
    targetDateISO: string | null,
    orderedTaskIds: string[],
    sourceDateISO?: string | null
  ): Promise<TaskMutationResult | null> {
    await flushPendingBatch();
    const existing = await this.getById(taskId);
    if (!existing) return null;

    const before: Task = structuredClone(existing);
    const now = new Date().toISOString();
    const uniqueIds = Array.from(new Set([taskId, ...orderedTaskIds]));
    const rows = (await db.tasks.bulkGet(uniqueIds)).filter(
      (t): t is Task => Boolean(t && !t.deletedAt)
    );
    const rowMap = new Map(rows.map((r) => [r.id, r]));

    const updates = new Map<string, Task>();

    const moved = rowMap.get(taskId) ?? existing;
    if (moved.rrule) {
      if (targetDateISO && sourceDateISO && sourceDateISO !== targetDateISO) {
        const nextOverrides: Record<string, Partial<TaskOverride>> = {
          ...moved.overrides,
          [sourceDateISO]: {
            ...(moved.overrides[sourceDateISO] ?? {}),
            skipped: true
          },
          [targetDateISO]: {
            ...(moved.overrides[targetDateISO] ?? {}),
            dateISO: targetDateISO,
            skipped: false
          }
        };
        updates.set(
          taskId,
          withTaskDerivedFields({
            ...moved,
            overrides: nextOverrides,
            updatedAt: now
          })
        );
      }
    } else {
      updates.set(
        taskId,
        withTaskDerivedFields({
          ...moved,
          dateISO: targetDateISO,
          updatedAt: now
        })
      );
    }

    for (let i = 0; i < orderedTaskIds.length; i += 1) {
      const tid = orderedTaskIds[i];
      const base = updates.get(tid) ?? rowMap.get(tid);
      if (!base) continue;
      if (base.rrule && targetDateISO) {
        updates.set(
          tid,
          withTaskDerivedFields({
            ...base,
            overrides: {
              ...base.overrides,
              [targetDateISO]: {
                ...(base.overrides[targetDateISO] ?? {}),
                order: i + 1
              }
            },
            updatedAt: now
          })
        );
      } else if (!base.rrule) {
        updates.set(
          tid,
          withTaskDerivedFields({
            ...base,
            order: i + 1,
            updatedAt: now
          })
        );
      }
    }

    const batch = Array.from(updates.values());
    if (batch.length === 0) return { task: moved, before };

    const opt = useOptimisticStore.getState();
    const rollback = opt.applyOptimistic(batch);
    try {
      await db.transaction('rw', db.tasks, async () => {
        await db.tasks.bulkPut(batch);
      });
      scheduleOptimisticCleanup(batch.map((b) => b.id));
      const updated = updates.get(taskId) ?? moved;
      return { task: updated, before };
    } catch (err) {
      opt.rollbackOptimistic(rollback);
      notifyDbError('جابه‌جایی کار انجام نشد؛ موقعیت قبلی برگشت.');
      throw err;
    }
  }
};
