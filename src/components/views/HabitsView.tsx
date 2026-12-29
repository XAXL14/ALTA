import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Flame, Pencil, Plus, Trash2, Trophy } from 'lucide-react';
import { Button, Input } from '@/components/ui/primitives';
import { categoryRepo } from '@/db/repositories/categoryRepo';
import { habitRepo } from '@/db/repositories/habitRepo';
import { pomodoroRepo } from '@/db/repositories/pomodoroRepo';
import { getHabitStats, type HeatmapDayCell } from '@/engines/habitEngine';
import { useTasksForRange } from '@/hooks/useScopedTasks';
import { cn } from '@/utils/cn';
import {
  addDaysISO,
  formatJalaliMonthDay,
  getLastNDaysISO,
  getTodayISO,
  getWeekdayShort
} from '@/utils/jalaliDate';
import { toPersianDigits } from '@/utils/persianDigits';
import { runWorkerAnalytics } from '@/workers/workerClient';

export function HabitsView() {
  const todayISO = getTodayISO();
  const yearStartISO = useMemo(() => addDaysISO(todayISO, -380), [todayISO]);
  const last7Days = useMemo(() => getLastNDaysISO(7, todayISO), [todayISO]);

  const categories = useLiveQuery(() => categoryRepo.list(), [], []);
  const habits = useLiveQuery(() => habitRepo.listActive(), [], []);
  const tasks = useTasksForRange(yearStartISO, todayISO);
  const logs = useLiveQuery(() => pomodoroRepo.listForRange(yearStartISO, todayISO), [yearStartISO, todayISO], []);

  const [newTitle, setNewTitle] = useState('');
  const [newColor, setNewColor] = useState('#34d399');
  const [newTarget, setNewTarget] = useState(7);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editColor, setEditColor] = useState('#34d399');
  const [yearlyGrid, setYearlyGrid] = useState<HeatmapDayCell[][]>([]);

  useEffect(() => {
    let cancelled = false;
    void runWorkerAnalytics({
      tasks,
      categories,
      habits,
      logs,
      todayISO
    }).then((bundle) => {
      if (!cancelled) setYearlyGrid(bundle.yearlyGrid);
    });
    return () => {
      cancelled = true;
    };
  }, [habits, tasks, logs, categories, todayISO]);

  const handleCreateHabit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    await habitRepo.create({
      title: newTitle.trim(),
      categoryId: categories[0]?.id ?? '',
      color: newColor,
      targetDaysPerWeek: newTarget
    });
    setNewTitle('');
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold">عادت‌ها و نقشهٔ فعالیت ۱۲ ماهه</h1>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            محاسبهٔ پویا و لحظه‌ای زنجیرهٔ پیوستگی از روی تاریخ‌های میلادی ثبت‌شده
          </p>
        </div>
        <span className="px-3 py-1 rounded-xl bento-card text-xs font-semibold tabular-nums">
          {toPersianDigits(habits.length)} عادت فعال
        </span>
      </div>

      {/* Add Habit Card */}
      <section className="rounded-2xl bento-card p-4">
        <form onSubmit={handleCreateHabit} className="flex flex-wrap items-center gap-2.5">
          <input
            type="color"
            value={newColor}
            onChange={(e) => setNewColor(e.target.value)}
            aria-label="رنگ عادت"
            className="w-9 h-9 rounded-lg border border-[var(--border-hairline)] bg-transparent cursor-pointer shrink-0"
          />
          <Input
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="نام عادت جدید (مثلاً: ۳۰ دقیقه مطالعهٔ عمیق)…"
            className="flex-1 min-w-[200px]"
            required
          />
          <select
            aria-label="هدف هفتگی"
            value={newTarget}
            onChange={(e) => setNewTarget(Number(e.target.value))}
            className="h-9 rounded-lg bg-[var(--bg-input)] border border-[var(--border-hairline)] px-3 text-xs text-[var(--text-primary)]"
          >
            {[7, 6, 5, 4, 3].map((d) => (
              <option key={d} value={d}>
                هدف: {toPersianDigits(d)} روز در هفته
              </option>
            ))}
          </select>
          <Button type="submit" variant="primary">
            <Plus className="w-4 h-4" />
            افزودن عادت
          </Button>
        </form>
      </section>

      {/* Habit List */}
      <div className="flex flex-col gap-3">
        {habits.length === 0 ? (
          <div className="rounded-2xl bento-card p-8 text-center text-xs text-[var(--text-muted)]">
            هنوز عادتی ثبت نشده است.
          </div>
        ) : (
          habits.map((habit) => {
            const stats = getHabitStats(habit, todayISO);
            const completedSet = new Set(habit.completedDates);
            const isEditing = editingId === habit.id;

            return (
              <section key={habit.id} className="rounded-2xl bento-card p-4 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {isEditing ? (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        await habitRepo.update(habit.id, { title: editTitle, color: editColor });
                        setEditingId(null);
                      }}
                      className="flex flex-wrap items-center gap-2 flex-1"
                    >
                      <input
                        type="color"
                        value={editColor}
                        onChange={(e) => setEditColor(e.target.value)}
                        className="w-8 h-8 rounded border border-[var(--border-hairline)] bg-transparent"
                      />
                      <Input
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="flex-1 min-w-[160px]"
                      />
                      <Button type="submit" size="sm" variant="primary">
                        ذخیره
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>
                        انصراف
                      </Button>
                    </form>
                  ) : (
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: habit.color }}
                      />
                      <h2 className="text-sm font-bold truncate">{habit.title}</h2>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/25 text-xs font-bold tabular-nums">
                      <Flame className="w-3.5 h-3.5" />
                      {toPersianDigits(stats.currentStreak)} روز پیاپی
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 text-xs font-bold tabular-nums">
                      <Trophy className="w-3.5 h-3.5" />
                      بهترین رکورد: {toPersianDigits(stats.longestStreak)} روز
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(habit.id);
                        setEditTitle(habit.title);
                        setEditColor(habit.color);
                      }}
                      className="h-7 w-7 rounded-lg inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
                      aria-label="ویرایش عادت"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void habitRepo.softDelete(habit.id)}
                      className="h-7 w-7 rounded-lg inline-flex items-center justify-center text-[var(--text-muted)] hover:text-rose-400 hover:bg-[var(--bg-hover)] cursor-pointer"
                      aria-label="حذف عادت"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* 7-Day Jalali Matrix */}
                <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
                  {last7Days.map((dayISO) => {
                    const checked = completedSet.has(dayISO);
                    const isToday = dayISO === todayISO;
                    return (
                      <button
                        key={dayISO}
                        type="button"
                        data-habit-day={dayISO}
                        onClick={() => void habitRepo.toggleDate(habit.id, dayISO)}
                        style={
                          checked
                            ? { backgroundColor: habit.color, borderColor: habit.color }
                            : undefined
                        }
                        className={cn(
                          'rounded-xl border py-2 px-1 flex flex-col items-center gap-1 transition-[background-color,border-color,color] cursor-pointer min-w-0',
                          checked
                            ? 'text-zinc-950 font-bold shadow-sm'
                            : isToday
                              ? 'border-[var(--accent-primary-ink)]/70 bg-[var(--bg-input)] text-[var(--text-primary)]'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-muted)] hover:border-[var(--border-strong)]'
                        )}
                      >
                        <span className="text-[11px] font-bold">{getWeekdayShort(dayISO)}</span>
                        <span className="text-[10px] opacity-85 truncate max-w-full tabular-nums hidden sm:inline">
                          {formatJalaliMonthDay(dayISO)}
                        </span>
                        <span
                          className={cn(
                            'w-5 h-5 rounded-full border flex items-center justify-center mt-0.5',
                            checked ? 'border-zinc-950/30 bg-white/30' : 'border-current/40'
                          )}
                        >
                          {checked && <Check className="w-3 h-3" strokeWidth={3} />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })
        )}
      </div>

      {/* 12-Month Contribution Heatmap */}
      <section className="rounded-2xl bento-card p-4 sm:p-5 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h2 className="text-sm font-bold">نقشه حرارتی فعالیت ۱۲ ماه گذشته</h2>
            <p className="text-[11px] text-[var(--text-muted)]">
              ترکیب تکمیل عادت‌ها، کارهای انجام‌شده و جلسات پومودورو در ۵۲ هفته اخیر
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
            <span>کمتر</span>
            {[0, 1, 2, 3, 4].map((lvl) => (
              <span
                key={lvl}
                className={cn(
                  'w-3 h-3 rounded-[3px]',
                  lvl === 0 && 'bg-[var(--bg-input)] border border-[var(--border-hairline)]',
                  lvl === 1 && 'bg-emerald-900/70',
                  lvl === 2 && 'bg-emerald-700/80',
                  lvl === 3 && 'bg-emerald-500',
                  lvl === 4 && 'bg-emerald-300'
                )}
              />
            ))}
            <span>بیشتر</span>
          </div>
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="inline-flex gap-1" dir="ltr">
            {yearlyGrid.map((weekCol, wIdx) => (
              <div key={`w-${wIdx}`} className="flex flex-col gap-1">
                {weekCol.map((cell) => (
                  <div
                    key={cell.dateISO}
                    title={`${formatJalaliMonthDay(cell.dateISO)}: ${toPersianDigits(cell.count)} فعالیت`}
                    className={cn(
                      'w-3 h-3 rounded-[3px] transition-colors',
                      cell.level === 0 && 'bg-[var(--bg-input)] border border-[var(--border-hairline)]',
                      cell.level === 1 && 'bg-emerald-900/70',
                      cell.level === 2 && 'bg-emerald-700/85',
                      cell.level === 3 && 'bg-emerald-500',
                      cell.level === 4 && 'bg-emerald-300'
                    )}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
