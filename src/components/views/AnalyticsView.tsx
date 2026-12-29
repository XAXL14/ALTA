import { useEffect, useMemo, useState } from 'react';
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
import { LifeBalanceRadar } from '@/components/intelligence/LifeBalanceRadar';
import { TimeMachinePanel } from '@/components/intelligence/TimeMachinePanel';
import { WeeklyReportCard } from '@/components/intelligence/WeeklyReportModal';
import { categoryRepo } from '@/db/repositories/categoryRepo';
import { habitRepo } from '@/db/repositories/habitRepo';
import { pomodoroRepo } from '@/db/repositories/pomodoroRepo';
import { type AnalyticsBundleResult } from '@/engines/analyticsEngine';
import { computeLifeBalance } from '@/engines/intelligence/lifeBalanceEngine';
import { generateWeeklyIntelligenceReport } from '@/engines/intelligence/weeklyReportEngine';
import { useTasksForRange } from '@/hooks/useScopedTasks';
import { cn } from '@/utils/cn';
import { addDaysISO, formatJalaliMonthDay, getTodayISO } from '@/utils/jalaliDate';
import { formatMinutesPersian, toPersianDigits } from '@/utils/persianDigits';
import { runWorkerAnalytics } from '@/workers/workerClient';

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
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: entry.color ?? '#3B82F6' }} />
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
  const startISO = useMemo(() => addDaysISO(todayISO, -6), [todayISO]);
  const endISO = todayISO;
  const yearStartISO = useMemo(() => addDaysISO(todayISO, -380), [todayISO]);

  const categories = useLiveQuery(() => categoryRepo.list(), [], []);
  const scopedTasks = useTasksForRange(yearStartISO, todayISO);
  const habits = useLiveQuery(() => habitRepo.listActive(), [], []);
  const logs = useLiveQuery(() => pomodoroRepo.listForRange(yearStartISO, todayISO), [yearStartISO, todayISO], []);

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const [bundle, setBundle] = useState<AnalyticsBundleResult>({
    completionRate: 0,
    completed7: 0,
    planned7: 0,
    totalFocusMinutes7: 0,
    bestStreak: 0,
    activeHabitCount: 0,
    topCategoryId: null,
    dailySeries: [],
    categoryEstimateVsActual: [],
    donutBreakdown: [],
    donutTotalMinutes: 0,
    yearlyGrid: [],
    periodComparison: {
      windowDays: 30,
      currentActivities: 0,
      previousActivities: 0,
      deltaPct: 0,
      currentFocusMinutes: 0,
      previousFocusMinutes: 0,
      dailyBuckets: []
    }
  });
  const [comparePeriods, setComparePeriods] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void runWorkerAnalytics({
      tasks: scopedTasks,
      categories,
      habits,
      logs,
      todayISO,
      rangeDays: 7
    }).then((res) => {
      if (!cancelled) setBundle(res);
    });
    return () => {
      cancelled = true;
    };
  }, [scopedTasks, categories, habits, logs, todayISO]);

  const {
    completionRate,
    completed7,
    planned7,
    totalFocusMinutes7,
    bestStreak,
    activeHabitCount,
    topCategoryId,
    dailySeries,
    categoryEstimateVsActual,
    donutBreakdown,
    donutTotalMinutes,
    yearlyGrid,
    periodComparison
  } = bundle;

  const topCategory = topCategoryId ? catMap.get(topCategoryId) ?? null : null;

  const lifeBalanceReport = useMemo(
    () =>
      computeLifeBalance({
        categories,
        tasks: scopedTasks,
        habits,
        logs,
        todayISO,
        lookbackDays: 14
      }),
    [categories, scopedTasks, habits, logs, todayISO]
  );

  const weeklyIntelligenceReport = useMemo(
    () =>
      generateWeeklyIntelligenceReport({
        tasks: scopedTasks,
        categories,
        habits,
        logs,
        todayISO
      }),
    [scopedTasks, categories, habits, logs, todayISO]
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

      {/* 4 Bento KPI Cards with Precision Gauge & Sparkline */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <article className="rounded-2xl bento-card p-4 flex items-center justify-between gap-3">
          <div className="flex flex-col gap-1 min-w-0">
            <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
              <CheckCircle2 className="w-3.5 h-3.5 text-[var(--status-success)] shrink-0" />
              <span className="truncate">نرخ تکمیل هفتگی</span>
            </div>
            <strong className="text-2xl font-extrabold text-[var(--status-success)] tabular-nums">
              {toPersianDigits(completionRate)}٪
            </strong>
            <span className="text-[11px] text-[var(--text-subtle)] tabular-nums">
              {toPersianDigits(completed7)} از {toPersianDigits(planned7)} کار
            </span>
          </div>
          <svg viewBox="0 0 44 44" className="w-11 h-11 -rotate-90 shrink-0" aria-hidden="true">
            <circle cx="22" cy="22" r="17" fill="none" stroke="var(--border-hairline)" strokeWidth="4" />
            <circle
              cx="22"
              cy="22"
              r="17"
              fill="none"
              stroke="var(--status-success)"
              strokeWidth="4"
              strokeLinecap="round"
              strokeDasharray={2 * Math.PI * 17}
              strokeDashoffset={2 * Math.PI * 17 * (1 - Math.min(100, Math.max(0, completionRate)) / 100)}
            />
          </svg>
        </article>

        <article className="rounded-2xl bento-card p-4 flex flex-col justify-between gap-1.5">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>ساعات تمرکز عمیق</span>
            <Clock className="w-3.5 h-3.5 text-sky-400" />
          </div>
          <div className="flex items-end justify-between gap-2">
            <strong className="text-2xl font-extrabold text-sky-400 tabular-nums">
              {formatMinutesPersian(totalFocusMinutes7)}
            </strong>
            <svg viewBox="0 0 64 22" className="w-16 h-6 shrink-0" aria-hidden="true">
              <defs>
                <linearGradient id="kpiFocusGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.35" />
                  <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path
                d="M2,18 L14,13 L26,15 L38,7 L50,10 L62,3 L62,21 L2,21 Z"
                fill="url(#kpiFocusGrad)"
              />
              <polyline
                fill="none"
                stroke="#38BDF8"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                points="2,18 14,13 26,15 38,7 50,10 62,3"
              />
            </svg>
          </div>
          <span className="text-[11px] text-[var(--text-subtle)] tabular-nums">
            ثبت‌شده در ۷ روز گذشته
          </span>
        </article>

        <article className="rounded-2xl bento-card p-4 flex flex-col justify-between gap-1.5">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>پیوستگی عادت‌ها</span>
            <Flame className="w-3.5 h-3.5 text-[var(--status-warning)]" />
          </div>
          <div className="flex items-center justify-between gap-2">
            <strong className="text-2xl font-extrabold text-[var(--status-warning)] tabular-nums">
              {toPersianDigits(bestStreak)} روز
            </strong>
            <span
              className={cn(
                'px-2 py-0.5 rounded-md text-[10px] font-semibold tabular-nums border',
                periodComparison.deltaPct >= 0
                  ? 'bg-emerald-500/12 text-emerald-400 border-emerald-500/25'
                  : 'bg-rose-500/12 text-rose-400 border-rose-500/25'
              )}
            >
              {periodComparison.deltaPct >= 0 ? '+' : ''}
              {toPersianDigits(periodComparison.deltaPct)}٪
            </span>
          </div>
          <span className="text-[11px] text-[var(--text-subtle)] tabular-nums">
            {toPersianDigits(activeHabitCount)} عادت فعال در جریان
          </span>
        </article>

        <article className="rounded-2xl bento-card p-4 flex flex-col justify-between gap-1.5">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>دسته پیشتاز</span>
            <Award className="w-3.5 h-3.5 text-[var(--accent-primary-ink)]" />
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
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" vertical={false} />
                <XAxis
                  dataKey="name"
                  stroke="var(--text-muted)"
                  fontSize={11}
                  tickMargin={10}
                  minTickGap={16}
                />
                <YAxis
                  width={52}
                  allowDecimals={false}
                  stroke="var(--text-muted)"
                  fontSize={11}
                  tickMargin={10}
                  tickFormatter={(v: number) => toPersianDigits(v)}
                />
                <Tooltip content={<GlassRTLTooltip unit="کار" />} />
                <Bar dataKey="انجام‌شده" fill="#22C55E" radius={[6, 6, 0, 0]} maxBarSize={32} />
                <Line
                  type="monotone"
                  dataKey="کل"
                  stroke="#60A5FA"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#60A5FA' }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          {/* Custom External HTML RTL Legend */}
          <div dir="rtl" className="flex flex-wrap gap-4 justify-start mt-3 pt-2 border-t border-[var(--border-hairline)] text-xs">
            <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
              <span className="w-3 h-3 rounded bg-[#22C55E]" />
              کارهای انجام‌شده
            </span>
            <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
              <span className="w-3 h-1 rounded bg-[#60A5FA]" />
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
                      : [{ id: 'empty', name: 'بدون داده', color: '#475569', value: 1 }]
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
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" vertical={false} />
                <XAxis
                  dataKey="name"
                  stroke="var(--text-muted)"
                  fontSize={11}
                  tickMargin={10}
                  minTickGap={16}
                />
                <YAxis
                  width={52}
                  stroke="var(--text-muted)"
                  fontSize={11}
                  tickMargin={10}
                  tickFormatter={(v: number) => toPersianDigits(v)}
                />
                <Tooltip content={<GlassRTLTooltip unit="دقیقه" />} />
                <Bar dataKey="تخمینی" fill="#3B82F6" radius={[6, 6, 0, 0]} maxBarSize={28} />
                <Bar dataKey="واقعی" fill="#38BDF8" radius={[6, 6, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div dir="rtl" className="flex flex-wrap gap-4 justify-start mt-3 pt-2 border-t border-[var(--border-hairline)] text-xs">
            <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
              <span className="w-3 h-3 rounded bg-[#3B82F6]" />
              زمان تخمینی برنامه‌ریزی‌شده
            </span>
            <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
              <span className="w-3 h-3 rounded bg-[#38BDF8]" />
              زمان تمرکز واقعی (پومودورو)
            </span>
          </div>
        </section>

        {/* Chart 4: Yearly Activity Contribution Heatmap + Two-Period Comparison */}
        <section className="lg:col-span-12 rounded-2xl bento-card p-4 sm:p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h2 className="text-sm font-bold">تداوم سالانه و مقایسه دو بازه (۵۲ هفته اخیر)</h2>
              <span className="text-[11px] text-[var(--text-muted)]">کارهای انجام‌شده + عادت‌ها + جلسات پومودورو</span>
            </div>
            <button
              type="button"
              onClick={() => setComparePeriods((v) => !v)}
              className={cn(
                'px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer transition-colors',
                comparePeriods
                  ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary-border)] text-[var(--accent-primary-ink)]'
                  : 'bg-[var(--bg-input)] border-[var(--border-hairline)] text-[var(--text-muted)]'
              )}
            >
              {comparePeriods ? 'نمایش مقایسه ۳۰ روزه: فعال' : 'نمایش مقایسه ۳۰ روزه'}
            </button>
          </div>

          {comparePeriods && (
            <div className="rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] p-3.5 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
              <div className="lg:col-span-4 flex flex-col gap-2">
                <div className="text-xs font-bold text-[var(--text-primary)]">
                  مقایسه ۳۰ روز اخیر با ۳۰ روز قبل
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] p-2.5">
                    <div className="text-[10px] text-[var(--text-muted)]">دوره جاری</div>
                    <div className="text-base font-extrabold tabular-nums text-[var(--accent-primary-ink)]">
                      {toPersianDigits(periodComparison.currentActivities)} فعالیت
                    </div>
                    <div className="text-[10px] text-[var(--text-subtle)] tabular-nums">
                      تمرکز: {formatMinutesPersian(periodComparison.currentFocusMinutes)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] p-2.5">
                    <div className="text-[10px] text-[var(--text-muted)]">دوره قبلی</div>
                    <div className="text-base font-extrabold tabular-nums text-[var(--text-secondary)]">
                      {toPersianDigits(periodComparison.previousActivities)} فعالیت
                    </div>
                    <div className="text-[10px] text-[var(--text-subtle)] tabular-nums">
                      تمرکز: {formatMinutesPersian(periodComparison.previousFocusMinutes)}
                    </div>
                  </div>
                </div>
                <div className="text-xs font-bold tabular-nums">
                  تغییر نرخ فعالیت:{' '}
                  <span
                    className={
                      periodComparison.deltaPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }
                  >
                    {periodComparison.deltaPct >= 0 ? '+' : ''}
                    {toPersianDigits(periodComparison.deltaPct)}٪
                  </span>
                </div>
              </div>

              <div dir="ltr" className="lg:col-span-8 h-[160px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={periodComparison.dailyBuckets} margin={{ top: 8, right: 8, left: 4, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" vertical={false} />
                    <XAxis dataKey="label" hide />
                    <YAxis width={32} stroke="var(--text-muted)" fontSize={10} tickFormatter={(v: number) => toPersianDigits(v)} />
                    <Tooltip content={<GlassRTLTooltip unit="فعالیت" />} />
                    <Bar dataKey="جاری" fill="#3B82F6" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="قبلی" fill="#64748B" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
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
                        cell.level === 1 && 'bg-sky-900/75',
                        cell.level === 2 && 'bg-blue-700/80',
                        cell.level === 3 && 'bg-blue-500',
                        cell.level === 4 && 'bg-emerald-400'
                      )}
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Life Balance Radar + Time Machine */}
        <LifeBalanceRadar report={lifeBalanceReport} />
        <TimeMachinePanel habits={habits} />

        {/* Automated Weekly Intelligence Report + Markdown Export */}
        <WeeklyReportCard report={weeklyIntelligenceReport} />
      </div>
    </div>
  );
}
