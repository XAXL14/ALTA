import { describe, expect, it } from 'vitest';
import {
  calculateCurrentStreak,
  calculateLongestStreak,
  computePeriodComparison,
  getHabitStats
} from '@/engines/habitEngine';
import {
  buildRRuleString,
  getProjectedTasksForDate,
  getProjectedTasksForRange,
  parseRRuleSummary
} from '@/engines/recurrenceEngine';
import type { Habit, Task } from '@/types/models';

function makeTask(partial: Partial<Task>): Task {
  return {
    id: partial.id ?? 't1',
    title: partial.title ?? 'تست',
    description: '',
    categoryId: partial.categoryId ?? 'c1',
    projectId: null,
    subtasks: [],
    dateISO: partial.dateISO === undefined ? '2026-12-05' : partial.dateISO,
    isAllDay: false,
    startTime: null,
    endTime: null,
    estimatedMinutes: 30,
    actualMinutes: 0,
    priority: 'medium',
    energyLevel: 'medium',
    isUrgent: false,
    isImportant: true,
    isTop3: false,
    timeOfDay: 'day',
    tags: [],
    locationOrLink: '',
    completed: false,
    completedAt: null,
    rolloverCount: 0,
    order: 1,
    rrule: null,
    recurrenceStartISO: null,
    recurrenceEndISO: null,
    completions: {},
    overrides: {},
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    deletedAt: null,
    ...partial
  };
}

describe('Recurrence Projection & Dynamic Habit Engine', () => {
  it('builds/parses RFC 5545 rules and preserves single master + per-date completions/overrides', () => {
    const rrule = buildRRuleString({ freq: 'WEEKLY', byDays: ['SA', 'MO'] });
    expect(rrule).toContain('FREQ=WEEKLY');
    expect(parseRRuleSummary(rrule)).toMatchObject({ freq: 'WEEKLY', byDays: ['SA', 'MO'] });

    const master = makeTask({
      id: 'rec-1',
      rrule,
      dateISO: '2026-12-05',
      recurrenceStartISO: '2026-12-05',
      completions: { '2026-12-05': true },
      overrides: {
        '2026-12-07': { skipped: true }, // skip Monday
        '2026-12-08': { dateISO: '2026-12-08', skipped: false } // moved to Tuesday
      }
    });

    const map = getProjectedTasksForRange([master], '2026-12-05', '2026-12-09');
    expect(map.get('2026-12-05')).toHaveLength(1);
    expect(map.get('2026-12-05')?.[0].completed).toBe(true);
    expect(map.get('2026-12-07')).toHaveLength(0);
    expect(map.get('2026-12-08')).toHaveLength(1);
    expect(map.get('2026-12-08')?.[0].completed).toBe(false);

    const sat = getProjectedTasksForDate([master], '2026-12-05');
    expect(sat[0].masterId).toBe('rec-1');
  });

  it('computes dynamic current & longest habit streaks from completedDates[]', () => {
    const habit: Habit = {
      id: 'h1',
      title: 'مطالعه روزانه',
      categoryId: 'c1',
      color: '#22C55E',
      targetDaysPerWeek: 5,
      completedDates: ['2026-11-28', '2026-11-29', '2026-12-03', '2026-12-04', '2026-12-05'],
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
      deletedAt: null
    };

    expect(calculateCurrentStreak(habit.completedDates, '2026-12-05')).toBe(3);
    expect(calculateLongestStreak(habit.completedDates)).toBe(3);
    expect(getHabitStats(habit, '2026-12-05').last7Completed).toBe(4);
    expect(getHabitStats(habit, '2026-12-05').weeklyProgressPct).toBe(80);
    // Yesterday-pending continuation check
    expect(calculateCurrentStreak(['2026-12-03', '2026-12-04'], '2026-12-05')).toBe(2);
    expect(calculateCurrentStreak(['2026-12-02'], '2026-12-05')).toBe(0);
  });

  it('computes two-period heatmap deltas accurately', () => {
    const tasks = [
      makeTask({ id: 't1', dateISO: '2026-12-05', completed: true }),
      makeTask({ id: 't2', dateISO: '2026-12-04', completed: true }),
      makeTask({ id: 't3', dateISO: '2026-11-01', completed: true })
    ];
    const cmp = computePeriodComparison([], tasks, [], '2026-12-05', 30);
    expect(cmp.currentActivities).toBe(2);
    expect(cmp.previousActivities).toBe(1);
    expect(cmp.deltaPct).toBe(100);
  });
});
