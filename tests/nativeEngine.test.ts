import { describe, expect, it } from 'vitest';
import {
  analyzeScheduleBridge,
  computePixelYearBridge,
  getActiveEngineLabel,
  getActiveEngineMode,
  normalizePersianClient,
  searchWorkspaceBridge,
  signExportPayloadBridge,
  validateImportJsonBridge
} from '@/bridge/nativeEngine';
import type { PlannerBackupPayload, ProjectedTask } from '@/types/models';

describe('Dual-Runtime Native/Web Compute Engine Bridge', () => {
  it('detects browser Web Worker fallback mode cleanly when outside Tauri', () => {
    expect(getActiveEngineMode()).toBe('web-worker');
    expect(getActiveEngineLabel()).toBe('حالت Web Worker');
  });

  it('normalizes Arabic Yeh/Kaf, Persian digits, and ZWNJ identically to Rust engine spec', async () => {
    expect(normalizePersianClient('كتاب‌خواني ۱۲')).toBe('کتاب خوانی 12');

    const hits = await searchWorkspaceBridge(
      'كتاب 12',
      [
        {
          id: 't1',
          kind: 'task',
          title: 'کتاب‌خوانی روزانه ۱۲ صفحه',
          body: 'مطالعه متمرکز',
          tags: ['#مطالعه'],
          completed: false
        },
        {
          id: 't2',
          kind: 'task',
          title: 'تمرین ورزشی',
          body: '',
          tags: [],
          completed: false
        }
      ],
      10
    );
    expect(hits).toHaveLength(1);
    expect(hits[0]?.id).toBe('t1');
  });

  it('resolves side-by-side time blocks, conflicts, and pixel year scores consistently', async () => {
    const base: Omit<ProjectedTask, 'id' | 'masterId' | 'startTime' | 'endTime'> = {
      title: 'کار تست',
      description: '',
      categoryId: 'cat-1',
      projectId: null,
      subtasks: [],
      dateISO: '2026-12-03',
      instanceDateISO: '2026-12-03',
      isRecurring: false,
      isAllDay: false,
      estimatedMinutes: 120,
      actualMinutes: 0,
      priority: 'high',
      energyLevel: 'deep',
      isUrgent: true,
      isImportant: true,
      isTop3: true,
      timeOfDay: 'day',
      tags: [],
      locationOrLink: '',
      completed: false,
      completedAt: null,
      rolloverCount: 0,
      order: 0,
      rrule: null,
      recurrenceStartISO: null,
      recurrenceEndISO: null,
      completions: {},
      overrides: {},
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
      deletedAt: null
    };

    const analyzed = await analyzeScheduleBridge([
      { ...base, id: 'a', masterId: 'a', startTime: '09:00', endTime: '11:00' },
      { ...base, id: 'b', masterId: 'b', startTime: '10:00', endTime: '12:00' }
    ]);
    expect(analyzed.hasConflict).toBe(true);
    expect(analyzed.blocks[0]?.columnCount).toBe(2);
    expect(analyzed.freeGaps.length).toBeGreaterThan(0);

    const px = await computePixelYearBridge({
      yearStartISO: '2026-03-21',
      yearEndISO: '2027-03-20',
      taskCounts: { '2026-12-03': 2 },
      habits: [
        {
          id: 'h1',
          title: 'حالت آزمایشی',
          categoryId: 'cat-1',
          color: '#34d399',
          targetDaysPerWeek: 5,
          completedDates: ['2026-12-03', '2026-12-03'],
          createdAt: '2026-12-01T00:00:00Z',
          updatedAt: '2026-12-01T00:00:00Z'
        }
      ],
      logs: [
        {
          id: 'l1',
          taskId: 'a',
          categoryId: 'cat-1',
          dateISO: '2026-12-03',
          minutes: 25,
          createdAt: '2026-12-03T09:25:00Z',
          updatedAt: '2026-12-03T09:25:00Z'
        }
      ],
      notes: [
        {
          id: 'n1',
          dateISO: '2026-12-03',
          content: 'عالی',
          mood: 5,
          linkedTaskIds: [],
          createdAt: '2026-12-03T10:00:00Z',
          updatedAt: '2026-12-03T10:00:00Z'
        }
      ]
    });
    expect(px.scoreByISO['2026-12-03']).toBe(5);
    expect(px.moodByISO['2026-12-03']).toBe(5);
  });

  it('signs export payload and verifies it through Fail-Closed bridge cleanly', async () => {
    const payload: PlannerBackupPayload = {
      version: 3,
      exportedAt: '2026-12-03T10:00:00Z',
      categories: [
        {
          id: 'c1',
          name: 'فنی',
          color: '#38bdf8',
          icon: 'Code2',
          order: 0,
          createdAt: '2026-12-01T00:00:00Z',
          updatedAt: '2026-12-01T00:00:00Z'
        }
      ],
      projects: [],
      tasks: [],
      habits: [],
      dailyNotes: [],
      pomodoroLogs: [],
      smartFilters: [],
      settings: {
        id: 'singleton',
        theme: 'dark',
        density: 'comfortable',
        dailyCapacityHours: 7,
        pomodoroWorkMinutes: 25,
        pomodoroShortBreakMinutes: 5,
        pomodoroLongBreakMinutes: 15,
        ambientSound: 'silent',
        soundChimeEnabled: true,
        seededSampleData: true,
        updatedAt: '2026-12-01T00:00:00Z'
      }
    };

    const envelope = await signExportPayloadBridge(payload, 3);
    expect(envelope.app).toBe('ALTA');
    expect(envelope.sha256).toHaveLength(64);

    const verified = await validateImportJsonBridge(JSON.stringify(envelope));
    expect(verified.ok).toBe(true);
    expect(verified.integrityStatus).toBe('verified');
  });
});
