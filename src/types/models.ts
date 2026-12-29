export type TaskPriority = 'high' | 'medium' | 'low';
export type TaskStatus = 'pending' | 'completed' | 'deleted';
export type TaskBucket = 'inbox' | 'scheduled' | 'recurring' | 'deleted';
export type EnergyLevel = 'deep' | 'medium' | 'light';
export type TimeOfDay = 'day' | 'evening';
export type AmbientSoundMode =
  | 'silent'
  | 'brown_noise'
  | 'soft_rain'
  | 'forest_wind'
  | 'deep_drone';
export type PerformanceMode = 'auto' | 'quality' | 'performance';
export type AccentPreset = 'cobalt' | 'silver' | 'emerald';
export type AppView =
  | 'today'
  | 'weekly'
  | 'monthly'
  | 'eisenhower'
  | 'zen'
  | 'habits'
  | 'notes'
  | 'analytics';

export type CategoryIconName =
  | 'GraduationCap'
  | 'Code2'
  | 'Gamepad2'
  | 'Dumbbell'
  | 'Wallet'
  | 'Layers'
  | 'BookOpen'
  | 'Briefcase'
  | 'Heart'
  | 'Sparkles';

export type SmartFilterRule =
  | 'under_15m'
  | 'rollover_gt_2'
  | 'deep_focus'
  | 'high_priority'
  | 'unscheduled';

export interface BaseEntity {
  id: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface Category extends BaseEntity {
  name: string;
  color: string;
  icon: CategoryIconName;
  order: number;
}

export interface Project extends BaseEntity {
  name: string;
  categoryId: string;
  color: string;
  description: string;
}

export interface Subtask {
  id: string;
  title: string;
  done: boolean;
}

export interface TaskOverride {
  title?: string;
  dateISO?: string;
  isAllDay?: boolean;
  startTime?: string | null;
  endTime?: string | null;
  estimatedMinutes?: number;
  isTop3?: boolean;
  timeOfDay?: TimeOfDay;
  order?: number;
  skipped?: boolean;
}

export interface Task extends BaseEntity {
  title: string;
  description: string;
  categoryId: string;
  projectId: string | null;
  subtasks: Subtask[];
  dateISO: string | null;
  isAllDay: boolean;
  startTime: string | null;
  endTime: string | null;
  estimatedMinutes: number;
  actualMinutes: number;
  priority: TaskPriority;
  energyLevel: EnergyLevel;
  isUrgent: boolean;
  isImportant: boolean;
  isTop3: boolean;
  timeOfDay: TimeOfDay;
  tags: string[];
  locationOrLink: string;
  completed: boolean;
  status?: TaskStatus;
  bucket?: TaskBucket;
  completedAt: string | null;
  rolloverCount: number;
  order: number;
  rrule: string | null;
  recurrenceStartISO: string | null;
  recurrenceEndISO: string | null;
  completions: Record<string, boolean>;
  overrides: Record<string, Partial<TaskOverride>>;
}

export interface ProjectedTask extends Task {
  masterId: string;
  instanceDateISO: string;
  isRecurring: boolean;
}

export interface Habit extends BaseEntity {
  title: string;
  categoryId: string;
  color: string;
  targetDaysPerWeek: number;
  completedDates: string[];
}

export interface DailyNote extends BaseEntity {
  dateISO: string;
  content: string;
  mood: 1 | 2 | 3 | 4 | 5;
  linkedTaskIds: string[];
}

export interface PomodoroLog extends BaseEntity {
  taskId: string | null;
  categoryId: string | null;
  dateISO: string;
  minutes: number;
}

export interface SmartFilter extends BaseEntity {
  name: string;
  rule: SmartFilterRule;
  color: string;
}

export interface AppSettings {
  id: 'singleton';
  theme: 'dark' | 'light';
  density: 'comfortable' | 'compact';
  performanceMode?: PerformanceMode;
  accentPreset?: AccentPreset;
  surfaceEffectsEnabled?: boolean;
  surfaceDepth?: number;
  railCollapsed?: boolean;
  dailyCapacityHours: number;
  pomodoroWorkMinutes: number;
  pomodoroShortBreakMinutes: number;
  pomodoroLongBreakMinutes: number;
  ambientSound: AmbientSoundMode;
  soundChimeEnabled: boolean;
  seededSampleData: boolean;
  updatedAt: string;
}

export interface PlannerBackupPayload {
  version: number;
  exportedAt: string;
  categories: Category[];
  projects: Project[];
  tasks: Task[];
  habits: Habit[];
  dailyNotes: DailyNote[];
  pomodoroLogs: PomodoroLog[];
  smartFilters: SmartFilter[];
  settings: AppSettings;
}
