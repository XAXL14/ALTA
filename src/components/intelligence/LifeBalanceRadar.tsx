import { Compass, TrendingUp } from 'lucide-react';
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip
} from 'recharts';
import type { LifeBalanceReport } from '@/engines/intelligence/lifeBalanceEngine';
import { toPersianDigits } from '@/utils/persianDigits';

function RadarTooltip({
  active,
  payload
}: {
  active?: boolean;
  payload?: Array<{ payload?: { subject: string; score: number; completedTasks: number; focusMinutes: number } }>;
}) {
  const item = payload?.[0]?.payload;
  if (!active || !item) return null;
  return (
    <div dir="rtl" className="rounded-xl bento-elevated px-3 py-2 text-xs border border-[var(--border-strong)] shadow-xl">
      <div className="font-bold text-[var(--text-primary)] mb-1">{item.subject}</div>
      <div className="text-[var(--text-secondary)] tabular-nums">امتیاز تعادل: {toPersianDigits(item.score)}٪</div>
      <div className="text-[var(--text-muted)] tabular-nums">کار تکمیل‌شده: {toPersianDigits(item.completedTasks)}</div>
      <div className="text-[var(--text-muted)] tabular-nums">تمرکز: {toPersianDigits(item.focusMinutes)} دقیقه</div>
    </div>
  );
}

export function LifeBalanceRadar({ report }: { report: LifeBalanceReport }) {
  return (
    <section className="lg:col-span-6 rounded-2xl bento-card p-4 sm:p-5 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h2 className="text-sm font-bold flex items-center gap-1.5">
            <Compass className="w-4 h-4 text-[var(--accent-primary-ink)]" />
            <span>رادار توازن زندگی (۱۴ روز اخیر)</span>
          </h2>
          <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
            تحلیل توازن بین دسته‌های کاری، دانشگاهی، سلامت، مالی و تفریح
          </p>
        </div>
        <span className="px-2.5 py-1 rounded-lg bg-[var(--accent-primary-soft)] border border-[var(--accent-primary-border)] text-xs font-bold text-[var(--accent-primary-ink)] tabular-nums">
          شاخص تعادل: {toPersianDigits(report.balanceIndex)}٪
        </span>
      </div>

      {report.pillars.length < 3 ? (
        <div className="h-[240px] flex items-center justify-center text-xs text-[var(--text-muted)]">
          حداقل ۳ دسته برای ترسیم نمودار رادار مورد نیاز است.
        </div>
      ) : (
        <div dir="ltr" className="w-full h-[270px]">
          <ResponsiveContainer width="100%" height="100%">
            <RadarChart data={report.pillars} outerRadius="68%">
              <PolarGrid stroke="var(--border-strong)" />
              <PolarAngleAxis
                dataKey="subject"
                tick={{ fill: 'var(--text-secondary)', fontSize: 11 }}
              />
              <PolarRadiusAxis
                angle={30}
                domain={[0, 100]}
                tick={false}
                axisLine={false}
              />
              <Tooltip content={<RadarTooltip />} />
              <Radar
                name="توازن"
                dataKey="score"
                stroke="#3B82F6"
                fill="#3B82F6"
                fillOpacity={0.28}
                strokeWidth={2}
              />
            </RadarChart>
          </ResponsiveContainer>
        </div>
      )}

      {report.weakestPillar && (
        <div className="rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] px-3 py-2 text-xs flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-[var(--status-warning)] shrink-0" />
          <span className="text-[var(--text-secondary)]">
            ضعیف‌ترین ستون فعلی: <strong className="text-[var(--text-primary)]">{report.weakestPillar.subject}</strong>{' '}
            ({toPersianDigits(report.weakestPillar.score)}٪) — اختصاص یک کار کوچک در این بخش تعادل هفته را بهبود می‌دهد.
          </span>
        </div>
      )}
    </section>
  );
}
