import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Layers, ShieldCheck, Upload } from 'lucide-react';
import { AltaDrawer } from '@/components/common/AltaDrawer';
import { Button } from '@/components/ui/primitives';
import { applySanitizedImport, type ImportSanitizationResult } from '@/db/importSanitizer';
import { settingsRepo } from '@/db/repositories/exportImportRepo';
import { useUiStore } from '@/store/useUiStore';
import { useUndoStore } from '@/store/useUndoStore';
import { getTodayISO } from '@/utils/jalaliDate';
import { toPersianDigits } from '@/utils/persianDigits';

interface ImportPreviewDialogProps {
  open: boolean;
  sanitized: ImportSanitizationResult | null;
  onClose: () => void;
  onImported: () => void;
}

export function ImportPreviewDialog({
  open,
  sanitized,
  onClose,
  onImported
}: ImportPreviewDialogProps) {
  const [applying, setApplying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const applySettingsToUi = useUiStore((s) => s.applySettingsAppearance);
  const pushToast = useUndoStore((s) => s.pushToast);

  if (!sanitized) return null;
  const { summary, warnings } = sanitized;

  const autoFixedTotal =
    summary.fixedDatesCount +
    summary.fixedArraysCount +
    summary.invalidRRuleFixedCount +
    summary.remappedCategoriesCount +
    summary.generatedIdsCount;

  const handleApply = async (mode: 'merge' | 'replace') => {
    setApplying(true);
    setErrorMsg(null);
    try {
      const { safetyBackupJSON } = await applySanitizedImport(sanitized, mode, {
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
          ? 'داده‌های پشتیبان با داده‌های فعلی ادغام شدند.'
          : 'جایگزینی کامل با دانلود بکاپ احتیاطی انجام شد.',
        'success'
      );
      onImported();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تراکنش واردسازی با خطا متوقف شد و داده‌ها دست‌نخورده ماندند.');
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
      maxWidthClass="max-w-lg"
      title="پیش‌نمایش و پاکسازی ایمن JSON"
      description="تمامی رکوردها پیش از ورود بررسی و اصلاح شدند؛ هیچ تغییری بدون تایید شما اعمال نمی‌شود."
    >
      <div className="flex flex-col gap-4">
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

        {/* Auto-Sanitization Banner */}
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] p-3 flex items-start gap-2.5">
          {autoFixedTotal > 0 || warnings.length > 0 ? (
            <ShieldCheck className="w-4 h-4 text-[var(--status-warning)] shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-[var(--status-success)] shrink-0 mt-0.5" />
          )}
          <div className="text-xs text-[var(--text-secondary)] leading-relaxed flex-1 min-w-0">
            <div className="font-semibold text-[var(--text-primary)]">
              {toPersianDigits(summary.tasksCount)} کار، {toPersianDigits(summary.categoriesCount)} دسته‌بندی،{' '}
              {toPersianDigits(summary.habitsCount)} عادت و {toPersianDigits(summary.notesCount)} یادداشت آماده واردسازی
            </div>
            {autoFixedTotal > 0 ? (
              <div className="text-[11px] text-[var(--status-warning)] mt-1">
                {toPersianDigits(autoFixedTotal)} مورد به‌صورت خودکار اصلاح و ایمن‌سازی شد
                {summary.fixedDatesCount > 0 ? ` (${toPersianDigits(summary.fixedDatesCount)} اصلاح تاریخ` : ''}
                {summary.fixedDatesCount > 0 && summary.fixedArraysCount > 0 ? '، ' : ''}
                {summary.fixedArraysCount > 0 ? `${toPersianDigits(summary.fixedArraysCount)} آرایه/نقشه` : ''}
                {summary.invalidRRuleFixedCount > 0 ? `، ${toPersianDigits(summary.invalidRRuleFixedCount)} قانون تکرار` : ''}
                {summary.remappedCategoriesCount > 0 ? `، ${toPersianDigits(summary.remappedCategoriesCount)} دسته‌بندی نامعتبر` : ''}
                {summary.fixedDatesCount > 0 ? ')' : ''}
              </div>
            ) : (
              <div className="text-[11px] text-[var(--status-success)] mt-0.5">
                تمامی ساختارها، آرایه‌ها و تاریخ‌های ایزو سالم هستند.
              </div>
            )}
          </div>
        </div>

        {warnings.length > 0 && (
          <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 flex flex-col gap-1.5 max-h-36 overflow-y-auto">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-300">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>جزئیات اصلاحات خودکار ({toPersianDigits(warnings.length)})</span>
            </div>
            <ul className="flex flex-col gap-1 text-[11px] text-[var(--text-secondary)] list-disc ps-4">
              {warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
            {errorMsg}
          </div>
        )}

        {/* Mode Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-hairline)]">
          <Button size="sm" variant="ghost" disabled={applying} onClick={onClose}>
            انصراف
          </Button>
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
        </div>
      </div>
    </AltaDrawer>
  );
}
