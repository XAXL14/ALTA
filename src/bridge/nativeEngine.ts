import {
  SUPPORTED_EXPORT_SCHEMA_VERSION,
  validateImportJsonStrict,
  type GatekeeperIssue,
  type ImportValidationResult,
  type SignedExportEnvelope
} from '@/db/importGatekeeper';
import { computeCanonicalSha256 } from '@/db/canonicalSha256';
import {
  computeFreeTimeGaps,
  computeSideBySideTimeBlocks,
  findTimeConflict,
  type FreeTimeGap,
  type PositionedTimeBlock
} from '@/engines/timeBlockLayout';
import type { DailyNote, Habit, PlannerBackupPayload, PomodoroLog, ProjectedTask } from '@/types/models';
import { diagnostics } from '@/utils/diagnostics';
import { toEnglishDigits } from '@/utils/persianDigits';
import { isTauri } from '@/utils/platform';

export type ComputeEngineMode = 'rust-native' | 'web-worker';

export function getActiveEngineMode(): ComputeEngineMode {
  return isTauri() ? 'rust-native' : 'web-worker';
}

export function getActiveEngineLabel(): string {
  return isTauri() ? 'موتور بومی Rust فعال' : 'حالت Web Worker';
}

interface RustValidationReport {
  ok: boolean;
  integrityStatus: 'verified' | 'unsigned-valid' | 'rejected';
  durationMs: number;
  summary: {
    tasksCount: number;
    categoriesCount: number;
    projectsCount: number;
    habitsCount: number;
    notesCount: number;
    logsCount: number;
    smartFiltersCount: number;
    signedEnvelope: boolean;
    computedSha256: string | null;
    expectedSha256: string | null;
  };
  issues: Array<{
    code: string;
    severity: 'security' | 'technical';
    path: string;
    messageFa: string;
  }>;
}

export function normalizePersianClient(input: string): string {
  return toEnglishDigits(input)
    .replace(/[\u064A\u0649\u0626]/g, 'ی')
    .replace(/\u0643/g, 'ک')
    .replace(/\u0629/g, 'ه')
    .replace(/\u0624/g, 'و')
    .replace(/[\u0622\u0623\u0625]/g, 'ا')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[\u200C\u200D]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export async function signExportPayloadBridge(
  data: PlannerBackupPayload,
  schemaVersion = SUPPORTED_EXPORT_SCHEMA_VERSION
): Promise<SignedExportEnvelope> {
  const exportedAt = data.exportedAt || new Date().toISOString();
  if (isTauri()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const res = await invoke<SignedExportEnvelope>('sign_export_json_native', {
        data,
        schemaVersion,
        exportedAt
      });
      diagnostics.recordEngineCall('rust-native', 'sign_export_json_native', 0.5);
      return res;
    } catch {
      // Fall back transparently to deterministic TypeScript SHA-256 parity signer
    }
  }

  const t0 = performance.now();
  const sha256 = computeCanonicalSha256(data);
  diagnostics.recordEngineCall(
    'web-worker',
    'signExportCanonicalSha256',
    Number((performance.now() - t0).toFixed(2))
  );
  return {
    app: 'ALTA',
    schemaVersion,
    exportedAt,
    sha256,
    data
  };
}

export async function validateImportJsonBridge(
  rawText: string
): Promise<ImportValidationResult> {
  if (isTauri()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const nativeRep = await invoke<RustValidationReport>('validate_import_json_native', {
        rawText
      });
      diagnostics.recordEngineCall(
        'rust-native',
        'validate_import_json_native',
        Number(nativeRep.durationMs.toFixed(2))
      );

      if (!nativeRep.ok) {
        return {
          ok: false,
          integrityStatus: 'rejected',
          engine: 'rust-native',
          durationMs: Number(nativeRep.durationMs.toFixed(2)),
          summary: nativeRep.summary,
          issues: nativeRep.issues as GatekeeperIssue[],
          payload: null
        };
      }

      // Extract strongly-typed payload via identical strict parser after Rust security approval
      const hydrated = validateImportJsonStrict(rawText);
      if (!hydrated.ok) {
        return hydrated;
      }
      return {
        ...hydrated,
        engine: 'rust-native',
        durationMs: Number(nativeRep.durationMs.toFixed(2)),
        integrityStatus: nativeRep.integrityStatus
      };
    } catch (err) {
      // Fail-closed rule: if native gatekeeper errors on invocation, still run strict fail-closed TS validator
      const fallback = validateImportJsonStrict(rawText);
      if (fallback.ok && err instanceof Error) {
        diagnostics.recordError(`Rust json_guard fallback: ${err.message}`);
      }
      return fallback;
    }
  }

  const tsRes = validateImportJsonStrict(rawText);
  diagnostics.recordEngineCall('web-worker', 'validateImportJsonStrict', tsRes.durationMs);
  return tsRes;
}

export interface SearchCandidateInput {
  id: string;
  kind: 'task' | 'project' | 'habit' | 'note';
  title: string;
  body: string;
  tags: string[];
  completed: boolean;
}

export interface SearchCandidateHit {
  id: string;
  kind: 'task' | 'project' | 'habit' | 'note';
  score: number;
}

export async function searchWorkspaceBridge(
  query: string,
  items: SearchCandidateInput[],
  limit = 40
): Promise<SearchCandidateHit[]> {
  if (!query.trim()) return [];
  if (isTauri()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const res = await invoke<{
        durationMs: number;
        hits: SearchCandidateHit[];
      }>('search_workspace_native', {
        request: { query, items, limit }
      });
      diagnostics.recordEngineCall('rust-native', 'search_workspace_native', res.durationMs);
      return res.hits;
    } catch {
      // Fall back safely to TS Persian search
    }
  }

  const t0 = performance.now();
  const qNorm = normalizePersianClient(query);
  const tokens = qNorm.split(' ').filter(Boolean);
  const hits: SearchCandidateHit[] = [];

  for (const item of items) {
    const title = normalizePersianClient(item.title);
    const body = normalizePersianClient(item.body);
    const tags = normalizePersianClient(item.tags.join(' '));
    let score = 0;
    let allMatch = true;

    for (const tok of tokens) {
      let matched = false;
      if (title === tok) {
        score += 120;
        matched = true;
      } else if (title.startsWith(tok)) {
        score += 80;
        matched = true;
      } else if (title.includes(tok)) {
        score += 55;
        matched = true;
      }
      if (tags.includes(tok)) {
        score += 45;
        matched = true;
      }
      if (body.includes(tok)) {
        score += 20;
        matched = true;
      }
      if (!matched) {
        allMatch = false;
        break;
      }
    }

    if (allMatch && score > 0) {
      if (!item.completed) score += 8;
      hits.push({ id: item.id, kind: item.kind, score });
    }
  }

  hits.sort((a, b) => b.score - a.score);
  const sliced = hits.slice(0, limit);
  diagnostics.recordEngineCall(
    'web-worker',
    'searchWorkspaceTS',
    Number((performance.now() - t0).toFixed(2))
  );
  return sliced;
}

export async function analyzeScheduleBridge(
  tasks: ProjectedTask[]
): Promise<{
  blocks: PositionedTimeBlock[];
  freeGaps: FreeTimeGap[];
  hasConflict: boolean;
}> {
  if (isTauri()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const res = await invoke<{
        durationMs: number;
        blocks: Array<{
          id: string;
          startMinutes: number;
          endMinutes: number;
          columnIndex: number;
          columnCount: number;
        }>;
        freeGaps: FreeTimeGap[];
        conflictPairs: Array<[string, string]>;
      }>('analyze_schedule_native', {
        tasks: tasks.map((t) => ({
          id: t.id,
          isAllDay: t.isAllDay,
          startTime: t.startTime,
          endTime: t.endTime,
          estimatedMinutes: t.estimatedMinutes
        }))
      });
      diagnostics.recordEngineCall('rust-native', 'analyze_schedule_native', res.durationMs);
      const taskMap = new Map(tasks.map((t) => [t.id, t]));
      const blocks: PositionedTimeBlock[] = res.blocks
        .map((b) => {
          const task = taskMap.get(b.id);
          return task
            ? {
                task,
                startMinutes: b.startMinutes,
                endMinutes: b.endMinutes,
                columnIndex: b.columnIndex,
                columnCount: b.columnCount
              }
            : null;
        })
        .filter((x): x is PositionedTimeBlock => x !== null);
      return { blocks, freeGaps: res.freeGaps, hasConflict: res.conflictPairs.length > 0 };
    } catch {
      // Fallback to TS layout solver
    }
  }

  const blocks = computeSideBySideTimeBlocks(tasks);
  const freeGaps = computeFreeTimeGaps(blocks);
  const hasConflict = tasks.some(
    (t) => Boolean(findTimeConflict(t.id, t.instanceDateISO, t.startTime, t.endTime, tasks))
  );
  return { blocks, freeGaps, hasConflict };
}

export async function computePixelYearBridge(params: {
  yearStartISO: string;
  yearEndISO: string;
  taskCounts: Record<string, number>;
  habits: Habit[];
  logs: PomodoroLog[];
  notes: DailyNote[];
}): Promise<{ scoreByISO: Record<string, number>; moodByISO: Record<string, number> }> {
  const { yearStartISO, yearEndISO, taskCounts, habits, logs, notes } = params;
  if (isTauri()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const res = await invoke<{
        durationMs: number;
        scoreByIso: Record<string, number>;
        moodByIso: Record<string, number>;
      }>('compute_pixel_year_native', {
        request: {
          yearStartIso: yearStartISO,
          yearEndIso: yearEndISO,
          taskCounts,
          habits: habits.map((h) => ({
            id: h.id,
            categoryId: h.categoryId,
            completedDates: h.completedDates ?? []
          })),
          logs: logs.map((l) => ({
            categoryId: l.categoryId,
            dateIso: l.dateISO,
            minutes: l.minutes
          })),
          notes: notes.map((n) => ({
            dateIso: n.dateISO,
            mood: n.mood,
            hasContent: n.content.trim().length > 0
          }))
        }
      });
      diagnostics.recordEngineCall('rust-native', 'compute_pixel_year_native', res.durationMs);
      return { scoreByISO: res.scoreByIso, moodByISO: res.moodByIso };
    } catch {
      // Fallback transparently to TS aggregation
    }
  }

  const t0 = performance.now();
  const combined: Record<string, number> = { ...taskCounts };
  const moods: Record<string, number> = {};
  const bump = (iso: string) => {
    if (iso >= yearStartISO && iso <= yearEndISO) {
      combined[iso] = (combined[iso] ?? 0) + 1;
    }
  };
  for (const l of logs) bump(l.dateISO);
  for (const h of habits) {
    for (const d of new Set(h.completedDates ?? [])) bump(d);
  }
  for (const n of notes) {
    if (n.content.trim().length > 0) bump(n.dateISO);
    if (n.dateISO >= yearStartISO && n.dateISO <= yearEndISO) {
      moods[n.dateISO] = n.mood;
    }
  }
  diagnostics.recordEngineCall(
    'web-worker',
    'computePixelYearTS',
    Number((performance.now() - t0).toFixed(2))
  );
  return { scoreByISO: combined, moodByISO: moods };
}
