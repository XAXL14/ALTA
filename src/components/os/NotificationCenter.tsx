import { Bell, Calendar, CheckCheck, CheckCircle2, Info, Trash2, AlertTriangle } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { Button, Popover, PopoverContent, PopoverTrigger } from '@/components/ui/primitives';
import { useNotificationStore, type NotificationItem } from '@/store/useNotificationStore';
import { cn } from '@/utils/cn';
import { toPersianDigits } from '@/utils/persianDigits';

function getIcon(kind: NotificationItem['kind']) {
  if (kind === 'warning') return <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />;
  if (kind === 'success') return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />;
  if (kind === 'holiday') return <Calendar className="w-3.5 h-3.5 text-rose-400 shrink-0" />;
  return <Info className="w-3.5 h-3.5 text-[var(--accent-primary-ink)] shrink-0" />;
}

export function NotificationCenter() {
  const { items, markAllRead, clearAll } = useNotificationStore(
    useShallow((s) => ({
      items: s.items,
      markAllRead: s.markAllRead,
      clearAll: s.clearAll
    }))
  );

  const unreadCount = items.filter((n) => !n.read).length;

  return (
    <Popover
      onOpenChange={(open) => {
        if (open && unreadCount > 0) markAllRead();
      }}
    >
      <PopoverTrigger asChild>
        <Button
          size="icon"
          variant="secondary"
          aria-label="مرکز اعلان‌ها"
          title="مرکز اعلان‌ها"
          className="relative"
        >
          <Bell className="w-4 h-4" />
          {unreadCount > 0 && (
            <span className="absolute -top-1 -end-1 min-w-[16px] h-4 px-1 rounded-full bg-[var(--accent-primary)] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
              {toPersianDigits(unreadCount)}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 sm:w-96 p-3" align="end">
        <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-[var(--border-hairline)]">
          <div className="flex items-center gap-1.5">
            <Bell className="w-4 h-4 text-[var(--accent-primary-ink)]" />
            <span className="text-xs font-bold">
              مرکز اعلان‌های <bdi dir="ltr">ALTA</bdi>
            </span>
          </div>
          {items.length > 0 && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={markAllRead}
                className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] inline-flex items-center gap-1 px-1.5 py-0.5 rounded cursor-pointer"
              >
                <CheckCheck className="w-3 h-3" />
                خوانده شد
              </button>
              <button
                type="button"
                onClick={clearAll}
                className="text-[11px] text-rose-400 hover:underline inline-flex items-center gap-1 px-1.5 py-0.5 rounded cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                پاکسازی
              </button>
            </div>
          )}
        </div>

        {items.length === 0 ? (
          <div className="py-8 text-center text-xs text-[var(--text-muted)]">
            همه‌چیز مرتب است؛ اعلان خوانده‌نشده‌ای وجود ندارد.
          </div>
        ) : (
          <div className="flex flex-col gap-1.5 max-h-72 overflow-y-auto pe-1">
            {items.map((item) => (
              <div
                key={item.id}
                className={cn(
                  'rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] p-2.5 flex items-start gap-2',
                  !item.read && 'border-[var(--accent-primary-border)] bg-[var(--accent-primary-soft)]'
                )}
              >
                <div className="mt-0.5">{getIcon(item.kind)}</div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-[var(--text-primary)]">{item.title}</div>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-relaxed">{item.body}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
