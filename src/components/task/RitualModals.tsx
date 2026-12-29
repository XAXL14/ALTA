import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CheckCircle2, Moon, Star, Sunrise } from 'lucide-react';
import { Button, Dialog, DialogContent, Textarea } from '@/components/ui/primitives';
import { noteRepo } from '@/db/repositories/noteRepo';
import { pomodoroRepo } from '@/db/repositories/pomodoroRepo';
import { taskRepo } from '@/db/repositories/taskRepo';
import { getProjectedTasksForDate } from '@/engines/recurrenceEngine';
import { useUiStore } from '@/store/useUiStore';
import { useUndoStore } from '@/store/useUndoStore';
import { cn } from '@/utils/cn';
import { addDaysISO, formatJalaliFull, getTodayISO } from '@/utils/jalaliDate';
import { formatMinutesPersian, toPersianDigits } from '@/utils/persianDigits';

export function MorningPlanModal() {
  const open = useUiStore((s) => s.morningPlanOpen);
  const setOpen = useUiStore((s) => s.setMorningPlanOpen);
  const pushToast = useUndoStore((s) => s.pushToast);

  const todayISO = getTodayISO();
  const [step, setStep] = useState<1 | 2 | 3>(1);

  const scopedTasks = useLiveQuery(
    () => (open ? taskRepo.listForDateAndInbox(todayISO) : Promise.resolve([])),
    [open, todayISO],
    []
  );
  const inboxTasks = scopedTasks.filter((t) => !t.rrule && !t.dateISO && !t.completed);
  const todayTasks = getProjectedTasksForDate(scopedTasks, todayISO);
  const top3Count = todayTasks.filter((t) => t.isTop3).length;
  const totalEstimatedMins = todayTasks
    .filter((t) => !t.completed)
    .reduce((sum, t) => sum + t.estimatedMinutes, 0);

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (v) setStep(1);
        setOpen(v);
      }}
    >
      <DialogContent
        title="آیین برنامه‌ریزی صبحگاهی"
        description={`${formatJalaliFull(todayISO)} — گام ${toPersianDigits(step)} از ۳`}
      >
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-3 gap-2">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className={cn(
                  'h-1.5 rounded-full transition-colors',
                  step >= n ? 'bg-[var(--accent-primary)]' : 'bg-[var(--bg-input)]'
                )}
              />
            ))}
          </div>

          {step === 1 && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-amber-300">
                <Sunrise className="w-4 h-4" />
                <span>گام ۱: انتقال کارهای منتظر از صندوق ورودی</span>
              </div>
              {inboxTasks.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] py-4 text-center rounded-xl border border-dashed border-[var(--border-hairline)]">
                  صندوق ورودی خالی است و همه کارهای مهم زمان‌بندی شده‌اند.
                </p>
              ) : (
                <div className="flex flex-col gap-2 max-h-56 overflow-y-auto">
                  {inboxTasks.map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] p-2.5"
                    >
                      <span className="text-xs font-medium truncate min-w-0">{t.title}</span>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void taskRepo.update(t.id, { dateISO: todayISO })}
                      >
                        افزودن به امروز
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {step === 2 && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-amber-300 flex items-center gap-2">
                  <Star className="w-4 h-4" />
                  گام ۲: انتخاب ۳ کار حیاتی امروز
                </span>
                <span className="text-xs text-[var(--text-muted)] tabular-nums">
                  {toPersianDigits(top3Count)} از ۳
                </span>
              </div>
              <div className="flex flex-col gap-2 max-h-60 overflow-y-auto">
                {todayTasks.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] p-2.5"
                  >
                    <span className="text-xs font-medium truncate min-w-0">{t.title}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        size="sm"
                        variant={t.timeOfDay === 'evening' ? 'primary' : 'ghost'}
                        onClick={() =>
                          void taskRepo.update(t.masterId, {
                            timeOfDay: t.timeOfDay === 'day' ? 'evening' : 'day'
                          })
                        }
                      >
                        {t.timeOfDay === 'evening' ? 'امشب' : 'روز'}
                      </Button>
                      <Button
                        size="sm"
                        variant={t.isTop3 ? 'primary' : 'secondary'}
                        onClick={async () => {
                          const res = await taskRepo.toggleTop3(t.masterId, todayISO);
                          if (!res.ok && res.reason === 'limit_reached') {
                            pushToast('حداکثر ۳ کار حیاتی مجاز است.', 'warning');
                          }
                        }}
                      >
                        {t.isTop3 ? 'حیاتی ★' : 'انتخاب'}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-input)] p-4 flex flex-col gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-emerald-400">
                <CheckCircle2 className="w-4 h-4" />
                <span>آماده شروع یک روز متمرکز!</span>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                مجموع زمان کارهای امروز: <strong className="tabular-nums">{formatMinutesPersian(totalEstimatedMins)}</strong> ({toPersianDigits(todayTasks.length)} کار، {toPersianDigits(top3Count)} اولویت حیاتی).
              </p>
            </div>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-[var(--border-hairline)]">
            <Button variant="ghost" disabled={step === 1} onClick={() => setStep((s) => (s === 3 ? 2 : 1))}>
              مرحله قبل
            </Button>
            {step < 3 ? (
              <Button variant="primary" onClick={() => setStep((s) => (s === 1 ? 2 : 3))}>
                مرحله بعد
              </Button>
            ) : (
              <Button
                variant="primary"
                onClick={() => {
                  setOpen(false);
                  pushToast('برنامه صبحگاهی با موفقیت ثبت شد.', 'success');
                }}
              >
                شروع روز
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function ShutdownRitualModal() {
  const open = useUiStore((s) => s.shutdownOpen);
  const setOpen = useUiStore((s) => s.setShutdownOpen);
  const pushToast = useUndoStore((s) => s.pushToast);

  const todayISO = getTodayISO();
  const tomorrowISO = addDaysISO(todayISO, 1);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [mood, setMood] = useState<1 | 2 | 3 | 4 | 5>(4);
  const [reflection, setReflection] = useState('');

  const scopedTasks = useLiveQuery(
    () => (open ? taskRepo.listForDateRange(todayISO, todayISO) : Promise.resolve([])),
    [open, todayISO],
    []
  );
  const logs = useLiveQuery(
    () => (open ? pomodoroRepo.listForRange(todayISO, todayISO) : Promise.resolve([])),
    [open, todayISO],
    []
  );

  const todayTasks = getProjectedTasksForDate(scopedTasks, todayISO);
  const completedCount = todayTasks.filter((t) => t.completed).length;
  const unfinishedNonRecurring = todayTasks.filter((t) => !t.completed && !t.isRecurring);
  const focusMinutesToday = logs.reduce((sum, l) => sum + l.minutes, 0);

  const handleMoveAllTomorrow = async () => {
    for (const t of unfinishedNonRecurring) {
      await taskRepo.update(t.masterId, { dateISO: tomorrowISO });
    }
    pushToast('کارهای باقی‌مانده به فردا منتقل شدند.', 'success');
  };

  const handleFinishShutdown = async () => {
    if (reflection.trim()) {
      const existing = await noteRepo.getByDate(todayISO);
      const combined = existing?.content
        ? `${existing.content}\n\n### جمع‌بندی شبانه\n${reflection.trim()}`
        : `### جمع‌بندی شبانه\n${reflection.trim()}`;
      await noteRepo.upsert(todayISO, { content: combined, mood });
    } else {
      await noteRepo.upsert(todayISO, { mood });
    }
    setOpen(false);
    pushToast('روز با آرامش بسته شد. شب خوش!', 'success');
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (v) {
          setStep(1);
          setReflection('');
        }
        setOpen(v);
      }}
    >
      <DialogContent
        title="آیین بستن روز (Shutdown Ritual)"
        description={`${formatJalaliFull(todayISO)} — گام ${toPersianDigits(step)} از ۳`}
      >
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-3 gap-2">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className={cn(
                  'h-1.5 rounded-full transition-colors',
                  step >= n ? 'bg-sky-500' : 'bg-[var(--bg-input)]'
                )}
              />
            ))}
          </div>

          {step === 1 && (
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-input)] p-4 flex flex-col gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-emerald-400">
                <CheckCircle2 className="w-4 h-4" />
                <span>دستاوردهای امروز شما</span>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                امروز <strong className="tabular-nums">{toPersianDigits(completedCount)}</strong> کار را تکمیل کردید و{' '}
                <strong className="tabular-nums">{formatMinutesPersian(focusMinutesToday)}</strong> تمرکز عمیق داشتید.
              </p>
            </div>
          )}

          {step === 2 && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-sky-300 flex items-center gap-2">
                  <Moon className="w-4 h-4" />
                  گام ۲: تعیین تکلیف کارهای باقی‌مانده ({toPersianDigits(unfinishedNonRecurring.length)})
                </span>
                {unfinishedNonRecurring.length > 0 && (
                  <Button size="sm" variant="secondary" onClick={handleMoveAllTomorrow}>
                    انتقال همه به فردا
                  </Button>
                )}
              </div>
              {unfinishedNonRecurring.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] text-center py-4 rounded-xl border border-dashed border-[var(--border-hairline)]">
                  تمام کارهای امروز به پایان رسیده‌اند!
                </p>
              ) : (
                <div className="flex flex-col gap-2 max-h-56 overflow-y-auto">
                  {unfinishedNonRecurring.map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] p-2.5"
                    >
                      <span className="text-xs truncate min-w-0">{t.title}</span>
                      <div className="flex gap-1.5 shrink-0">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => void taskRepo.update(t.masterId, { dateISO: tomorrowISO })}
                        >
                          فردا
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void taskRepo.update(t.masterId, { dateISO: null })}
                        >
                          صندوق
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--text-muted)]">رضایت شما از عملکرد امروز:</span>
                <div className="flex gap-1.5">
                  {([1, 2, 3, 4, 5] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMood(m)}
                      className={cn(
                        'w-8 h-8 rounded-lg border text-xs font-bold tabular-nums cursor-pointer',
                        mood === m
                          ? 'bg-[var(--accent-primary)] border-[var(--accent-primary-border)] text-white'
                          : 'bg-[var(--bg-input)] border-[var(--border-hairline)] text-[var(--text-muted)]'
                      )}
                    >
                      {toPersianDigits(m)}
                    </button>
                  ))}
                </div>
              </div>
              <Textarea
                rows={3}
                value={reflection}
                onChange={(e) => setReflection(e.target.value)}
                placeholder="یک جمله درباره بهترین دستاورد یا درس امروز بنویسید..."
              />
            </div>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-[var(--border-hairline)]">
            <Button variant="ghost" disabled={step === 1} onClick={() => setStep((s) => (s === 3 ? 2 : 1))}>
              مرحله قبل
            </Button>
            {step < 3 ? (
              <Button variant="primary" onClick={() => setStep((s) => (s === 1 ? 2 : 3))}>
                مرحله بعد
              </Button>
            ) : (
              <Button variant="primary" onClick={handleFinishShutdown}>
                بستن روز
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
