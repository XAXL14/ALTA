import type { ProjectedTask } from '@/types/models';

export const TIMELINE_START_MINUTES = 6 * 60; // 06:00
export const TIMELINE_END_MINUTES = 24 * 60; // 24:00 (covers 23:30+ cleanly)
export const HOUR_HEIGHT_PX = 64;

export interface PositionedTimeBlock {
  task: ProjectedTask;
  startMinutes: number;
  endMinutes: number;
  columnIndex: number;
  columnCount: number;
}

export interface FreeTimeGap {
  startMinutes: number;
  endMinutes: number;
  durationMinutes: number;
  startTime: string;
  endTime: string;
}

export function timeStringToMinutes(hhmm: string | null | undefined): number | null {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return null;
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  return h * 60 + m;
}

export function minutesToTimeString(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function snapMinutesTo15(totalMinutes: number): number {
  return Math.round(totalMinutes / 15) * 15;
}

/**
 * Computes collision-free side-by-side column geometry for overlapping time-blocked tasks.
 */
export function computeSideBySideTimeBlocks(tasks: ProjectedTask[]): PositionedTimeBlock[] {
  const rawEvents = tasks
    .filter((t) => !t.isAllDay && Boolean(t.startTime))
    .map((task) => {
      const startRaw = timeStringToMinutes(task.startTime);
      if (startRaw === null) return null;
      const endRaw = task.endTime
        ? timeStringToMinutes(task.endTime)
        : startRaw + Math.max(15, task.estimatedMinutes || 30);

      const startMinutes = Math.max(TIMELINE_START_MINUTES, startRaw);
      const endMinutes = Math.max(
        startMinutes + 15,
        Math.min(TIMELINE_END_MINUTES, endRaw ?? startMinutes + 30)
      );
      return { task, startMinutes, endMinutes };
    })
    .filter((ev): ev is { task: ProjectedTask; startMinutes: number; endMinutes: number } => ev !== null)
    .sort((a, b) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes);

  const clusters: Array<Array<{ task: ProjectedTask; startMinutes: number; endMinutes: number; columnIndex: number }>> = [];
  let currentCluster: Array<{ task: ProjectedTask; startMinutes: number; endMinutes: number; columnIndex: number }> = [];
  let clusterMaxEnd = -1;

  for (const ev of rawEvents) {
    if (currentCluster.length === 0 || ev.startMinutes < clusterMaxEnd) {
      currentCluster.push({ ...ev, columnIndex: 0 });
      clusterMaxEnd = Math.max(clusterMaxEnd, ev.endMinutes);
    } else {
      clusters.push(currentCluster);
      currentCluster = [{ ...ev, columnIndex: 0 }];
      clusterMaxEnd = ev.endMinutes;
    }
  }
  if (currentCluster.length > 0) {
    clusters.push(currentCluster);
  }

  const result: PositionedTimeBlock[] = [];
  for (const cluster of clusters) {
    const columnEnds: number[] = [];
    for (const item of cluster) {
      let col = columnEnds.findIndex((colEnd) => colEnd <= item.startMinutes);
      if (col === -1) {
        col = columnEnds.length;
        columnEnds.push(item.endMinutes);
      } else {
        columnEnds[col] = item.endMinutes;
      }
      item.columnIndex = col;
    }
    const columnCount = Math.max(1, columnEnds.length);
    for (const item of cluster) {
      result.push({
        task: item.task,
        startMinutes: item.startMinutes,
        endMinutes: item.endMinutes,
        columnIndex: item.columnIndex,
        columnCount
      });
    }
  }

  return result;
}

/**
 * Finds contiguous unscheduled gaps >= minGapMinutes between 08:00 and 22:00
 * (or across occupied intervals) to show interactive "۴۵ دقیقه زمان خالی +" pills.
 */
export function computeFreeTimeGaps(
  blocks: PositionedTimeBlock[],
  windowStartMinutes = 8 * 60,
  windowEndMinutes = 22 * 60,
  minGapMinutes = 30
): FreeTimeGap[] {
  const occupied = blocks
    .map((b) => ({
      start: Math.max(windowStartMinutes, b.startMinutes),
      end: Math.min(windowEndMinutes, b.endMinutes)
    }))
    .filter((iv) => iv.end > iv.start)
    .sort((a, b) => a.start - b.start);

  const merged: Array<{ start: number; end: number }> = [];
  for (const iv of occupied) {
    const prev = merged[merged.length - 1];
    if (!prev || iv.start > prev.end) {
      merged.push({ ...iv });
    } else {
      prev.end = Math.max(prev.end, iv.end);
    }
  }

  const gaps: FreeTimeGap[] = [];
  let cursor = windowStartMinutes;

  for (const iv of merged) {
    if (iv.start - cursor >= minGapMinutes) {
      gaps.push({
        startMinutes: cursor,
        endMinutes: iv.start,
        durationMinutes: iv.start - cursor,
        startTime: minutesToTimeString(cursor),
        endTime: minutesToTimeString(iv.start)
      });
    }
    cursor = Math.max(cursor, iv.end);
  }

  if (windowEndMinutes - cursor >= minGapMinutes) {
    gaps.push({
      startMinutes: cursor,
      endMinutes: windowEndMinutes,
      durationMinutes: windowEndMinutes - cursor,
      startTime: minutesToTimeString(cursor),
      endTime: minutesToTimeString(windowEndMinutes)
    });
  }

  return gaps;
}

export function findTimeConflict(
  candidateTaskId: string | null,
  dateISO: string | null,
  startTime: string | null,
  endTime: string | null,
  dayTasks: ProjectedTask[]
): ProjectedTask | null {
  if (!dateISO || !startTime || !endTime) return null;
  const s = timeStringToMinutes(startTime);
  const e = timeStringToMinutes(endTime);
  if (s === null || e === null || e <= s) return null;

  for (const other of dayTasks) {
    if (other.id === candidateTaskId || other.masterId === candidateTaskId) continue;
    if (other.isAllDay || !other.startTime) continue;
    const os = timeStringToMinutes(other.startTime);
    const oe = timeStringToMinutes(other.endTime) ?? (os !== null ? os + (other.estimatedMinutes || 30) : null);
    if (os === null || oe === null) continue;
    if (s < oe && e > os) {
      return other;
    }
  }
  return null;
}
