import { useEffect, useMemo, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { db } from '@/db/database';
import { habitRepo } from '@/db/repositories/habitRepo';
import { pomodoroRepo } from '@/db/repositories/pomodoroRepo';
import { taskRepo } from '@/db/repositories/taskRepo';
import { useUiStore } from '@/store/useUiStore';
import { cn } from '@/utils/cn';
import {
  formatJalaliShort,
  getJalaliMonthDaysCount,
  getJalaliParts,
  getTodayISO,
  jalaliPartsToISO
} from '@/utils/jalaliDate';
import { toPersianDigits } from '@/utils/persianDigits';

function pixelColorClass(score: number, isToday: boolean): string {
  const ring = isToday ? 'ring-1 ring-[var(--accent-cyan)]' : '';
  if (score <= 0) return `bg-[var(--bg-input)] border border-[var(--border-hairline)] ${ring}`;
  if (score === 1) return `bg-violet-900/65 ${ring}`;
  if (score === 2) return `bg-violet-700/80 ${ring}`;
  if (score <= 4) return `bg-violet-500 ${ring}`;
  return `bg-emerald-400 ${ring}`;
}

export function PixelYearMap() {
  const { setSelectedDateISO, setActiveView } = useUiStore(
    useShallow((s) => ({
      setSelectedDateISO: s.setSelectedDateISO,
      setActiveView: s.setActiveView
    }))
  );

  const todayISO = getTodayISO();
  const { jy } = getJalaliParts(todayISO);

  const esfandDays = getJalaliMonthDaysCount(jy, 12);
  const yearStartISO = useMemo(() => jalaliPartsToISO(jy, 1, 1), [jy]);
  const yearEndISO = useMemo(() => jalaliPartsToISO(jy, 12, esfandDays), [jy, esfandDays]);

  const [scoreByISO, setScoreByISO] = useState<Record<string, number>>({});

  // Defer year summary calculation past initial paint and avoid blocking checkbox toggles
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      void Promise.all([
        taskRepo.getYearCompletionCounts(yearStartISO, yearEndISO),
        pomodoroRepo.listForRange(yearStartISO, yearEndISO),
        habitRepo.listActive(),
        db.dailyNotes
          .where('dateISO')
          .between(yearStartISO, yearEndISO, true, true)
          .filter((n) => !n.deletedAt && n.content.trim().length > 0)
          .toArray()
      ]).then(([taskCounts, logs, habits, notes]) => {
        if (cancelled) return;
        const combined: Record<string, number> = { ...taskCounts };
        const bump = (iso: string) => {
          if (iso >= yearStartISO && iso <= yearEndISO) {
            combined[iso] = (combined[iso] ?? 0) + 1;
          }
        };
        for (const l of logs) bump(l.dateISO);
        for (const h of habits) {
          for (const d of h.completedDates) bump(d);
        }
        for (const n of notes) bump(n.dateISO);
        setScoreByISO(combined);
      });
    }, 120);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [yearStartISO, yearEndISO]);

  const { allDays, activeDaysCount } = useMemo(() => {
    const days: Array<{ iso: string; score: number }> = [];
    let activeCount = 0;

    for (let jm = 1; jm <= 12; jm += 1) {
      const dim = getJalaliMonthDaysCount(jy, jm);
      for (let jd = 1; jd <= dim; jd += 1) {
        const iso = jalaliPartsToISO(jy, jm, jd);
        const score = scoreByISO[iso] ?? 0;
        if (score > 0) activeCount += 1;
        days.push({ iso, score });
      }
    }

    return { allDays: days, activeDaysCount: activeCount };
  }, [scoreByISO, jy]);

  return (
    <div className="flex flex-col gap-2.5 h-full justify-between" data-testid="pixel-year-map">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <CalendarDays className="w-4 h-4 text-[var(--accent-primary-ink)] shrink-0" />
          <span className="text-xs font-bold truncate">
            نقشه پیکسلی سال {toPersianDigits(jy)} ({toPersianDigits(allDays.length)} روز)
          </span>
        </div>
        <span className="text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
          {toPersianDigits(activeDaysCount)} روز فعال
        </span>
      </div>

      <div className="flex flex-wrap gap-[3px] leading-none" aria-label="پیکسل‌های روزهای سال">
        {allDays.map((day) => (
          <button
            key={day.iso}
            type="button"
            data-pixel-date={day.iso}
            onClick={() => {
              setSelectedDateISO(day.iso);
              setActiveView('notes');
            }}
            title={`${formatJalaliShort(day.iso)} — فعالیت: ${toPersianDigits(day.score)} (کلیک برای یادداشت روزانه)`}
            aria-label={`یادداشت روز ${formatJalaliShort(day.iso)}`}
            className={cn(
              'w-[7px] h-[7px] rounded-[2px] cursor-pointer hover:scale-125 transition-transform focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white',
              pixelColorClass(day.score, day.iso === todayISO)
            )}
          />
        ))}
      </div>

      <div className="flex items-center justify-between text-[10px] text-[var(--text-subtle)]">
        <span>کلیک روی هر پیکسل ← یادداشت همان روز</span>
        <div className="flex items-center gap-1">
          <span>کم</span>
          <span className="w-2 h-2 rounded-[2px] bg-[var(--bg-input)] border border-[var(--border-hairline)]" />
          <span className="w-2 h-2 rounded-[2px] bg-violet-900/65" />
          <span className="w-2 h-2 rounded-[2px] bg-violet-500" />
          <span className="w-2 h-2 rounded-[2px] bg-emerald-400" />
          <span>زیاد</span>
        </div>
      </div>
    </div>
  );
}
