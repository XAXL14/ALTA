import { db } from '@/db/database';
import { withTaskDerivedFields } from '@/db/normalizeTask';
import { buildRRuleString } from '@/engines/recurrenceEngine';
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
import { PERSIAN_WEEKDAYS_SAT_START, addDaysISO, getSatWeekIndex, getTodayISO } from '@/utils/jalaliDate';

let seedInFlight: Promise<boolean> | null = null;

export function seedInitialDatabaseIfEmpty(): Promise<boolean> {
  if (seedInFlight) return seedInFlight;
  seedInFlight = runSeedInitialDatabaseIfEmpty().finally(() => {
    seedInFlight = null;
  });
  return seedInFlight;
}

async function runSeedInitialDatabaseIfEmpty(): Promise<boolean> {
  const existingCategories = await db.categories.count();
  if (existingCategories > 0) {
    return false;
  }

  const now = new Date().toISOString();
  const todayISO = getTodayISO();
  const yesterdayISO = addDaysISO(todayISO, -1);
  const tomorrowISO = addDaysISO(todayISO, 1);
  const dayPlus2ISO = addDaysISO(todayISO, 2);

  // 1. 6 Curated Default Persian Categories
  const categories: Category[] = [
    {
      id: crypto.randomUUID(),
      name: 'دانشگاهی',
      color: '#818cf8',
      icon: 'GraduationCap',
      order: 1,
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    },
    {
      id: crypto.randomUUID(),
      name: 'کاری و فنی',
      color: '#38bdf8',
      icon: 'Code2',
      order: 2,
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    },
    {
      id: crypto.randomUUID(),
      name: 'تفریح و استراحت',
      color: '#f472b6',
      icon: 'Gamepad2',
      order: 3,
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    },
    {
      id: crypto.randomUUID(),
      name: 'سلامت و ورزش',
      color: '#34d399',
      icon: 'Dumbbell',
      order: 4,
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    },
    {
      id: crypto.randomUUID(),
      name: 'شخصی و مالی',
      color: '#fbbf24',
      icon: 'Wallet',
      order: 5,
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    },
    {
      id: crypto.randomUUID(),
      name: 'متفرقه',
      color: '#94a3b8',
      icon: 'Layers',
      order: 6,
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    }
  ];

  const [catAcademic, catWork, catLeisure, catHealth, catFinance, catMisc] = categories;

  // 2. Projects with progress tracking
  const projects: Project[] = [
    {
      id: crypto.randomUUID(),
      name: 'پروژه درس شبکه‌های کامپیوتری',
      categoryId: catAcademic.id,
      color: catAcademic.color,
      description: 'تحلیل پروتکل‌های مسیریابی و شبیه‌سازی ترافیک',
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    },
    {
      id: crypto.randomUUID(),
      name: 'بازطراحی داشبورد ALTA',
      categoryId: catWork.id,
      color: catWork.color,
      description: 'معماری Local-First و بهینه‌سازی عملکرد RTL',
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    }
  ];

  const [projNetwork, projDashboard] = projects;

  const taskStudyId = crypto.randomUUID();
  const taskCodeId = crypto.randomUUID();

  // 3. Realistic Tasks covering all 6 categories, subtasks, overlaps, Top 3, Rollover, rrule, Inbox
  const tasks: Task[] = [
    {
      id: taskStudyId,
      title: 'مرور جزوه لایه انتقال و حل تمرین TCP',
      description: 'بررسی کنترل ازدحام و رسم نمودار پنجره لغزان برای آزمون میان‌ترم',
      categoryId: catAcademic.id,
      projectId: projNetwork.id,
      subtasks: [
        { id: crypto.randomUUID(), title: 'خلاصه‌برداری بخش کنترل ازدحام', done: true },
        { id: crypto.randomUUID(), title: 'حل ۳ مسئله شبیه‌سازی RTT', done: false }
      ],
      dateISO: todayISO,
      isAllDay: false,
      startTime: '08:30',
      endTime: '10:00',
      estimatedMinutes: 90,
      actualMinutes: 50,
      priority: 'high',
      energyLevel: 'deep',
      isUrgent: true,
      isImportant: true,
      isTop3: true,
      timeOfDay: 'day',
      tags: ['#امتحان', '#شبکه'],
      locationOrLink: 'کتابخانه مرکزی - طبقه دوم',
      completed: false,
      completedAt: null,
      rolloverCount: 0,
      order: 1,
      rrule: null,
      recurrenceStartISO: null,
      recurrenceEndISO: null,
      completions: {},
      overrides: {},
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    },
    {
      id: taskCodeId,
      title: 'پیاده‌سازی موتور رندر تایم‌بلاکینگ و تست DnD',
      description: 'تضمین محاسبه عرض بلوک‌های هم‌پوشان و پشتیبانی کامل از جابه‌جایی ۱۵ دقیقه‌ای',
      categoryId: catWork.id,
      projectId: projDashboard.id,
      subtasks: [
        { id: crypto.randomUUID(), title: 'الگوریتم خوشه‌بندی هم‌پوشانی', done: true },
        { id: crypto.randomUUID(), title: 'تست کشیدن کارت از لیست به ساعت‌ها', done: true },
        { id: crypto.randomUUID(), title: 'مستندسازی کوتاه تغییرات', done: false }
      ],
      dateISO: todayISO,
      isAllDay: false,
      startTime: '10:30',
      endTime: '12:30',
      estimatedMinutes: 120,
      actualMinutes: 75,
      priority: 'high',
      energyLevel: 'deep',
      isUrgent: true,
      isImportant: true,
      isTop3: true,
      timeOfDay: 'day',
      tags: ['#پروژه', '#فرانت‌اند'],
      locationOrLink: 'https://github.com',
      completed: false,
      completedAt: null,
      rolloverCount: 0,
      order: 2,
      rrule: null,
      recurrenceStartISO: null,
      recurrenceEndISO: null,
      completions: {},
      overrides: {},
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    },
    {
      id: crypto.randomUUID(),
      title: 'پرداخت قبوض ماهانه و ثبت مخارج هفته',
      description: 'به‌روزرسانی جدول بودجه ماه جاری و بررسی اشتراک‌ها',
      categoryId: catFinance.id,
      projectId: null,
      subtasks: [],
      dateISO: yesterdayISO, // Will auto-rollover to today on boot!
      isAllDay: false,
      startTime: '14:00',
      endTime: '14:45',
      estimatedMinutes: 45,
      actualMinutes: 0,
      priority: 'medium',
      energyLevel: 'light',
      isUrgent: true,
      isImportant: false,
      isTop3: false,
      timeOfDay: 'day',
      tags: ['#بودجه'],
      locationOrLink: '',
      completed: false,
      completedAt: null,
      rolloverCount: 0,
      order: 3,
      rrule: null,
      recurrenceStartISO: null,
      recurrenceEndISO: null,
      completions: {},
      overrides: {},
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    },
    {
      id: crypto.randomUUID(),
      title: 'تمرین بدنسازی بالاتنه و ۱۵ دقیقه کشش',
      description: 'تمرکز بر فرم صحیح حرکات و نوشیدن آب کافی',
      categoryId: catHealth.id,
      projectId: null,
      subtasks: [
        { id: crypto.randomUUID(), title: 'گرم کردن ۱۰ دقیقه‌ای', done: true },
        { id: crypto.randomUUID(), title: 'ست اصلی و کشش پایانی', done: true }
      ],
      dateISO: todayISO,
      isAllDay: false,
      startTime: '17:30',
      endTime: '18:45',
      estimatedMinutes: 75,
      actualMinutes: 0,
      priority: 'medium',
      energyLevel: 'medium',
      isUrgent: false,
      isImportant: true,
      isTop3: true,
      timeOfDay: 'evening',
      tags: ['#سلامتی'],
      locationOrLink: 'باشگاه تندرستی',
      completed: true,
      completedAt: now,
      rolloverCount: 0,
      order: 4,
      rrule: null,
      recurrenceStartISO: null,
      recurrenceEndISO: null,
      completions: {},
      overrides: {},
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    },
    {
      id: crypto.randomUUID(),
      title: 'تماشای یک قسمت مستند علمی و استراحت ذهنی',
      description: 'فاصله گرفتن از صفحه کدنویسی پیش از خواب',
      categoryId: catLeisure.id,
      projectId: null,
      subtasks: [],
      dateISO: todayISO,
      isAllDay: false,
      startTime: '20:30',
      endTime: '21:30',
      estimatedMinutes: 60,
      actualMinutes: 0,
      priority: 'low',
      energyLevel: 'light',
      isUrgent: false,
      isImportant: false,
      isTop3: false,
      timeOfDay: 'evening',
      tags: ['#استراحت'],
      locationOrLink: '',
      completed: false,
      completedAt: null,
      rolloverCount: 0,
      order: 5,
      rrule: null,
      recurrenceStartISO: null,
      recurrenceEndISO: null,
      completions: {},
      overrides: {},
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    },
    {
      id: crypto.randomUUID(),
      title: 'مرتب‌سازی میز کار و بررسی بسته‌های پستی',
      description: 'کار کوتاه کمتر از ۱۵ دقیقه',
      categoryId: catMisc.id,
      projectId: null,
      subtasks: [],
      dateISO: todayISO,
      isAllDay: false,
      startTime: null,
      endTime: null,
      estimatedMinutes: 12,
      actualMinutes: 0,
      priority: 'low',
      energyLevel: 'light',
      isUrgent: false,
      isImportant: false,
      isTop3: false,
      timeOfDay: 'evening',
      tags: ['#کوتاه'],
      locationOrLink: '',
      completed: false,
      completedAt: null,
      rolloverCount: 0,
      order: 6,
      rrule: null,
      recurrenceStartISO: null,
      recurrenceEndISO: null,
      completions: {},
      overrides: {},
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    },
    {
      id: crypto.randomUUID(),
      title: 'بستن روز و بازبینی برنامه‌ریزی فردا',
      description: 'روال روزانه مبتنی بر RFC 5545 بدون تکثیر در دیتابیس',
      categoryId: catWork.id,
      projectId: projDashboard.id,
      subtasks: [],
      dateISO: addDaysISO(todayISO, -3),
      isAllDay: false,
      startTime: '22:00',
      endTime: '22:30',
      estimatedMinutes: 30,
      actualMinutes: 0,
      priority: 'medium',
      energyLevel: 'light',
      isUrgent: false,
      isImportant: true,
      isTop3: false,
      timeOfDay: 'evening',
      tags: ['#روال'],
      locationOrLink: '',
      completed: false,
      completedAt: null,
      rolloverCount: 0,
      order: 7,
      rrule: buildRRuleString({ freq: 'DAILY' }),
      recurrenceStartISO: addDaysISO(todayISO, -3),
      recurrenceEndISO: null,
      completions: {
        [addDaysISO(todayISO, -2)]: true,
        [yesterdayISO]: true
      },
      overrides: {},
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    },
    {
      id: crypto.randomUUID(),
      title: 'جلسه هفتگی هم‌فکری پروژه دانشگاهی',
      description: 'تقسیم وظایف اسپرینت جدید و بررسی نتایج آزمایش‌ها',
      categoryId: catAcademic.id,
      projectId: projNetwork.id,
      subtasks: [],
      dateISO: tomorrowISO,
      isAllDay: false,
      startTime: '11:00',
      endTime: '12:30',
      estimatedMinutes: 90,
      actualMinutes: 0,
      priority: 'high',
      energyLevel: 'medium',
      isUrgent: false,
      isImportant: true,
      isTop3: false,
      timeOfDay: 'day',
      tags: ['#جلسه'],
      locationOrLink: 'دانشکده مهندسی کامپیوتر',
      completed: false,
      completedAt: null,
      rolloverCount: 0,
      order: 1,
      rrule: buildRRuleString({
        freq: 'WEEKLY',
        byDays: [PERSIAN_WEEKDAYS_SAT_START[getSatWeekIndex(tomorrowISO)]?.rruleCode ?? 'FR']
      }),
      recurrenceStartISO: tomorrowISO,
      recurrenceEndISO: null,
      completions: {},
      overrides: {},
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    },
    {
      id: crypto.randomUUID(),
      title: 'کوهنوردی سبک و صرف صبحانه در طبیعت',
      description: 'برنامه تفریحی پایان هفته برای بازیابی انرژی',
      categoryId: catLeisure.id,
      projectId: null,
      subtasks: [],
      dateISO: dayPlus2ISO,
      isAllDay: false,
      startTime: '07:30',
      endTime: '10:30',
      estimatedMinutes: 180,
      actualMinutes: 0,
      priority: 'low',
      energyLevel: 'medium',
      isUrgent: false,
      isImportant: true,
      isTop3: false,
      timeOfDay: 'day',
      tags: ['#بیرون'],
      locationOrLink: 'پارک کوهستانی',
      completed: false,
      completedAt: null,
      rolloverCount: 0,
      order: 1,
      rrule: null,
      recurrenceStartISO: null,
      recurrenceEndISO: null,
      completions: {},
      overrides: {},
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    },
    {
      id: crypto.randomUUID(),
      title: 'تحقیق درباره بهترین ابزارهای پشتیبان‌گیری ابری',
      description: 'در صندوق ورودی برای زمان‌بندی در هفته آینده',
      categoryId: catMisc.id,
      projectId: null,
      subtasks: [],
      dateISO: null,
      isAllDay: false,
      startTime: null,
      endTime: null,
      estimatedMinutes: 25,
      actualMinutes: 0,
      priority: 'low',
      energyLevel: 'light',
      isUrgent: false,
      isImportant: false,
      isTop3: false,
      timeOfDay: 'day',
      tags: ['#ایده'],
      locationOrLink: '',
      completed: false,
      completedAt: null,
      rolloverCount: 0,
      order: 1,
      rrule: null,
      recurrenceStartISO: null,
      recurrenceEndISO: null,
      completions: {},
      overrides: {},
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    }
  ];

  // 4. Habits (strictly completedDates[], zero static streak)
  const habits: Habit[] = [
    {
      id: crypto.randomUUID(),
      title: 'مطالعه عمیق ۳۰ دقیقه',
      categoryId: catAcademic.id,
      color: catAcademic.color,
      targetDaysPerWeek: 7,
      completedDates: [
        addDaysISO(todayISO, -5),
        addDaysISO(todayISO, -4),
        addDaysISO(todayISO, -3),
        addDaysISO(todayISO, -2),
        yesterdayISO
      ].sort(),
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    },
    {
      id: crypto.randomUUID(),
      title: 'ورزش یا پیاده‌روی روزانه',
      categoryId: catHealth.id,
      color: catHealth.color,
      targetDaysPerWeek: 5,
      completedDates: [addDaysISO(todayISO, -2), yesterdayISO, todayISO].sort(),
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    },
    {
      id: crypto.randomUUID(),
      title: 'نوشیدن ۸ لیوان آب',
      categoryId: catHealth.id,
      color: '#38bdf8',
      targetDaysPerWeek: 7,
      completedDates: [yesterdayISO, todayISO].sort(),
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    }
  ];

  // 5. Daily Notes
  const dailyNotes: DailyNote[] = [
    {
      id: crypto.randomUUID(),
      dateISO: todayISO,
      content:
        '### نقشهٔ ذهنی امروز\n- تمرکز کامل در بازهٔ صبح روی تمرین شبکه‌ها و زمان‌بندی ساعتی\n- نگهداری ۳۰ دقیقه زمان آزاد بین جلسات برای استراحت کوتاه و یادداشت‌برداری\n\n> نکتهٔ کلیدی: کارهای کوچک‌تر از ۱۵ دقیقه را در پایان روز یکجا انجام دهید.',
      mood: 4,
      linkedTaskIds: [taskStudyId, taskCodeId],
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    }
  ];

  // 6. Pomodoro Logs across the last 5 days
  const pomodoroLogs: PomodoroLog[] = [
    {
      id: crypto.randomUUID(),
      taskId: taskStudyId,
      categoryId: catAcademic.id,
      dateISO: addDaysISO(todayISO, -4),
      minutes: 50,
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    },
    {
      id: crypto.randomUUID(),
      taskId: taskCodeId,
      categoryId: catWork.id,
      dateISO: addDaysISO(todayISO, -3),
      minutes: 75,
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    },
    {
      id: crypto.randomUUID(),
      taskId: taskStudyId,
      categoryId: catAcademic.id,
      dateISO: addDaysISO(todayISO, -2),
      minutes: 25,
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    },
    {
      id: crypto.randomUUID(),
      taskId: taskCodeId,
      categoryId: catWork.id,
      dateISO: yesterdayISO,
      minutes: 50,
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    },
    {
      id: crypto.randomUUID(),
      taskId: taskStudyId,
      categoryId: catAcademic.id,
      dateISO: todayISO,
      minutes: 50,
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    }
  ];

  // 7. Smart Filters
  const smartFilters: SmartFilter[] = [
    {
      id: crypto.randomUUID(),
      name: 'کارهای زیر ۱۵ دقیقه',
      rule: 'under_15m',
      color: '#34d399',
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    },
    {
      id: crypto.randomUUID(),
      name: 'بیش از ۲ بار به تعویق افتاده',
      rule: 'rollover_gt_2',
      color: '#fbbf24',
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    },
    {
      id: crypto.randomUUID(),
      name: 'تمرکز عمیق',
      rule: 'deep_focus',
      color: '#818cf8',
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    }
  ];

  const settings: AppSettings = {
    id: 'singleton',
    theme: 'dark',
    density: 'comfortable',
    performanceMode: 'auto',
    dailyCapacityHours: 7,
    pomodoroWorkMinutes: 25,
    pomodoroShortBreakMinutes: 5,
    pomodoroLongBreakMinutes: 15,
    ambientSound: 'silent',
    soundChimeEnabled: true,
    seededSampleData: true,
    updatedAt: now
  };

  const normalizedTasks = tasks.map(withTaskDerivedFields);

  let inserted = false;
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
      if ((await db.categories.count()) > 0) {
        inserted = false;
        return;
      }
      await db.categories.bulkAdd(categories);
      await db.projects.bulkAdd(projects);
      await db.tasks.bulkAdd(normalizedTasks);
      await db.habits.bulkAdd(habits);
      await db.dailyNotes.bulkPut(dailyNotes);
      await db.pomodoroLogs.bulkAdd(pomodoroLogs);
      await db.smartFilters.bulkAdd(smartFilters);
      await db.settings.put(settings);
      inserted = true;
    }
  );

  return inserted;
}
