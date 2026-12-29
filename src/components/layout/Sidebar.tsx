import { useLiveQuery } from 'dexie-react-hooks';
import {
  BarChart3,
  CalendarDays,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Command,
  Filter,
  Flame,
  Focus,
  Grid2x2,
  Moon,
  NotebookPen,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Settings,
  Sun
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { CategoryIcon } from '@/components/common/CategoryBadge';
import { Button } from '@/components/ui/primitives';
import { db } from '@/db/database';
import { categoryRepo } from '@/db/repositories/categoryRepo';
import { settingsRepo } from '@/db/repositories/exportImportRepo';
import { projectRepo } from '@/db/repositories/projectRepo';
import { taskRepo } from '@/db/repositories/taskRepo';
import { useFilterStore } from '@/store/useFilterStore';
import { usePomodoroStore } from '@/store/usePomodoroStore';
import { useUiStore } from '@/store/useUiStore';
import type { AppView } from '@/types/models';
import { cn } from '@/utils/cn';
import { formatJalaliShort, getTodayISO } from '@/utils/jalaliDate';
import { formatClockTimer, toPersianDigits } from '@/utils/persianDigits';

const NAV_GROUPS: Array<{
  title: string;
  items: Array<{
    view: AppView;
    label: string;
    shortcut: string;
    icon: React.ComponentType<{ className?: string }>;
  }>;
}> = [
  {
    title: 'برنامه‌ریزی',
    items: [
      { view: 'today', label: 'امروز', shortcut: '۱', icon: Sun },
      { view: 'weekly', label: 'هفتگی', shortcut: '۲', icon: CalendarRange },
      { view: 'monthly', label: 'ماهانه', shortcut: '۳', icon: CalendarDays },
      { view: 'eisenhower', label: 'ماتریس آیزنهاور', shortcut: '۴', icon: Grid2x2 }
    ]
  },
  {
    title: 'تمرکز و بینش',
    items: [
      { view: 'zen', label: 'تمرکز ذن', shortcut: '۵', icon: Focus },
      { view: 'habits', label: 'عادت‌ها', shortcut: '۶', icon: Flame },
      { view: 'notes', label: 'یادداشت روزانه', shortcut: '۷', icon: NotebookPen },
      { view: 'analytics', label: 'آمار و تحلیل', shortcut: '۸', icon: BarChart3 }
    ]
  }
];

function SidebarPomodoroMini({ onOpenZen }: { onOpenZen: () => void }) {
  const { pomoStatus, pomoRemainingMs, pomoDurationMinutes, startPomodoro, pausePomodoro, resetPomodoro } =
    usePomodoroStore(
      useShallow((s) => ({
        pomoStatus: s.pomoStatus,
        pomoRemainingMs: s.pomoRemainingMs,
        pomoDurationMinutes: s.pomoDurationMinutes,
        startPomodoro: s.startPomodoro,
        pausePomodoro: s.pausePomodoro,
        resetPomodoro: s.resetPomodoro
      }))
    );

  const progressPct = Math.min(
    100,
    Math.max(
      0,
      ((pomoDurationMinutes * 60000 - pomoRemainingMs) / Math.max(1, pomoDurationMinutes * 60000)) * 100
    )
  );

  return (
    <div className="rounded-xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-2.5 flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onOpenZen}
          className="text-[11px] font-semibold text-[var(--accent-primary-ink)] hover:underline cursor-pointer"
        >
          اتاق تمرکز ↗
        </button>
        <span className="text-sm font-extrabold tabular-nums text-[var(--text-primary)]">
          {formatClockTimer(pomoRemainingMs)}
        </span>
      </div>
      <div className="h-1 rounded-full bg-[var(--bg-input)] overflow-hidden">
        <div
          className="h-full bg-[var(--accent-primary-ink)] transition-[width] duration-200"
          style={{ width: `${progressPct}%` }}
        />
      </div>
      <div className="flex items-center gap-1.5">
        {pomoStatus === 'running' ? (
          <Button size="sm" variant="secondary" className="flex-1 h-7 text-xs" onClick={pausePomodoro}>
            <Pause className="w-3 h-3" />
            توقف
          </Button>
        ) : (
          <Button size="sm" variant="primary" className="flex-1 h-7 text-xs" onClick={startPomodoro}>
            <Play className="w-3 h-3" />
            شروع
          </Button>
        )}
        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={resetPomodoro} aria-label="بازنشانی پومودورو">
          <RotateCcw className="w-3.5 h-3.5" />
        </Button>
      </div>
    </div>
  );
}

export function Sidebar({ onNavigateMobile }: { onNavigateMobile?: () => void }) {
  const {
    activeView,
    setActiveView,
    collapsed,
    toggleSidebar,
    openNewTaskInspector,
    setCommandPaletteOpen,
    setSettingsOpen,
    theme,
    setTheme
  } = useUiStore(
    useShallow((s) => ({
      activeView: s.activeView,
      setActiveView: s.setActiveView,
      collapsed: s.sidebarCollapsed,
      toggleSidebar: s.toggleSidebar,
      openNewTaskInspector: s.openNewTaskInspector,
      setCommandPaletteOpen: s.setCommandPaletteOpen,
      setSettingsOpen: s.setSettingsOpen,
      theme: s.theme,
      setTheme: s.setTheme
    }))
  );

  const {
    activeCategoryFilterId,
    setActiveCategoryFilterId,
    activeProjectId,
    setActiveProjectId,
    activeSmartFilterRule,
    setActiveSmartFilterRule
  } = useFilterStore(
    useShallow((s) => ({
      activeCategoryFilterId: s.activeCategoryFilterId,
      setActiveCategoryFilterId: s.setActiveCategoryFilterId,
      activeProjectId: s.activeProjectId,
      setActiveProjectId: s.setActiveProjectId,
      activeSmartFilterRule: s.activeSmartFilterRule,
      setActiveSmartFilterRule: s.setActiveSmartFilterRule
    }))
  );

  const todayISO = getTodayISO();
  const categories = useLiveQuery(() => categoryRepo.list(), [], []);
  const projects = useLiveQuery(() => projectRepo.list(), [], []);
  const sidebarCounts = useLiveQuery(() => taskRepo.getSidebarCounts(todayISO), [todayISO], null);
  const smartFilters = useLiveQuery(async () => {
    const all = await db.smartFilters.toArray();
    return all.filter((f) => !f.deletedAt);
  }, [], []);

  const selectView = (v: AppView) => {
    setActiveView(v);
    if (onNavigateMobile) onNavigateMobile();
  };

  const handleToggleRail = () => {
    const next = toggleSidebar();
    void settingsRepo.update({ railCollapsed: next });
  };

  const handleToggleTheme = async () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    await settingsRepo.update({ theme: next });
  };

  return (
    <aside
      className={cn(
        'h-full bg-[var(--bg-shell)] border-e border-[var(--border-hairline)] flex flex-col transition-[width] duration-150 select-none',
        collapsed ? 'w-[68px]' : 'w-[228px]'
      )}
    >
      {/* Header / Brand Mark */}
      <div
        className={cn(
          'h-[52px] px-3 border-b border-[var(--border-hairline)] flex items-center gap-2 shrink-0',
          collapsed ? 'justify-center' : 'justify-between'
        )}
      >
        {!collapsed && (
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-[#000000] border border-white/15 flex items-center justify-center shrink-0">
              <svg viewBox="0 0 1024 1024" className="w-4 h-4" aria-hidden="true">
                <path
                  fill="#FFFFFF"
                  fillRule="evenodd"
                  d="M 472 244 L 552 244 L 762 772 L 682 772 L 633 648 L 391 648 L 342 772 L 262 772 Z M 512 344 L 420 576 L 604 576 Z"
                />
              </svg>
            </div>
            <div className="min-w-0 leading-tight">
              <div dir="ltr" className="text-xs font-extrabold tracking-[0.16em] text-[var(--text-primary)] truncate text-start">
                ALTA
              </div>
              <div className="text-[10px] text-[var(--text-subtle)] truncate tabular-nums">
                {formatJalaliShort(todayISO)}
              </div>
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={handleToggleRail}
          title="جمع / باز کردن نوار ناوبری (Ctrl+\)"
          className="h-7 w-7 rounded-lg inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer shrink-0 transition-colors"
          aria-label={collapsed ? 'باز کردن منو' : 'جمع کردن منو'}
        >
          {collapsed ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
        </button>
      </div>

      {/* Primary Quick Actions */}
      <div className="p-2.5 flex flex-col gap-1.5">
        <Button
          variant="primary"
          size="sm"
          className={cn('w-full h-8', collapsed && 'px-0')}
          onClick={() => openNewTaskInspector()}
          title="ایجاد کار جدید (C)"
        >
          <Plus className="w-4 h-4 shrink-0" />
          {!collapsed && <span>کار جدید</span>}
        </Button>

        {!collapsed && (
          <button
            type="button"
            onClick={() => setCommandPaletteOpen(true)}
            className="w-full h-7 rounded-lg bg-[var(--bg-input)] border border-[var(--border-hairline)] px-2.5 flex items-center justify-between text-[11px] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
          >
            <span className="flex items-center gap-1.5">
              <Command className="w-3 h-3" />
              <span>فرمان / جست‌وجو</span>
            </span>
            <kbd dir="ltr" className="text-[10px] px-1 py-0.2 rounded bg-[var(--bg-card)] border border-[var(--border-hairline)] tabular-nums">
              Ctrl+K
            </kbd>
          </button>
        )}
      </div>

      {/* Scrollable Navigation Rail */}
      <div className="flex-1 overflow-y-auto px-2 pb-3 flex flex-col gap-4">
        <nav className="flex flex-col gap-3" aria-label="نماهای اصلی">
          {NAV_GROUPS.map((group) => (
            <div key={group.title} className="flex flex-col gap-0.5">
              {!collapsed && (
                <span className="px-2 pb-0.5 text-[10px] font-semibold text-[var(--text-subtle)]">
                  {group.title}
                </span>
              )}
              {group.items.map((item) => {
                const Icon = item.icon;
                const active =
                  activeView === item.view &&
                  !activeCategoryFilterId &&
                  !activeProjectId &&
                  !activeSmartFilterRule;
                return (
                  <button
                    key={item.view}
                    type="button"
                    onClick={() => {
                      setActiveCategoryFilterId(null);
                      setActiveProjectId(null);
                      setActiveSmartFilterRule(null);
                      selectView(item.view);
                    }}
                    title={item.label}
                    className={cn(
                      'relative h-8.5 rounded-lg flex items-center text-xs transition-colors duration-150 cursor-pointer min-w-0',
                      collapsed ? 'justify-center px-0' : 'gap-2.5 px-2.5',
                      active
                        ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-strong)] font-semibold'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] border border-transparent'
                    )}
                  >
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute start-0.5 top-1.5 bottom-1.5 w-[2.5px] rounded-full bg-[var(--accent-primary-ink)]"
                      />
                    )}
                    <Icon
                      className={cn(
                        'w-4 h-4 shrink-0',
                        active ? 'text-[var(--accent-primary-ink)]' : 'text-[var(--text-muted)]'
                      )}
                    />
                    {!collapsed && (
                      <>
                        <span className="truncate flex-1 text-start">{item.label}</span>
                        <span className="text-[10px] text-[var(--text-subtle)] tabular-nums">{item.shortcut}</span>
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Categories Quick Filter */}
        {!collapsed && (
          <div className="flex flex-col gap-0.5">
            <div className="px-2 pb-0.5 flex items-center justify-between text-[10px] font-semibold text-[var(--text-subtle)]">
              <span>دسته‌بندی‌ها</span>
              {activeCategoryFilterId && (
                <button
                  type="button"
                  onClick={() => setActiveCategoryFilterId(null)}
                  className="text-[var(--accent-primary-ink)] hover:underline cursor-pointer"
                >
                  همه
                </button>
              )}
            </div>
            {categories.map((cat) => {
              const count = sidebarCounts?.categoryCounts[cat.id] ?? 0;
              const active = activeCategoryFilterId === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setActiveCategoryFilterId(active ? null : cat.id);
                    selectView('today');
                  }}
                  className={cn(
                    'h-7.5 rounded-lg px-2 flex items-center gap-2 text-xs transition-colors cursor-pointer min-w-0',
                    active
                      ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] font-semibold border border-[var(--border-strong)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                  )}
                >
                  <CategoryIcon icon={cat.icon} className="w-3.5 h-3.5 shrink-0" style={{ color: cat.color }} />
                  <span className="truncate flex-1 text-start">{cat.name}</span>
                  <span className="text-[10px] text-[var(--text-subtle)] tabular-nums">{toPersianDigits(count)}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Projects */}
        {!collapsed && projects.length > 0 && (
          <div className="flex flex-col gap-1">
            <div className="px-2 flex items-center justify-between text-[10px] font-semibold text-[var(--text-subtle)]">
              <span>پروژه‌ها</span>
              {activeProjectId && (
                <button
                  type="button"
                  onClick={() => setActiveProjectId(null)}
                  className="text-[var(--accent-primary-ink)] hover:underline cursor-pointer"
                >
                  همه
                </button>
              )}
            </div>
            {projects.map((proj) => {
              const total = sidebarCounts?.projectTotals[proj.id] ?? 0;
              const done = sidebarCounts?.projectCompleted[proj.id] ?? 0;
              const pct = total > 0 ? Math.round((done / total) * 100) : 0;
              const active = activeProjectId === proj.id;
              return (
                <button
                  key={proj.id}
                  type="button"
                  onClick={() => {
                    setActiveProjectId(active ? null : proj.id);
                    selectView('today');
                  }}
                  className={cn(
                    'rounded-lg px-2 py-1.5 flex flex-col gap-1 text-xs transition-colors cursor-pointer min-w-0',
                    active
                      ? 'bg-[var(--bg-elevated)] border border-[var(--border-strong)]'
                      : 'hover:bg-[var(--bg-hover)]'
                  )}
                >
                  <div className="flex items-center justify-between gap-2 w-full min-w-0">
                    <span className="truncate text-[var(--text-secondary)] font-medium">{proj.name}</span>
                    <span className="text-[10px] text-[var(--text-subtle)] tabular-nums shrink-0">
                      {toPersianDigits(done)}/{toPersianDigits(total)}
                    </span>
                  </div>
                  <div className="w-full h-1 rounded-full bg-[var(--bg-input)] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-[width] duration-200"
                      style={{ width: `${pct}%`, backgroundColor: proj.color }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Smart Filters */}
        {!collapsed && smartFilters.length > 0 && (
          <div className="flex flex-col gap-0.5">
            <div className="px-2 pb-0.5 flex items-center justify-between text-[10px] font-semibold text-[var(--text-subtle)]">
              <span>فیلترهای سریع</span>
              {activeSmartFilterRule && (
                <button
                  type="button"
                  onClick={() => setActiveSmartFilterRule(null)}
                  className="text-[var(--accent-primary-ink)] hover:underline cursor-pointer"
                >
                  پاک کردن
                </button>
              )}
            </div>
            {smartFilters.map((sf) => {
              const active = activeSmartFilterRule === sf.rule;
              return (
                <button
                  key={sf.id}
                  type="button"
                  onClick={() => {
                    setActiveSmartFilterRule(active ? null : sf.rule);
                    selectView('today');
                  }}
                  className={cn(
                    'h-7.5 rounded-lg px-2 flex items-center gap-2 text-xs transition-colors cursor-pointer min-w-0',
                    active
                      ? 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary-ink)] border border-[var(--accent-primary-border)] font-medium'
                      : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  )}
                >
                  <Filter className="w-3 h-3 shrink-0" style={{ color: sf.color }} />
                  <span className="truncate">{sf.name}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Persistent Compact Pomodoro Card + Utility Footer */}
      <div className="p-2.5 border-t border-[var(--border-hairline)] flex flex-col gap-2 shrink-0">
        {!collapsed && <SidebarPomodoroMini onOpenZen={() => selectView('zen')} />}

        <div className={cn('flex items-center gap-1.5', collapsed ? 'flex-col' : 'justify-between')}>
          <Button
            size="sm"
            variant="ghost"
            onClick={handleToggleTheme}
            title="تغییر تم تاریک / روشن"
            className={collapsed ? 'w-8 h-8 px-0' : 'flex-1 h-8 text-xs'}
          >
            {theme === 'dark' ? (
              <Sun className="w-3.5 h-3.5 text-amber-400" />
            ) : (
              <Moon className="w-3.5 h-3.5 text-[var(--accent-primary-ink)]" />
            )}
            {!collapsed && <span>{theme === 'dark' ? 'حالت روشن' : 'حالت تاریک'}</span>}
          </Button>
          <Button
            size="icon"
            variant="secondary"
            onClick={() => setSettingsOpen(true)}
            title="تنظیمات و پشتیبان‌گیری"
            aria-label="تنظیمات"
          >
            <Settings className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>
    </aside>
  );
}
