import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { computeCanonicalSha256, canonicalizeJsonValue, sha256HexUtf8 } from '@/db/canonicalSha256';
import { db } from '@/db/database';
import {
  MAX_IMPORT_BYTES,
  applyVerifiedImport,
  validateImportJsonStrict
} from '@/db/importGatekeeper';
import { jalaliPartsToISO } from '@/utils/jalaliDate';

function makeValidPayloadData() {
  return {
    version: 3,
    exportedAt: '2026-12-03T10:00:00.000Z',
    categories: [
      {
        id: 'cat-work',
        name: 'کاری و فنی',
        color: '#38bdf8',
        icon: 'Code2',
        order: 0,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
        deletedAt: null
      }
    ],
    projects: [],
    tasks: [
      {
        id: 'task-1',
        title: 'طراحی سیستم پشتیبان امن ALTA',
        description: 'بررسی Fail-Closed',
        categoryId: 'cat-work',
        projectId: null,
        subtasks: [],
        dateISO: '2026-12-03',
        isAllDay: false,
        startTime: '09:00',
        endTime: '10:30',
        estimatedMinutes: 90,
        actualMinutes: 25,
        priority: 'high',
        energyLevel: 'deep',
        isUrgent: true,
        isImportant: true,
        isTop3: true,
        timeOfDay: 'day',
        tags: ['#security'],
        locationOrLink: 'https://github.com/XAXL14/ALTA',
        completed: false,
        rolloverCount: 0,
        order: 0,
        rrule: 'FREQ=WEEKLY;BYDAY=SA,MO',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
        deletedAt: null
      }
    ],
    habits: [
      {
        id: 'hab-1',
        title: 'مطالعه روزانه',
        categoryId: 'cat-work',
        completedDates: ['2026-12-02', '2026-12-03'],
        targetPerWeek: 5,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
        deletedAt: null
      }
    ],
    dailyNotes: [
      {
        id: 'note-1',
        dateISO: '2026-12-03',
        content: 'روز بسیار متمرکز',
        mood: 5,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
        deletedAt: null
      }
    ],
    pomodoroLogs: [
      {
        id: 'log-1',
        taskId: 'task-1',
        categoryId: 'cat-work',
        dateISO: '2026-12-03',
        minutes: 25,
        createdAt: '2026-12-03T09:25:00.000Z',
        updatedAt: '2026-12-03T09:25:00.000Z',
        deletedAt: null
      }
    ],
    smartFilters: []
  };
}

function makeSignedJson(data = makeValidPayloadData()) {
  const sha256 = computeCanonicalSha256(data);
  return JSON.stringify({
    app: 'ALTA',
    schemaVersion: 3,
    exportedAt: '2026-12-03T10:00:00.000Z',
    sha256,
    data
  });
}

describe('Fail-Closed JSON Gatekeeper & Canonical SHA-256', () => {
  it('computes SHA-256 identically to Node built-in crypto for ASCII and Persian UTF-8 text', () => {
    const sample = { b: 'سلام ALTA ۱۲۳', a: [true, null, 42, { z: 1, m: 2 }] };
    const canonical = canonicalizeJsonValue(sample);
    const nodeHex = createHash('sha256').update(canonical, 'utf8').digest('hex');
    expect(sha256HexUtf8(canonical)).toBe(nodeHex);
    expect(computeCanonicalSha256(sample)).toBe(nodeHex);
  });

  it('accepts a valid signed ALTA export envelope cleanly', () => {
    const res = validateImportJsonStrict(makeSignedJson());
    expect(res.ok).toBe(true);
    expect(res.integrityStatus).toBe('verified');
    expect(res.issues).toHaveLength(0);
    expect(res.summary.tasksCount).toBe(1);
    expect(res.payload?.tasks[0]?.title).toBe('طراحی سیستم پشتیبان امن ALTA');
  });

  it('strictly rejects tampered SHA-256 signature with zero DB tolerance', () => {
    const parsed = JSON.parse(makeSignedJson());
    parsed.data.tasks[0].title = 'تغییر غیرمجاز توسط مهاجم';
    const res = validateImportJsonStrict(JSON.stringify(parsed));
    expect(res.ok).toBe(false);
    expect(res.integrityStatus).toBe('rejected');
    expect(res.payload).toBeNull();
    expect(res.issues.some((i) => i.severity === 'security' && i.code === 'CHECKSUM_MISMATCH')).toBe(
      true
    );
  });

  it('strictly rejects XSS, unsafe URL protocols, NUL/BiDi characters, prototype pollution, deep nesting, and oversized payloads', () => {
    const xssData = makeValidPayloadData();
    xssData.tasks[0].title = '<script>fetch("https://evil.test")</script>';
    xssData.tasks[0].locationOrLink = 'javascript:alert(1)';
    const xssRes = validateImportJsonStrict(makeSignedJson(xssData));
    expect(xssRes.ok).toBe(false);
    expect(xssRes.issues.filter((i) => i.code === 'XSS_OR_UNSAFE_URI').length).toBeGreaterThanOrEqual(2);

    const protoRaw = `{"categories":[],"projects":[],"tasks":[],"habits":[],"dailyNotes":[],"pomodoroLogs":[],"__proto__":{"isAdmin":true}}`;
    const protoRes = validateImportJsonStrict(protoRaw);
    expect(protoRes.ok).toBe(false);
    expect(protoRes.issues.some((i) => i.code === 'PROTOTYPE_POLLUTION_KEY')).toBe(true);

    const bidiData = makeValidPayloadData();
    bidiData.tasks[0].description = 'متن عادی \u202E جعلی';
    const bidiRes = validateImportJsonStrict(makeSignedJson(bidiData));
    expect(bidiRes.ok).toBe(false);
    expect(bidiRes.issues.some((i) => i.code === 'CONTROL_OR_BIDI_CHAR')).toBe(true);

    const nulRes = validateImportJsonStrict('{"a":"\u0000"}');
    expect(nulRes.ok).toBe(false);
    expect(nulRes.issues.some((i) => i.code === 'CONTROL_OR_BIDI_CHAR')).toBe(true);

    const deepJson = '['.repeat(36) + ']'.repeat(36);
    const deepRes = validateImportJsonStrict(deepJson);
    expect(deepRes.ok).toBe(false);
    expect(deepRes.issues.some((i) => i.code === 'NESTING_TOO_DEEP')).toBe(true);

    const huge = ' '.repeat(MAX_IMPORT_BYTES + 16);
    const hugeRes = validateImportJsonStrict(huge);
    expect(hugeRes.ok).toBe(false);
    expect(hugeRes.issues.some((i) => i.code === 'PAYLOAD_TOO_LARGE')).toBe(true);
  });

  it('strictly rejects non-Gregorian dates (Jalali/impossible), inverted time ranges, invalid RRULE, static habit streak, and orphan references without auto-fixing', () => {
    const badTech = makeValidPayloadData();
    badTech.tasks[0].dateISO = '1405-10-09';
    badTech.tasks[0].startTime = '15:00';
    badTech.tasks[0].endTime = '14:00';
    badTech.tasks[0].rrule = 'FREQ=BOGUS';
    badTech.tasks[0].categoryId = 'cat-does-not-exist';
    (badTech.habits[0] as Record<string, unknown>).streak = 9;
    badTech.dailyNotes.push({
      id: 'note-2',
      dateISO: '2026-12-03',
      content: 'تکراری در همان تاریخ',
      mood: 4,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      deletedAt: null
    });

    const res = validateImportJsonStrict(makeSignedJson(badTech));
    expect(res.ok).toBe(false);
    expect(res.payload).toBeNull();
    const codes = new Set(res.issues.map((i) => i.code));
    expect(codes.has('INVALID_DATE_ISO')).toBe(true);
    expect(codes.has('INVALID_TIME_RANGE')).toBe(true);
    expect(codes.has('INVALID_RRULE')).toBe(true);
    expect(codes.has('ORPHAN_REFERENCE')).toBe(true);
    expect(codes.has('FORBIDDEN_STATIC_STREAK')).toBe(true);
    expect(codes.has('DUPLICATE_NOTE_DATE')).toBe(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('never touches IndexedDB transaction when blocked JSON is rejected and runs atomic transaction when verified', async () => {
    const txSpy = vi.spyOn(db, 'transaction').mockImplementation(async () => undefined as never);

    const maliciousRes = validateImportJsonStrict('{"tasks": [{"id": "x", "title": "<script>1</script>"}]}');
    expect(maliciousRes.ok).toBe(false);
    await expect(applyVerifiedImport(maliciousRes, 'replace', { createSafetyBackup: false })).rejects.toThrow();
    expect(txSpy).not.toHaveBeenCalled();

    const valid = makeValidPayloadData();
    valid.tasks[0].dateISO = jalaliPartsToISO(1405, 9, 12);
    const verified = validateImportJsonStrict(makeSignedJson(valid));
    expect(verified.ok).toBe(true);
    await applyVerifiedImport(verified, 'replace', { createSafetyBackup: false });
    expect(txSpy).toHaveBeenCalledTimes(1);
  });
});
