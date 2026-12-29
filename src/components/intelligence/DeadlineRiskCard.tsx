import { AlertTriangle, ShieldCheck } from 'lucide-react';
import type { DeadlineRiskItem } from '@/engines/intelligence/deadlineEngine';
import { cn } from '@/utils/cn';
import { formatJalaliShort } from '@/utils/jalaliDate';
import { formatMinutesPersian, toPersianDigits } from '@/utils/persianDigits';

export function DeadlineRiskCard({
  risks,
  onOpenTask
}: {
  risks: DeadlineRiskItem[];
  onOpenTask: (taskId: string) => void;
}) {
  if (risks.length === 0) return null;

  return (
    <section
      aria-label="هوشمندی سررسیدها"
      className="py-3 border-b border-[var(--border-hairline)] flex flex-col gap-2"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-secondary)]">
          <AlertTriangle className="w-3.5 h-3.5 text-[var(--status-warning)]" />
          <span>هوشمندی سررسیدها (۷ روز آینده)</span>
        </div>
        <span className="text-[11px] text-[var(--text-subtle)] tabular-nums">
          {toPersianDigits(risks.length)} مورد نیازمند رصد
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2">
        {risks.slice(0, 4).map((item) => (
          <button
            key={item.taskId}
            type="button"
            onClick={() => onOpenTask(item.taskId)}
            className={cn(
              'rounded-xl border px-3 py-2 text-start flex items-start justify-between gap-2 transition-colors cursor-pointer min-w-0',
              item.risk === 'critical'
                ? 'border-rose-500/30 bg-rose-500/8 hover:bg-rose-500/12'
                : item.risk === 'watch'
                  ? 'border-amber-500/25 bg-amber-500/6 hover:bg-amber-500/10'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-card)] atelier-hover-row'
            )}
          >
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[var(--text-primary)] truncate">{item.title}</div>
              <div className="text-[10px] text-[var(--text-muted)] mt-0.5 truncate">{item.reason}</div>
            </div>
            <div className="flex flex-col items-end gap-0.5 shrink-0 text-[10px] tabular-nums">
              <span
                className={cn(
                  'inline-flex items-center gap-1 font-bold',
                  item.risk === 'critical'
                    ? 'text-[var(--status-danger)]'
                    : item.risk === 'watch'
                      ? 'text-[var(--status-warning)]'
                      : 'text-[var(--status-success)]'
                )}
              >
                {item.risk === 'healthy' ? <ShieldCheck className="w-3 h-3" /> : <AlertTriangle className="w-3 h-3" />}
                {item.daysLeft === 0 ? 'امروز' : `${toPersianDigits(item.daysLeft)} روز`}
              </span>
              <span className="text-[var(--text-subtle)]">
                {formatJalaliShort(item.dateISO)} · {formatMinutesPersian(item.remainingMinutes)}
              </span>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}
