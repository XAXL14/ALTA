import type { Task, TaskBucket, TaskStatus } from '@/types/models';

export function deriveTaskStatus(task: Pick<Task, 'completed' | 'deletedAt'>): TaskStatus {
  if (task.deletedAt) return 'deleted';
  return task.completed ? 'completed' : 'pending';
}

export function deriveTaskBucket(task: Pick<Task, 'rrule' | 'dateISO' | 'deletedAt'>): TaskBucket {
  if (task.deletedAt) return 'deleted';
  if (task.rrule) return 'recurring';
  if (task.dateISO) return 'scheduled';
  return 'inbox';
}

export function withTaskDerivedFields(task: Task): Task {
  const normalized: Task = {
    ...task,
    description: typeof task.description === 'string' ? task.description : '',
    subtasks: Array.isArray(task.subtasks) ? task.subtasks : [],
    tags: Array.isArray(task.tags) ? task.tags : [],
    completions: task.completions && typeof task.completions === 'object' ? task.completions : {},
    overrides: task.overrides && typeof task.overrides === 'object' ? task.overrides : {},
    deletedAt: task.deletedAt ?? null
  };
  return {
    ...normalized,
    status: deriveTaskStatus(normalized),
    bucket: deriveTaskBucket(normalized)
  };
}
