import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowUp,
  ArrowDown,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Flame,
  LayoutGrid,
  Play,
  SlidersHorizontal,
  Timer,
  Zap
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { PixelYearMap } from '@/components/os/PixelYearMap';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Button } from '@/components/ui/primitives';
import { getIranianCalendarDayInfo } from '@/data/iranianCalendar';
import { useDailySummary } from '@/hooks/useDailySummary';
import { usePomodoroStore } from '@/store/usePomodoroStore';
import { useUiStore } from '@/store/useUiStore';
import type { Task } from '@/types/models';
import { getCircadianInfo } from '@/utils/circadianTheme';
import { cn } from '@/utils/cn';
import {
  formatJalaliFull,
  getJalaliParts,
  getTodayISO,
  getWeekdayFull
} from '@/utils/jalaliDate';
import { formatMinutesPersian, toPersianDigits } from '@/utils/persianDigits';

export type BentoPreset = 'minimal' | 'balanced' | 'advanced';

type CardId = 'studio_telemetry' | 'pixel_map' | 'energy_rhythm';

interface BentoWidgetConfig {
  id: CardId;
  label: string;
  visible: boolean;
}

interface StoredBentoLayout {
  preset: BentoPreset;
  widgets: BentoWidgetConfig[];
}

const STORAGE_KEY = 'alta:bento-layout:v2';

function buildPresetWidgets(preset: BentoPreset): BentoWidgetConfig[] {
  if (preset === 'minimal') {
    return [
      { id: 'studio_telemetry', label: 'تله‌متری تمرکز و حلقه‌ها', visible: false },
      { id: 'pixel_map', label: 'نقشه پیکسلی ۳۶۵ روز سال', visible: false },
      { id: 'energy_rhythm', label: 'ریتم انرژی و پنجره بهینه', visible: false }
    ];
  }
  if (preset === 'balanced') {
    return [
      { id: 'studio_telemetry', label: 'تله‌متری تمرکز و حلقه‌ها', visible: true },
      { id: 'pixel_map', label: 'نقشه پیکسلی ۳۶۵ روز سال', visible: false },
      { id: 'energy_rhythm', label: 'ریتم انرژی و پنجره بهینه', visible: false }
    ];
  }
  return [
    { id: 'studio_telemetry', label: 'تله‌متری تمرکز و حلقه‌ها', visible: true },
    { id: 'energy_rhythm', label: 'ریتم انرژی و پنجره بهینه', visible: true },
    { id: 'pixel_map', label: 'نقشه پیکسلی ۳۶۵ روز سال', visible: true }
  ];
}

function loadSavedLayout(): StoredBentoLayout {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { preset: 'balanced', widgets: buildPresetWidgets('balanced') };
    const parsed = JSON.parse(raw) as Partial<StoredBentoLayout>;
    if (!parsed.preset || !Array.isArray(parsed.widgets) || parsed.widgets.length === 0) {
      return { preset: 'balanced', widgets: buildPresetWidgets('balanced') };
    }
    return {
      preset: parsed.preset,
      widgets: parsed.widgets
    };
  } catch {
    return { preset: 'balanced', widgets: buildPresetWidgets('balanced') };
  }
}

function ConcentricRingsSvg({
  tasksPct,
  focusPct,
  habitsPct
}: {
  tasksPct: number;
  focusPct: number;
  habitsPct: number;
}) {
  const rings = [
    { r: 30, pct: tasksPct, stroke: 'var(--accent-primary-ink)' },
    { r: 22, pct: focusPct, stroke: 'var(--accent-cyan)' },
    { r: 14, pct: habitsPct, stroke: 'var(--status-success)' }
  ];
  const avgPct = Math.round((tasksPct + focusPct + habitsPct) / 3);

  return (
    <div className="relative w-[78px] h-[78px] flex items-center justify-center shrink-0">
      <svg viewBox="0 0 78 78" className="w-full h-full -rotate-90" aria-hidden="true">
        {rings.map((ring) => {
          const c = 2 * Math.PI * ring.r;
          const offset = c - (Math.min(100, Math.max(0, ring.pct)) / 100) * c;
          return (
            <g key={ring.r}>
              <circle
                cx="39"
                cy="39"
                r={ring.r}
                fill="none"
                stroke="var(--bg-elevated)"
                strokeWidth="4.2"
              />
              <circle
                cx="39"
                cy="39"
                r={ring.r}
                fill="none"
                stroke={ring.stroke}
                strokeWidth="4.2"
                strokeLinecap="round"
                strokeDasharray={c}
                strokeDashoffset={offset}
                className="transition-[stroke-dashoffset] duration-500"
              />
            </g>
          );
        })}
      </svg>
      <span className="absolute text-[11px] font-bold tabular-nums text-[var(--text-primary)]">
        {toPersianDigits(avgPct)}٪
      </span>
    </div>
  );
}

export function CommandCenterBento({
  dateISO,
  scopedTasks
}: {
  dateISO: string;
  scopedTasks?: Task[];
}) {
  const [layout, setLayout] = useState<StoredBentoLayout>(() => loadSavedLayout());
  const [customizing, setCustomizing] = useState(false);

  const summary = useDailySummary(dateISO, scopedTasks);
  const { setActiveView, openEditTaskInspector, openNewTaskInspector } = useUiStore(
    useShallow((s) => ({
      setActiveView: s.setActiveView,
      openEditTaskInspector: s.openEditTaskInspector,
      openNewTaskInspector: s.openNewTaskInspector
    }))
  );
  const { setPomoLinkedTask, startPomodoro } = usePomodoroStore(
    useShallow((s) => ({
      setPomoLinkedTask: s.setPomoLinkedTask,
      startPomodoro: s.startPomodoro
    }))
  );

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(layout));
    } catch {
      // Ignore storage quota errors
    }
  }, [layout]);

  const applyPreset = (preset: BentoPreset) => {
    setLayout({ preset, widgets: buildPresetWidgets(preset) });
  };

  const toggleVisibility = (id: CardId) => {
    setLayout((prev) => ({
      ...prev,
      widgets: prev.widgets.map((w) => (w.id === id ? { ...w, visible: !w.visible } : w))
    }));
  };

  const moveWidget = (index: number, delta: -1 | 1) => {
    setLayout((prev) => {
      const next = [...prev.widgets];
      const target = index + delta;
      if (target < 0 || target >= next.length) return prev;
      const tmp = next[index];
      next[index] = next[target];
      next[target] = tmp;
      return { ...prev, widgets: next };
    });
  };

  const circadian = useMemo(() => getCircadianInfo(), []);
  const calInfo = useMemo(() => getIranianCalendarDayInfo(dateISO), [dateISO]);
  const isToday = dateISO === getTodayISO();

  const { jy, jm, jd } = getJalaliParts(dateISO);
  const dayOfYear = (jm <= 6 ? (jm - 1) * 31 : 186 + (jm - 7) * 30) + jd;
  const yearProgressPct = Math.min(100, Math.round((dayOfYear / 365) * 100));

  const nextBestAction = useMemo(() => {
    const dayPending = (scopedTasks ?? []).filter(
      (t) => !t.deletedAt && !t.completed && (t.dateISO === dateISO || Boolean(t.rrule))
    );
    const ranked = [...dayPending].sort((a, b) => {
      const topScore = (b.isTop3 ? 2 : 0) - (a.isTop3 ? 2 : 0);
      const prioRank = { high: 3, medium: 2, low: 1 };
      return (
        topScore ||
        prioRank[b.priority] - prioRank[a.priority] ||
        (a.startTime ?? '99:99').localeCompare(b.startTime ?? '99:99')
      );
    });
    const topTask = ranked[0];
    if (topTask) {
      return {
        label: topTask.title,
        subtitle: topTask.startTime
          ? `زمان‌بندی ${toPersianDigits(topTask.startTime)}`
          : topTask.isTop3
            ? 'اولویت حیاتی امروز'
            : `${formatMinutesPersian(topTask.estimatedMinutes)} برآورد`,
        cta: 'شروع تمرکز',
        onClick: () => {
          setPomoLinkedTask(topTask.id);
          startPomodoro();
          setActiveView('zen');
        },
        onInspect: () => openEditTaskInspector(topTask.id)
      };
    }
    if (summary.habitsTotal > summary.habitsCompleted) {
      return {
        label: `${toPersianDigits(summary.habitsTotal - summary.habitsCompleted)} عادت امروز باقی‌مانده`,
        subtitle: 'حفظ زنجیره پیوستگی روزانه',
        cta: 'ثبت عادت‌ها',
        onClick: () => setActiveView('habits'),
        onInspect: undefined
      };
    }
    return {
      label: 'فضای امروز سبک و آماده است',
      subtitle: 'می‌توانید کار جدید ثبت کنید یا گزارش روز را ببندید',
      cta: 'کار جدید',
      onClick: () => openNewTaskInspector({ dateISO }),
      onInspect: undefined
    };
  }, [
    scopedTasks,
    dateISO,
    summary.habitsTotal,
    summary.habitsCompleted,
    setPomoLinkedTask,
    startPomodoro,
    setActiveView,
    openEditTaskInspector,
    openNewTaskInspector
  ]);

  const showTelemetry = layout.widgets.find((w) => w.id === 'studio_telemetry')?.visible ?? true;
  const showPixelMap = layout.widgets.find((w) => w.id === 'pixel_map')?.visible ?? false;
  const showEnergy = layout.widgets.find((w) => w.id === 'energy_rhythm')?.visible ?? false;

  const remainingCapacityMins = Math.max(0, summary.capacityMinutes - summary.scheduledMinutes);
  const isOverloaded = summary.scheduledMinutes > summary.capacityMinutes;
  const weekdayTitle = getWeekdayFull(dateISO);

  return (
    <section
      aria-label="نوار فرمان آتلیه"
      className="flex flex-col gap-4 pb-5 border-b border-[var(--border-hairline)]"
    >
      {/* Top Studio Controls Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[11px] text-[var(--text-subtle)]">
          <LayoutGrid className="w-3.5 h-3.5 text-[var(--accent-primary-ink)]" />
          <span className="font-semibold text-[var(--text-secondary)]">آتلیه روزانه</span>
          <span>·</span>
          <span>{circadian.label}</span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <SegmentedControl<BentoPreset>
            value={layout.preset}
            onChange={applyPreset}
            ariaLabel="حالت نمایش آتلیه"
            options={[
              { value: 'minimal', label: 'مینیمال' },
              { value: 'balanced', label: 'متعادل' },
              { value: 'advanced', label: 'پیشرفته' }
            ]}
          />
          <Button
            size="sm"
            variant={customizing ? 'primary' : 'ghost'}
            onClick={() => setCustomizing((v) => !v)}
            className="h-7 px-2.5 text-xs"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>چیدمان</span>
            {customizing ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </Button>
        </div>
      </div>

      {/* Studio Customizer Drawer */}
      {customizing && (
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-card)] p-3 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">
              نمایش و ترتیب لایه‌های آتلیه
            </span>
            <button
              type="button"
              onClick={() => applyPreset(layout.preset)}
              className="text-[11px] text-[var(--accent-primary-ink)] hover:underline cursor-pointer"
            >
              بازگردانی پیش‌فرض
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            {layout.widgets.map((w, idx) => (
              <div
                key={w.id}
                className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-hairline)] text-xs"
              >
                <span className="truncate font-medium text-[var(--text-primary)]">{w.label}</span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveWidget(idx, -1)}
                    className="h-6 w-6 rounded hover:bg-[var(--bg-hover)] disabled:opacity-30 flex items-center justify-center cursor-pointer"
                    aria-label={`انتقال ${w.label} به بالا`}
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === layout.widgets.length - 1}
                    onClick={() => moveWidget(idx, 1)}
                    className="h-6 w-6 rounded hover:bg-[var(--bg-hover)] disabled:opacity-30 flex items-center justify-center cursor-pointer"
                    aria-label={`انتقال ${w.label} به پایین`}
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleVisibility(w.id)}
                    className={cn(
                      'h-6 px-2 rounded flex items-center gap-1 text-[10px] font-semibold cursor-pointer',
                      w.visible
                        ? 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary-ink)]'
                        : 'bg-[var(--bg-card)] text-[var(--text-subtle)]'
                    )}
                    aria-label={w.visible ? `پنهان کردن ${w.label}` : `نمایش ${w.label}`}
                  >
                    {w.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                    <span>{w.visible ? 'فعال' : 'مخفی'}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Architectural Instrument Strip (Unboxed Asymmetric Studio Composition) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center pt-1">
        {/* Editorial Jalali Signature (5 cols) */}
        <div className="lg:col-span-5 flex flex-col gap-2 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            {isToday && (
              <span className="px-2 py-0.5 rounded-md bg-[var(--accent-primary-soft)] border border-[var(--accent-primary-border)] text-[var(--accent-primary-ink)] text-[10px] font-bold">
                امروز
              </span>
            )}
            <span className="text-xs font-medium text-[var(--text-muted)] tabular-nums">
              {weekdayTitle} · سال {toPersianDigits(jy)}
            </span>
            {calInfo.events[0] && (
              <span
                className={cn(
                  'px-2 py-0.5 rounded-md text-[10px] font-semibold truncate max-w-[200px]',
                  calInfo.isOfficialHoliday
                    ? 'bg-rose-500/12 text-[var(--status-danger)] border border-rose-500/25'
                    : 'bg-amber-500/10 text-[var(--status-warning)] border border-amber-500/20'
                )}
              >
                {calInfo.events[0].title}
              </span>
            )}
          </div>

          <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-[var(--text-primary)] leading-snug tabular-nums">
            {formatJalaliFull(dateISO)}
          </h1>

          {/* Hairline Jalali Year & Free Capacity Instrument Meter */}
          <div className="flex items-center gap-3 max-w-md pt-0.5">
            <div className="flex-1 h-1 rounded-full bg-[var(--bg-input)] overflow-hidden">
              <div
                className={cn(
                  'h-full rounded-full opacity-80',
                  isOverloaded ? 'bg-[var(--status-danger)]' : 'bg-[var(--accent-primary-ink)]'
                )}
                style={{ width: `${isOverloaded ? 100 : yearProgressPct}%` }}
              />
            </div>
            <span className="text-[11px] text-[var(--text-subtle)] tabular-nums shrink-0">
              {toPersianDigits(yearProgressPct)}٪ سال ·{' '}
              {isOverloaded ? (
                <span className="text-[var(--status-danger)] font-semibold">
                  {formatMinutesPersian(summary.scheduledMinutes)} (تراکم بالا)
                </span>
              ) : (
                `${formatMinutesPersian(remainingCapacityMins)} ظرفیت آزاد`
              )}
            </span>
          </div>
        </div>

        {/* Concentric Telemetry Instrument (4 cols) */}
        {showTelemetry && (
          <div className="lg:col-span-4 flex items-center gap-4 min-w-0 lg:border-s lg:border-[var(--border-hairline)] lg:ps-5">
            <ConcentricRingsSvg
              tasksPct={summary.taskProgressPct}
              focusPct={summary.focusProgressPct}
              habitsPct={summary.habitsProgressPct}
            />
            <div className="grid grid-cols-2 gap-x-5 gap-y-2 text-xs flex-1 min-w-0 tabular-nums">
              <div className="flex items-center justify-between gap-2 min-w-0 whitespace-nowrap">
                <span className="inline-flex items-center gap-1.5 text-[var(--text-muted)]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-primary-ink)] shrink-0" />
                  کارها
                </span>
                <span className="font-bold text-[var(--text-primary)]">
                  {toPersianDigits(summary.completedTasks)}/{toPersianDigits(summary.totalTasks)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 min-w-0 whitespace-nowrap">
                <span className="inline-flex items-center gap-1.5 text-[var(--text-muted)]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-cyan)] shrink-0" />
                  تمرکز
                </span>
                <span className="font-bold text-[var(--text-primary)]">
                  {toPersianDigits(summary.focusMinutes)} د
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 min-w-0 whitespace-nowrap">
                <span className="inline-flex items-center gap-1.5 text-[var(--text-muted)]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--status-success)] shrink-0" />
                  عادت
                </span>
                <span className="font-bold text-[var(--text-primary)]">
                  {toPersianDigits(summary.habitsCompleted)}/{toPersianDigits(summary.habitsTotal)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 min-w-0 whitespace-nowrap">
                <span className="inline-flex items-center gap-1.5 text-[var(--text-muted)]">
                  <Flame className="w-3 h-3 text-[var(--status-warning)] shrink-0" />
                  صندوق
                </span>
                <span className="font-bold text-[var(--text-primary)]">
                  {toPersianDigits(summary.inboxPending)}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Calm Focal Next Best Action Cue (3 cols) */}
        <div
          className={cn(
            'flex flex-col gap-2 min-w-0 rounded-xl bento-card p-3',
            showTelemetry ? 'lg:col-span-3' : 'lg:col-span-7'
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold text-[var(--accent-primary-ink)] flex items-center gap-1">
              <Zap className="w-3 h-3" />
              اقدام پیشنهادی بعدی
            </span>
            <span className="text-[10px] text-[var(--text-subtle)] tabular-nums truncate">
              {nextBestAction.subtitle}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 min-w-0">
            {nextBestAction.onInspect ? (
              <button
                type="button"
                onClick={nextBestAction.onInspect}
                title={nextBestAction.label}
                className="text-xs font-semibold text-[var(--text-primary)] hover:text-[var(--accent-primary-ink)] text-start truncate flex-1 min-w-0 cursor-pointer"
              >
                {nextBestAction.label}
              </button>
            ) : (
              <span className="text-xs font-semibold text-[var(--text-primary)] truncate flex-1 min-w-0">
                {nextBestAction.label}
              </span>
            )}

            <Button size="sm" variant="primary" className="h-7 px-2.5 text-[11px] shrink-0" onClick={nextBestAction.onClick}>
              <Play className="w-3 h-3" />
              <span>{nextBestAction.cta}</span>
            </Button>
          </div>
        </div>
      </div>

      {/* Optional Studio Intelligence Modules (Cleanly Rendered When Enabled) */}
      {(showEnergy || showPixelMap) && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 pt-2 border-t border-[var(--border-hairline)]">
          {showEnergy && (
            <div
              className={cn(
                'rounded-xl bento-card p-3.5 flex flex-col justify-between gap-2',
                showPixelMap ? 'xl:col-span-5' : 'xl:col-span-12'
              )}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold flex items-center gap-1.5 text-[var(--text-primary)]">
                  <Activity className="w-3.5 h-3.5 text-[var(--accent-primary-ink)]" />
                  ریتم انرژی و ظرفیت امروز
                </span>
                <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                  {toPersianDigits(summary.capacityPct)}٪ از ظرفیت روزانه
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-[11px]">
                <div className="rounded-lg bg-[var(--bg-input)] px-2.5 py-2 border border-[var(--border-hairline)]">
                  <div className="text-[var(--text-subtle)]">صبح (۰۶–۱۲)</div>
                  <div className="font-semibold text-[var(--text-primary)] mt-0.5">تمرکز عمیق</div>
                </div>
                <div className="rounded-lg bg-[var(--bg-input)] px-2.5 py-2 border border-[var(--border-hairline)]">
                  <div className="text-[var(--text-subtle)]">میانه روز</div>
                  <div className="font-semibold text-[var(--text-primary)] mt-0.5">کارهای میانی</div>
                </div>
                <div className="rounded-lg bg-[var(--bg-input)] px-2.5 py-2 border border-[var(--border-hairline)]">
                  <div className="text-[var(--text-subtle)]">عصر و شب</div>
                  <div className="font-semibold text-[var(--text-primary)] mt-0.5">اداری و مرور</div>
                </div>
              </div>
              <div className="flex items-center justify-between text-[11px] text-[var(--text-subtle)] tabular-nums pt-1">
                <span className="inline-flex items-center gap-1">
                  <Timer className="w-3 h-3 text-[var(--accent-cyan)]" />
                  هدف تمرکز: {formatMinutesPersian(summary.focusTargetMinutes)}
                </span>
                <span>برنامه‌ریزی‌شده: {formatMinutesPersian(summary.scheduledMinutes)}</span>
              </div>
            </div>
          )}

          {showPixelMap && (
            <div className={cn(showEnergy ? 'xl:col-span-7' : 'xl:col-span-12')}>
              <PixelYearMap />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
