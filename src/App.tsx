import { Profiler, useEffect, useState } from 'react';
import { DirectionProvider } from '@radix-ui/react-direction';
import { CommandPalette } from '@/components/common/CommandPalette';
import { DiagnosticsPanel } from '@/components/diagnostics/DiagnosticsPanel';
import { AppShell } from '@/components/layout/AppShell';
import { MorningPlanModal, ShutdownRitualModal } from '@/components/task/RitualModals';
import { TaskInspectorDrawer } from '@/components/task/TaskInspectorDrawer';
import { TooltipProvider } from '@/components/ui/primitives';
import { AnalyticsView } from '@/components/views/AnalyticsView';
import { DailyNotesView } from '@/components/views/DailyNotesView';
import { EisenhowerView } from '@/components/views/EisenhowerView';
import { HabitsView } from '@/components/views/HabitsView';
import { MonthlyView } from '@/components/views/MonthlyView';
import { SettingsModal } from '@/components/views/SettingsModal';
import { TodayView } from '@/components/views/TodayView';
import { WeeklyView } from '@/components/views/WeeklyView';
import { ZenFocusView } from '@/components/views/ZenFocusView';
import { settingsRepo } from '@/db/repositories/exportImportRepo';
import { seedInitialDatabaseIfEmpty } from '@/db/seed';
import { runAutoRollover } from '@/engines/rolloverEngine';
import { useAppStore } from '@/store/useAppStore';
import type { AppView } from '@/types/models';
import { diagnostics } from '@/utils/diagnostics';
import { getTodayISO } from '@/utils/jalaliDate';
import { toPersianDigits } from '@/utils/persianDigits';

const SHORTCUT_VIEW_MAP: Record<string, AppView> = {
  '1': 'today',
  '2': 'weekly',
  '3': 'monthly',
  '4': 'eisenhower',
  '5': 'zen',
  '6': 'habits'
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

export function App() {
  const [ready, setReady] = useState(false);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);

  const activeView = useAppStore((s) => s.activeView);
  const setActiveView = useAppStore((s) => s.setActiveView);
  const setTheme = useAppStore((s) => s.setTheme);
  const setDensity = useAppStore((s) => s.setDensity);
  const syncPomodoroSettings = useAppStore((s) => s.syncPomodoroSettings);
  const tickPomodoro = useAppStore((s) => s.tickPomodoro);
  const pomoStatus = useAppStore((s) => s.pomoStatus);
  const setCommandPaletteOpen = useAppStore((s) => s.setCommandPaletteOpen);
  const commandPaletteOpen = useAppStore((s) => s.commandPaletteOpen);
  const openNewTaskInspector = useAppStore((s) => s.openNewTaskInspector);
  const undo = useAppStore((s) => s.undo);
  const redo = useAppStore((s) => s.redo);
  const pushToast = useAppStore((s) => s.pushToast);

  // Boot sequence: seed -> auto-rollover -> hydrate settings
  useEffect(() => {
    let cancelled = false;
    (async () => {
      await seedInitialDatabaseIfEmpty();
      const rolledOverCount = await runAutoRollover(getTodayISO());
      const settings = await settingsRepo.get();
      if (cancelled) return;

      setTheme(settings.theme);
      setDensity(settings.density);
      syncPomodoroSettings({
        work: settings.pomodoroWorkMinutes,
        shortBreak: settings.pomodoroShortBreakMinutes,
        longBreak: settings.pomodoroLongBreakMinutes,
        ambient: settings.ambientSound,
        chime: settings.soundChimeEnabled
      });

      if (rolledOverCount > 0) {
        pushToast(
          `${toPersianDigits(rolledOverCount)} کار معوقه به برنامه امروز منتقل شد.`,
          'warning'
        );
      }

      setReady(true);
    })();

    return () => {
      cancelled = true;
    };
  }, [pushToast, setDensity, setTheme, syncPomodoroSettings]);

  // Drift-free Pomodoro interval
  useEffect(() => {
    if (pomoStatus !== 'running') return;
    const id = setInterval(() => {
      void tickPomodoro();
    }, 250);
    return () => clearInterval(id);
  }, [pomoStatus, tickPomodoro]);

  // Global keyboard shortcuts (Ctrl+Shift+D, Ctrl+K, Ctrl+Z, Ctrl+Shift+Z, C, F, 1-6)
  useEffect(() => {
    diagnostics.startMonitoring();
    const handleKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;

      if (mod && e.shiftKey && (e.key.toLowerCase() === 'd' || e.code === 'KeyD')) {
        e.preventDefault();
        setDiagnosticsOpen((prev) => !prev);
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

      if (e.key.toLowerCase() === 'c' || e.code === 'KeyC') {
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
    undo
  ]);

  if (!ready) {
    return (
      <div className="min-h-screen bg-[#000000] text-[#fafafa] flex items-center justify-center text-sm tracking-wide">
        ALTA — در حال آماده‌سازی...
      </div>
    );
  }

  return (
    <DirectionProvider dir="rtl">
      <TooltipProvider delayDuration={250}>
        <Profiler id={`view:${activeView}`} onRender={diagnostics.recordRender}>
          <AppShell>
            {activeView === 'today' && <TodayView />}
            {activeView === 'weekly' && <WeeklyView />}
            {activeView === 'monthly' && <MonthlyView />}
            {activeView === 'eisenhower' && <EisenhowerView />}
            {activeView === 'zen' && <ZenFocusView />}
            {activeView === 'habits' && <HabitsView />}
            {activeView === 'notes' && <DailyNotesView />}
            {activeView === 'analytics' && <AnalyticsView />}
          </AppShell>
        </Profiler>

        <TaskInspectorDrawer />
        <CommandPalette />
        <MorningPlanModal />
        <ShutdownRitualModal />
        <SettingsModal onOpenDiagnostics={() => setDiagnosticsOpen(true)} />
        <DiagnosticsPanel open={diagnosticsOpen} onClose={() => setDiagnosticsOpen(false)} />
      </TooltipProvider>
    </DirectionProvider>
  );
}

export default App;
