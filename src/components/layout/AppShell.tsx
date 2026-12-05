import { useState } from 'react';
import {
  BarChart3,
  CalendarDays,
  CalendarRange,
  Flame,
  Menu,
  Plus,
  Redo2,
  Settings,
  Sun,
  Undo2,
  X
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { QuickInboxBar } from '@/components/layout/QuickInboxBar';
import { Sidebar } from '@/components/layout/Sidebar';
import { Button } from '@/components/ui/primitives';
import { usePomodoroStore } from '@/store/usePomodoroStore';
import { useUiStore } from '@/store/useUiStore';
import { useUndoStore } from '@/store/useUndoStore';
import type { AppView } from '@/types/models';
import { cn } from '@/utils/cn';
import { formatClockTimer } from '@/utils/persianDigits';

const MOBILE_NAV: Array<{
  view: AppView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { view: 'today', label: 'امروز', icon: Sun },
  { view: 'weekly', label: 'هفتگی', icon: CalendarRange },
  { view: 'monthly', label: 'ماهانه', icon: CalendarDays },
  { view: 'habits', label: 'عادت‌ها', icon: Flame },
  { view: 'analytics', label: 'آمار', icon: BarChart3 }
];

function MobilePomodoroChip({ onOpenZen }: { onOpenZen: () => void }) {
  const { pomoRemainingMs, pomoStatus } = usePomodoroStore(
    useShallow((s) => ({
      pomoRemainingMs: s.pomoRemainingMs,
      pomoStatus: s.pomoStatus
    }))
  );
  return (
    <button
      type="button"
      onClick={onOpenZen}
      className={cn(
        'md:hidden h-10 px-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-card)] text-xs font-bold tabular-nums shrink-0 flex items-center gap-1 cursor-pointer',
        pomoStatus === 'running' && 'border-indigo-400/50 text-indigo-300'
      )}
      aria-label="حالت تمرکز"
    >
      {formatClockTimer(pomoRemainingMs)}
    </button>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const { activeView, setActiveView, openNewTaskInspector, setSettingsOpen, density } = useUiStore(
    useShallow((s) => ({
      activeView: s.activeView,
      setActiveView: s.setActiveView,
      openNewTaskInspector: s.openNewTaskInspector,
      setSettingsOpen: s.setSettingsOpen,
      density: s.density
    }))
  );

  const { undoStack, redoStack, undo, redo, toasts, dismissToast } = useUndoStore(
    useShallow((s) => ({
      undoStack: s.undoStack,
      redoStack: s.redoStack,
      undo: s.undo,
      redo: s.redo,
      toasts: s.toasts,
      dismissToast: s.dismissToast
    }))
  );

  const isZenMode = activeView === 'zen';

  return (
    <div
      className={cn(
        'min-h-screen flex w-full bg-[var(--bg-canvas)] text-[var(--text-primary)]',
        density === 'compact' && 'text-[13px]'
      )}
    >
      {/* Desktop Sidebar */}
      {!isZenMode && (
        <div className="hidden md:block sticky top-0 h-screen shrink-0 z-20">
          <Sidebar />
        </div>
      )}

      {/* Mobile Slide-Over Sidebar */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setMobileDrawerOpen(false)} />
          <div className="relative z-10 h-full">
            <Sidebar onNavigateMobile={() => setMobileDrawerOpen(false)} />
          </div>
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(false)}
            className="relative z-10 m-3 h-9 w-9 rounded-full bg-[var(--bg-elevated)] text-white flex items-center justify-center"
            aria-label="بستن منو"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Content Workspace */}
      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        {!isZenMode && (
          <header className="sticky top-0 z-10 glass-sticky safe-top px-3 sm:px-6 pb-3 flex items-start sm:items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className="md:hidden h-10 w-10 rounded-xl bg-[var(--bg-card)] border border-[var(--border-hairline)] flex items-center justify-center shrink-0 cursor-pointer"
              aria-label="باز کردن منو"
            >
              <Menu className="w-4 h-4" />
            </button>

            <QuickInboxBar />

            <div className="hidden sm:flex items-center gap-1.5 shrink-0">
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
                title="اعمال مجدد (Ctrl+Shift+Z)"
                aria-label="اعمال مجدد"
              >
                <Redo2 className="w-4 h-4" />
              </Button>
            </div>

            <MobilePomodoroChip onOpenZen={() => setActiveView('zen')} />

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="md:hidden h-10 w-10 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-card)] flex items-center justify-center shrink-0 cursor-pointer"
              aria-label="تنظیمات"
            >
              <Settings className="w-4 h-4" />
            </button>
          </header>
        )}

        <main
          className={cn(
            'flex-1 min-w-0 w-full max-w-[1460px] mx-auto',
            isZenMode ? 'safe-top p-4 sm:p-8' : 'px-3 sm:px-6 pt-4 safe-main-pb'
          )}
        >
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      {!isZenMode && (
        <nav
          aria-label="ناوبری موبایل"
          className="md:hidden fixed bottom-0 inset-x-0 z-30 safe-bottom-nav glass-sticky border-t border-[var(--border-hairline)] border-b-0 grid grid-cols-6 items-center px-1"
        >
          {MOBILE_NAV.slice(0, 2).map((item) => {
            const Icon = item.icon;
            const active = activeView === item.view;
            return (
              <button
                key={item.view}
                type="button"
                onClick={() => setActiveView(item.view)}
                className={cn(
                  'flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium py-1.5 rounded-lg min-w-0',
                  active ? 'text-indigo-400 font-bold' : 'text-[var(--text-muted)]'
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
              className="w-11 h-11 rounded-full bg-gradient-to-br from-indigo-500 to-sky-400 text-white flex items-center justify-center shadow-lg shadow-indigo-500/35"
            >
              <Plus className="w-5 h-5" />
            </button>
          </div>

          {MOBILE_NAV.slice(2).map((item) => {
            const Icon = item.icon;
            const active = activeView === item.view;
            return (
              <button
                key={item.view}
                type="button"
                onClick={() => setActiveView(item.view)}
                className={cn(
                  'flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium py-1.5 rounded-lg min-w-0',
                  active ? 'text-indigo-400 font-bold' : 'text-[var(--text-muted)]'
                )}
              >
                <Icon className="w-4 h-4" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Toast Stack with Undo Trigger */}
      <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-5 end-4 z-50 flex flex-col gap-2 max-w-[min(360px,calc(100vw-2rem))]">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={cn(
              'rounded-xl bento-elevated px-3.5 py-2.5 text-xs font-medium flex items-center justify-between gap-3 border-s-4',
              toast.variant === 'success' && 'border-s-emerald-400',
              toast.variant === 'warning' && 'border-s-amber-400',
              toast.variant === 'danger' && 'border-s-rose-400',
              toast.variant === 'info' && 'border-s-indigo-400'
            )}
          >
            <span className="text-[var(--text-primary)]">{toast.message}</span>
            <div className="flex items-center gap-1.5 shrink-0">
              {toast.undoEntryId && (
                <button
                  type="button"
                  onClick={() => {
                    void undo();
                    dismissToast(toast.id);
                  }}
                  className="px-2 py-1 rounded-lg bg-indigo-500/20 text-indigo-300 hover:bg-indigo-500/30 font-semibold cursor-pointer"
                >
                  بازگردانی
                </button>
              )}
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="text-[var(--text-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
                aria-label="بستن پیام"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
