import { useEffect, useState } from 'react';
import { Command } from 'cmdk';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  BarChart3,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  Flame,
  Focus,
  Grid2x2,
  Moon,
  NotebookPen,
  Plus,
  Search,
  Settings,
  Sun,
  Sunrise
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { settingsRepo } from '@/db/repositories/exportImportRepo';
import { noteRepo } from '@/db/repositories/noteRepo';
import { taskRepo } from '@/db/repositories/taskRepo';
import { useUiStore } from '@/store/useUiStore';
import type { AppView } from '@/types/models';
import { formatJalaliShort } from '@/utils/jalaliDate';

const VIEW_COMMANDS: Array<{ view: AppView; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { view: 'today', label: 'نمای امروز', icon: Sun },
  { view: 'weekly', label: 'برنامه هفتگی (شنبه تا جمعه)', icon: CalendarRange },
  { view: 'monthly', label: 'تقویم ماهانه شمسی', icon: CalendarDays },
  { view: 'eisenhower', label: 'ماتریس آیزنهاور', icon: Grid2x2 },
  { view: 'zen', label: 'حالت تمرکز ذن (Zen Focus)', icon: Focus },
  { view: 'habits', label: 'عادت‌ها و هیت‌مپ ۱۲ ماهه', icon: Flame },
  { view: 'notes', label: 'یادداشت‌های روزانه', icon: NotebookPen },
  { view: 'analytics', label: 'آمار و تحلیل بهره‌وری', icon: BarChart3 }
];

export function CommandPalette() {
  const [query, setQuery] = useState('');
  const {
    open,
    setOpen,
    setActiveView,
    setSelectedDateISO,
    openNewTaskInspector,
    openEditTaskInspector,
    setMorningPlanOpen,
    setShutdownOpen,
    setSettingsOpen,
    theme,
    setTheme
  } = useUiStore(
    useShallow((s) => ({
      open: s.commandPaletteOpen,
      setOpen: s.setCommandPaletteOpen,
      setActiveView: s.setActiveView,
      setSelectedDateISO: s.setSelectedDateISO,
      openNewTaskInspector: s.openNewTaskInspector,
      openEditTaskInspector: s.openEditTaskInspector,
      setMorningPlanOpen: s.setMorningPlanOpen,
      setShutdownOpen: s.setShutdownOpen,
      setSettingsOpen: s.setSettingsOpen,
      theme: s.theme,
      setTheme: s.setTheme
    }))
  );

  const tasks = useLiveQuery(
    () => (open ? taskRepo.searchTasks(query, 60) : Promise.resolve([])),
    [open, query],
    []
  );
  const notes = useLiveQuery(
    () => (open ? noteRepo.listRecent(40) : Promise.resolve([])),
    [open],
    []
  );

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, setOpen]);

  if (!open) return null;

  const toggleTheme = async () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    await settingsRepo.update({ theme: next });
    setOpen(false);
  };

  return (
    <div
      dir="rtl"
      lang="fa"
      className="fixed inset-0 z-50 bg-black/65 flex items-start justify-center pt-[14vh] px-4"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-xl rounded-2xl bento-elevated overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <Command label="فرمان سریع ALTA" className="flex flex-col">
          <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[var(--border-hairline)]">
            <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
            <Command.Input
              autoFocus
              value={query}
              onValueChange={setQuery}
              placeholder="جست‌وجوی کار، تغییر نما یا اجرای دستور…"
              className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-subtle)] focus:outline-none"
            />
            <kbd
              dir="ltr"
              className="text-[11px] px-1.5 py-0.5 rounded bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-muted)]"
            >
              ESC
            </kbd>
          </div>

          <Command.List className="max-h-[56vh] overflow-y-auto p-2">
            <Command.Empty className="py-8 text-center text-sm text-[var(--text-muted)]">
              موردی یافت نشد.
            </Command.Empty>

            <Command.Group heading="عملیات سریع" className="text-[11px] font-semibold text-[var(--text-muted)] px-2 py-1">
              <Command.Item
                onSelect={() => {
                  setOpen(false);
                  openNewTaskInspector();
                }}
                className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-[var(--text-primary)] cursor-pointer aria-selected:bg-[var(--accent-primary-soft)]"
              >
                <Plus className="w-4 h-4 text-[var(--accent-primary-ink)]" />
                <span>افزودن کار جدید</span>
              </Command.Item>
              <Command.Item
                onSelect={() => {
                  setOpen(false);
                  setMorningPlanOpen(true);
                }}
                className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-[var(--text-primary)] cursor-pointer aria-selected:bg-[var(--accent-primary-soft)]"
              >
                <Sunrise className="w-4 h-4 text-amber-400" />
                <span>آیین برنامه‌ریزی صبحگاهی</span>
              </Command.Item>
              <Command.Item
                onSelect={() => {
                  setOpen(false);
                  setShutdownOpen(true);
                }}
                className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-[var(--text-primary)] cursor-pointer aria-selected:bg-[var(--accent-primary-soft)]"
              >
                <Moon className="w-4 h-4 text-sky-400" />
                <span>بستن روز و جمع‌بندی شبانه</span>
              </Command.Item>
              <Command.Item
                onSelect={() => {
                  void toggleTheme();
                }}
                className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-[var(--text-primary)] cursor-pointer aria-selected:bg-[var(--accent-primary-soft)]"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4 text-[var(--accent-primary-ink)]" />}
                <span>تغییر به تم {theme === 'dark' ? 'روشن' : 'تاریک'}</span>
              </Command.Item>
              <Command.Item
                onSelect={() => {
                  setOpen(false);
                  setSettingsOpen(true);
                }}
                className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-[var(--text-primary)] cursor-pointer aria-selected:bg-[var(--accent-primary-soft)]"
              >
                <Settings className="w-4 h-4 text-[var(--text-muted)]" />
                <span>
                  تنظیمات و پشتیبان‌گیری <bdi dir="ltr">JSON</bdi>
                </span>
              </Command.Item>
            </Command.Group>

            <Command.Group heading="رفتن به نما" className="text-[11px] font-semibold text-[var(--text-muted)] px-2 py-1 mt-1">
              {VIEW_COMMANDS.map((item) => {
                const Icon = item.icon;
                return (
                  <Command.Item
                    key={item.view}
                    onSelect={() => {
                      setActiveView(item.view);
                      setOpen(false);
                    }}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-[var(--text-primary)] cursor-pointer aria-selected:bg-[var(--accent-primary-soft)]"
                  >
                    <Icon className="w-4 h-4 text-[var(--accent-primary-ink)]" />
                    <span>{item.label}</span>
                  </Command.Item>
                );
              })}
            </Command.Group>

            <Command.Group heading="کارها" className="text-[11px] font-semibold text-[var(--text-muted)] px-2 py-1 mt-1">
              {tasks.slice(0, 20).map((t) => (
                <Command.Item
                  key={t.id}
                  value={`${t.title} ${(t.tags ?? []).join(' ')}`}
                  onSelect={() => {
                    setOpen(false);
                    openEditTaskInspector(t.id);
                  }}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-sm text-[var(--text-primary)] cursor-pointer aria-selected:bg-[var(--accent-primary-soft)]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle2
                      className={`w-4 h-4 shrink-0 ${t.completed ? 'text-emerald-400' : 'text-[var(--text-subtle)]'}`}
                    />
                    <span className="truncate">{t.title}</span>
                  </div>
                  {t.startTime && (
                    <span className="text-xs text-[var(--text-muted)] tabular-nums shrink-0">{t.startTime}</span>
                  )}
                </Command.Item>
              ))}
            </Command.Group>

            {notes.length > 0 && (
              <Command.Group heading="یادداشت‌های روزانه" className="text-[11px] font-semibold text-[var(--text-muted)] px-2 py-1 mt-1">
                {notes.slice(0, 12).map((n) => (
                  <Command.Item
                    key={n.id}
                    value={`${formatJalaliShort(n.dateISO)} ${n.content}`}
                    onSelect={() => {
                      setSelectedDateISO(n.dateISO);
                      setActiveView('notes');
                      setOpen(false);
                    }}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-sm text-[var(--text-primary)] cursor-pointer aria-selected:bg-[var(--accent-primary-soft)]"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <NotebookPen className="w-4 h-4 text-[var(--accent-primary-ink)] shrink-0" />
                      <span className="truncate">{n.content.replace(/\s+/g, ' ').trim() || 'یادداشت روزانه'}</span>
                    </div>
                    <span className="text-xs text-[var(--text-muted)] tabular-nums shrink-0">
                      {formatJalaliShort(n.dateISO)}
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}
          </Command.List>
        </Command>
      </div>
    </div>
  );
}
