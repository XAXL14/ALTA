import { RRule } from 'rrule';
import { db } from '@/db/database';
import { withTaskDerivedFields } from '@/db/normalizeTask';
import type {
  AppSettings,
  Category,
  CategoryIconName,
  DailyNote,
  Habit,
  PlannerBackupPayload,
  PomodoroLog,
  Project,
  SmartFilter,
  Task
} from '@/types/models';
import {
  formatLocalDateToISO,
  getJalaliMonthDaysCount,
  jalaliPartsToISO,
  parseISODate
} from '@/utils/jalaliDate';
import { toPersianDigits } from '@/utils/persianDigits';

const DATE_YMD_RE = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/;
const VALID_ICONS = new Set<CategoryIconName>([
  'GraduationCap',
  'Code2',
  'Gamepad2',
  'Dumbbell',
  'Wallet',
  'Layers',
  'BookOpen',
  'Briefcase',
  'Heart',
  'Sparkles'
]);

function normalizeAsciiDigits(input: string): string {
  return input
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .trim();
}

export interface DateNormalizationResult {
  iso: string | null;
  convertedFromJalali: boolean;
  invalid: boolean;
}

/**
 * Validates YYYY-MM-DD strictly as Gregorian (1970..2100).
 * If a Jalali date (1300..1500) is detected, safely converts to Gregorian ISO.
 */
export function parseAndNormalizeDateISO(raw: unknown): DateNormalizationResult {
  if (raw === null || raw === undefined || raw === '') {
    return { iso: null, convertedFromJalali: false, invalid: false };
  }
  if (typeof raw !== 'string') {
    return { iso: null, convertedFromJalali: false, invalid: true };
  }

  const ascii = normalizeAsciiDigits(raw);
  const match = DATE_YMD_RE.exec(ascii);
  if (!match) {
    return { iso: null, convertedFromJalali: false, invalid: true };
  }

  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);

  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) {
    return { iso: null, convertedFromJalali: false, invalid: true };
  }

  if (y >= 1300 && y <= 1500) {
    if (m < 1 || m > 12) return { iso: null, convertedFromJalali: false, invalid: true };
    const maxDays = getJalaliMonthDaysCount(y, m);
    if (d < 1 || d > maxDays) return { iso: null, convertedFromJalali: false, invalid: true };
    try {
      const converted = jalaliPartsToISO(y, m, d);
      return { iso: converted, convertedFromJalali: true, invalid: false };
    } catch {
      return { iso: null, convertedFromJalali: false, invalid: true };
    }
  }

  if (y >= 1970 && y <= 2100) {
    if (m < 1 || m > 12 || d < 1 || d > 31) {
      return { iso: null, convertedFromJalali: false, invalid: true };
    }
    const candidate = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const parsed = parseISODate(candidate);
    if (Number.isNaN(parsed.getTime()) || formatLocalDateToISO(parsed) !== candidate) {
      return { iso: null, convertedFromJalali: false, invalid: true };
    }
    return { iso: candidate, convertedFromJalali: false, invalid: false };
  }

  return { iso: null, convertedFromJalali: false, invalid: true };
}

function isValidRRuleString(ruleStr: string): boolean {
  try {
    const clean = ruleStr.trim().replace(/^RRULE:/i, '');
    if (!clean) return false;
    const opts = RRule.parseString(clean);
    if (typeof opts.freq !== 'number') return false;
    new RRule(opts);
    return true;
  } catch {
    return false;
  }
}

function safeId(raw: unknown): { id: string; generated: boolean } {
  if (typeof raw === 'string' && raw.trim().length > 0) {
    return { id: raw.trim(), generated: false };
  }
  return { id: crypto.randomUUID(), generated: true };
}

function safeIsoTimestamp(raw: unknown, fallback: string): string {
  if (typeof raw === 'string' && raw.trim().length > 0) {
    const ms = Date.parse(raw);
    if (!Number.isNaN(ms)) return new Date(ms).toISOString();
  }
  return fallback;
}

export interface ImportSanitizationSummary {
  tasksCount: number;
  categoriesCount: number;
  habitsCount: number;
  notesCount: number;
  projectsCount: number;
  pomodoroLogsCount: number;
  smartFiltersCount: number;
  fixedDatesCount: number;
  fixedArraysCount: number;
  invalidRRuleFixedCount: number;
  remappedCategoriesCount: number;
  generatedIdsCount: number;
  droppedRecordsCount: number;
}

export interface ImportSanitizationResult {
  payload: PlannerBackupPayload;
  summary: ImportSanitizationSummary;
  warnings: string[];
  autoCreatedMiscCategory: boolean;
}

export interface SanitizeOptions {
  nowISO?: string;
  existingCategories?: Category[];
}

export function sanitizeBackupPayload(
  rawText: string,
  options: SanitizeOptions = {}
): ImportSanitizationResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('فایل انتخاب‌شده JSON معتبر نیست؛ خطای نحوی در خواندن متن وجود دارد.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('ساختار ریشه فایل JSON باید یک آبجکت معتبر باشد.');
  }

  const data = parsed as Record<string, unknown>;
  const hasKnownArray =
    Array.isArray(data.tasks) ||
    Array.isArray(data.categories) ||
    Array.isArray(data.habits) ||
    Array.isArray(data.dailyNotes);

  if (!hasKnownArray) {
    throw new Error('فایل پشتیبان فاقد ساختار جدول‌های اصلی ALTA (کارها، دسته‌بندی‌ها یا عادت‌ها) است.');
  }

  const now = options.nowISO ?? new Date().toISOString();
  const warnings: string[] = [];
  const pushWarning = (msg: string) => {
    if (warnings.length < 30) warnings.push(msg);
  };

  let fixedDatesCount = 0;
  let fixedArraysCount = 0;
  let invalidRRuleFixedCount = 0;
  let remappedCategoriesCount = 0;
  let generatedIdsCount = 0;
  let droppedRecordsCount = 0;
  let autoCreatedMiscCategory = false;

  // 1. Categories
  const rawCategories = Array.isArray(data.categories) ? data.categories : [];
  const categories: Category[] = [];
  rawCategories.forEach((rawCat, idx) => {
    if (!rawCat || typeof rawCat !== 'object') {
      droppedRecordsCount += 1;
      pushWarning(`دسته‌بندی ردیف ${toPersianDigits(idx + 1)} ساختار معیوب داشت و نادیده گرفته شد.`);
      return;
    }
    const c = rawCat as Record<string, unknown>;
    const idInfo = safeId(c.id);
    if (idInfo.generated) generatedIdsCount += 1;
    const name = typeof c.name === 'string' && c.name.trim() ? c.name.trim() : `دسته ${toPersianDigits(idx + 1)}`;
    const color =
      typeof c.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(c.color.trim())
        ? c.color.trim()
        : '#94a3b8';
    const iconRaw = typeof c.icon === 'string' ? (c.icon as CategoryIconName) : 'Layers';
    const icon: CategoryIconName = VALID_ICONS.has(iconRaw) ? iconRaw : 'Layers';
    categories.push({
      id: idInfo.id,
      name,
      color,
      icon,
      order: typeof c.order === 'number' && Number.isFinite(c.order) ? c.order : idx + 1,
      createdAt: safeIsoTimestamp(c.createdAt, now),
      updatedAt: safeIsoTimestamp(c.updatedAt, now),
      deletedAt: typeof c.deletedAt === 'string' ? c.deletedAt : null
    });
  });

  const existingCategories = options.existingCategories ?? [];
  const allKnownCats = [...categories, ...existingCategories];
  let miscCat =
    categories.find((c) => !c.deletedAt && c.name.trim() === 'متفرقه') ??
    existingCategories.find((c) => !c.deletedAt && c.name.trim() === 'متفرقه');

  const ensureMiscCategoryId = (): string => {
    if (miscCat) return miscCat.id;
    const created: Category = {
      id: crypto.randomUUID(),
      name: 'متفرقه',
      color: '#94a3b8',
      icon: 'Layers',
      order: categories.length + 1,
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    };
    categories.push(created);
    miscCat = created;
    autoCreatedMiscCategory = true;
    return created.id;
  };

  const validCategoryIds = new Set(allKnownCats.map((c) => c.id));
  const resolveCategoryId = (rawCatId: unknown, contextLabel: string): string => {
    if (typeof rawCatId === 'string' && validCategoryIds.has(rawCatId)) {
      return rawCatId;
    }
    remappedCategoriesCount += 1;
    const fallbackId = ensureMiscCategoryId();
    validCategoryIds.add(fallbackId);
    pushWarning(`دسته‌بندی نامعتبر برای ${contextLabel} به «متفرقه» نگاشت شد.`);
    return fallbackId;
  };

  // 2. Projects
  const rawProjects = Array.isArray(data.projects) ? data.projects : [];
  const projects: Project[] = [];
  rawProjects.forEach((rawProj, idx) => {
    if (!rawProj || typeof rawProj !== 'object') {
      droppedRecordsCount += 1;
      return;
    }
    const p = rawProj as Record<string, unknown>;
    const idInfo = safeId(p.id);
    if (idInfo.generated) generatedIdsCount += 1;
    const name = typeof p.name === 'string' && p.name.trim() ? p.name.trim() : `پروژه ${toPersianDigits(idx + 1)}`;
    projects.push({
      id: idInfo.id,
      name,
      categoryId: resolveCategoryId(p.categoryId, `پروژه «${name}»`),
      color:
        typeof p.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(p.color.trim())
          ? p.color.trim()
          : '#60a5fa',
      description: typeof p.description === 'string' ? p.description : '',
      createdAt: safeIsoTimestamp(p.createdAt, now),
      updatedAt: safeIsoTimestamp(p.updatedAt, now),
      deletedAt: typeof p.deletedAt === 'string' ? p.deletedAt : null
    });
  });

  // 3. Tasks
  const rawTasks = Array.isArray(data.tasks) ? data.tasks : [];
  const tasks: Task[] = [];
  rawTasks.forEach((rawTask, idx) => {
    if (!rawTask || typeof rawTask !== 'object') {
      droppedRecordsCount += 1;
      pushWarning(`کار ردیف ${toPersianDigits(idx + 1)} ساختار معیوب داشت و حذف شد.`);
      return;
    }
    const t = rawTask as Record<string, unknown>;
    if (typeof t.title !== 'string' || !t.title.trim()) {
      droppedRecordsCount += 1;
      pushWarning(`کار ردیف ${toPersianDigits(idx + 1)} بدون عنوان بود و نادیده گرفته شد.`);
      return;
    }
    const idInfo = safeId(t.id);
    if (idInfo.generated) generatedIdsCount += 1;

    const title = t.title.trim();

    // Normalize dates
    const dNorm = parseAndNormalizeDateISO(t.dateISO);
    if (dNorm.convertedFromJalali) {
      fixedDatesCount += 1;
      pushWarning(`تاریخ شمسی کار «${title}» به معادل میلادی استاندارد تبدیل شد.`);
    } else if (dNorm.invalid) {
      fixedDatesCount += 1;
      pushWarning(`تاریخ نامعتبر کار «${title}» پاکسازی و به صندوق ورودی منتقل شد.`);
    }

    const rStartNorm = parseAndNormalizeDateISO(t.recurrenceStartISO);
    if (rStartNorm.convertedFromJalali || rStartNorm.invalid) {
      fixedDatesCount += 1;
    }
    const rEndNorm = parseAndNormalizeDateISO(t.recurrenceEndISO);
    if (rEndNorm.convertedFromJalali || rEndNorm.invalid) {
      fixedDatesCount += 1;
    }

    // Normalize arrays
    let subtasks: Task['subtasks'] = [];
    if (Array.isArray(t.subtasks)) {
      subtasks = t.subtasks
        .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object' && typeof (s as Record<string, unknown>).title === 'string'))
        .map((s) => ({
          id: safeId(s.id).id,
          title: String(s.title).trim(),
          done: Boolean(s.done)
        }));
    } else {
      fixedArraysCount += 1;
    }

    let tags: string[] = [];
    if (Array.isArray(t.tags)) {
      tags = t.tags.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim());
    } else {
      fixedArraysCount += 1;
    }

    // Normalize recurrence rule
    let rrule: string | null = null;
    if (typeof t.rrule === 'string' && t.rrule.trim().length > 0) {
      if (isValidRRuleString(t.rrule)) {
        rrule = t.rrule.trim().replace(/^RRULE:/i, '');
      } else {
        invalidRRuleFixedCount += 1;
        pushWarning(`قانون تکرار نامعتبر کار «${title}» خنثی شد تا از خطا جلوگیری شود.`);
      }
    }

    // Normalize completion/override maps
    const completions: Record<string, boolean> = {};
    if (t.completions && typeof t.completions === 'object' && !Array.isArray(t.completions)) {
      for (const [k, v] of Object.entries(t.completions as Record<string, unknown>)) {
        const kn = parseAndNormalizeDateISO(k);
        if (kn.iso && !kn.invalid) {
          if (kn.convertedFromJalali) fixedDatesCount += 1;
          completions[kn.iso] = Boolean(v);
        }
      }
    } else {
      fixedArraysCount += 1;
    }

    const overrides: Task['overrides'] = {};
    if (t.overrides && typeof t.overrides === 'object' && !Array.isArray(t.overrides)) {
      for (const [k, v] of Object.entries(t.overrides as Record<string, unknown>)) {
        const kn = parseAndNormalizeDateISO(k);
        if (kn.iso && !kn.invalid && v && typeof v === 'object') {
          if (kn.convertedFromJalali) fixedDatesCount += 1;
          const ov = v as Record<string, unknown>;
          const ovDate = ov.dateISO !== undefined ? parseAndNormalizeDateISO(ov.dateISO).iso ?? undefined : undefined;
          overrides[kn.iso] = {
            ...(ov as Task['overrides'][string]),
            ...(ovDate !== undefined ? { dateISO: ovDate } : {})
          };
        }
      }
    } else {
      fixedArraysCount += 1;
    }

    const priority = t.priority === 'high' || t.priority === 'medium' || t.priority === 'low' ? t.priority : 'medium';
    const energyLevel = t.energyLevel === 'deep' || t.energyLevel === 'medium' || t.energyLevel === 'light' ? t.energyLevel : 'medium';
    const timeOfDay = t.timeOfDay === 'evening' ? 'evening' : 'day';

    const cleanTask: Task = withTaskDerivedFields({
      id: idInfo.id,
      title,
      description: typeof t.description === 'string' ? t.description : '',
      categoryId: resolveCategoryId(t.categoryId, `کار «${title}»`),
      projectId: typeof t.projectId === 'string' && t.projectId.trim() ? t.projectId.trim() : null,
      subtasks,
      dateISO: dNorm.iso,
      isAllDay: Boolean(t.isAllDay),
      startTime: typeof t.startTime === 'string' && /^\d{2}:\d{2}$/.test(t.startTime) ? t.startTime : null,
      endTime: typeof t.endTime === 'string' && /^\d{2}:\d{2}$/.test(t.endTime) ? t.endTime : null,
      estimatedMinutes:
        typeof t.estimatedMinutes === 'number' && Number.isFinite(t.estimatedMinutes) && t.estimatedMinutes > 0
          ? Math.round(t.estimatedMinutes)
          : 30,
      actualMinutes:
        typeof t.actualMinutes === 'number' && Number.isFinite(t.actualMinutes) && t.actualMinutes >= 0
          ? Math.round(t.actualMinutes)
          : 0,
      priority,
      energyLevel,
      isUrgent: Boolean(t.isUrgent),
      isImportant: Boolean(t.isImportant),
      isTop3: Boolean(t.isTop3),
      timeOfDay,
      tags,
      locationOrLink: typeof t.locationOrLink === 'string' ? t.locationOrLink : '',
      completed: Boolean(t.completed),
      completedAt: typeof t.completedAt === 'string' ? t.completedAt : null,
      rolloverCount:
        typeof t.rolloverCount === 'number' && Number.isFinite(t.rolloverCount) && t.rolloverCount >= 0
          ? Math.round(t.rolloverCount)
          : 0,
      order: typeof t.order === 'number' && Number.isFinite(t.order) ? t.order : idx + 1,
      rrule,
      recurrenceStartISO: rrule ? (rStartNorm.iso ?? dNorm.iso ?? formatLocalDateToISO(new Date())) : null,
      recurrenceEndISO: rrule ? rEndNorm.iso : null,
      completions,
      overrides,
      createdAt: safeIsoTimestamp(t.createdAt, now),
      updatedAt: safeIsoTimestamp(t.updatedAt, now),
      deletedAt: typeof t.deletedAt === 'string' ? t.deletedAt : null
    });

    tasks.push(cleanTask);
  });

  // 4. Habits (strip static streak & validate completedDates[])
  const rawHabits = Array.isArray(data.habits) ? data.habits : [];
  const habits: Habit[] = [];
  rawHabits.forEach((rawHabit) => {
    if (!rawHabit || typeof rawHabit !== 'object') {
      droppedRecordsCount += 1;
      return;
    }
    const h = rawHabit as Record<string, unknown>;
    if (typeof h.title !== 'string' || !h.title.trim()) {
      droppedRecordsCount += 1;
      return;
    }
    const idInfo = safeId(h.id);
    if (idInfo.generated) generatedIdsCount += 1;
    const title = h.title.trim();

    let completedDates: string[] = [];
    if (Array.isArray(h.completedDates)) {
      const unique = new Set<string>();
      for (const item of h.completedDates) {
        const norm = parseAndNormalizeDateISO(item);
        if (norm.iso && !norm.invalid) {
          if (norm.convertedFromJalali) fixedDatesCount += 1;
          unique.add(norm.iso);
        } else {
          fixedDatesCount += 1;
        }
      }
      completedDates = Array.from(unique).sort();
    } else {
      fixedArraysCount += 1;
      pushWarning(`آرایه تاریخ‌های عادت «${title}» وجود نداشت و به‌صورت خودکار اصلاح شد.`);
    }

    habits.push({
      id: idInfo.id,
      title,
      categoryId: resolveCategoryId(h.categoryId, `عادت «${title}»`),
      color:
        typeof h.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(h.color.trim())
          ? h.color.trim()
          : '#22c55e',
      targetDaysPerWeek:
        typeof h.targetDaysPerWeek === 'number' && Number.isFinite(h.targetDaysPerWeek)
          ? Math.max(1, Math.min(7, Math.round(h.targetDaysPerWeek)))
          : 5,
      completedDates,
      createdAt: safeIsoTimestamp(h.createdAt, now),
      updatedAt: safeIsoTimestamp(h.updatedAt, now),
      deletedAt: typeof h.deletedAt === 'string' ? h.deletedAt : null
    });
  });

  // 5. Daily Notes (unique by dateISO)
  const rawNotes = Array.isArray(data.dailyNotes) ? data.dailyNotes : [];
  const noteByDateMap = new Map<string, DailyNote>();
  rawNotes.forEach((rawNote, idx) => {
    if (!rawNote || typeof rawNote !== 'object') {
      droppedRecordsCount += 1;
      return;
    }
    const n = rawNote as Record<string, unknown>;
    const normDate = parseAndNormalizeDateISO(n.dateISO);
    if (!normDate.iso || normDate.invalid) {
      droppedRecordsCount += 1;
      pushWarning(`یادداشت ردیف ${toPersianDigits(idx + 1)} تاریخ معتبر نداشت و رد شد.`);
      return;
    }
    if (normDate.convertedFromJalali) {
      fixedDatesCount += 1;
      pushWarning(`تاریخ شمسی یادداشت (${normDate.iso}) به میلادی تبدیل شد.`);
    }
    const idInfo = safeId(n.id);
    if (idInfo.generated) generatedIdsCount += 1;
    const rawMood = typeof n.mood === 'number' ? Math.round(n.mood) : 3;
    const mood = Math.max(1, Math.min(5, rawMood)) as 1 | 2 | 3 | 4 | 5;
    const linkedTaskIds = Array.isArray(n.linkedTaskIds)
      ? n.linkedTaskIds.filter((x): x is string => typeof x === 'string')
      : [];
    if (!Array.isArray(n.linkedTaskIds)) fixedArraysCount += 1;

    noteByDateMap.set(normDate.iso, {
      id: idInfo.id,
      dateISO: normDate.iso,
      content: typeof n.content === 'string' ? n.content : '',
      mood,
      linkedTaskIds,
      createdAt: safeIsoTimestamp(n.createdAt, now),
      updatedAt: safeIsoTimestamp(n.updatedAt, now),
      deletedAt: typeof n.deletedAt === 'string' ? n.deletedAt : null
    });
  });
  const dailyNotes = Array.from(noteByDateMap.values());

  // 6. Pomodoro Logs
  const rawLogs = Array.isArray(data.pomodoroLogs) ? data.pomodoroLogs : [];
  const pomodoroLogs: PomodoroLog[] = [];
  rawLogs.forEach((rawLog) => {
    if (!rawLog || typeof rawLog !== 'object') {
      droppedRecordsCount += 1;
      return;
    }
    const l = rawLog as Record<string, unknown>;
    const normDate = parseAndNormalizeDateISO(l.dateISO);
    if (!normDate.iso || normDate.invalid) {
      droppedRecordsCount += 1;
      return;
    }
    if (normDate.convertedFromJalali) fixedDatesCount += 1;
    const idInfo = safeId(l.id);
    if (idInfo.generated) generatedIdsCount += 1;
    pomodoroLogs.push({
      id: idInfo.id,
      taskId: typeof l.taskId === 'string' ? l.taskId : null,
      categoryId:
        typeof l.categoryId === 'string' && validCategoryIds.has(l.categoryId)
          ? l.categoryId
          : null,
      dateISO: normDate.iso,
      minutes: typeof l.minutes === 'number' && Number.isFinite(l.minutes) ? Math.max(1, Math.round(l.minutes)) : 25,
      createdAt: safeIsoTimestamp(l.createdAt, now),
      updatedAt: safeIsoTimestamp(l.updatedAt, now),
      deletedAt: typeof l.deletedAt === 'string' ? l.deletedAt : null
    });
  });

  // 7. Smart Filters
  const rawFilters = Array.isArray(data.smartFilters) ? data.smartFilters : [];
  const smartFilters: SmartFilter[] = [];
  const validRules = new Set(['under_15m', 'rollover_gt_2', 'deep_focus', 'high_priority', 'unscheduled']);
  rawFilters.forEach((rawF) => {
    if (!rawF || typeof rawF !== 'object') return;
    const f = rawF as Record<string, unknown>;
    if (typeof f.name !== 'string' || typeof f.rule !== 'string' || !validRules.has(f.rule)) return;
    const idInfo = safeId(f.id);
    if (idInfo.generated) generatedIdsCount += 1;
    smartFilters.push({
      id: idInfo.id,
      name: f.name,
      rule: f.rule as SmartFilter['rule'],
      color: typeof f.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(f.color) ? f.color : '#3b82f6',
      createdAt: safeIsoTimestamp(f.createdAt, now),
      updatedAt: safeIsoTimestamp(f.updatedAt, now),
      deletedAt: typeof f.deletedAt === 'string' ? f.deletedAt : null
    });
  });

  // 8. Settings
  const rawSet =
    data.settings && typeof data.settings === 'object' && !Array.isArray(data.settings)
      ? (data.settings as Partial<AppSettings>)
      : {};
  const settings: AppSettings = {
    id: 'singleton',
    theme: rawSet.theme === 'light' ? 'light' : 'dark',
    density: rawSet.density === 'compact' ? 'compact' : 'comfortable',
    performanceMode:
      rawSet.performanceMode === 'quality' || rawSet.performanceMode === 'performance'
        ? rawSet.performanceMode
        : 'auto',
    accentPreset:
      rawSet.accentPreset === 'silver' || rawSet.accentPreset === 'emerald'
        ? rawSet.accentPreset
        : 'cobalt',
    surfaceEffectsEnabled: rawSet.surfaceEffectsEnabled ?? true,
    surfaceDepth:
      typeof rawSet.surfaceDepth === 'number' && Number.isFinite(rawSet.surfaceDepth)
        ? Math.max(0, Math.min(100, Math.round(rawSet.surfaceDepth)))
        : 35,
    railCollapsed: Boolean(rawSet.railCollapsed),
    dailyCapacityHours:
      typeof rawSet.dailyCapacityHours === 'number' && Number.isFinite(rawSet.dailyCapacityHours)
        ? Math.max(1, Math.min(18, rawSet.dailyCapacityHours))
        : 7,
    pomodoroWorkMinutes:
      typeof rawSet.pomodoroWorkMinutes === 'number' && Number.isFinite(rawSet.pomodoroWorkMinutes)
        ? Math.max(1, Math.min(120, rawSet.pomodoroWorkMinutes))
        : 25,
    pomodoroShortBreakMinutes:
      typeof rawSet.pomodoroShortBreakMinutes === 'number' && Number.isFinite(rawSet.pomodoroShortBreakMinutes)
        ? Math.max(1, Math.min(60, rawSet.pomodoroShortBreakMinutes))
        : 5,
    pomodoroLongBreakMinutes:
      typeof rawSet.pomodoroLongBreakMinutes === 'number' && Number.isFinite(rawSet.pomodoroLongBreakMinutes)
        ? Math.max(1, Math.min(90, rawSet.pomodoroLongBreakMinutes))
        : 15,
    ambientSound: rawSet.ambientSound ?? 'silent',
    soundChimeEnabled: rawSet.soundChimeEnabled ?? true,
    seededSampleData: Boolean(rawSet.seededSampleData),
    updatedAt: safeIsoTimestamp(rawSet.updatedAt, now)
  };

  return {
    payload: {
      version: typeof data.version === 'number' ? data.version : 1,
      exportedAt: safeIsoTimestamp(data.exportedAt, now),
      categories,
      projects,
      tasks,
      habits,
      dailyNotes,
      pomodoroLogs,
      smartFilters,
      settings
    },
    summary: {
      tasksCount: tasks.length,
      categoriesCount: categories.length,
      habitsCount: habits.length,
      notesCount: dailyNotes.length,
      projectsCount: projects.length,
      pomodoroLogsCount: pomodoroLogs.length,
      smartFiltersCount: smartFilters.length,
      fixedDatesCount,
      fixedArraysCount,
      invalidRRuleFixedCount,
      remappedCategoriesCount,
      generatedIdsCount,
      droppedRecordsCount
    },
    warnings,
    autoCreatedMiscCategory
  };
}

export async function exportRawDatabaseJSON(): Promise<string> {
  const [categories, projects, tasks, habits, dailyNotes, pomodoroLogs, smartFilters, settings] =
    await Promise.all([
      db.categories.toArray(),
      db.projects.toArray(),
      db.tasks.toArray(),
      db.habits.toArray(),
      db.dailyNotes.toArray(),
      db.pomodoroLogs.toArray(),
      db.smartFilters.toArray(),
      db.settings.get('singleton')
    ]);
  return JSON.stringify(
    {
      version: 2,
      exportedAt: new Date().toISOString(),
      categories,
      projects,
      tasks,
      habits,
      dailyNotes,
      pomodoroLogs,
      smartFilters,
      settings
    },
    null,
    2
  );
}

export async function safeResetDatabase(): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.categories,
      db.projects,
      db.tasks,
      db.habits,
      db.dailyNotes,
      db.pomodoroLogs,
      db.smartFilters,
      db.settings
    ],
    async () => {
      await Promise.all([
        db.categories.clear(),
        db.projects.clear(),
        db.tasks.clear(),
        db.habits.clear(),
        db.dailyNotes.clear(),
        db.pomodoroLogs.clear(),
        db.smartFilters.clear(),
        db.settings.clear()
      ]);
    }
  );
}

export async function applySanitizedImport(
  result: ImportSanitizationResult,
  mode: 'merge' | 'replace',
  options?: { createSafetyBackup?: boolean }
): Promise<{ safetyBackupJSON?: string }> {
  let safetyBackupJSON: string | undefined;
  if (mode === 'replace' && options?.createSafetyBackup !== false) {
    safetyBackupJSON = await exportRawDatabaseJSON();
  }

  const { payload } = result;

  await db.transaction(
    'rw',
    [
      db.categories,
      db.projects,
      db.tasks,
      db.habits,
      db.dailyNotes,
      db.pomodoroLogs,
      db.smartFilters,
      db.settings
    ],
    async () => {
      if (mode === 'replace') {
        await Promise.all([
          db.categories.clear(),
          db.projects.clear(),
          db.tasks.clear(),
          db.habits.clear(),
          db.dailyNotes.clear(),
          db.pomodoroLogs.clear(),
          db.smartFilters.clear()
        ]);

        if (payload.categories.length) await db.categories.bulkPut(payload.categories);
        if (payload.projects.length) await db.projects.bulkPut(payload.projects);
        if (payload.tasks.length) await db.tasks.bulkPut(payload.tasks);
        if (payload.habits.length) await db.habits.bulkPut(payload.habits);
        if (payload.dailyNotes.length) await db.dailyNotes.bulkPut(payload.dailyNotes);
        if (payload.pomodoroLogs.length) await db.pomodoroLogs.bulkPut(payload.pomodoroLogs);
        if (payload.smartFilters.length) await db.smartFilters.bulkPut(payload.smartFilters);
        await db.settings.put(payload.settings);
      } else {
        // Merge mode: preserve existing unique dailyNotes ids to avoid ConstraintError on &dateISO
        const existingNotes = await db.dailyNotes.toArray();
        const existingByDate = new Map(existingNotes.map((n) => [n.dateISO, n]));
        const mergedNotes = payload.dailyNotes.map((incoming) => {
          const existing = existingByDate.get(incoming.dateISO);
          if (!existing) return incoming;
          return {
            ...incoming,
            id: existing.id,
            createdAt: existing.createdAt
          };
        });

        if (payload.categories.length) await db.categories.bulkPut(payload.categories);
        if (payload.projects.length) await db.projects.bulkPut(payload.projects);
        if (payload.tasks.length) await db.tasks.bulkPut(payload.tasks);
        if (payload.habits.length) await db.habits.bulkPut(payload.habits);
        if (mergedNotes.length) await db.dailyNotes.bulkPut(mergedNotes);
        if (payload.pomodoroLogs.length) await db.pomodoroLogs.bulkPut(payload.pomodoroLogs);
        if (payload.smartFilters.length) await db.smartFilters.bulkPut(payload.smartFilters);
      }
    }
  );

  return { safetyBackupJSON };
}
