import { CheckCircle2, Download, FileText } from 'lucide-react';
import { Button } from '@/components/ui/primitives';
import type { WeeklyIntelligenceReport } from '@/engines/intelligence/weeklyReportEngine';
import { useUndoStore } from '@/store/useUndoStore';
import { formatJalaliMonthDay } from '@/utils/jalaliDate';
import { formatMinutesPersian, toPersianDigits } from '@/utils/persianDigits';

export function WeeklyReportCard({ report }: { report: WeeklyIntelligenceReport }) {
  const pushToast = useUndoStore((s) => s.pushToast);

  const handleDownloadMarkdown = () => {
    const blob = new Blob([report.markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `alta-weekly-report-${report.endISO}.md`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('گزارش هفتگی با قالب Markdown دریافت شد.', 'success');
  };

  return (
    <section className="lg:col-span-12 rounded-2xl bento-card p-4 sm:p-5 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold flex items-center gap-1.5">
            <FileText className="w-4 h-4 text-[var(--accent-primary-ink)]" />
            <span>
              گزارش هفتگی <bdi dir="ltr">ALTA</bdi>
            </span>
          </h2>
          <p className="text-[11px] text-[var(--text-muted)] mt-0.5 tabular-nums">
            خلاصهٔ تحلیلی از {formatJalaliMonthDay(report.startISO)} تا {formatJalaliMonthDay(report.endISO)}
          </p>
        </div>

        <Button size="sm" variant="primary" onClick={handleDownloadMarkdown}>
          <Download className="w-3.5 h-3.5" />
          <span>
            دریافت گزارش <bdi dir="ltr">Markdown (.md)</bdi>
          </span>
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
        <div className="rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] p-3">
          <div className="text-[10px] text-[var(--text-muted)]">تکمیل کارها</div>
          <div className="text-base font-extrabold tabular-nums text-emerald-400 mt-0.5">
            {toPersianDigits(report.completionRatePct)}٪
          </div>
        </div>
        <div className="rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] p-3">
          <div className="text-[10px] text-[var(--text-muted)]">تمرکز هفتگی</div>
          <div className="text-base font-extrabold tabular-nums text-sky-400 mt-0.5">
            {formatMinutesPersian(report.focusMinutes)}
          </div>
        </div>
        <div className="rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] p-3">
          <div className="text-[10px] text-[var(--text-muted)]">پربازده‌ترین روز</div>
          <div className="text-xs font-bold text-[var(--text-primary)] mt-1 truncate">
            {report.bestDayLabel ?? 'نامشخص'}
          </div>
        </div>
        <div className="rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] p-3">
          <div className="text-[10px] text-[var(--text-muted)]">انتقال کارهای معوقه</div>
          <div className="text-base font-extrabold tabular-nums text-amber-400 mt-0.5">
            {toPersianDigits(report.rolloverTotal)} بار
          </div>
        </div>
      </div>

      <ul className="rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] p-3 flex flex-col gap-1.5 text-xs text-[var(--text-secondary)]">
        {report.highlights.map((line, i) => (
          <li key={i} className="flex items-start gap-2">
            <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent-primary-ink)] mt-0.5 shrink-0" />
            <span>{line}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
