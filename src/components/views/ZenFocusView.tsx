import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowRight,
  Check,
  CloudRain,
  Headphones,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Volume2,
  VolumeX,
  Wind
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { CategoryBadge } from '@/components/common/CategoryBadge';
import { Button, Input } from '@/components/ui/primitives';
import { categoryRepo } from '@/db/repositories/categoryRepo';
import { taskRepo } from '@/db/repositories/taskRepo';
import { useTasksForDateAndInbox } from '@/hooks/useScopedTasks';
import { usePomodoroStore, type PomodoroMode } from '@/store/usePomodoroStore';
import { useUiStore } from '@/store/useUiStore';
import { useUndoStore } from '@/store/useUndoStore';
import type { AmbientSoundMode } from '@/types/models';
import { cn } from '@/utils/cn';
import { getTodayISO } from '@/utils/jalaliDate';
import { formatClockTimer, toPersianDigits } from '@/utils/persianDigits';

export function ZenFocusView() {
  const setActiveView = useUiStore((s) => s.setActiveView);
  const recordTaskMutation = useUndoStore((s) => s.recordTaskMutation);
  const {
    pomoMode,
    pomoStatus,
    pomoDurationMinutes,
    pomoRemainingMs,
    pomoLinkedTaskId,
    pomoAmbient,
    pomoVolume,
    setPomoMode,
    setPomoCustomMinutes,
    setPomoLinkedTask,
    setPomoAmbient,
    setPomoVolume,
    startPomodoro,
    pausePomodoro,
    resetPomodoro
  } = usePomodoroStore(
    useShallow((s) => ({
      pomoMode: s.pomoMode,
      pomoStatus: s.pomoStatus,
      pomoDurationMinutes: s.pomoDurationMinutes,
      pomoRemainingMs: s.pomoRemainingMs,
      pomoLinkedTaskId: s.pomoLinkedTaskId,
      pomoAmbient: s.pomoAmbient,
      pomoVolume: s.pomoVolume,
      setPomoMode: s.setPomoMode,
      setPomoCustomMinutes: s.setPomoCustomMinutes,
      setPomoLinkedTask: s.setPomoLinkedTask,
      setPomoAmbient: s.setPomoAmbient,
      setPomoVolume: s.setPomoVolume,
      startPomodoro: s.startPomodoro,
      pausePomodoro: s.pausePomodoro,
      resetPomodoro: s.resetPomodoro
    }))
  );

  const [customMins, setCustomMins] = useState(String(pomoDurationMinutes));
  const todayISO = getTodayISO();

  const tasks = useTasksForDateAndInbox(todayISO);
  const linkedDirectTask = useLiveQuery(
    () => (pomoLinkedTaskId ? taskRepo.getById(pomoLinkedTaskId) : Promise.resolve(null)),
    [pomoLinkedTaskId],
    null
  );
  const categories = useLiveQuery(() => categoryRepo.list(), [], []);

  const activeTasks = useMemo(() => tasks.filter((t) => !t.completed), [tasks]);
  const linkedTask = useMemo(
    () => linkedDirectTask ?? tasks.find((t) => t.id === pomoLinkedTaskId) ?? null,
    [linkedDirectTask, tasks, pomoLinkedTaskId]
  );
  const linkedCategory = useMemo(
    () => categories.find((c) => c.id === linkedTask?.categoryId),
    [categories, linkedTask]
  );

  const totalMs = Math.max(1, pomoDurationMinutes * 60 * 1000);
  const progress = Math.min(1, Math.max(0, (totalMs - pomoRemainingMs) / totalMs));
  const radius = 112;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  const toggleSubtask = async (subId: string) => {
    if (!linkedTask) return;
    const nextSubs = linkedTask.subtasks.map((s) => (s.id === subId ? { ...s, done: !s.done } : s));
    const res = await taskRepo.update(linkedTask.id, { subtasks: nextSubs });
    if (res) recordTaskMutation('زیرکار به‌روزرسانی شد', res, false);
  };

  return (
    <div className="min-h-[85vh] flex flex-col gap-6 max-w-4xl mx-auto">
      {/* Top Calm Header */}
      <div className="flex items-center justify-between gap-3">
        <Button variant="secondary" onClick={() => setActiveView('today')}>
          <ArrowRight className="w-4 h-4" />
          بازگشت به فضای کاری
        </Button>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 rounded-xl bento-card p-1">
            {(
              [
                ['silent', 'بی‌صدا', VolumeX],
                ['brown_noise', 'نویز قهوه‌ای', Headphones],
                ['soft_rain', 'باران نرم', CloudRain],
                ['forest_wind', 'باد آرام', Wind],
                ['deep_drone', 'امواج ذن', Radio]
              ] as const
            ).map(([mode, label, Icon]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setPomoAmbient(mode as AmbientSoundMode)}
                className={cn(
                  'px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer',
                  pomoAmbient === mode
                    ? 'bg-[var(--accent-primary)] text-white'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                )}
              >
                <Icon className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{label}</span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 rounded-xl bento-card px-3 py-1.5">
            <Volume2 className="w-3.5 h-3.5 text-[var(--accent-cyan)] shrink-0" />
            <input
              type="range"
              aria-label="شدت صدای محیط"
              min={0}
              max={100}
              value={Math.round(pomoVolume * 100)}
              onChange={(e) => setPomoVolume(Number(e.target.value) / 100)}
              className="w-20 accent-[var(--accent-primary)] cursor-pointer"
            />
            <span className="text-[11px] tabular-nums text-[var(--text-muted)] w-8 text-end">
              {toPersianDigits(Math.round(pomoVolume * 100))}٪
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center flex-1">
        {/* Pomodoro Ring Card */}
        <section className="lg:col-span-7 rounded-3xl bento-card p-6 sm:p-8 flex flex-col items-center gap-5 relative overflow-hidden">
          <div
            className="pointer-events-none absolute -top-28 w-72 h-72 rounded-full opacity-20 blur-3xl"
            style={{ background: 'radial-gradient(circle, #38bdf8, transparent 70%)' }}
          />

          {/* Mode Tabs */}
          <div className="grid grid-cols-3 gap-1.5 w-full max-w-sm rounded-xl bg-[var(--bg-input)] p-1 border border-[var(--border-hairline)]">
            {(
              [
                ['work', 'تمرکز عمیق'],
                ['shortBreak', 'استراحت کوتاه'],
                ['longBreak', 'استراحت بلند']
              ] as Array<[PomodoroMode, string]>
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setPomoMode(mode)}
                className={cn(
                  'py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer',
                  pomoMode === mode
                    ? 'bg-indigo-500 text-white'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {/* SVG Progress Ring */}
          <div className="relative w-64 h-64 flex items-center justify-center">
            <svg className="w-full h-full -rotate-90" viewBox="0 0 260 260">
              <circle
                cx="130"
                cy="130"
                r={radius}
                fill="none"
                stroke="var(--border-hairline)"
                strokeWidth="10"
              />
              <circle
                cx="130"
                cy="130"
                r={radius}
                fill="none"
                stroke="url(#zenGrad)"
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className="transition-[stroke-dashoffset] duration-300"
              />
              <defs>
                <linearGradient id="zenGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#8B5CF6" />
                  <stop offset="100%" stopColor="#3B82F6" />
                </linearGradient>
              </defs>
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1">
              <span className="text-5xl font-extrabold tabular-nums tracking-tight">
                {formatClockTimer(pomoRemainingMs)}
              </span>
              <span className="text-xs text-[var(--text-muted)]">
                {pomoStatus === 'running' ? 'در حال تمرکز...' : pomoStatus === 'paused' ? 'متوقف شده' : 'آماده شروع'}
              </span>
            </div>
          </div>

          {/* Main Controls */}
          <div className="flex items-center gap-3">
            {pomoStatus === 'running' ? (
              <Button size="lg" variant="secondary" onClick={pausePomodoro} className="px-7">
                <Pause className="w-4 h-4" />
                توقف موقت
              </Button>
            ) : (
              <Button size="lg" variant="primary" onClick={startPomodoro} className="px-8">
                <Play className="w-4 h-4" />
                شروع تمرکز
              </Button>
            )}
            <Button size="lg" variant="outline" onClick={resetPomodoro}>
              <RotateCcw className="w-4 h-4" />
              بازنشانی
            </Button>
          </div>

          {/* Custom Duration */}
          <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
            <span>زمان دلخواه (دقیقه):</span>
            <Input
              type="number"
              min={1}
              max={180}
              value={customMins}
              onChange={(e) => setCustomMins(e.target.value)}
              className="w-20 h-8 text-center tabular-nums"
            />
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setPomoCustomMinutes(Number(customMins) || 25)}
            >
              تنظیم
            </Button>
          </div>
        </section>

        {/* Active Task & Subtasks Panel */}
        <section className="lg:col-span-5 rounded-3xl bento-card p-5 flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <label className="text-xs font-semibold text-[var(--text-muted)]" htmlFor="zen-task-select">
              کار متصل به جلسه تمرکز
            </label>
            <select
              id="zen-task-select"
              value={pomoLinkedTaskId ?? ''}
              onChange={(e) => setPomoLinkedTask(e.target.value || null)}
              className="h-9 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] px-3 text-xs text-[var(--text-primary)]"
            >
              <option value="">بدون انتخاب کار</option>
              {activeTasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </div>

          {linkedTask ? (
            <div className="flex flex-col gap-3 rounded-2xl bg-[var(--bg-input)] border border-[var(--border-hairline)] p-4">
              <div className="flex items-center justify-between gap-2">
                <CategoryBadge category={linkedCategory} />
                <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                  ثبت‌شده: {toPersianDigits(linkedTask.actualMinutes)} دقیقه
                </span>
              </div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">{linkedTask.title}</h3>
              {linkedTask.description && (
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">{linkedTask.description}</p>
              )}

              {linkedTask.subtasks.length > 0 && (
                <div className="flex flex-col gap-1.5 pt-2 border-t border-[var(--border-hairline)]">
                  <span className="text-[11px] font-semibold text-[var(--text-muted)]">چک‌لیست گام‌ها</span>
                  {linkedTask.subtasks.map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => void toggleSubtask(sub.id)}
                      className="flex items-center gap-2 text-start py-1 cursor-pointer"
                    >
                      <span
                        className={cn(
                          'w-4 h-4 rounded border flex items-center justify-center shrink-0',
                          sub.done ? 'bg-emerald-500 border-emerald-400 text-white' : 'border-[var(--border-strong)]'
                        )}
                      >
                        {sub.done && <Check className="w-3 h-3" />}
                      </span>
                      <span className={cn('text-xs', sub.done && 'line-through text-[var(--text-muted)]')}>
                        {sub.title}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-[var(--border-hairline)] p-6 text-center text-xs text-[var(--text-muted)]">
              یک کار را از فهرست بالا انتخاب کنید تا زمان پومودورو مستقیماً به آن اضافه شود و زیرکارهایش اینجا نمایش داده شوند.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
