import { useState } from 'react';
import {
  CalendarDays,
  CalendarRange,
  Flame,
  Focus,
  HelpCircle,
  Menu,
  MoreHorizontal,
  Plus,
  Redo2,
  Search,
  Settings,
  Sun,
  Timer,
  Undo2,
  X
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { UndoToast } from '@/components/common/UndoToast';
import { QuickInboxBar } from '@/components/layout/QuickInboxBar';
import { Sidebar } from '@/components/layout/Sidebar';
import { NotificationCenter } from '@/components/os/NotificationCenter';
import { Button } from '@/components/ui/primitives';
import { getIranianCalendarDayInfo } from '@/data/iranianCalendar';
import { usePomodoroStore } from '@/store/usePomodoroStore';
import { useUiStore } from '@/store/useUiStore';
import { useUndoStore } from '@/store/useUndoStore';
import type { AppView } from '@/types/models';
import { cn } from '@/utils/cn';
import { formatJalaliShort, getTodayISO, getWeekdayFull } from '@/utils/jalaliDate';
import { formatClockTimer } from '@/utils/persianDigits';

const VIEW_LABELS: Record<AppView, string> = {
  today: 'نمای امروز',
  weekly: 'برنامه هفتگی',
  monthly: 'تقویم ماهانه',
  eisenhower: 'ماتریس آیزنهاور',
  zen: 'اتاق تمرکز ذن',
  habits: 'عادت‌ها',
  notes: 'یادداشت روزانه',
  analytics: 'آمار و بینش'
};

const MOBILE_PRIMARY_NAV: Array<{
  view: AppView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { view: 'today', label: 'امروز', icon: Sun },
  { view: 'weekly', label: 'هفتگی', icon: CalendarRange },
  { view: 'monthly', label: 'ماهانه', icon: CalendarDays },
  { view: 'habits', label: 'عادت‌ها', icon: Flame }
];

function ActivePomodoroPill({ onOpenZen }: { onOpenZen: () => void }) {
  const { pomoRemainingMs, pomoStatus } = usePomodoroStore(
    useShallow((s) => ({
      pomoRemainingMs: s.pomoRemainingMs,
      pomoStatus: s.pomoStatus
    }))
  );
  if (pomoStatus === 'idle') return null;

  return (
    <button
      type="button"
      onClick={onOpenZen}
      className={cn(
        'h-8 px-2.5 rounded-lg border text-xs font-bold tabular-nums shrink-0 inline-flex items-center gap-1.5 cursor-pointer transition-colors',
        pomoStatus === 'running'
          ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary-border)] text-[var(--accent-primary-ink)]'
          : 'bg-[var(--bg-elevated)] border-[var(--border-strong)] text-[var(--text-secondary)]'
      )}
      aria-label="حالت تمرکز فعال"
      title="ورود به اتاق تمرکز"
    >
      <Timer className="w-3.5 h-3.5" />
      <span>{formatClockTimer(pomoRemainingMs)}</span>
    </button>
  );
}

export function AppShell({
  children,
  onOpenShortcuts
}: {
  children: React.ReactNode;
  onOpenShortcuts?: () => void;
}) {
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const {
    activeView,
    setActiveView,
    openNewTaskInspector,
    setSettingsOpen,
    setCommandPaletteOpen,
    density
  } = useUiStore(
    useShallow((s) => ({
      activeView: s.activeView,
      setActiveView: s.setActiveView,
      openNewTaskInspector: s.openNewTaskInspector,
      setSettingsOpen: s.setSettingsOpen,
      setCommandPaletteOpen: s.setCommandPaletteOpen,
      density: s.density
    }))
  );

  const { undoStack, redoStack, undo, redo } = useUndoStore(
    useShallow((s) => ({
      undoStack: s.undoStack,
      redoStack: s.redoStack,
      undo: s.undo,
      redo: s.redo
    }))
  );

  const isZenMode = activeView === 'zen';
  const todayISO = getTodayISO();
  const calToday = getIranianCalendarDayInfo(todayISO);

  return (
    <div
      className={cn(
        'min-h-[100dvh] flex w-full bg-[var(--bg-canvas)] text-[var(--text-primary)]',
        density === 'compact' && 'text-[13px]'
      )}
    >
      {/* Desktop Navigation Rail */}
      {!isZenMode && (
        <div className="hidden md:block sticky top-0 h-[100dvh] shrink-0 z-20">
          <Sidebar />
        </div>
      )}

      {/* Mobile Navigation Drawer */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="fixed inset-0 bg-black/65" onClick={() => setMobileDrawerOpen(false)} />
          <div className="relative z-10 h-full">
            <Sidebar onNavigateMobile={() => setMobileDrawerOpen(false)} />
          </div>
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(false)}
            className="relative z-10 m-3 h-9 w-9 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[var(--text-primary)] flex items-center justify-center"
            aria-label="بستن منو"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Workspace Column */}
      <div className="flex-1 min-w-0 flex flex-col min-h-screen circadian-surface">
        {!isZenMode && (
          <header className="sticky top-0 z-10 glass-sticky safe-top">
            {/* Calm 52px Native Top Bar */}
            <div className="min-h-[52px] px-3 sm:px-6 flex items-center justify-between gap-2.5">
              {/* Start: Mobile Menu Trigger + View Title + Live Jalali Date */}
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(true)}
                  className="md:hidden h-9 w-9 rounded-lg bg-[var(--bg-card)] border border-[var(--border-hairline)] flex items-center justify-center shrink-0 cursor-pointer"
                  aria-label="باز کردن منو"
                >
                  <Menu className="w-4 h-4" />
                </button>
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-sm font-bold text-[var(--text-primary)] truncate">
                    {VIEW_LABELS[activeView]}
                  </span>
                  <span className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
                    <span>{getWeekdayFull(todayISO)}</span>
                    <span>·</span>
                    <span>{formatJalaliShort(todayISO)}</span>
                    {calToday.events[0] && (
                      <>
                        <span>·</span>
                        <span
                          className={cn(
                            'truncate max-w-[140px] font-medium',
                            calToday.isOfficialHoliday ? 'text-[var(--status-danger)]' : 'text-[var(--status-warning)]'
                          )}
                        >
                          {calToday.events[0].title}
                        </span>
                      </>
                    )}
                  </span>
                </div>
              </div>

              {/* Center Desktop: Quick Search / Command Trigger */}
              <button
                type="button"
                onClick={() => setCommandPaletteOpen(true)}
                className="hidden xl:inline-flex items-center justify-between gap-6 h-8 px-3 rounded-lg bg-[var(--bg-input)] border border-[var(--border-hairline)] text-xs text-[var(--text-subtle)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Search className="w-3.5 h-3.5" />
                  <span>جست‌وجو یا فرمان…</span>
                </span>
                <kbd dir="ltr" className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-card)] border border-[var(--border-hairline)] tabular-nums">
                  Ctrl+K
                </kbd>
              </button>

              {/* End: Compact Utility Cluster */}
              <div className="flex items-center gap-1.5 shrink-0">
                <ActivePomodoroPill onOpenZen={() => setActiveView('zen')} />

                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => openNewTaskInspector()}
                  className="hidden sm:inline-flex h-8 px-2.5 text-xs"
                  title="کار جدید (C)"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>جدید</span>
                </Button>

                <div className="hidden sm:flex items-center gap-1">
                  <NotificationCenter />
                  <Button
                    size="icon"
                    variant="secondary"
                    onClick={() => setActiveView('zen')}
                    title="اتاق تمرکز ذن (F)"
                    aria-label="اتاق تمرکز ذن"
                  >
                    <Focus className="w-4 h-4" />
                  </Button>
                  {onOpenShortcuts && (
                    <Button
                      size="icon"
                      variant="secondary"
                      onClick={onOpenShortcuts}
                      title="میان‌برهای صفحه‌کلید (؟)"
                      aria-label="راهنمای میان‌برهای صفحه‌کلید"
                    >
                      <HelpCircle className="w-4 h-4" />
                    </Button>
                  )}
                  <Button
                    size="icon"
                    variant="secondary"
                    disabled={undoStack.length === 0}
                    onClick={() => void undo()}
                    title="بازگردانی (Ctrl+Z)"
                    aria-label="بازگردانی"
                  >
                    <Undo2 className="w-4 h-4" />
                  </Button>
                  <Button
                    size="icon"
                    variant="secondary"
                    disabled={redoStack.length === 0}
                    onClick={() => void redo()}
                    title="اعمال دوباره (Ctrl+Shift+Z)"
                    aria-label="اعمال دوباره"
                  >
                    <Redo2 className="w-4 h-4" />
                  </Button>
                </div>

                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  className="md:hidden h-9 w-9 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-card)] flex items-center justify-center shrink-0 cursor-pointer"
                  aria-label="تنظیمات"
                >
                  <Settings className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Inline Smart Quick Capture Strip */}
            <div className="px-3 sm:px-6 pb-2.5 pt-0.5">
              <QuickInboxBar />
            </div>
          </header>
        )}

        <main
          className={cn(
            'flex-1 min-w-0 w-full max-w-[1440px] mx-auto',
            isZenMode ? 'safe-top p-4 sm:p-8' : 'px-3 sm:px-6 pt-4 safe-main-pb'
          )}
        >
          {children}
        </main>
      </div>

      {/* Mobile Floating Dock Navigation (< 768px) */}
      {!isZenMode && (
        <nav
          aria-label="ناوبری موبایل"
          className="md:hidden fixed bottom-2.5 inset-x-3 z-30 safe-bottom-nav rounded-2xl bento-elevated border border-[var(--border-strong)] px-1.5 py-1 grid grid-cols-6 items-center"
        >
          {MOBILE_PRIMARY_NAV.slice(0, 2).map((item) => {
            const Icon = item.icon;
            const active = activeView === item.view;
            return (
              <button
                key={item.view}
                type="button"
                onClick={() => setActiveView(item.view)}
                className={cn(
                  'min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium rounded-xl min-w-0 cursor-pointer',
                  active ? 'text-[var(--accent-primary-ink)] font-bold' : 'text-[var(--text-muted)]'
                )}
              >
                <Icon className="w-4 h-4" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}

          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => openNewTaskInspector()}
              aria-label="کار جدید"
              className="w-11 h-11 rounded-xl bg-[var(--accent-primary)] text-white border border-white/15 flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] cursor-pointer"
            >
              <Plus className="w-5 h-5" />
            </button>
          </div>

          {MOBILE_PRIMARY_NAV.slice(2).map((item) => {
            const Icon = item.icon;
            const active = activeView === item.view;
            return (
              <button
                key={item.view}
                type="button"
                onClick={() => setActiveView(item.view)}
                className={cn(
                  'min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium rounded-xl min-w-0 cursor-pointer',
                  active ? 'text-[var(--accent-primary-ink)] font-bold' : 'text-[var(--text-muted)]'
                )}
              >
                <Icon className="w-4 h-4" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium rounded-xl min-w-0 text-[var(--text-muted)] cursor-pointer"
            aria-label="بیشتر"
          >
            <MoreHorizontal className="w-4 h-4" />
            <span className="truncate">بیشتر</span>
          </button>
        </nav>
      )}

      <UndoToast />
    </div>
  );
}
