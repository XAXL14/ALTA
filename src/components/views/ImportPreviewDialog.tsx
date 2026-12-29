import { useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Layers,
  ShieldAlert,
  ShieldCheck,
  Upload
} from 'lucide-react';
import { AltaDrawer } from '@/components/common/AltaDrawer';
import { Button } from '@/components/ui/primitives';
import { applyVerifiedImport, type ImportValidationResult } from '@/db/importGatekeeper';
import { settingsRepo } from '@/db/repositories/exportImportRepo';
import { useUiStore } from '@/store/useUiStore';
import { useUndoStore } from '@/store/useUndoStore';
import { getTodayISO } from '@/utils/jalaliDate';
import { toPersianDigits } from '@/utils/persianDigits';

interface ImportPreviewDialogProps {
  open: boolean;
  validation: ImportValidationResult | null;
  onClose: () => void;
  onImported: () => void;
}

export function ImportPreviewDialog({
  open,
  validation,
  onClose,
  onImported
}: ImportPreviewDialogProps) {
  const [applying, setApplying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const applySettingsToUi = useUiStore((s) => s.applySettingsAppearance);
  const pushToast = useUndoStore((s) => s.pushToast);

  if (!validation) return null;

  const { ok, integrityStatus, engine, durationMs, summary, issues } = validation;
  const securityIssues = issues.filter((i) => i.severity === 'security');
  const technicalIssues = issues.filter((i) => i.severity === 'technical');

  const handleApply = async (mode: 'merge' | 'replace') => {
    if (!ok || !validation.payload) return;
    setApplying(true);
    setErrorMsg(null);
    try {
      const { safetyBackupJSON } = await applyVerifiedImport(validation, mode, {
        createSafetyBackup: mode === 'replace'
      });

      if (safetyBackupJSON) {
        const blob = new Blob([safetyBackupJSON], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `alta-pre-import-backup-${getTodayISO()}.json`;
        a.click();
        URL.revokeObjectURL(url);
      }

      const nextSettings = await settingsRepo.get();
      applySettingsToUi(nextSettings);
      pushToast(
        mode === 'merge'
          ? 'داده‌های تأییدشده با پایگاه‌دادهٔ فعلی ادغام شدند.'
          : 'جایگزینی کامل پس از دریافت پشتیبان احتیاطی انجام شد.',
        'success'
      );
      onImported();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'تراکنش واردسازی با خطا متوقف شد و داده‌ها دست‌نخورده ماندند.'
      );
    } finally {
      setApplying(false);
    }
  };

  return (
    <AltaDrawer
      open={open}
      onOpenChange={(next) => {
        if (!next && !applying) onClose();
      }}
      side="center"
      maxWidthClass="max-w-xl"
      title={ok ? 'تأیید ایمنی و پیش‌نمایش پشتیبان ALTA' : 'ورود فایل مسدود شد'}
      description={
        ok
          ? 'همهٔ بررسی‌های امنیتی، نوع داده‌ها، پیوندها و تاریخ‌های میلادی با موفقیت تأیید شد.'
          : 'به دلیل نقض قوانین امنیتی یا ساختار فنی، این فایل رد شد و تغییری در پایگاه‌داده ثبت نشد.'
      }
    >
      <div className="flex flex-col gap-4">
        {/* Engine + Status Banner */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-secondary)]">
            <Cpu className="w-3.5 h-3.5 text-[var(--accent-primary-ink)]" />
            <span>
              {engine === 'rust-native' ? (
                <>
                  موتور بومی <bdi dir="ltr">Rust</bdi> فعال
                </>
              ) : (
                'دروازه‌بان سخت‌گیرانهٔ مرورگر'
              )}
            </span>
          </span>
          <span className="text-[var(--text-subtle)] tabular-nums">
            زمان بررسی: {toPersianDigits(durationMs)} میلی‌ثانیه
          </span>
        </div>

        {/* Counts Summary */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {[
            { label: 'کارها', count: summary.tasksCount },
            { label: 'دسته‌بندی‌ها', count: summary.categoriesCount },
            { label: 'عادت‌ها', count: summary.habitsCount },
            { label: 'یادداشت‌ها', count: summary.notesCount }
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] px-3 py-2.5 text-center"
            >
              <div className="text-base font-bold text-[var(--text-primary)] tabular-nums">
                {toPersianDigits(item.count)}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">{item.label}</div>
            </div>
          ))}
        </div>

        {/* Result Status Card */}
        {ok ? (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 flex items-start gap-2.5">
            {integrityStatus === 'verified' ? (
              <ShieldCheck className="w-4 h-4 text-[var(--status-success)] shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-[var(--accent-primary-ink)] shrink-0 mt-0.5" />
            )}
            <div className="text-xs leading-relaxed flex-1 min-w-0">
              <div className="font-bold text-[var(--text-primary)]">
                {integrityStatus === 'verified' ? (
                  <>
                    امضای دیجیتال <bdi dir="ltr">SHA-256</bdi> معتبر و یکپارچگی فایل تأیید شد
                  </>
                ) : (
                  'فایل بدون امضای نسخهٔ ۳ از نظر فنی و امنیتی تأیید شد'
                )}
              </div>
              {summary.computedSha256 && (
                <div className="text-[10px] text-[var(--text-muted)] font-mono truncate mt-1" dir="ltr">
                  SHA-256: {summary.computedSha256}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 text-[var(--status-danger)] shrink-0 mt-0.5" />
              <div className="text-xs text-[var(--text-secondary)]">
                <div className="font-bold text-rose-700 dark:text-rose-300">
                  در مجموع {toPersianDigits(issues.length)} خطای مسدودکننده یافت شد
                  ({toPersianDigits(securityIssues.length)} امنیتی · {toPersianDigits(technicalIssues.length)} فنی)
                </div>
                <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  طبق سیاست ایمنی، فایل‌های آسیب‌دیده یا دست‌کاری‌شده به‌صورت خودکار اصلاح و وارد نمی‌شوند.
                </p>
              </div>
            </div>

            {/* Detailed Security & Technical Issues List */}
            <div className="max-h-60 overflow-y-auto flex flex-col gap-2 pe-1">
              {securityIssues.length > 0 && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/8 p-3 flex flex-col gap-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-rose-700 dark:text-rose-300">
                    <AlertOctagon className="w-3.5 h-3.5 shrink-0" />
                    <span>تخلفات امنیتی ({toPersianDigits(securityIssues.length)})</span>
                  </div>
                  <ul className="flex flex-col gap-1.5 text-[11px]">
                    {securityIssues.slice(0, 25).map((issue, idx) => (
                      <li key={`sec-${idx}`} className="flex flex-col gap-0.5 border-b border-rose-500/15 pb-1 last:border-0 last:pb-0">
                        <span className="text-[var(--text-primary)] font-medium">{issue.messageFa}</span>
                        <span className="text-[10px] text-[var(--text-subtle)] font-mono truncate" dir="ltr">
                          [{issue.code}] {issue.path}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {technicalIssues.length > 0 && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/8 p-3 flex flex-col gap-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>خطاهای فنی و اسکیما ({toPersianDigits(technicalIssues.length)})</span>
                  </div>
                  <ul className="flex flex-col gap-1.5 text-[11px]">
                    {technicalIssues.slice(0, 25).map((issue, idx) => (
                      <li key={`tech-${idx}`} className="flex flex-col gap-0.5 border-b border-amber-500/15 pb-1 last:border-0 last:pb-0">
                        <span className="text-[var(--text-primary)] font-medium">{issue.messageFa}</span>
                        <span className="text-[10px] text-[var(--text-subtle)] font-mono truncate" dir="ltr">
                          [{issue.code}] {issue.path}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        )}

        {/* Mode Actions (Blocked when !ok) */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-hairline)]">
          <Button size="sm" variant="ghost" disabled={applying} onClick={onClose}>
            بستن
          </Button>
          {ok && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={applying}
                onClick={() => void handleApply('merge')}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>ادغام با داده‌های فعلی</span>
              </Button>
              <Button
                size="sm"
                variant="primary"
                disabled={applying}
                onClick={() => void handleApply('replace')}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>جایگزینی کامل (با بکاپ قبلی)</span>
              </Button>
            </div>
          )}
        </div>
      </div>
    </AltaDrawer>
  );
}
