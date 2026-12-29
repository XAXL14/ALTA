import { Undo2, X, CheckCircle2, AlertTriangle, AlertOctagon, Info } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useUndoStore, type ToastItem } from '@/store/useUndoStore';
import { cn } from '@/utils/cn';

const VARIANT_META: Record<
  ToastItem['variant'],
  { border: string; icon: React.ComponentType<{ className?: string }>; iconCls: string }
> = {
  success: { border: 'border-s-[var(--status-success)]', icon: CheckCircle2, iconCls: 'text-emerald-400' },
  warning: { border: 'border-s-[var(--status-warning)]', icon: AlertTriangle, iconCls: 'text-amber-400' },
  danger: { border: 'border-s-[var(--status-danger)]', icon: AlertOctagon, iconCls: 'text-rose-400' },
  info: { border: 'border-s-[var(--accent-primary)]', icon: Info, iconCls: 'text-[var(--accent-primary-ink)]' }
};

export function UndoToast() {
  const { toasts, dismissToast, undo } = useUndoStore(
    useShallow((s) => ({
      toasts: s.toasts,
      dismissToast: s.dismissToast,
      undo: s.undo
    }))
  );

  if (toasts.length === 0) return null;

  return (
    <div
      dir="rtl"
      lang="fa"
      role="region"
      aria-label="اعلان‌های سیستم"
      className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-5 end-4 z-50 flex flex-col gap-2 max-w-[min(380px,calc(100vw-2rem))]"
    >
      {toasts.map((toast) => {
        const meta = VARIANT_META[toast.variant];
        const Icon = meta.icon;
        return (
          <div
            key={toast.id}
            role="status"
            className={cn(
              'rounded-xl bento-elevated px-3.5 py-2.5 text-xs font-medium flex items-center justify-between gap-3 border-s-4 animate-in',
              meta.border
            )}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Icon className={cn('w-4 h-4 shrink-0', meta.iconCls)} />
              <span className="text-[var(--text-primary)] truncate">{toast.message}</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {toast.undoEntryId && (
                <button
                  type="button"
                  onClick={() => {
                    void undo();
                    dismissToast(toast.id);
                  }}
                  className="px-2 py-1 rounded-lg bg-[var(--accent-primary-soft)] text-[var(--accent-primary-ink)] hover:brightness-110 border border-[var(--accent-primary-border)] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Undo2 className="w-3 h-3" />
                  <span>بازگردانی</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="text-[var(--text-subtle)] hover:text-[var(--text-primary)] cursor-pointer p-0.5 rounded"
                aria-label="بستن پیام"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
