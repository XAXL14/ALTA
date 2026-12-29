import { useEffect, useState } from 'react';
import { Activity, AlertTriangle, Database, Gauge, RefreshCw, Trash2, X, Zap } from 'lucide-react';
import { Button } from '@/components/ui/primitives';
import { db } from '@/db/database';
import { useUndoStore } from '@/store/useUndoStore';
import { getActiveEngineLabel } from '@/bridge/nativeEngine';
import { diagnostics, type DiagnosticsSnapshot } from '@/utils/diagnostics';
import { toPersianDigits } from '@/utils/persianDigits';

interface EntityCounts {
  tasks: number;
  recurring: number;
  habits: number;
  notes: number;
  logs: number;
  storageUsedMB: string;
  jsHeapMB: string | null;
}

export function DiagnosticsPanel({
  open,
  onClose
}: {
  open: boolean;
  onClose: () => void;
}) {
  const pushToast = useUndoStore((s) => s.pushToast);
  const [snap, setSnap] = useState<DiagnosticsSnapshot>(() => diagnostics.getSnapshot());
  const [counts, setCounts] = useState<EntityCounts>({
    tasks: 0,
    recurring: 0,
    habits: 0,
    notes: 0,
    logs: 0,
    storageUsedMB: '۰',
    jsHeapMB: null
  });
  const [busyStress, setBusyStress] = useState(false);

  const fetchCounts = async (): Promise<EntityCounts> => {
    const [tasksTotal, recurringTotal, habitsTotal, notesTotal, logsTotal] = await Promise.all([
      db.tasks.filter((t) => !t.deletedAt).count(),
      db.tasks.filter((t) => !t.deletedAt && Boolean(t.rrule)).count(),
      db.habits.filter((h) => !h.deletedAt).count(),
      db.dailyNotes.filter((n) => !n.deletedAt).count(),
      db.pomodoroLogs.filter((l) => !l.deletedAt).count()
    ]);

    let storageUsedMB = 'نامشخص';
    if (navigator.storage && typeof navigator.storage.estimate === 'function') {
      try {
        const est = await navigator.storage.estimate();
        if (est.usage !== undefined) {
          storageUsedMB = `${(est.usage / (1024 * 1024)).toFixed(2)} MB`;
        }
      } catch {
        // Ignore storage estimate restriction
      }
    }

    const perfMem = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
    const jsHeapMB = perfMem ? `${(perfMem.usedJSHeapSize / (1024 * 1024)).toFixed(1)} MB` : null;

    return {
      tasks: tasksTotal,
      recurring: recurringTotal,
      habits: habitsTotal,
      notes: notesTotal,
      logs: logsTotal,
      storageUsedMB,
      jsHeapMB
    };
  };

  const refreshMetrics = async () => {
    setSnap(diagnostics.getSnapshot());
    setCounts(await fetchCounts());
  };

  useEffect(() => {
    if (!open) return;
    diagnostics.startMonitoring();
    void refreshMetrics();
    const id = setInterval(() => {
      setSnap(diagnostics.getSnapshot());
    }, 600);

    return () => {
      clearInterval(id);
    };
  }, [open]);

  if (!open) return null;

  const handleSeedStress = async () => {
    if (!import.meta.env.DEV) return;
    setBusyStress(true);
    try {
      const { seedStressDataset } = await import('@/dev/stressSeeder');
      const res = await seedStressDataset();
      pushToast(
        `${toPersianDigits(res.tasksInserted)} کار و ${toPersianDigits(res.rulesInserted)} قانون تکرار در ${toPersianDigits(res.durationMs)} میلی‌ثانیه تولید شد.`,
        'success'
      );
      await refreshMetrics();
    } finally {
      setBusyStress(false);
    }
  };

  const handleClearStress = async () => {
    if (!import.meta.env.DEV) return;
    setBusyStress(true);
    try {
      const { clearStressDataset } = await import('@/dev/stressSeeder');
      const res = await clearStressDataset();
      pushToast(
        `${toPersianDigits(res.removedCount)} رکورد تست فشار در ${toPersianDigits(res.durationMs)} میلی‌ثانیه پاکسازی شد.`,
        'info'
      );
      await refreshMetrics();
    } finally {
      setBusyStress(false);
    }
  };

  return (
    <div
      dir="rtl"
      lang="fa"
      className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <section
        onClick={(e) => e.stopPropagation()}
        aria-label="پنل عیب‌یابی و بنچمارک توسعه‌دهنده"
        className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl bento-elevated p-5 flex flex-col gap-4"
      >
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-[var(--border-hairline)]">
          <div className="flex items-center gap-2">
            <Activity className="w-5 h-5 text-[var(--accent-primary-ink)]" />
            <div>
              <h2 className="text-base font-bold">
                پنل تشخیص عملکرد توسعه‌دهنده (<bdi dir="ltr">Ctrl+Shift+D</bdi>)
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                پایش زندهٔ <bdi dir="ltr">FPS</bdi>، <bdi dir="ltr">React Profiler</bdi>، پرس‌وجوهای <bdi dir="ltr">Dexie</bdi> و حافظهٔ <bdi dir="ltr">IndexedDB</bdi>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" onClick={() => void refreshMetrics()}>
              <RefreshCw className="w-3.5 h-3.5" />
              به‌روزرسانی
            </Button>
            <Button size="sm" variant="ghost" onClick={() => diagnostics.reset()}>
              پاک‌کردن لاگ
            </Button>
            <button
              type="button"
              onClick={onClose}
              className="h-8 w-8 rounded-lg inline-flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              aria-label="بستن"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Live Telemetry KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] p-3">
            <div className="text-[11px] text-[var(--text-muted)] flex items-center gap-1">
              <Gauge className="w-3.5 h-3.5 text-emerald-400" />
              نرخ فریم (FPS)
            </div>
            <div className="text-xl font-extrabold tabular-nums mt-1 text-emerald-400">
              {toPersianDigits(snap.fps)} FPS
            </div>
            <div className="text-[10px] text-[var(--text-subtle)] tabular-nums">
              فریم‌های افتاده: {toPersianDigits(snap.droppedFrames)}
            </div>
          </div>

          <div className="rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] p-3">
            <div className="text-[11px] text-[var(--text-muted)] flex items-center gap-1">
              <Database className="w-3.5 h-3.5 text-sky-400" />
              رکوردهای IndexedDB
            </div>
            <div className="text-xl font-extrabold tabular-nums mt-1 text-sky-400">
              {toPersianDigits(counts.tasks)} کار
            </div>
            <div className="text-[10px] text-[var(--text-subtle)] tabular-nums">
              تکراری: {toPersianDigits(counts.recurring)} | عادت: {toPersianDigits(counts.habits)} | یادداشت: {toPersianDigits(counts.notes)}
            </div>
          </div>

          <div className="rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] p-3">
            <div className="text-[11px] text-[var(--text-muted)]">حجم ذخیره‌سازی / Heap</div>
            <div className="text-sm font-bold tabular-nums mt-1.5" dir="ltr">
              {counts.storageUsedMB}
            </div>
            <div className="text-[10px] text-[var(--text-subtle)] tabular-nums" dir="ltr">
              {counts.jsHeapMB ? `Heap: ${counts.jsHeapMB}` : 'Heap API unavailable'}
            </div>
          </div>

          <div className="rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] p-3">
            <div className="text-[11px] text-[var(--text-muted)]">موتور پردازش / تقویم</div>
            <div className="text-xs font-bold text-[var(--accent-primary-ink)] mt-1">
              {getActiveEngineLabel()}
            </div>
            <div className="text-[11px] font-bold tabular-nums mt-0.5" dir="ltr">
              Cal: {snap.calendarBuildMs}ms
            </div>
            <div className="text-[10px] text-[var(--text-subtle)] tabular-nums" dir="ltr">
              Engine: {snap.lastEngineMs || snap.workerComputeMs}ms ({snap.lastEngineOp})
            </div>
          </div>
        </div>

        {/* DEV-ONLY Stress Seeder */}
        {import.meta.env.DEV && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                <Zap className="w-4 h-4" />
                ابزار تست فشار (فقط در حالت توسعه <bdi dir="ltr">DEV</bdi>)
              </div>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                درج دسته‌ای ۵٬۰۰۰ کار و ۲۰۰ قانون تکرار در <bdi dir="ltr">IndexedDB</bdi> برای بنچمارک <bdi dir="ltr">6x CPU Throttle</bdi>
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="primary" disabled={busyStress} onClick={() => void handleSeedStress()}>
                تولید ۵٬۰۰۰ کار + ۲۰۰ قانون تکرار (تست فشار)
              </Button>
              <Button size="sm" variant="danger" disabled={busyStress} onClick={() => void handleClearStress()}>
                <Trash2 className="w-3.5 h-3.5" />
                پاکسازی داده تست فشار
              </Button>
            </div>
          </div>
        )}

        {/* React Profiler & Dexie Timings */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] p-3">
            <h3 className="text-xs font-bold mb-2">تله‌متری React Profiler</h3>
            {snap.renders.length === 0 ? (
              <p className="text-xs text-[var(--text-subtle)]">هنوز رندری ثبت نشده است.</p>
            ) : (
              <div className="max-h-52 overflow-y-auto text-[11px] tabular-nums" dir="ltr">
                <table className="w-full text-start">
                  <thead className="text-[var(--text-muted)] border-b border-[var(--border-hairline)]">
                    <tr>
                      <th className="py-1">ID</th>
                      <th>Cnt</th>
                      <th>Last</th>
                      <th>Max</th>
                      <th>Base</th>
                    </tr>
                  </thead>
                  <tbody>
                    {snap.renders.map((r) => (
                      <tr key={r.id} className="border-b border-[var(--border-hairline)]/50">
                        <td className="py-1 font-medium text-[var(--accent-primary-ink)]">{r.id}</td>
                        <td>{r.count}</td>
                        <td>{r.lastActualMs.toFixed(1)}ms</td>
                        <td>{r.maxActualMs.toFixed(1)}ms</td>
                        <td>{r.lastBaseMs.toFixed(1)}ms</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] p-3">
            <h3 className="text-xs font-bold mb-2">
              زمان اجرای پرس‌وجوهای <bdi dir="ltr">Dexie</bdi>
            </h3>
            {snap.queries.length === 0 ? (
              <p className="text-xs text-[var(--text-subtle)]">پرس‌وجویی ثبت نشده است.</p>
            ) : (
              <div className="max-h-52 overflow-y-auto flex flex-col gap-1 text-[11px] tabular-nums" dir="ltr">
                {snap.queries.map((q) => (
                  <div key={q.id} className="flex items-center justify-between border-b border-[var(--border-hairline)]/40 pb-1">
                    <span className="truncate text-[var(--text-secondary)]">{q.name}</span>
                    <span className="text-sky-300 shrink-0">
                      {q.durationMs}ms ({q.rowCount} rows)
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Captured Runtime Errors */}
        {snap.errors.length > 0 && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3">
            <h3 className="text-xs font-bold text-rose-300 flex items-center gap-1.5 mb-1.5">
              <AlertTriangle className="w-4 h-4" />
              خطاهای ثبت‌شده ({toPersianDigits(snap.errors.length)})
            </h3>
            <div className="max-h-32 overflow-y-auto flex flex-col gap-1 text-[11px]" dir="ltr">
              {snap.errors.map((err) => (
                <div key={err.id} className="text-rose-200">
                  [{err.timestamp}] {err.message}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
