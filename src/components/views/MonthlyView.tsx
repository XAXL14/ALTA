import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Calendar, ChevronLeft, ChevronRight, Clock, Plus } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { CategoryIcon, hexToRgba } from '@/components/common/CategoryBadge';
import { Button, Popover, PopoverContent, PopoverTrigger } from '@/components/ui/primitives';
import { getIranianCalendarDayInfo } from '@/data/iranianCalendar';
import { categoryRepo } from '@/db/repositories/categoryRepo';
import { useTasksForRange } from '@/hooks/useScopedTasks';
import { useFilterStore } from '@/store/useFilterStore';
import { useUiStore } from '@/store/useUiStore';
import type { Category, ProjectedTask } from '@/types/models';
import { cn } from '@/utils/cn';
import { blendOnSurface, ensureAccessibleColor } from '@/utils/contrastAudit';
import {
  PERSIAN_WEEKDAYS_SAT_START,
  formatJalaliFull,
  formatJalaliMonthYear,
  getJalaliMonthDaysCount,
  getJalaliParts,
  getSatWeekIndex,
  getTodayISO,
  jalaliPartsToISO
} from '@/utils/jalaliDate';
import { toPersianDigits } from '@/utils/persianDigits';
import { runWorkerProjectRange } from '@/workers/workerClient';

function CalendarLabelPill({
  task,
  category,
  onClick
}: {
  task: ProjectedTask;
  category: Category | undefined;
  onClick: () => void;
}) {
  const catColor = category?.color ?? '#60a5fa';
  const pillBg = hexToRgba(catColor, 0.16);
  const fgColor = ensureAccessibleColor(catColor, blendOnSurface(catColor, '#12141A', 0.16), 4.5);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      title={`${task.title}${task.startTime ? ` (${toPersianDigits(task.startTime)})` : ''}`}
      style={{
        backgroundColor: pillBg,
        borderInlineStartWidth: '3px',
        borderInlineStartColor: catColor
      }}
      className={cn(
        'w-full h-5 rounded-md px-1.5 flex items-center gap-1 text-[10px] text-start hover:brightness-110 transition-[opacity,filter] cursor-pointer min-w-0',
        task.completed && 'opacity-50 line-through'
      )}
    >
      {category && (
        <CategoryIcon icon={category.icon} className="w-2.5 h-2.5 shrink-0 hidden sm:inline" style={{ color: fgColor }} />
      )}
      <span className="truncate flex-1 font-medium text-[var(--text-primary)]">{task.title}</span>
      {task.startTime && (
        <span className="text-[9px] text-[var(--text-secondary)] tabular-nums shrink-0 hidden md:inline">
          {toPersianDigits(task.startTime)}
        </span>
      )}
    </button>
  );
}

export function MonthlyView() {
  const todayISO = getTodayISO();
  const todayParts = getJalaliParts(todayISO);

  const {
    storedJy,
    storedJm,
    setMonthlyPeriod,
    setSelectedDateISO,
    setActiveView,
    openEditTaskInspector,
    openNewTaskInspector
  } = useUiStore(
    useShallow((s) => ({
      storedJy: s.monthlyJy,
      storedJm: s.monthlyJm,
      setMonthlyPeriod: s.setMonthlyPeriod,
      setSelectedDateISO: s.setSelectedDateISO,
      setActiveView: s.setActiveView,
      openEditTaskInspector: s.openEditTaskInspector,
      openNewTaskInspector: s.openNewTaskInspector
    }))
  );
  const { visibleCats, toggleCalendarCategory, resetCalendarCategories } = useFilterStore(
    useShallow((s) => ({
      visibleCats: s.calendarVisibleCategories,
      toggleCalendarCategory: s.toggleCalendarCategory,
      resetCalendarCategories: s.resetCalendarCategories
    }))
  );

  const viewJy = storedJy ?? todayParts.jy;
  const viewJm = storedJm ?? todayParts.jm;

  const monthDaysCount = getJalaliMonthDaysCount(viewJy, viewJm);
  const firstDayISO = jalaliPartsToISO(viewJy, viewJm, 1);
  const lastDayISO = jalaliPartsToISO(viewJy, viewJm, monthDaysCount);
  const leadingEmpty = getSatWeekIndex(firstDayISO);

  const categories = useLiveQuery(() => categoryRepo.list(), [], []);
  const scopedTasks = useTasksForRange(firstDayISO, lastDayISO);
  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const allCatIds = useMemo(() => categories.map((c) => c.id), [categories]);

  const [rangeMap, setRangeMap] = useState<Map<string, ProjectedTask[]>>(() => new Map());

  useEffect(() => {
    let cancelled = false;
    void runWorkerProjectRange(scopedTasks, firstDayISO, lastDayISO).then((map) => {
      if (!cancelled) setRangeMap(map);
    });
    return () => {
      cancelled = true;
    };
  }, [scopedTasks, firstDayISO, lastDayISO]);

  const stepMonth = (delta: number) => {
    let m = viewJm + delta;
    let y = viewJy;
    if (m < 1) {
      m = 12;
      y -= 1;
    } else if (m > 12) {
      m = 1;
      y += 1;
    }
    setMonthlyPeriod(y, m);
  };

  const openDayInTodayView = (iso: string) => {
    setSelectedDateISO(iso);
    setActiveView('today');
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Header & Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="text-xl sm:text-2xl font-extrabold">تقویم ماهانه شمسی</h1>
          <span className="px-3 py-1 rounded-xl bento-card text-xs font-semibold text-[var(--text-secondary)] tabular-nums">
            {formatJalaliMonthYear(viewJy, viewJm)} ({toPersianDigits(monthDaysCount)} روز)
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <Button size="icon" variant="secondary" onClick={() => stepMonth(-1)} aria-label="ماه قبل">
            <ChevronRight className="w-4 h-4" />
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setMonthlyPeriod(todayParts.jy, todayParts.jm)}
          >
            برو به امروز
          </Button>
          <Button size="icon" variant="secondary" onClick={() => stepMonth(1)} aria-label="ماه بعد">
            <ChevronLeft className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {/* Category Filter Pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={resetCalendarCategories}
          className={cn(
            'px-2.5 py-1 rounded-lg text-xs border transition-colors cursor-pointer',
            visibleCats.length === 0
              ? 'bg-[var(--accent-primary)] border-[var(--accent-primary-border)] text-white font-semibold'
              : 'bento-card text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          )}
        >
          همه دسته‌ها
        </button>
        {categories.map((cat) => {
          const active = visibleCats.length === 0 || visibleCats.includes(cat.id);
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => toggleCalendarCategory(cat.id, allCatIds)}
              className={cn(
                'px-2.5 py-1 rounded-lg text-xs border flex items-center gap-1.5 transition-[opacity,background-color,border-color] cursor-pointer',
                active ? 'text-[var(--text-primary)]' : 'opacity-40 bento-card text-[var(--text-muted)]'
              )}
              style={
                active
                  ? {
                      backgroundColor: hexToRgba(cat.color, 0.14),
                      borderColor: hexToRgba(cat.color, 0.4)
                    }
                  : undefined
              }
            >
              <CategoryIcon icon={cat.icon} className="w-3.5 h-3.5" style={{ color: cat.color }} />
              <span>{cat.name}</span>
            </button>
          );
        })}
      </div>

      {/* Monthly Grid */}
      <section className="rounded-2xl bento-card p-2.5 sm:p-4">
        <div className="grid grid-cols-7 gap-1 sm:gap-2 mb-2">
          {PERSIAN_WEEKDAYS_SAT_START.map((wd) => (
            <div
              key={wd.rruleCode}
              className="text-center text-[10px] sm:text-xs font-bold text-[var(--text-muted)] py-1 truncate"
            >
              <span className="hidden sm:inline">{wd.full}</span>
              <span className="sm:hidden">{wd.short}</span>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1 sm:gap-2">
          {Array.from({ length: leadingEmpty }, (_, i) => (
            <div key={`lead-${i}`} className="min-h-[76px] sm:min-h-[118px]" aria-hidden="true" />
          ))}

          {Array.from({ length: monthDaysCount }, (_, idx) => {
            const jd = idx + 1;
            const cellISO = jalaliPartsToISO(viewJy, viewJm, jd);
            const rawTasks = rangeMap.get(cellISO) ?? [];
            const dayTasks =
              visibleCats.length === 0
                ? rawTasks
                : rawTasks.filter((t) => visibleCats.includes(t.categoryId));

            const isToday = cellISO === todayISO;
            const calInfo = getIranianCalendarDayInfo(cellISO);
            const visiblePills = dayTasks.slice(0, 3);
            const overflowCount = Math.max(0, dayTasks.length - 3);

            return (
              <div
                key={cellISO}
                onClick={() => openDayInTodayView(cellISO)}
                role="button"
                tabIndex={0}
                title={calInfo.primaryLabel ?? formatJalaliFull(cellISO)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') openDayInTodayView(cellISO);
                }}
                className={cn(
                  'min-h-[78px] sm:min-h-[122px] rounded-xl border p-1 sm:p-2 flex flex-col gap-1 cursor-pointer transition-[border-color,background-color] min-w-0',
                  isToday
                    ? 'border-[var(--accent-primary-ink)]/70 bg-[var(--accent-primary-soft)] ring-1 ring-[var(--accent-primary-border)]'
                    : calInfo.isHolidayOrFriday
                      ? 'border-[var(--border-hairline)] bg-rose-500/[0.04] hover:border-rose-400/45'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-input)]/60 hover:border-[var(--border-strong)]'
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={cn(
                      'text-xs sm:text-sm font-bold tabular-nums inline-flex items-center gap-1',
                      isToday
                        ? 'text-[var(--accent-primary-ink)]'
                        : calInfo.isHolidayOrFriday
                          ? 'text-[var(--status-danger)]'
                          : 'text-[var(--text-primary)]'
                    )}
                  >
                    {toPersianDigits(jd)}
                    {calInfo.events.length > 0 && (
                      <Calendar
                        aria-hidden="true"
                        className={cn(
                          'w-2.5 h-2.5',
                          calInfo.isOfficialHoliday ? 'text-[var(--status-danger)]' : 'text-[var(--status-warning)]'
                        )}
                      />
                    )}
                  </span>
                  {isToday && (
                    <span className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-[var(--accent-primary-soft)] text-[var(--accent-primary-ink)] text-[10px] font-bold">
                      امروز
                    </span>
                  )}
                </div>
                {calInfo.events[0] && (
                  <div
                    className={cn(
                      'hidden sm:block text-[9px] truncate leading-tight',
                      calInfo.isOfficialHoliday ? 'text-[var(--status-danger)]' : 'text-[var(--text-muted)]'
                    )}
                  >
                    {calInfo.events[0].title}
                  </div>
                )}

                {/* Desktop/Tablet Color-Coded Task Pills (max 3) */}
                <div className="hidden sm:flex flex-col gap-1 min-w-0">
                  {visiblePills.map((t) => (
                    <CalendarLabelPill
                      key={`${cellISO}-${t.id}`}
                      task={t}
                      category={catMap.get(t.categoryId)}
                      onClick={() => openEditTaskInspector(t.masterId)}
                    />
                  ))}
                </div>

                {/* Mobile Compact Category Dots */}
                <div className="flex sm:hidden flex-wrap gap-1 mt-auto">
                  {dayTasks.slice(0, 4).map((t) => (
                    <span
                      key={`dot-${cellISO}-${t.id}`}
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: catMap.get(t.categoryId)?.color ?? '#60a5fa' }}
                    />
                  ))}
                </div>

                {/* Overflow Popover (+N مورد دیگر) */}
                {overflowCount > 0 && (
                  <Popover>
                    <PopoverTrigger asChild>
                      <button
                        type="button"
                        onClick={(e) => e.stopPropagation()}
                        className="mt-auto text-[10px] font-semibold text-[var(--accent-primary-ink)] hover:underline text-start cursor-pointer truncate tabular-nums"
                      >
                        <span className="sm:hidden">+{toPersianDigits(overflowCount)}</span>
                        <span className="hidden sm:inline">+{toPersianDigits(overflowCount)} مورد دیگر</span>
                      </button>
                    </PopoverTrigger>
                    <PopoverContent className="w-72" align="start">
                      <div className="flex flex-col gap-2" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--border-hairline)]">
                          <span className="text-xs font-bold">{formatJalaliFull(cellISO)}</span>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-6 text-[11px]"
                            onClick={() => openNewTaskInspector({ dateISO: cellISO })}
                          >
                            <Plus className="w-3 h-3" />
                            جدید
                          </Button>
                        </div>
                        <div className="flex flex-col gap-1.5 max-h-56 overflow-y-auto">
                          {dayTasks.map((t) => {
                            const cat = catMap.get(t.categoryId);
                            return (
                              <button
                                key={`pop-${t.id}`}
                                type="button"
                                onClick={() => openEditTaskInspector(t.masterId)}
                                style={{
                                  backgroundColor: hexToRgba(cat?.color ?? '#60a5fa', 0.14),
                                  borderInlineStartWidth: '3px',
                                  borderInlineStartColor: cat?.color ?? '#60a5fa'
                                }}
                                className="rounded-lg p-2 text-start flex items-center justify-between gap-2 cursor-pointer"
                              >
                                <span className="text-xs font-medium truncate min-w-0">{t.title}</span>
                                {t.startTime && (
                                  <span className="text-[10px] text-[var(--text-muted)] tabular-nums shrink-0 flex items-center gap-0.5">
                                    <Clock className="w-2.5 h-2.5" />
                                    {toPersianDigits(t.startTime)}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                        <Button size="sm" variant="primary" onClick={() => openDayInTodayView(cellISO)}>
                          باز کردن نمای کامل این روز
                        </Button>
                      </div>
                    </PopoverContent>
                  </Popover>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
