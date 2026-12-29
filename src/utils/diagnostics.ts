export interface ProfilerEntry {
  id: string;
  count: number;
  lastActualMs: number;
  totalActualMs: number;
  maxActualMs: number;
  lastBaseMs: number;
  lastPhase: 'mount' | 'update' | 'nested-update';
}

export interface QueryTimingEntry {
  id: string;
  name: string;
  durationMs: number;
  rowCount: number;
  timestamp: string;
}

export interface RuntimeErrorEntry {
  id: string;
  message: string;
  source?: string;
  timestamp: string;
}

export interface DiagnosticsSnapshot {
  fps: number;
  droppedFrames: number;
  renders: ProfilerEntry[];
  queries: QueryTimingEntry[];
  errors: RuntimeErrorEntry[];
  calendarBuildMs: number;
  workerComputeMs: number;
  engineMode: 'rust-native' | 'web-worker';
  lastEngineOp: string;
  lastEngineMs: number;
}

class DiagnosticsTracker {
  private renderMap = new Map<string, ProfilerEntry>();
  private queryLog: QueryTimingEntry[] = [];
  private errorLog: RuntimeErrorEntry[] = [];
  private fps = 60;
  private droppedFrames = 0;
  private calendarBuildMs = 0;
  private workerComputeMs = 0;
  private engineMode: 'rust-native' | 'web-worker' =
    typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window ? 'rust-native' : 'web-worker';
  private lastEngineOp = 'idle';
  private lastEngineMs = 0;
  private rafId: number | null = null;
  private lastFrameTime = 0;
  private frameTimes: number[] = [];
  private listeners = new Set<() => void>();
  private installedErrorListeners = false;

  public startMonitoring(): void {
    if (typeof window === 'undefined') return;
    if (!this.installedErrorListeners) {
      this.installedErrorListeners = true;
      window.addEventListener('error', (ev) => {
        this.recordError(ev.message || 'Runtime error', ev.filename);
      });
      window.addEventListener('unhandledrejection', (ev) => {
        this.recordError(
          ev.reason instanceof Error ? ev.reason.message : String(ev.reason),
          'unhandledrejection'
        );
      });
    }

    if (this.rafId !== null) return;
    this.lastFrameTime = performance.now();
    const tick = (now: number) => {
      const delta = now - this.lastFrameTime;
      this.lastFrameTime = now;
      if (!document.hidden && delta > 0 && delta < 1000) {
        this.frameTimes.push(delta);
        if (this.frameTimes.length > 60) this.frameTimes.shift();
        if (delta > 34) {
          this.droppedFrames += Math.max(1, Math.floor(delta / 16.67) - 1);
        }
        const avg = this.frameTimes.reduce((s, d) => s + d, 0) / this.frameTimes.length;
        this.fps = Math.min(120, Math.round(1000 / Math.max(1, avg)));
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public stopMonitoring(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public recordRender = (
    id: string,
    phase: 'mount' | 'update' | 'nested-update',
    actualDuration: number,
    baseDuration: number
  ): void => {
    const existing = this.renderMap.get(id);
    if (existing) {
      existing.count += 1;
      existing.lastActualMs = actualDuration;
      existing.totalActualMs += actualDuration;
      existing.maxActualMs = Math.max(existing.maxActualMs, actualDuration);
      existing.lastBaseMs = baseDuration;
      existing.lastPhase = phase;
    } else {
      this.renderMap.set(id, {
        id,
        count: 1,
        lastActualMs: actualDuration,
        totalActualMs: actualDuration,
        maxActualMs: actualDuration,
        lastBaseMs: baseDuration,
        lastPhase: phase
      });
    }
  };

  public recordQuery(name: string, durationMs: number, rowCount: number): void {
    this.queryLog.unshift({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      durationMs: Number(durationMs.toFixed(2)),
      rowCount,
      timestamp: new Date().toLocaleTimeString('en-GB')
    });
    if (this.queryLog.length > 40) {
      this.queryLog.length = 40;
    }
  }

  public recordCalendarMs(ms: number): void {
    this.calendarBuildMs = Number(ms.toFixed(2));
  }

  public recordWorkerMs(ms: number): void {
    this.workerComputeMs = Number(ms.toFixed(2));
  }

  public recordEngineCall(mode: 'rust-native' | 'web-worker', op: string, ms: number): void {
    this.engineMode = mode;
    this.lastEngineOp = op;
    this.lastEngineMs = Number(ms.toFixed(2));
    if (mode === 'web-worker') {
      this.workerComputeMs = this.lastEngineMs;
    }
  }

  public recordError(message: string, source?: string): void {
    this.errorLog.unshift({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      message,
      source,
      timestamp: new Date().toLocaleTimeString('en-GB')
    });
    if (this.errorLog.length > 30) {
      this.errorLog.length = 30;
    }
    this.notify();
  }

  public getSnapshot(): DiagnosticsSnapshot {
    return {
      fps: this.fps,
      droppedFrames: this.droppedFrames,
      renders: Array.from(this.renderMap.values()).sort((a, b) => b.totalActualMs - a.totalActualMs),
      queries: [...this.queryLog],
      errors: [...this.errorLog],
      calendarBuildMs: this.calendarBuildMs,
      workerComputeMs: this.workerComputeMs,
      engineMode: this.engineMode,
      lastEngineOp: this.lastEngineOp,
      lastEngineMs: this.lastEngineMs
    };
  }

  public reset(): void {
    this.renderMap.clear();
    this.queryLog = [];
    this.errorLog = [];
    this.droppedFrames = 0;
    this.notify();
  }

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(): void {
    for (const fn of this.listeners) fn();
  }
}

export const diagnostics = new DiagnosticsTracker();

export async function measureDbQuery<T>(
  name: string,
  fn: () => Promise<T>
): Promise<T> {
  const t0 = performance.now();
  const res = await fn();
  const elapsed = performance.now() - t0;
  const count = Array.isArray(res) ? res.length : res ? 1 : 0;
  diagnostics.recordQuery(name, elapsed, count);
  return res;
}
