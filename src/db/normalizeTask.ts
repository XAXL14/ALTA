import type { Task, TaskBucket, TaskStatus } from '@/types/models';

export function deriveTaskStatus(task: Pick<Task, 'completed'>): TaskStatus {
  return task.completed ? 'completed' : 'pending';
}

export function deriveTaskBucket(task: Pick<Task, 'rrule' | 'dateISO'>): TaskBucket {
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
