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
  return {
    ...task,
    status: deriveTaskStatus(task),
    bucket: deriveTaskBucket(task)
  };
}
