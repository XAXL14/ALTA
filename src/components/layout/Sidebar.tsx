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
import { CategoryIcon } from '@/components/common/CategoryBadge';
import { Button } from '@/components/ui/primitives';
import { categoryRepo } from '@/db/repositories/categoryRepo';
import { settingsRepo } from '@/db/repositories/exportImportRepo';
import { projectRepo } from '@/db/repositories/projectRepo';
import { taskRepo } from '@/db/repositories/taskRepo';
import { db } from '@/db/database';
import { useAppStore } from '@/store/useAppStore';
import type { AppView } from '@/types/models';
import { cn } from '@/utils/cn';
import { formatJalaliFull, getTodayISO } from '@/utils/jalaliDate';
import { formatClockTimer, toPersianDigits } from '@/utils/persianDigits';

const NAV_ITEMS: Array<{
  view: AppView;
  label: string;
  shortcut: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { view: 'today', label: 'امروز', shortcut: '۱', icon: Sun },
  { view: 'weekly', label: 'هفتگی', shortcut: '۲', icon: CalendarRange },
  { view: 'monthly', label: 'ماهانه', shortcut: '۳', icon: CalendarDays },
  { view: 'eisenhower', label: 'ماتریس آیزنهاور', shortcut: '۴', icon: Grid2x2 },
  { view: 'zen', label: 'حالت تمرکز ذن', shortcut: '۵', icon: Focus },
  { view: 'habits', label: 'عادت‌ها', shortcut: '۶', icon: Flame },
  { view: 'notes', label: 'یادداشت روزانه', shortcut: '', icon: NotebookPen },
  { view: 'analytics', label: 'آمار و تحلیل', shortcut: '', icon: BarChart3 }
];

export function Sidebar({ onNavigateMobile }: { onNavigateMobile?: () => void }) {
  const activeView = useAppStore((s) => s.activeView);
  const setActiveView = useAppStore((s) => s.setActiveView);
  const collapsed = useAppStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);
  const activeCategoryFilterId = useAppStore((s) => s.activeCategoryFilterId);
  const setActiveCategoryFilterId = useAppStore((s) => s.setActiveCategoryFilterId);
  const activeProjectId = useAppStore((s) => s.activeProjectId);
  const setActiveProjectId = useAppStore((s) => s.setActiveProjectId);
  const activeSmartFilterRule = useAppStore((s) => s.activeSmartFilterRule);
  const setActiveSmartFilterRule = useAppStore((s) => s.setActiveSmartFilterRule);
  const openNewTaskInspector = useAppStore((s) => s.openNewTaskInspector);
  const setCommandPaletteOpen = useAppStore((s) => s.setCommandPaletteOpen);
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen);
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);

  const pomoStatus = useAppStore((s) => s.pomoStatus);
  const pomoRemainingMs = useAppStore((s) => s.pomoRemainingMs);
  const pomoDurationMinutes = useAppStore((s) => s.pomoDurationMinutes);
  const startPomodoro = useAppStore((s) => s.startPomodoro);
  const pausePomodoro = useAppStore((s) => s.pausePomodoro);
  const resetPomodoro = useAppStore((s) => s.resetPomodoro);

  const categories = useLiveQuery(() => categoryRepo.list(), [], []);
  const projects = useLiveQuery(() => projectRepo.list(), [], []);
  const tasks = useLiveQuery(() => taskRepo.listActive(), [], []);
  const smartFilters = useLiveQuery(async () => {
    const all = await db.smartFilters.toArray();
    return all.filter((f) => !f.deletedAt);
  }, [], []);

  const todayISO = getTodayISO();
  const progressPct = Math.min(
    100,
    Math.max(0, ((pomoDurationMinutes * 60000 - pomoRemainingMs) / Math.max(1, pomoDurationMinutes * 60000)) * 100)
  );

  const selectView = (v: AppView) => {
    setActiveView(v);
    if (onNavigateMobile) onNavigateMobile();
  };

  const handleToggleTheme = async () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    await settingsRepo.update({ theme: next });
  };

  return (
    <aside
      className={cn(
        'h-full bg-[var(--bg-card)] border-e border-[var(--border-hairline)] flex flex-col transition-all duration-200 select-none',
        collapsed ? 'w-[74px]' : 'w-[272px]'
      )}
    >
      {/* Header / Brand */}
      <div className="p-3.5 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2">
        {!collapsed && (
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-black border border-white/15 flex items-center justify-center shrink-0">
              <svg viewBox="0 0 1024 1024" className="w-6 h-6" aria-hidden="true">
                <path
                  fill="#FFFFFF"
                  fillRule="evenodd"
                  d="M 472 244 L 552 244 L 762 772 L 682 772 L 633 648 L 391 648 L 342 772 L 262 772 Z M 512 344 L 420 576 L 604 576 Z"
                />
              </svg>
            </div>
            <div className="min-w-0">
              <div className="text-sm font-extrabold tracking-widest text-[var(--text-primary)] truncate">
                ALTA
              </div>
              <div className="text-[11px] text-[var(--text-muted)] truncate tabular-nums">
                {formatJalaliFull(todayISO)}
              </div>
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={toggleSidebar}
          className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
          aria-label={collapsed ? 'باز کردن منو' : 'جمع کردن منو'}
        >
          {collapsed ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
        </button>
      </div>

      {/* Primary Actions */}
      <div className="p-3 flex flex-col gap-2">
        <Button
          variant="primary"
          className={cn('w-full', collapsed && 'px-0')}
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
            className="w-full h-8 rounded-lg bg-[var(--bg-input)] border border-[var(--border-hairline)] px-2.5 flex items-center justify-between text-xs text-[var(--text-muted)] hover:border-[var(--border-strong)] cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <Command className="w-3.5 h-3.5" />
              پالت دستورات
            </span>
            <kbd className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-card)] border border-[var(--border-hairline)]">
              Ctrl+K
            </kbd>
          </button>
        )}
      </div>

      {/* Scrollable Sections */}
      <div className="flex-1 overflow-y-auto px-2.5 pb-3 flex flex-col gap-4">
        {/* Views */}
        <nav className="flex flex-col gap-0.5" aria-label="نماهای اصلی">
          {NAV_ITEMS.map((item) => {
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
                  'h-9 rounded-xl px-2.5 flex items-center gap-2.5 text-xs font-medium transition-colors cursor-pointer min-w-0',
                  active
                    ? 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/25 font-semibold'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] border border-transparent'
                )}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!collapsed && (
                  <>
                    <span className="truncate flex-1 text-start">{item.label}</span>
                    {item.shortcut && (
                      <span className="text-[10px] text-[var(--text-subtle)] tabular-nums">{item.shortcut}</span>
                    )}
                  </>
                )}
              </button>
            );
          })}
        </nav>

        {/* Categories */}
        {!collapsed && (
          <div className="flex flex-col gap-1">
            <div className="px-2 flex items-center justify-between text-[11px] font-semibold text-[var(--text-muted)]">
              <span>دسته‌بندی‌ها</span>
              {activeCategoryFilterId && (
                <button
                  type="button"
                  onClick={() => setActiveCategoryFilterId(null)}
                  className="text-indigo-400 hover:underline cursor-pointer"
                >
                  همه
                </button>
              )}
            </div>
            {categories.map((cat) => {
              const count = tasks.filter((t) => t.categoryId === cat.id && !t.completed).length;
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
                    'h-8 rounded-lg px-2 flex items-center gap-2 text-xs transition-colors cursor-pointer min-w-0',
                    active
                      ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] font-semibold border border-[var(--border-strong)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                  )}
                >
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: cat.color }} />
                  <CategoryIcon icon={cat.icon} className="w-3.5 h-3.5 shrink-0" style={{ color: cat.color }} />
                  <span className="truncate flex-1 text-start">{cat.name}</span>
                  <span className="text-[11px] text-[var(--text-muted)] tabular-nums">{toPersianDigits(count)}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Projects */}
        {!collapsed && projects.length > 0 && (
          <div className="flex flex-col gap-1">
            <div className="px-2 flex items-center justify-between text-[11px] font-semibold text-[var(--text-muted)]">
              <span>پروژه‌ها</span>
              {activeProjectId && (
                <button
                  type="button"
                  onClick={() => setActiveProjectId(null)}
                  className="text-indigo-400 hover:underline cursor-pointer"
                >
                  همه
                </button>
              )}
            </div>
            {projects.map((proj) => {
              const projTasks = tasks.filter((t) => t.projectId === proj.id);
              const done = projTasks.filter((t) => t.completed).length;
              const pct = projTasks.length > 0 ? Math.round((done / projTasks.length) * 100) : 0;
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
                    <span className="text-[10px] text-[var(--text-muted)] tabular-nums shrink-0">
                      {toPersianDigits(done)}/{toPersianDigits(projTasks.length)}
                    </span>
                  </div>
                  <div className="w-full h-1 rounded-full bg-[var(--bg-input)] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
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
          <div className="flex flex-col gap-1">
            <div className="px-2 flex items-center justify-between text-[11px] font-semibold text-[var(--text-muted)]">
              <span>فیلترهای هوشمند</span>
              {activeSmartFilterRule && (
                <button
                  type="button"
                  onClick={() => setActiveSmartFilterRule(null)}
                  className="text-indigo-400 hover:underline cursor-pointer"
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
                    'h-8 rounded-lg px-2 flex items-center gap-2 text-xs transition-colors cursor-pointer min-w-0',
                    active
                      ? 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/25'
                      : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  )}
                >
                  <Filter className="w-3.5 h-3.5 shrink-0" style={{ color: sf.color }} />
                  <span className="truncate">{sf.name}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Persistent Compact Pomodoro Card + Utility Footer */}
      <div className="p-3 border-t border-[var(--border-hairline)] flex flex-col gap-2.5">
        {!collapsed && (
          <div className="rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] p-2.5 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => selectView('zen')}
                className="text-[11px] font-semibold text-indigo-300 hover:underline cursor-pointer"
              >
                حالت تمرکز ذن ↗
              </button>
              <span className="text-sm font-extrabold tabular-nums text-[var(--text-primary)]">
                {formatClockTimer(pomoRemainingMs)}
              </span>
            </div>
            <div className="h-1 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-indigo-500 to-sky-400 transition-all"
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
        )}

        <div className={cn('flex items-center gap-1.5', collapsed ? 'flex-col' : 'justify-between')}>
          <Button
            size="sm"
            variant="ghost"
            onClick={handleToggleTheme}
            title="تغییر تم تاریک / روشن"
            className={collapsed ? 'w-9 px-0' : 'flex-1'}
          >
            {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4 text-indigo-500" />}
            {!collapsed && <span>{theme === 'dark' ? 'تم روشن' : 'تم تاریک'}</span>}
          </Button>
          <Button
            size="icon"
            variant="secondary"
            onClick={() => setSettingsOpen(true)}
            title="تنظیمات و پشتیبان‌گیری"
            aria-label="تنظیمات"
          >
            <Settings className="w-4 h-4" />
          </Button>
        </div>
      </div>
    </aside>
  );
}
