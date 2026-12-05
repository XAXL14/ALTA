import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CheckCircle2, ChevronLeft, ChevronRight, Clock, Flame, History } from 'lucide-react';
import { JalaliDatePicker } from '@/components/common/JalaliDatePicker';
import { Button } from '@/components/ui/primitives';
import { noteRepo } from '@/db/repositories/noteRepo';
import { pomodoroRepo } from '@/db/repositories/pomodoroRepo';
import { buildHistoricalDaySnapshot } from '@/engines/intelligence/timeMachineEngine';
import { useTasksForRange } from '@/hooks/useScopedTasks';
import type { Habit } from '@/types/models';
import { addDaysISO, formatJalaliFull, getTodayISO } from '@/utils/jalaliDate';
import { formatMinutesPersian, toPersianDigits } from '@/utils/persianDigits';

export function TimeMachinePanel({ habits }: { habits: Habit[] }) {
  const todayISO = getTodayISO();
  const [targetISO, setTargetISO] = useState(() => addDaysISO(todayISO, -1));

  const dayTasks = useTasksForRange(targetISO, targetISO);
  const dayLogs = useLiveQuery(() => pomodoroRepo.listForRange(targetISO, targetISO), [targetISO], []);
  const dayNote = useLiveQuery(() => noteRepo.getByDate(targetISO), [targetISO], null);

  const snapshot = useMemo(
    () =>
      buildHistoricalDaySnapshot({
        dateISO: targetISO,
        tasks: dayTasks,
        habits,
        logs: dayLogs,
        note: dayNote ?? null
      }),
    [targetISO, dayTasks, habits, dayLogs, dayNote]
  );

  return (
    <section className="lg:col-span-6 rounded-2xl bento-card p-4 sm:p-5 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold flex items-center gap-1.5">
            <History className="w-4 h-4 text-[var(--accent-cyan)]" />
            <span>ماشین زمان (بازبینی تاریخی)</span>
          </h2>
          <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
            {formatJalaliFull(targetISO)}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            size="icon"
            variant="secondary"
            className="h-8 w-8"
            onClick={() => setTargetISO(addDaysISO(targetISO, -1))}
            aria-label="روز قبل ماشین زمان"
          >
            <ChevronRight className="w-4 h-4" />
          </Button>
          <div className="w-44">
            <JalaliDatePicker
              valueISO={targetISO}
              allowNull={false}
              onChange={(iso) => {
                if (iso) setTargetISO(iso);
              }}
            />
          </div>
          <Button
            size="icon"
            variant="secondary"
            className="h-8 w-8"
            onClick={() => setTargetISO(addDaysISO(targetISO, 1))}
            aria-label="روز بعد ماشین زمان"
          >
            <ChevronLeft className="w-4 h-4" />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 text-xs">
        <div className="rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] p-2.5">
          <div className="text-[10px] text-[var(--text-muted)] flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3 text-emerald-400" />
            کارهای روز
          </div>
          <div className="text-sm font-extrabold tabular-nums mt-0.5">
            {toPersianDigits(snapshot.completedCount)} / {toPersianDigits(snapshot.totalCount)}
          </div>
        </div>

        <div className="rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] p-2.5">
          <div className="text-[10px] text-[var(--text-muted)] flex items-center gap-1">
            <Clock className="w-3 h-3 text-sky-400" />
            تمرکز ثبت‌شده
          </div>
          <div className="text-sm font-extrabold tabular-nums mt-0.5">
            {formatMinutesPersian(snapshot.focusMinutes)}
          </div>
        </div>

        <div className="rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] p-2.5">
          <div className="text-[10px] text-[var(--text-muted)] flex items-center gap-1">
            <Flame className="w-3 h-3 text-amber-400" />
            عادت‌های موفق
          </div>
          <div className="text-sm font-extrabold tabular-nums mt-0.5">
            {toPersianDigits(snapshot.completedHabits.length)} عادت
          </div>
        </div>
      </div>

      <div className="rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] p-3 flex flex-col gap-2 max-h-44 overflow-y-auto">
        {snapshot.tasks.length === 0 && !snapshot.note ? (
          <p className="text-xs text-[var(--text-subtle)] text-center py-4">
            داده‌ای برای این تاریخ در آرشیو ثبت نشده است.
          </p>
        ) : (
          <>
            {snapshot.tasks.slice(0, 6).map((t) => (
              <div key={t.id} className="flex items-center justify-between gap-2 text-xs">
                <span className={t.completed ? 'line-through text-[var(--text-muted)] truncate' : 'text-[var(--text-primary)] truncate'}>
                  • {t.title}
                </span>
                <span className="text-[10px] text-[var(--text-subtle)] shrink-0">
                  {t.completed ? 'تکمیل‌شده' : 'باقی‌مانده'}
                </span>
              </div>
            ))}
            {snapshot.note?.content && (
              <div className="pt-2 border-t border-[var(--border-hairline)] text-[11px] text-[var(--text-muted)] line-clamp-2">
                یادداشت روز: {snapshot.note.content}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
