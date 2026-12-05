import { describe, expect, it } from 'vitest';
import { generateAdaptivePlanProposal } from '@/engines/intelligence/adaptivePlanner';
import { evaluateDeadlineRisks } from '@/engines/intelligence/deadlineEngine';
import { evaluateEnergyAlignment } from '@/engines/intelligence/energyEngine';
import { computeLifeBalance } from '@/engines/intelligence/lifeBalanceEngine';
import { defaultBreakdownProvider } from '@/engines/intelligence/taskBreakdown';
import { buildHistoricalDaySnapshot } from '@/engines/intelligence/timeMachineEngine';
import { generateWeeklyIntelligenceReport } from '@/engines/intelligence/weeklyReportEngine';
import type { Category, Habit, PomodoroLog, ProjectedTask, Task } from '@/types/models';

const CATS: Category[] = [
  { id: 'c1', name: 'کاری', color: '#3B82F6', icon: 'Code2', order: 1, createdAt: '', updatedAt: '' },
  { id: 'c2', name: 'ورزش', color: '#22C55E', icon: 'Dumbbell', order: 2, createdAt: '', updatedAt: '' },
  { id: 'c3', name: 'دانشگاهی', color: '#8B5CF6', icon: 'GraduationCap', order: 3, createdAt: '', updatedAt: '' }
];

function mkProj(partial: Partial<ProjectedTask>): ProjectedTask {
  return {
    id: partial.id ?? 'p1',
    masterId: partial.masterId ?? partial.id ?? 'p1',
    instanceDateISO: partial.instanceDateISO ?? '2026-12-05',
    isRecurring: false,
    title: partial.title ?? 'کار نمونه',
    description: '',
    categoryId: partial.categoryId ?? 'c1',
    projectId: null,
    subtasks: [],
    dateISO: '2026-12-05',
    isAllDay: false,
    startTime: null,
    endTime: null,
    estimatedMinutes: 60,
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
    createdAt: '',
    updatedAt: '',
    deletedAt: null,
    ...partial
  };
}

describe('Phase 4 Intelligence Engines', () => {
  it('1) adaptivePlanner proposes Before/After changes without mutating tasks', () => {
    const dayTasks = [
      mkProj({ id: 'a', priority: 'high', isTop3: true, estimatedMinutes: 120 }),
      mkProj({ id: 'b', priority: 'low', estimatedMinutes: 180 })
    ];
    const proposal = generateAdaptivePlanProposal({
      dayTasks,
      inboxTasks: [],
      dateISO: '2026-12-05',
      dailyCapacityHours: 2 // 120 mins -> overloaded with 300 mins
    });
    expect(proposal.beforeMinutes).toBe(300);
    expect(proposal.afterMinutes).toBeLessThanOrEqual(120);
    expect(proposal.changes.some((c) => c.kind === 'defer_tomorrow' && c.taskId === 'b')).toBe(true);
    expect(proposal.changes.some((c) => c.kind === 'schedule_slot' && c.taskId === 'a')).toBe(true);
    expect(dayTasks[1].dateISO).toBe('2026-12-05'); // pure proposal, never mutates input
  });

  it('2) energyEngine flags deep tasks scheduled at night as mismatch', () => {
    const mismatch = evaluateEnergyAlignment('deep', '20:30', []);
    expect(mismatch.alignment).toBe('mismatch');
    const optimal = evaluateEnergyAlignment('deep', '09:00', []);
    expect(optimal.alignment).toBe('optimal');
  });

  it('3) lifeBalanceEngine scores categories & identifies weakest pillar', () => {
    const tasks: Task[] = [
      mkProj({ id: 't1', categoryId: 'c1', dateISO: '2026-12-05', completed: true }),
      mkProj({ id: 't2', categoryId: 'c1', dateISO: '2026-12-04', completed: true })
    ];
    const logs: PomodoroLog[] = [
      { id: 'l1', taskId: 't1', categoryId: 'c1', dateISO: '2026-12-05', minutes: 60, createdAt: '', updatedAt: '', deletedAt: null }
    ];
    const report = computeLifeBalance({
      categories: CATS,
      tasks,
      habits: [],
      logs,
      todayISO: '2026-12-05'
    });
    expect(report.pillars).toHaveLength(3);
    expect(report.strongestPillar?.categoryId).toBe('c1');
    expect(report.weakestPillar?.score).toBe(0);
  });

  it('4) timeMachineEngine builds exact historical snapshot', () => {
    const habits: Habit[] = [
      { id: 'h1', title: 'ورزش', categoryId: 'c2', color: '#22C55E', targetDaysPerWeek: 3, completedDates: ['2026-12-01'], createdAt: '', updatedAt: '', deletedAt: null }
    ];
    const snap = buildHistoricalDaySnapshot({
      dateISO: '2026-12-01',
      tasks: [mkProj({ id: 't1', dateISO: '2026-12-01', completed: true })],
      habits,
      logs: [{ id: 'l1', taskId: null, categoryId: 'c1', dateISO: '2026-12-01', minutes: 50, createdAt: '', updatedAt: '', deletedAt: null }],
      note: null
    });
    expect(snap.completedCount).toBe(1);
    expect(snap.focusMinutes).toBe(50);
    expect(snap.completedHabits).toEqual(['ورزش']);
  });

  it('5) taskBreakdown produces domain-aware Persian subtasks behind TaskBreakdownProvider', async () => {
    const steps = await defaultBreakdownProvider.suggestSubtasks('مطالعه فصل الگوریتم‌ها');
    expect(steps.length).toBeGreaterThanOrEqual(3);
    expect(defaultBreakdownProvider.id).toBe('deterministic-persian-v1');
  });

  it('6) deadlineEngine detects critical overdue/unscheduled high priority tasks', () => {
    const risks = evaluateDeadlineRisks({
      tasks: [mkProj({ id: 'r1', dateISO: '2026-12-05', priority: 'high', startTime: null })],
      todayISO: '2026-12-05'
    });
    expect(risks[0]?.risk).toBe('critical');
  });

  it('7) weeklyReportEngine outputs accurate KPIs and valid Markdown', () => {
    const rep = generateWeeklyIntelligenceReport({
      tasks: [mkProj({ id: 'w1', dateISO: '2026-12-05', completed: true })],
      categories: CATS,
      habits: [],
      logs: [],
      todayISO: '2026-12-05'
    });
    expect(rep.completedCount).toBe(1);
    expect(rep.markdown).toContain('# گزارش هوشمند هفتگی ALTA');
  });
});
