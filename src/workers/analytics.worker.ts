import {
  computeAnalyticsBundle,
  computeRangeProjections
} from '@/engines/analyticsEngine';
import type { Category, Habit, PomodoroLog, Task } from '@/types/models';

export type WorkerRequest =
  | {
      id: number;
      type: 'projectRange';
      payload: { tasks: Task[]; startISO: string; endISO: string };
    }
  | {
      id: number;
      type: 'computeAnalytics';
      payload: {
        tasks: Task[];
        categories: Category[];
        habits: Habit[];
        logs: PomodoroLog[];
        todayISO: string;
        rangeDays?: number;
      };
    };

export type WorkerResponse =
  | { id: number; ok: true; durationMs: number; result: unknown }
  | { id: number; ok: false; error: string };

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { id, type, payload } = event.data;
  const t0 = performance.now();
  try {
    let result: unknown;
    if (type === 'projectRange') {
      result = computeRangeProjections(payload);
    } else if (type === 'computeAnalytics') {
      result = computeAnalyticsBundle(payload);
    } else {
      throw new Error(`Unknown worker request type: ${String(type)}`);
    }
    const res: WorkerResponse = {
      id,
      ok: true,
      durationMs: Math.round((performance.now() - t0) * 10) / 10,
      result
    };
    self.postMessage(res);
  } catch (err) {
    const res: WorkerResponse = {
      id,
      ok: false,
      error: err instanceof Error ? err.message : 'Worker execution failed'
    };
    self.postMessage(res);
  }
};
