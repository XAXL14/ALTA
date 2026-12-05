import Dexie, { type Table } from 'dexie';
import type {
  AppSettings,
  Category,
  DailyNote,
  Habit,
  PomodoroLog,
  Project,
  SmartFilter,
  Task
} from '@/types/models';

export class RooznegarDatabase extends Dexie {
  categories!: Table<Category, string>;
  projects!: Table<Project, string>;
  tasks!: Table<Task, string>;
  habits!: Table<Habit, string>;
  dailyNotes!: Table<DailyNote, string>;
  pomodoroLogs!: Table<PomodoroLog, string>;
  smartFilters!: Table<SmartFilter, string>;
  settings!: Table<AppSettings, string>;

  constructor() {
    super('RooznegarPlannerDB_v1');

    this.version(1).stores({
      categories: 'id, order, deletedAt',
      projects: 'id, categoryId, deletedAt',
      tasks: 'id, dateISO, categoryId, projectId, completed, isTop3, rrule, deletedAt',
      habits: 'id, categoryId, deletedAt',
      dailyNotes: 'id, &dateISO, deletedAt',
      pomodoroLogs: 'id, taskId, categoryId, dateISO, deletedAt',
      smartFilters: 'id, rule, deletedAt',
      settings: 'id'
    });

    this.version(2).stores({
      categories: 'id, order, updatedAt, deletedAt',
      projects: 'id, categoryId, updatedAt, deletedAt',
      tasks:
        'id, dateISO, categoryId, projectId, status, bucket, completed, isTop3, rrule, updatedAt, deletedAt, [dateISO+categoryId], [dateISO+status], [categoryId+status], [projectId+status]',
      habits: 'id, categoryId, updatedAt, deletedAt',
      dailyNotes: 'id, &dateISO, updatedAt, deletedAt',
      pomodoroLogs: 'id, dateISO, taskId, categoryId, [dateISO+categoryId], updatedAt, deletedAt',
      smartFilters: 'id, rule, updatedAt, deletedAt',
      settings: 'id'
    });
  }
}

export const db = new RooznegarDatabase();
