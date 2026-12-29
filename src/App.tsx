import { lazy, Profiler, Suspense, useEffect, useState } from 'react';
import { DirectionProvider } from '@radix-ui/react-direction';
import { MotionConfig } from 'motion/react';
import { useShallow } from 'zustand/react/shallow';
import { AppErrorBoundary } from '@/components/ErrorBoundary';
import { CommandPalette } from '@/components/common/CommandPalette';
import { AppShell } from '@/components/layout/AppShell';
import { TaskInspectorDrawer } from '@/components/task/TaskInspectorDrawer';
import { TooltipProvider } from '@/components/ui/primitives';
import { TodayView } from '@/components/views/TodayView';
import { getIranianCalendarDayInfo } from '@/data/iranianCalendar';
import { settingsRepo } from '@/db/repositories/exportImportRepo';
import { seedInitialDatabaseIfEmpty } from '@/db/seed';
import { runAutoRollover } from '@/engines/rolloverEngine';
import { useNotificationStore } from '@/store/useNotificationStore';
import { usePomodoroStore } from '@/store/usePomodoroStore';
import { useUiStore } from '@/store/useUiStore';
import { useUndoStore } from '@/store/useUndoStore';
import type { AppView } from '@/types/models';
import { applyCircadianAttribute, getCircadianInfo } from '@/utils/circadianTheme';
import { diagnostics } from '@/utils/diagnostics';
import { getTodayISO } from '@/utils/jalaliDate';
import { toPersianDigits } from '@/utils/persianDigits';

const WeeklyView = lazy(() =>
  import('@/components/views/WeeklyView').then((m) => ({ default: m.WeeklyView }))
);
const MonthlyView = lazy(() =>
  import('@/components/views/MonthlyView').then((m) => ({ default: m.MonthlyView }))
);
const EisenhowerView = lazy(() =>
  import('@/components/views/EisenhowerView').then((m) => ({ default: m.EisenhowerView }))
);
const ZenFocusView = lazy(() =>
  import('@/components/views/ZenFocusView').then((m) => ({ default: m.ZenFocusView }))
);
const HabitsView = lazy(() =>
  import('@/components/views/HabitsView').then((m) => ({ default: m.HabitsView }))
);
const DailyNotesView = lazy(() =>
  import('@/components/views/DailyNotesView').then((m) => ({ default: m.DailyNotesView }))
);
const AnalyticsView = lazy(() =>
  import('@/components/views/AnalyticsView').then((m) => ({ default: m.AnalyticsView }))
);
const SettingsModal = lazy(() =>
  import('@/components/views/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
const DiagnosticsPanel = lazy(() =>
  import('@/components/diagnostics/DiagnosticsPanel').then((m) => ({ default: m.DiagnosticsPanel }))
);
const MorningPlanModal = lazy(() =>
  import('@/components/task/RitualModals').then((m) => ({ default: m.MorningPlanModal }))
);
const ShutdownRitualModal = lazy(() =>
  import('@/components/task/RitualModals').then((m) => ({ default: m.ShutdownRitualModal }))
);
const ShortcutsModal = lazy(() =>
  import('@/components/os/ShortcutsModal').then((m) => ({ default: m.ShortcutsModal }))
);

const SHORTCUT_VIEW_MAP: Record<string, AppView> = {
  '1': 'today',
  '2': 'weekly',
  '3': 'monthly',
  '4': 'eisenhower',
  '5': 'zen',
  '6': 'habits',
  '7': 'notes',
  '8': 'analytics'
};

function isTypingElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

function ViewFallbackSkeleton() {
  return (
    <div className="rounded-2xl bento-card p-6 animate-pulse flex flex-col gap-3 min-h-[260px]">
      <div className="h-5 w-48 rounded-lg bg-[var(--bg-hover)]" />
      <div className="h-3 w-72 rounded-lg bg-[var(--bg-hover)]" />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-2">
        <div className="h-28 rounded-xl bg-[var(--bg-input)]" />
        <div className="h-28 rounded-xl bg-[var(--bg-input)]" />
        <div className="h-28 rounded-xl bg-[var(--bg-input)]" />
      </div>
    </div>
  );
}

export function App() {
  const [ready, setReady] = useState(false);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const {
    activeView,
    setActiveView,
    toggleSidebar,
    applySettingsAppearance,
    resolvedPerformanceMode,
    reportLowFps,
    commandPaletteOpen,
    setCommandPaletteOpen,
    openNewTaskInspector,
    morningPlanOpen,
    shutdownOpen,
    settingsOpen
  } = useUiStore(
    useShallow((s) => ({
      activeView: s.activeView,
      setActiveView: s.setActiveView,
      toggleSidebar: s.toggleSidebar,
      applySettingsAppearance: s.applySettingsAppearance,
      resolvedPerformanceMode: s.resolvedPerformanceMode,
      reportLowFps: s.reportLowFps,
      commandPaletteOpen: s.commandPaletteOpen,
      setCommandPaletteOpen: s.setCommandPaletteOpen,
      openNewTaskInspector: s.openNewTaskInspector,
      morningPlanOpen: s.morningPlanOpen,
      shutdownOpen: s.shutdownOpen,
      settingsOpen: s.settingsOpen
    }))
  );

  const { tickPomodoro, pomoStatus, syncPomodoroSettings } = usePomodoroStore(
    useShallow((s) => ({
      tickPomodoro: s.tickPomodoro,
      pomoStatus: s.pomoStatus,
      syncPomodoroSettings: s.syncPomodoroSettings
    }))
  );

  const { undo, redo, pushToast } = useUndoStore(
    useShallow((s) => ({
      undo: s.undo,
      redo: s.redo,
      pushToast: s.pushToast
    }))
  );

  // Boot sequence: mutex-safe StrictMode seed -> range rollover -> hydrate settings
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await seedInitialDatabaseIfEmpty();
        const todayISO = getTodayISO();
        const rolledOverCount = await runAutoRollover(todayISO);
        const settings = await settingsRepo.get();
        if (cancelled) return;

        applySettingsAppearance(settings);
        syncPomodoroSettings({
          work: settings.pomodoroWorkMinutes,
          shortBreak: settings.pomodoroShortBreakMinutes,
          longBreak: settings.pomodoroLongBreakMinutes,
          ambient: settings.ambientSound,
          chime: settings.soundChimeEnabled
        });

        const pushNotification = useNotificationStore.getState().pushNotification;
        if (rolledOverCount > 0) {
          const msg = `${toPersianDigits(rolledOverCount)} کار معوقه به برنامه امروز منتقل شد.`;
          pushToast(msg, 'warning');
          pushNotification({
            title: 'انتقال خودکار کارهای معوقه',
            body: msg,
            kind: 'warning'
          });
        }
        const calToday = getIranianCalendarDayInfo(todayISO);
        if (calToday.events[0]) {
          pushNotification({
            title: calToday.isOfficialHoliday ? 'تعطیل رسمی تقویم ایران' : 'مناسبت تقویم امروز',
            body: calToday.events.map((e) => e.title).join(' · '),
            kind: 'holiday'
          });
        }
      } catch (err) {
        diagnostics.recordError(err instanceof Error ? err.message : 'Boot sequence error');
      } finally {
        if (!cancelled) setReady(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [applySettingsAppearance, pushToast, syncPomodoroSettings]);

  // Lightweight circadian cadence (updates every 20 minutes)
  useEffect(() => {
    const sync = () => applyCircadianAttribute(getCircadianInfo().phase);
    sync();
    const id = setInterval(sync, 20 * 60 * 1000);
    return () => clearInterval(id);
  }, []);

  // Adaptive FPS watchdog: switches Auto -> performance if device drops below 35 FPS consistently
  useEffect(() => {
    diagnostics.startMonitoring();
    const id = setInterval(() => {
      const { fps, droppedFrames } = diagnostics.getSnapshot();
      if (fps > 0 && fps < 35 && droppedFrames > 25) {
        reportLowFps(true);
      }
    }, 3000);
    return () => clearInterval(id);
  }, [reportLowFps]);

  // Drift-free Pomodoro interval isolated inside usePomodoroStore
  useEffect(() => {
    if (pomoStatus !== 'running') return;
    const id = setInterval(() => {
      void tickPomodoro();
    }, 250);
    return () => clearInterval(id);
  }, [pomoStatus, tickPomodoro]);

  // Global keyboard shortcuts (Ctrl+Shift+D, Ctrl+K, Ctrl+Z, Ctrl+Shift+Z, C, F, 1-6)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;

      if (mod && e.shiftKey && (e.key.toLowerCase() === 'd' || e.code === 'KeyD')) {
        e.preventDefault();
        setDiagnosticsOpen((prev) => !prev);
        return;
      }

      if (mod && (e.key === '\\' || e.code === 'Backslash')) {
        e.preventDefault();
        const nextCollapsed = toggleSidebar();
        void settingsRepo.update({ railCollapsed: nextCollapsed });
        return;
      }

      if (mod && (e.key.toLowerCase() === 'k' || e.code === 'KeyK')) {
        e.preventDefault();
        setCommandPaletteOpen(!commandPaletteOpen);
        return;
      }

      if (mod && e.shiftKey && (e.key.toLowerCase() === 'z' || e.code === 'KeyZ')) {
        if (isTypingElement(e.target)) return;
        e.preventDefault();
        void redo();
        return;
      }

      if (mod && (e.key.toLowerCase() === 'z' || e.code === 'KeyZ')) {
        if (isTypingElement(e.target)) return;
        e.preventDefault();
        void undo();
        return;
      }

      if (e.altKey && (e.key.toLowerCase() === 'n' || e.code === 'KeyN')) {
        e.preventDefault();
        document.getElementById('quick-inbox-input')?.focus();
        return;
      }

      if (mod || e.altKey || isTypingElement(e.target)) return;

      if (e.key === '?' || e.key === '؟' || (e.shiftKey && e.code === 'Slash')) {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
      } else if (e.key.toLowerCase() === 'c' || e.code === 'KeyC') {
        e.preventDefault();
        openNewTaskInspector();
      } else if (e.key.toLowerCase() === 'f' || e.code === 'KeyF') {
        e.preventDefault();
        setActiveView(activeView === 'zen' ? 'today' : 'zen');
      } else if (e.key in SHORTCUT_VIEW_MAP) {
        e.preventDefault();
        setActiveView(SHORTCUT_VIEW_MAP[e.key]);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeView,
    commandPaletteOpen,
    openNewTaskInspector,
    redo,
    setActiveView,
    setCommandPaletteOpen,
    toggleSidebar,
    undo
  ]);

  if (!ready) {
    return (
      <div
        dir="rtl"
        lang="fa"
        className="min-h-screen bg-[#0B0C10] text-[#F5F7FA] flex items-center justify-center text-sm"
      >
        <span>
          در حال آماده‌سازی <bdi dir="ltr">ALTA</bdi>…
        </span>
      </div>
    );
  }

  return (
    <DirectionProvider dir="rtl">
      <MotionConfig reducedMotion={resolvedPerformanceMode === 'performance' ? 'always' : 'user'}>
        <TooltipProvider delayDuration={250}>
          <Profiler id={`view:${activeView}`} onRender={diagnostics.recordRender}>
            <AppShell onOpenShortcuts={() => setShortcutsOpen(true)}>
              <AppErrorBoundary scope="view" resetKey={activeView}>
                <Suspense fallback={<ViewFallbackSkeleton />}>
                  {activeView === 'today' && <TodayView />}
                  {activeView === 'weekly' && <WeeklyView />}
                  {activeView === 'monthly' && <MonthlyView />}
                  {activeView === 'eisenhower' && <EisenhowerView />}
                  {activeView === 'zen' && <ZenFocusView />}
                  {activeView === 'habits' && <HabitsView />}
                  {activeView === 'notes' && <DailyNotesView />}
                  {activeView === 'analytics' && <AnalyticsView />}
                </Suspense>
              </AppErrorBoundary>
            </AppShell>
          </Profiler>

          <TaskInspectorDrawer />
          <CommandPalette />

          <Suspense fallback={null}>
            {morningPlanOpen && <MorningPlanModal />}
            {shutdownOpen && <ShutdownRitualModal />}
            {settingsOpen && <SettingsModal onOpenDiagnostics={() => setDiagnosticsOpen(true)} />}
            {shortcutsOpen && (
              <ShortcutsModal open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
            )}
            {diagnosticsOpen && (
              <DiagnosticsPanel open={diagnosticsOpen} onClose={() => setDiagnosticsOpen(false)} />
            )}
          </Suspense>
        </TooltipProvider>
      </MotionConfig>
    </DirectionProvider>
  );
}

export default App;
