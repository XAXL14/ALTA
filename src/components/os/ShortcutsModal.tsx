import { Keyboard } from 'lucide-react';
import { AltaDrawer } from '@/components/common/AltaDrawer';

const SHORTCUTS: Array<{ keys: string; desc: string }> = [
  { keys: 'Ctrl / ⌘ + K', desc: 'باز کردن جست‌وجوی سراسری و پالت دستورها' },
  { keys: 'C', desc: 'ساخت کار جدید' },
  { keys: 'Alt + N', desc: 'پرش به نوار ثبت سریع (صندوق ورودی)' },
  { keys: 'F', desc: 'ورود و خروج به اتاق تمرکز ذن' },
  { keys: '۱ تا ۸', desc: 'جابه‌جایی مستقیم بین ۸ نمای اصلی ALTA' },
  { keys: 'Ctrl + Z', desc: 'بازگردانی آخرین تغییر' },
  { keys: 'Ctrl + Shift + Z', desc: 'اعمال دوبارهٔ تغییر' },
  { keys: 'Ctrl + Shift + D', desc: 'پنل عیب‌یابی عملکرد توسعه‌دهنده' },
  { keys: '?', desc: 'نمایش راهنمای میان‌برهای صفحه‌کلید' }
];

export function ShortcutsModal({
  open,
  onOpenChange
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <AltaDrawer
      open={open}
      onOpenChange={onOpenChange}
      side="center"
      maxWidthClass="max-w-lg"
      title="میان‌برهای صفحه‌کلید ALTA"
      description="ناوبری سریع و کنترل بدون موس در تمام بخش‌های برنامه"
    >
      <div className="flex flex-col gap-2">
        {SHORTCUTS.map((item) => (
          <div
            key={item.keys}
            className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] px-3 py-2"
          >
            <span className="text-xs text-[var(--text-secondary)] flex items-center gap-2">
              <Keyboard className="w-3.5 h-3.5 text-[var(--accent-primary-ink)] shrink-0" />
              {item.desc}
            </span>
            <kbd
              dir="ltr"
              className="px-2 py-0.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[11px] font-mono text-[var(--text-primary)] shrink-0"
            >
              {item.keys}
            </kbd>
          </div>
        ))}
      </div>
    </AltaDrawer>
  );
}
