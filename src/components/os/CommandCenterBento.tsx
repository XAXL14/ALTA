import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Flame,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Moon,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Sunrise,
  Timer
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { PixelYearMap } from '@/components/os/PixelYearMap';
import { Button } from '@/components/ui/primitives';
import { getIranianCalendarDayInfo } from '@/data/iranianCalendar';
import { useDailySummary } from '@/hooks/useDailySummary';
import { usePomodoroStore } from '@/store/usePomodoroStore';
import { useUiStore } from '@/store/useUiStore';
import type { Task } from '@/types/models';
import { getCircadianInfo } from '@/utils/circadianTheme';
import { cn } from '@/utils/cn';
import { formatMinutesPersian, toPersianDigits } from '@/utils/persianDigits';

export type BentoPreset = 'minimal' | 'balanced' | 'advanced';
export type BentoWidgetId = 'rings' | 'circadian' | 'year_pixels' | 'focus_launch';

interface BentoWidgetConfig {
  id: BentoWidgetId;
  label: string;
  visible: boolean;
  span: 1 | 2;
}

interface StoredBentoLayout {
  preset: BentoPreset;
  widgets: BentoWidgetConfig[];
}

const STORAGE_KEY = 'alta:bento-layout:v1';

function buildPresetWidgets(preset: BentoPreset): BentoWidgetConfig[] {
  if (preset === 'minimal') {
    return [
      { id: 'rings', label: 'حلقه‌های پیشرفت روزانه', visible: true, span: 2 },
      { id: 'circadian', label: 'ریتم شبانه‌روز و مناسبت', visible: false, span: 1 },
      { id: 'year_pixels', label: 'نقشه پیکسلی سال', visible: false, span: 1 },
      { id: 'focus_launch', label: 'پرتابگر تمرکز و ظرفیت', visible: false, span: 1 }
    ];
  }
  if (preset === 'balanced') {
    return [
      { id: 'rings', label: 'حلقه‌های پیشرفت روزانه', visible: true, span: 1 },
      { id: 'circadian', label: 'ریتم شبانه‌روز و مناسبت', visible: true, span: 1 },
      { id: 'year_pixels', label: 'نقشه پیکسلی سال', visible: true, span: 1 },
      { id: 'focus_launch', label: 'پرتابگر تمرکز و ظرفیت', visible: false, span: 1 }
    ];
  }
  return [
    { id: 'rings', label: 'حلقه‌های پیشرفت روزانه', visible: true, span: 1 },
    { id: 'circadian', label: 'ریتم شبانه‌روز و مناسبت', visible: true, span: 1 },
    { id: 'year_pixels', label: 'نقشه پیکسلی سال', visible: true, span: 2 },
    { id: 'focus_launch', label: 'پرتابگر تمرکز و ظرفیت', visible: true, span: 1 }
  ];
}

function loadSavedLayout(): StoredBentoLayout {
  if (typeof localStorage === 'undefined') {
    return { preset: 'balanced', widgets: buildPresetWidgets('balanced') };
  }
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

function ProgressRing({
  valuePct,
  color,
  label,
  valueText
}: {
  valuePct: number;
  color: string;
  label: string;
  valueText: string;
}) {
  const r = 24;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, valuePct));
  const offset = c * (1 - clamped / 100);

  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="relative w-14 h-14 flex items-center justify-center">
        <svg viewBox="0 0 60 60" className="w-full h-full -rotate-90">
          <circle cx="30" cy="30" r={r} fill="none" stroke="var(--border-hairline)" strokeWidth="5" />
          <circle
            cx="30"
            cy="30"
            r={r}
            fill="none"
            stroke={color}
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={offset}
            className="transition-[stroke-dashoffset] duration-300"
          />
        </svg>
        <span className="absolute text-[11px] font-extrabold tabular-nums text-[var(--text-primary)]">
          {toPersianDigits(clamped)}٪
        </span>
      </div>
      <div className="text-center leading-tight">
        <div className="text-[11px] font-semibold text-[var(--text-secondary)]">{label}</div>
        <div className="text-[10px] text-[var(--text-muted)] tabular-nums">{valueText}</div>
      </div>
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
  const circadian = useMemo(() => getCircadianInfo(), []);
  const calInfo = useMemo(() => getIranianCalendarDayInfo(dateISO), [dateISO]);

  const { setActiveView, setMorningPlanOpen, setShutdownOpen, openNewTaskInspector } = useUiStore(
    useShallow((s) => ({
      setActiveView: s.setActiveView,
      setMorningPlanOpen: s.setMorningPlanOpen,
      setShutdownOpen: s.setShutdownOpen,
      openNewTaskInspector: s.openNewTaskInspector
    }))
  );
  const { pomoStatus, startPomodoro } = usePomodoroStore(
    useShallow((s) => ({
      pomoStatus: s.pomoStatus,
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

  const toggleWidgetVisibility = (id: BentoWidgetId) => {
    setLayout((prev) => ({
      ...prev,
      widgets: prev.widgets.map((w) => (w.id === id ? { ...w, visible: !w.visible } : w))
    }));
  };

  const toggleWidgetSpan = (id: BentoWidgetId) => {
    setLayout((prev) => ({
      ...prev,
      widgets: prev.widgets.map((w) => (w.id === id ? { ...w, span: w.span === 2 ? 1 : 2 } : w))
    }));
  };

  const moveWidget = (index: number, delta: -1 | 1) => {
    setLayout((prev) => {
      const targetIdx = index + delta;
      if (targetIdx < 0 || targetIdx >= prev.widgets.length) return prev;
      const next = [...prev.widgets];
      const [item] = next.splice(index, 1);
      next.splice(targetIdx, 0, item);
      return { ...prev, widgets: next };
    });
  };

  const visibleWidgets = layout.widgets.filter((w) => w.visible);

  return (
    <section
      aria-label="مرکز فرمان ALTA"
      className="rounded-2xl bento-card p-3.5 sm:p-4 flex flex-col gap-3"
    >
      {/* Command Center Controls Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <LayoutGrid className="w-4 h-4 text-[var(--accent-primary-ink)]" />
          <h2 className="text-xs sm:text-sm font-bold text-[var(--text-primary)]">
            مرکز فرمان ALTA
          </h2>
          <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[10px] text-[var(--text-muted)]">
            {circadian.phase === 'dawn' ? (
              <Sunrise className="w-3 h-3 text-amber-400" />
            ) : circadian.phase === 'day' ? (
              <Sun className="w-3 h-3 text-sky-400" />
            ) : (
              <Moon className="w-3 h-3 text-violet-400" />
            )}
            <span>{circadian.label}</span>
          </span>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <div className="flex items-center rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] p-0.5">
            {(
              [
                ['minimal', 'مینیمال'],
                ['balanced', 'متعادل'],
                ['advanced', 'پیشرفته']
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => applyPreset(id)}
                className={cn(
                  'px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition-colors',
                  layout.preset === id
                    ? 'bg-[var(--accent-primary)] text-white font-semibold'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <Button
            size="sm"
            variant={customizing ? 'primary' : 'secondary'}
            onClick={() => setCustomizing((c) => !c)}
            className="h-7 px-2.5 text-[11px]"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>چیدمان</span>
          </Button>
        </div>
      </div>

      {/* Inline Customization Toolbar */}
      {customizing && (
        <div className="rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] p-2.5 flex flex-wrap items-center gap-2">
          {layout.widgets.map((w, idx) => (
            <div
              key={w.id}
              className="flex items-center gap-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] px-2 py-1 text-[11px]"
            >
              <button
                type="button"
                onClick={() => toggleWidgetVisibility(w.id)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                title={w.visible ? 'مخفی کردن ویجت' : 'نمایش ویجت'}
              >
                {w.visible ? <Eye className="w-3.5 h-3.5 text-emerald-400" /> : <EyeOff className="w-3.5 h-3.5" />}
              </button>
              <span className={cn(!w.visible && 'line-through text-[var(--text-subtle)]')}>
                {w.label}
              </span>
              <button
                type="button"
                onClick={() => toggleWidgetSpan(w.id)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer ms-1"
                title="تغییر عرض کارت (۱x / ۲x)"
              >
                {w.span === 2 ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
              </button>
              <button
                type="button"
                disabled={idx === 0}
                onClick={() => moveWidget(idx, -1)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-30 cursor-pointer"
                aria-label="جابجایی به بالا"
              >
                <ArrowUp className="w-3 h-3" />
              </button>
              <button
                type="button"
                disabled={idx === layout.widgets.length - 1}
                onClick={() => moveWidget(idx, 1)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-30 cursor-pointer"
                aria-label="جابجایی به پایین"
              >
                <ArrowDown className="w-3 h-3" />
              </button>
            </div>
          ))}
          <Button
            size="sm"
            variant="ghost"
            className="h-7 text-[11px] ms-auto"
            onClick={() => applyPreset(layout.preset)}
          >
            <RotateCcw className="w-3 h-3" />
            بازنشانی چیدمان
          </Button>
        </div>
      )}

      {/* Bento Widgets Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {visibleWidgets.map((w) => {
          const colSpanCls = w.span === 2 ? 'md:col-span-2' : '';

          if (w.id === 'rings') {
            return (
              <article
                key={w.id}
                className={cn(
                  'rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] p-3.5 flex items-center justify-around gap-3',
                  colSpanCls
                )}
              >
                <ProgressRing
                  valuePct={summary.taskProgressPct}
                  color="#8B5CF6"
                  label="کارهای روز"
                  valueText={`${toPersianDigits(summary.completedTasks)} از ${toPersianDigits(summary.totalTasks)}`}
                />
                <ProgressRing
                  valuePct={summary.focusProgressPct}
                  color="#3B82F6"
                  label="تمرکز عمیق"
                  valueText={`${toPersianDigits(summary.focusMinutes)} دقیقه`}
                />
                <ProgressRing
                  valuePct={summary.habitsProgressPct}
                  color="#22C55E"
                  label="عادت‌ها"
                  valueText={`${toPersianDigits(summary.habitsCompleted)} از ${toPersianDigits(summary.habitsTotal)}`}
                />
              </article>
            );
          }

          if (w.id === 'circadian') {
            return (
              <article
                key={w.id}
                className={cn(
                  'rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] p-3.5 flex flex-col justify-between gap-2.5 circadian-surface',
                  colSpanCls
                )}
              >
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--text-primary)]">{circadian.label}</span>
                    {calInfo.events[0] && (
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full border',
                          calInfo.isOfficialHoliday
                            ? 'bg-rose-500/15 text-[var(--status-danger)] border-rose-500/30'
                            : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                        )}
                      >
                        <Sparkles className="w-3 h-3 shrink-0" />
                        <span className="truncate max-w-[140px]">{calInfo.events[0].title}</span>
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">{circadian.greeting}</p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <Button size="sm" variant="secondary" className="h-7 text-[11px]" onClick={() => setMorningPlanOpen(true)}>
                    <Sunrise className="w-3 h-3 text-amber-400" />
                    شروع آگاهانه
                  </Button>
                  <Button size="sm" variant="secondary" className="h-7 text-[11px]" onClick={() => setShutdownOpen(true)}>
                    <Moon className="w-3 h-3 text-sky-400" />
                    بستن روز
                  </Button>
                </div>
              </article>
            );
          }

          if (w.id === 'year_pixels') {
            return (
              <article
                key={w.id}
                className={cn(
                  'rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] p-3.5',
                  colSpanCls
                )}
              >
                <PixelYearMap />
              </article>
            );
          }

          return (
            <article
              key={w.id}
              className={cn(
                'rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] p-3.5 flex flex-col justify-between gap-2.5',
                colSpanCls
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold flex items-center gap-1.5">
                  <Flame className="w-3.5 h-3.5 text-amber-400" />
                  شتاب و ظرفیت عملیاتی
                </span>
                <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                  صندوق: {toPersianDigits(summary.inboxPending)} کار
                </span>
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                بار کاری امروز: {formatMinutesPersian(summary.scheduledMinutes)} از{' '}
                {formatMinutesPersian(summary.capacityMinutes)}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="primary"
                  className="h-7 text-[11px]"
                  onClick={() => {
                    if (pomoStatus !== 'running') startPomodoro();
                    setActiveView('zen');
                  }}
                >
                  {pomoStatus === 'running' ? <Timer className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  {pomoStatus === 'running' ? 'ورود به تمرکز فعال' : 'شروع پومودورو ۲۵د'}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  className="h-7 text-[11px]"
                  onClick={() => openNewTaskInspector({ dateISO })}
                >
                  کار جدید
                </Button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
