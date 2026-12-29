import { ArrowLeft, CalendarClock, CheckCircle2, Sunrise } from 'lucide-react';
import { AltaDrawer } from '@/components/common/AltaDrawer';
import { Button } from '@/components/ui/primitives';
import { db } from '@/db/database';
import { withTaskDerivedFields } from '@/db/normalizeTask';
import type { AdaptivePlanProposal } from '@/engines/intelligence/adaptivePlanner';
import { taskRepo } from '@/db/repositories/taskRepo';
import { useUndoStore } from '@/store/useUndoStore';
import { cn } from '@/utils/cn';
import { formatJalaliShort } from '@/utils/jalaliDate';
import { formatMinutesPersian, toPersianDigits } from '@/utils/persianDigits';

export function AdaptivePlannerModal({
  open,
  onOpenChange,
  proposal
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  proposal: AdaptivePlanProposal;
}) {
  const pushToast = useUndoStore((s) => s.pushToast);

  const handleApply = async () => {
    if (proposal.changes.length === 0) {
      onOpenChange(false);
      return;
    }

    const ids = proposal.changes.map((c) => c.taskId);
    const existing = await db.tasks.bulkGet(ids);
    const map = new Map(existing.filter((t): t is NonNullable<typeof t> => Boolean(t)).map((t) => [t.id, t]));
    const now = new Date().toISOString();
    const updatedBatch = [];

    for (const ch of proposal.changes) {
      const task = map.get(ch.taskId);
      if (!task || task.deletedAt) continue;

      if (ch.kind === 'defer_tomorrow' && ch.afterDateISO && !task.rrule) {
        updatedBatch.push(
          withTaskDerivedFields({
            ...task,
            dateISO: ch.afterDateISO,
            startTime: null,
            endTime: null,
            updatedAt: now
          })
        );
      } else if (ch.kind === 'schedule_slot') {
        if (task.rrule && ch.afterDateISO) {
          updatedBatch.push(
            withTaskDerivedFields({
              ...task,
              overrides: {
                ...task.overrides,
                [ch.afterDateISO]: {
                  ...(task.overrides[ch.afterDateISO] ?? {}),
                  startTime: ch.afterStartTime,
                  endTime: ch.afterEndTime,
                  isAllDay: false
                }
              },
              updatedAt: now
            })
          );
        } else {
          updatedBatch.push(
            withTaskDerivedFields({
              ...task,
              dateISO: ch.afterDateISO,
              startTime: ch.afterStartTime,
              endTime: ch.afterEndTime,
              isAllDay: false,
              updatedAt: now
            })
          );
        }
      }
    }

    if (updatedBatch.length > 0) {
      await taskRepo.queueBatchPut(updatedBatch);
      await taskRepo.flushBatch();
      pushToast(
        `${toPersianDigits(updatedBatch.length)} پیشنهاد برنامه تطبیقی با موفقیت اعمال شد.`,
        'success'
      );
    }
    onOpenChange(false);
  };

  return (
    <AltaDrawer
      open={open}
      onOpenChange={onOpenChange}
      side="center"
      maxWidthClass="max-w-2xl"
      title="برنامه‌ریز تطبیقی هوشمند (پیش‌نمایش قبل از تایید)"
      description={`مقایسه وضعیت فعلی و پیشنهادی برای ${formatJalaliShort(proposal.dateISO)}`}
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] p-3">
            <div className="text-[11px] text-[var(--text-muted)]">بار کاری فعلی (Before)</div>
            <div
              className={cn(
                'text-lg font-extrabold tabular-nums mt-0.5',
                proposal.beforeMinutes > proposal.capacityMinutes ? 'text-rose-400' : 'text-[var(--text-primary)]'
              )}
            >
              {formatMinutesPersian(proposal.beforeMinutes)}
            </div>
            <div className="text-[10px] text-[var(--text-subtle)] tabular-nums">
              ظرفیت استاندارد: {formatMinutesPersian(proposal.capacityMinutes)}
            </div>
          </div>

          <div className="rounded-xl bg-[var(--accent-primary-soft)] border border-[var(--accent-primary-border)] p-3">
            <div className="text-[11px] text-[var(--accent-primary-ink)]">بار کاری پیشنهادی (After)</div>
            <div className="text-lg font-extrabold tabular-nums text-emerald-400 mt-0.5">
              {formatMinutesPersian(proposal.afterMinutes)}
            </div>
            <div className="text-[10px] text-[var(--text-muted)] tabular-nums">
              تعداد اصلاحات پیشنهادی: {toPersianDigits(proposal.changes.length)}
            </div>
          </div>
        </div>

        {proposal.changes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border-hairline)] p-6 text-center flex flex-col items-center gap-2">
            <CheckCircle2 className="w-6 h-6 text-emerald-400" />
            <div className="text-xs font-bold">برنامه امروز شما کاملاً متعادل و زمان‌بندی‌شده است.</div>
            <p className="text-[11px] text-[var(--text-muted)]">
              نیازی به جابجایی یا زمان‌بندی مجدد تشخیص داده نشد.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2 max-h-72 overflow-y-auto pe-1">
            {proposal.changes.map((ch) => (
              <div
                key={`${ch.taskId}-${ch.kind}`}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] p-3 flex flex-col gap-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[var(--text-primary)] truncate">{ch.title}</span>
                  <span
                    className={cn(
                      'px-2 py-0.5 rounded-md text-[10px] font-semibold shrink-0 inline-flex items-center gap-1',
                      ch.kind === 'defer_tomorrow'
                        ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                        : 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary-ink)] border border-[var(--accent-primary-border)]'
                    )}
                  >
                    {ch.kind === 'defer_tomorrow' ? (
                      <>
                        <Sunrise className="w-3 h-3" />
                        انتقال به فردا
                      </>
                    ) : (
                      <>
                        <CalendarClock className="w-3 h-3" />
                        زمان‌بندی {toPersianDigits(ch.afterStartTime ?? 'روز')}
                      </>
                    )}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                  <span>{ch.beforeStartTime ? `ساعت ${toPersianDigits(ch.beforeStartTime)}` : ch.beforeDateISO ? 'امروز (بدون ساعت)' : 'صندوق ورودی'}</span>
                  <ArrowLeft className="w-3 h-3 shrink-0" />
                  <span className="text-[var(--text-primary)] font-medium">
                    {ch.afterStartTime
                      ? `${toPersianDigits(ch.afterStartTime)} تا ${toPersianDigits(ch.afterEndTime ?? '')}`
                      : formatJalaliShort(ch.afterDateISO)}
                  </span>
                  <span className="ms-auto text-[10px] text-[var(--text-subtle)]">{ch.reason}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-hairline)]">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            انصراف (بدون تغییر)
          </Button>
          <Button variant="primary" onClick={() => void handleApply()} disabled={proposal.changes.length === 0}>
            <CheckCircle2 className="w-4 h-4" />
            تایید و اعمال برنامه جدید
          </Button>
        </div>
      </div>
    </AltaDrawer>
  );
}
