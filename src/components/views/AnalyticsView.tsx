import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Award, CheckCircle2, Clock, Flame } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { categoryRepo } from '@/db/repositories/categoryRepo';
import { habitRepo } from '@/db/repositories/habitRepo';
import { pomodoroRepo } from '@/db/repositories/pomodoroRepo';
import { taskRepo } from '@/db/repositories/taskRepo';
import { buildYearlyContributionGrid, getHabitStats } from '@/engines/habitEngine';
import { getProjectedTasksForDate } from '@/engines/recurrenceEngine';
import { cn } from '@/utils/cn';
import {
  formatJalaliMonthDay,
  getLastNDaysISO,
  getTodayISO,
  getWeekdayFull
} from '@/utils/jalaliDate';
import { formatMinutesPersian, toPersianDigits } from '@/utils/persianDigits';

interface CustomTooltipPayloadItem {
  name?: string;
  value?: number;
  color?: string;
}

function GlassRTLTooltip({
  active,
  label,
  payload,
  unit = ''
}: {
  active?: boolean;
  label?: string;
  payload?: CustomTooltipPayloadItem[];
  unit?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div
      dir="rtl"
      className="rounded-xl bento-elevated px-3 py-2 text-xs shadow-2xl border border-[var(--border-strong)]"
    >
      {label && <div className="font-bold text-[var(--text-primary)] mb-1">{label}</div>}
      <div className="flex flex-col gap-1">
        {payload.map((entry, idx) => (
          <div key={idx} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: entry.color ?? '#818cf8' }} />
              {entry.name}
            </span>
            <span className="font-bold text-[var(--text-primary)] tabular-nums">
              {toPersianDigits(entry.value ?? 0)} {unit}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AnalyticsView() {
  const todayISO = getTodayISO();
  const last7Days = useMemo(() => getLastNDaysISO(7, todayISO), [todayISO]);
  const startISO = last7Days[0];
  const endISO = last7Days[6];

  const categories = useLiveQuery(() => categoryRepo.list(), [], []);
  const allTasks = useLiveQuery(() => taskRepo.listActive(), [], []);
  const habits = useLiveQuery(() => habitRepo.listActive(), [], []);
  const logs = useLiveQuery(() => pomodoroRepo.listActive(), [], []);

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const {
    completionRate,
    completed7,
    planned7,
    totalFocusMinutes7,
    bestStreak,
    activeHabitCount,
    topCategory,
    dailySeries,
    categoryEstimateVsActual,
    donutBreakdown,
    donutTotalMinutes
  } = useMemo(() => {
    let comp = 0;
    let plan = 0;
    const daily: Array<{ name: string; fullLabel: string; انجام‌شده: number; کل: number }> = [];
    const estByCat = new Map<string, number>();
    const doneCountByCat = new Map<string, number>();

    for (const dayISO of last7Days) {
      const dayTasks = getProjectedTasksForDate(allTasks, dayISO);
      const done = dayTasks.filter((t) => t.completed);
      comp += done.length;
      plan += dayTasks.length;

      daily.push({
        name: getWeekdayFull(dayISO),
        fullLabel: `${getWeekdayFull(dayISO)} (${formatJalaliMonthDay(dayISO)})`,
        انجام‌شده: done.length,
        کل: dayTasks.length
      });

      for (const t of dayTasks) {
        estByCat.set(t.categoryId, (estByCat.get(t.categoryId) ?? 0) + t.estimatedMinutes);
        if (t.completed) {
          doneCountByCat.set(t.categoryId, (doneCountByCat.get(t.categoryId) ?? 0) + 1);
        }
      }
    }

    const logs7 = logs.filter((l) => l.dateISO >= startISO && l.dateISO <= endISO);
    const actualByCat = new Map<string, number>();
    let totalFocus = 0;

    for (const l of logs7) {
      totalFocus += l.minutes;
      const cid = l.categoryId ?? categories[0]?.id;
      if (cid) actualByCat.set(cid, (actualByCat.get(cid) ?? 0) + l.minutes);
    }

    let maxStreak = 0;
    let activeHabits = 0;
    for (const h of habits) {
      const st = getHabitStats(h, todayISO);
      if (st.currentStreak > 0) activeHabits += 1;
      if (st.currentStreak > maxStreak) maxStreak = st.currentStreak;
    }

    const estVsAct = categories.map((cat) => ({
      name: cat.name.split(' ')[0] ?? cat.name,
      fullName: cat.name,
      تخمینی: estByCat.get(cat.id) ?? 0,
      واقعی: actualByCat.get(cat.id) ?? 0
    }));

    const useFocusForDonut = totalFocus > 0;
    const sourceMap = useFocusForDonut ? actualByCat : doneCountByCat;
    const rawDonut = categories
      .map((cat) => ({
        id: cat.id,
        name: cat.name,
        color: cat.color,
        value: sourceMap.get(cat.id) ?? 0
      }))
      .filter((item) => item.value > 0);

    const donutTotal = rawDonut.reduce((s, d) => s + d.value, 0);
    const topItem = [...rawDonut].sort((a, b) => b.value - a.value)[0];

    return {
      completionRate: plan > 0 ? Math.round((comp / plan) * 100) : 0,
      completed7: comp,
      planned7: plan,
      totalFocusMinutes7: totalFocus,
      bestStreak: maxStreak,
      activeHabitCount: activeHabits,
      topCategory: topItem ? catMap.get(topItem.id) ?? null : null,
      dailySeries: daily,
      categoryEstimateVsActual: estVsAct,
      donutBreakdown: rawDonut,
      donutTotalMinutes: donutTotal
    };
  }, [allTasks, catMap, categories, endISO, habits, last7Days, logs, startISO, todayISO]);

  const yearlyGrid = useMemo(
    () => buildYearlyContributionGrid(habits, allTasks, logs, todayISO),
    [habits, allTasks, logs, todayISO]
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold">داشبورد تحلیل بهره‌وری</h1>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            عملکرد ۷ روز اخیر ({formatJalaliMonthDay(startISO)} تا {formatJalaliMonthDay(endISO)})
          </p>
        </div>
      </div>

      {/* 4 Bento KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <article className="rounded-2xl bento-card p-4 flex flex-col gap-1.5 relative overflow-hidden">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>نرخ تکمیل هفتگی</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <strong className="text-2xl font-extrabold text-emerald-400 tabular-nums">
            {toPersianDigits(completionRate)}٪
          </strong>
          <span className="text-[11px] text-[var(--text-subtle)] tabular-nums">
            {toPersianDigits(completed7)} از {toPersianDigits(planned7)} کار
          </span>
        </article>

        <article className="rounded-2xl bento-card p-4 flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>ساعات تمرکز عمیق</span>
            <Clock className="w-4 h-4 text-sky-400" />
          </div>
          <strong className="text-2xl font-extrabold text-sky-400 tabular-nums">
            {formatMinutesPersian(totalFocusMinutes7)}
          </strong>
          <span className="text-[11px] text-[var(--text-subtle)] tabular-nums">
            ثبت‌شده در ۷ روز گذشته
          </span>
        </article>

        <article className="rounded-2xl bento-card p-4 flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>استریک عادت‌ها</span>
            <Flame className="w-4 h-4 text-amber-400" />
          </div>
          <strong className="text-2xl font-extrabold text-amber-400 tabular-nums">
            {toPersianDigits(bestStreak)} روز
          </strong>
          <span className="text-[11px] text-[var(--text-subtle)] tabular-nums">
            {toPersianDigits(activeHabitCount)} عادت فعال در جریان
          </span>
        </article>

        <article className="rounded-2xl bento-card p-4 flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>دسته پیشتاز</span>
            <Award className="w-4 h-4 text-indigo-400" />
          </div>
          <strong
            className="text-xl sm:text-2xl font-extrabold truncate"
            style={{ color: topCategory?.color ?? 'var(--text-primary)' }}
          >
            {topCategory ? topCategory.name : '—'}
          </strong>
          <span className="text-[11px] text-[var(--text-subtle)]">بیشترین سهم تمرکز و تکمیل</span>
        </article>
      </section>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Chart 1: Completed vs Planned (7 Days) */}
        <section className="lg:col-span-7 rounded-2xl bento-card p-4 sm:p-5 flex flex-col min-w-0">
          <div className="mb-2">
            <h2 className="text-sm font-bold">روند ۷ روزه کارهای برنامه‌ریزی و تکمیل‌شده</h2>
            <p className="text-[11px] text-[var(--text-muted)]">مقایسه روزانه عملکرد هفته اخیر</p>
          </div>

          <div dir="ltr" className="w-full h-[270px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={dailySeries} margin={{ top: 16, right: 20, left: 12, bottom: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.07)" vertical={false} />
                <XAxis
                  dataKey="name"
                  stroke="#a1a1aa"
                  fontSize={11}
                  tickMargin={10}
                  minTickGap={16}
                />
                <YAxis
                  width={52}
                  allowDecimals={false}
                  stroke="#a1a1aa"
                  fontSize={11}
                  tickMargin={10}
                  tickFormatter={(v: number) => toPersianDigits(v)}
                />
                <Tooltip content={<GlassRTLTooltip unit="کار" />} />
                <Bar dataKey="انجام‌شده" fill="#34d399" radius={[6, 6, 0, 0]} maxBarSize={32} />
                <Line
                  type="monotone"
                  dataKey="کل"
                  stroke="#818cf8"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#818cf8' }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          {/* Custom External HTML RTL Legend */}
          <div dir="rtl" className="flex flex-wrap gap-4 justify-start mt-3 pt-2 border-t border-[var(--border-hairline)] text-xs">
            <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
              <span className="w-3 h-3 rounded bg-emerald-400" />
              کارهای انجام‌شده
            </span>
            <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
              <span className="w-3 h-1 rounded bg-indigo-400" />
              کل کارهای برنامه‌ریزی‌شده
            </span>
          </div>
        </section>

        {/* Chart 3: Donut Distribution with Center KPI & External RTL Legend Table */}
        <section className="lg:col-span-5 rounded-2xl bento-card p-4 sm:p-5 flex flex-col min-w-0">
          <div className="mb-2">
            <h2 className="text-sm font-bold">توزیع دسته‌بندی‌ها</h2>
            <p className="text-[11px] text-[var(--text-muted)]">
              {totalFocusMinutes7 > 0 ? 'بر اساس دقایق تمرکز پومودورو' : 'بر اساس تعداد کارهای تکمیل‌شده'}
            </p>
          </div>

          <div dir="ltr" className="w-full h-[210px] relative">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart margin={{ top: 10, right: 10, left: 10, bottom: 10 }}>
                <Pie
                  data={
                    donutBreakdown.length > 0
                      ? donutBreakdown
                      : [{ id: 'empty', name: 'بدون داده', color: '#27272a', value: 1 }]
                  }
                  dataKey="value"
                  nameKey="name"
                  innerRadius={58}
                  outerRadius={82}
                  paddingAngle={3}
                  stroke="var(--bg-card)"
                  strokeWidth={2}
                >
                  {(donutBreakdown.length > 0
                    ? donutBreakdown
                    : [{ id: 'empty', name: 'بدون داده', color: '#27272a', value: 1 }]
                  ).map((entry) => (
                    <Cell key={entry.id} fill={entry.color} />
                  ))}
                </Pie>
                {donutBreakdown.length > 0 && (
                  <Tooltip
                    content={<GlassRTLTooltip unit={totalFocusMinutes7 > 0 ? 'دقیقه' : 'کار'} />}
                  />
                )}
              </PieChart>
            </ResponsiveContainer>

            {/* Center KPI Overlay */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-xl font-extrabold tabular-nums">
                {toPersianDigits(donutTotalMinutes)}
              </span>
              <span className="text-[11px] text-[var(--text-muted)]">
                {totalFocusMinutes7 > 0 ? 'دقیقه تمرکز' : 'کار تکمیل‌شده'}
              </span>
            </div>
          </div>

          {/* Aligned External RTL Legend Table */}
          <div dir="rtl" className="flex flex-col gap-1.5 mt-3 pt-2 border-t border-[var(--border-hairline)]">
            {donutBreakdown.length === 0 ? (
              <span className="text-xs text-[var(--text-muted)]">داده‌ای برای نمایش وجود ندارد.</span>
            ) : (
              donutBreakdown.map((item) => {
                const pct = donutTotalMinutes > 0 ? Math.round((item.value / donutTotalMinutes) * 100) : 0;
                return (
                  <div key={item.id} className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                      <span className="truncate text-[var(--text-secondary)]">{item.name}</span>
                    </span>
                    <span className="text-[var(--text-muted)] tabular-nums shrink-0">
                      {toPersianDigits(item.value)} ({toPersianDigits(pct)}٪)
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Chart 2: Estimated vs Actual Minutes per Category */}
        <section className="lg:col-span-12 rounded-2xl bento-card p-4 sm:p-5 flex flex-col min-w-0">
          <div className="mb-2">
            <h2 className="text-sm font-bold">مقایسه زمان تخمینی در برابر زمان تمرکز واقعی (دقیقه)</h2>
            <p className="text-[11px] text-[var(--text-muted)]">دقت تخمین زمان در دسته‌بندی‌های مختلف</p>
          </div>

          <div dir="ltr" className="w-full h-[250px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={categoryEstimateVsActual}
                margin={{ top: 16, right: 20, left: 12, bottom: 16 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.07)" vertical={false} />
                <XAxis
                  dataKey="name"
                  stroke="#a1a1aa"
                  fontSize={11}
                  tickMargin={10}
                  minTickGap={16}
                />
                <YAxis
                  width={52}
                  stroke="#a1a1aa"
                  fontSize={11}
                  tickMargin={10}
                  tickFormatter={(v: number) => toPersianDigits(v)}
                />
                <Tooltip content={<GlassRTLTooltip unit="دقیقه" />} />
                <Bar dataKey="تخمینی" fill="#6366f1" radius={[6, 6, 0, 0]} maxBarSize={28} />
                <Bar dataKey="واقعی" fill="#38bdf8" radius={[6, 6, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div dir="rtl" className="flex flex-wrap gap-4 justify-start mt-3 pt-2 border-t border-[var(--border-hairline)] text-xs">
            <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
              <span className="w-3 h-3 rounded bg-indigo-500" />
              زمان تخمینی برنامه‌ریزی‌شده
            </span>
            <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
              <span className="w-3 h-3 rounded bg-sky-400" />
              زمان تمرکز واقعی (پومودورو)
            </span>
          </div>
        </section>

        {/* Chart 4: Yearly Activity Contribution Heatmap */}
        <section className="lg:col-span-12 rounded-2xl bento-card p-4 sm:p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-sm font-bold">تداوم سالانه فعالیت‌ها (۵۲ هفته اخیر)</h2>
            <span className="text-[11px] text-[var(--text-muted)]">کارهای انجام‌شده + عادت‌ها + جلسات پومودورو</span>
          </div>
          <div className="overflow-x-auto pb-1">
            <div className="inline-flex gap-1" dir="ltr">
              {yearlyGrid.map((col, idx) => (
                <div key={`ay-${idx}`} className="flex flex-col gap-1">
                  {col.map((cell) => (
                    <div
                      key={cell.dateISO}
                      title={`${formatJalaliMonthDay(cell.dateISO)}: ${toPersianDigits(cell.count)} فعالیت`}
                      className={cn(
                        'w-3 h-3 rounded-[3px]',
                        cell.level === 0 && 'bg-[var(--bg-input)] border border-[var(--border-hairline)]',
                        cell.level === 1 && 'bg-indigo-900/70',
                        cell.level === 2 && 'bg-indigo-700/85',
                        cell.level === 3 && 'bg-indigo-500',
                        cell.level === 4 && 'bg-sky-400'
                      )}
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
