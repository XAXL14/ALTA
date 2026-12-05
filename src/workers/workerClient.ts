import {
  computeAnalyticsBundle,
  computeRangeProjections,
  type AnalyticsBundleResult
} from '@/engines/analyticsEngine';
import type { Category, Habit, PomodoroLog, ProjectedTask, Task } from '@/types/models';
import { diagnostics } from '@/utils/diagnostics';
import type { WorkerResponse } from '@/workers/analytics.worker';

let workerInstance: Worker | null = null;
let nextRequestId = 1;
const pending = new Map<
  number,
  { resolve: (value: unknown) => void; reject: (reason?: unknown) => void }
>();

function getWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (!workerInstance) {
    try {
      workerInstance = new Worker(new URL('./analytics.worker.ts', import.meta.url), {
        type: 'module'
      });
      workerInstance.onmessage = (ev: MessageEvent<WorkerResponse>) => {
        const msg = ev.data;
        const entry = pending.get(msg.id);
        if (!entry) return;
        pending.delete(msg.id);
        if (msg.ok) {
          diagnostics.recordWorkerMs(msg.durationMs);
          entry.resolve(msg.result);
        } else {
          entry.reject(new Error(msg.error));
        }
      };
      workerInstance.onerror = () => {
        for (const [, entry] of pending.entries()) {
          entry.reject(new Error('Analytics Web Worker error'));
        }
        pending.clear();
        workerInstance = null;
      };
    } catch {
      return null;
    }
  }
  return workerInstance;
}

function invokeWorker<T>(type: string, payload: unknown, fallback: () => T): Promise<T> {
  const worker = getWorker();
  if (!worker) {
    const t0 = performance.now();
    const out = fallback();
    diagnostics.recordWorkerMs(Math.round((performance.now() - t0) * 10) / 10);
    return Promise.resolve(out);
  }
  const id = nextRequestId++;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, {
      resolve: (v) => resolve(v as T),
      reject
    });
    worker.postMessage({ id, type, payload });
  }).catch(() => {
    const t0 = performance.now();
    const out = fallback();
    diagnostics.recordWorkerMs(Math.round((performance.now() - t0) * 10) / 10);
    return out;
  });
}

export async function runWorkerProjectRange(
  tasks: Task[],
  startISO: string,
  endISO: string
): Promise<Map<string, ProjectedTask[]>> {
  const entries = await invokeWorker<Array<[string, ProjectedTask[]]>>(
    'projectRange',
    { tasks, startISO, endISO },
    () => computeRangeProjections({ tasks, startISO, endISO })
  );
  return new Map(entries);
}

export async function runWorkerAnalytics(params: {
  tasks: Task[];
  categories: Category[];
  habits: Habit[];
  logs: PomodoroLog[];
  todayISO: string;
  rangeDays?: number;
}): Promise<AnalyticsBundleResult> {
  return invokeWorker<AnalyticsBundleResult>('computeAnalytics', params, () =>
    computeAnalyticsBundle(params)
  );
}
