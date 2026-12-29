import { describe, expect, it, vi } from 'vitest';
import { db } from '@/db/database';
import {
  applySanitizedImport,
  parseAndNormalizeDateISO,
  sanitizeBackupPayload
} from '@/db/importSanitizer';
import { jalaliPartsToISO } from '@/utils/jalaliDate';

describe('JSON Import Validator & Auto-Sanitizer', () => {
  it('throws clear Persian errors on malformed JSON or invalid root payload', () => {
    expect(() => sanitizeBackupPayload('{bad json')).toThrow('JSON معتبر نیست');
    expect(() => sanitizeBackupPayload('[1, 2, 3]')).toThrow('آبجکت معتبر');
    expect(() => sanitizeBackupPayload('{"foo": 123}')).toThrow('فاقد ساختار جدول‌های اصلی');
  });

  it('auto-converts Jalali dates (including Persian digits) to Gregorian ISO and rejects garbage dates', () => {
    const jalali = parseAndNormalizeDateISO('1405-10-09');
    expect(jalali.invalid).toBe(false);
    expect(jalali.convertedFromJalali).toBe(true);
    expect(jalali.iso).toBe(jalaliPartsToISO(1405, 10, 9));

    const persianDigitsJalali = parseAndNormalizeDateISO('۱۴۰۵/۱۰/۰۹');
    expect(persianDigitsJalali.invalid).toBe(false);
    expect(persianDigitsJalali.convertedFromJalali).toBe(true);
    expect(persianDigitsJalali.iso).toBe(jalaliPartsToISO(1405, 10, 9));

    expect(parseAndNormalizeDateISO('2026-02-31').invalid).toBe(true);
    expect(parseAndNormalizeDateISO('not-a-date').invalid).toBe(true);
    expect(parseAndNormalizeDateISO(null)).toEqual({
      iso: null,
      convertedFromJalali: false,
      invalid: false
    });
  });

  it('sanitizes missing arrays, missing IDs, invalid rrules, orphaned categoryIds, and habit legacy streak', () => {
    const malformedBackup = JSON.stringify({
      categories: [{ id: 'cat-work', name: 'کاری و فنی', color: '#38bdf8', icon: 'Code2', order: 1 }],
      tasks: [
        {
          // missing id, missing subtasks/tags/completions/overrides, Jalali date, invalid rrule, orphaned category
          title: 'تسک معیوب ولی مهم',
          categoryId: 'deleted-unknown-cat',
          dateISO: '1405-10-09',
          rrule: 'NOT_A_VALID_RRULE_XYZ'
        },
        {
          id: 't-bad-date',
          title: 'تسک با تاریخ خراب',
          categoryId: 'cat-work',
          dateISO: '2026-99-99',
          subtasks: null,
          tags: 'wrong-type'
        }
      ],
      habits: [
        {
          title: 'ورزش صبحگاهی',
          categoryId: 'missing-cat-2',
          streak: 14,
          completedDates: ['1405-10-07', '1405-10-08', 'invalid-date', '2026-12-29']
        }
      ],
      dailyNotes: [
        { id: 'n1', dateISO: '2026-12-29', content: 'نوت اول', mood: 9 },
        { id: 'n2', dateISO: '1405-10-08', content: 'تکراری بعد تبدیل', mood: 4 }
      ]
    });

    const result = sanitizeBackupPayload(malformedBackup);

    expect(result.autoCreatedMiscCategory).toBe(true);
    expect(result.summary.tasksCount).toBe(2);
    expect(result.summary.habitsCount).toBe(1);
    expect(result.summary.invalidRRuleFixedCount).toBe(1);
    expect(result.summary.remappedCategoriesCount).toBe(2);
    expect(result.summary.fixedDatesCount).toBeGreaterThanOrEqual(2);
    expect(result.summary.fixedArraysCount).toBeGreaterThanOrEqual(2);
    expect(result.summary.generatedIdsCount).toBeGreaterThanOrEqual(2);

    const [t1, t2] = result.payload.tasks;
    expect(t1.id.length).toBeGreaterThan(0);
    expect(t1.subtasks).toEqual([]);
    expect(t1.tags).toEqual([]);
    expect(t1.rrule).toBeNull();
    expect(t1.dateISO).toBe(jalaliPartsToISO(1405, 10, 9));
    const miscCategory = result.payload.categories.find((c) => c.name === 'متفرقه');
    expect(miscCategory).toBeDefined();
    expect(t1.categoryId).toBe(miscCategory!.id);

    expect(t2.dateISO).toBeNull();
    expect(t2.subtasks).toEqual([]);
    expect(t2.tags).toEqual([]);

    const h1 = result.payload.habits[0];
    expect('streak' in h1).toBe(false);
    expect(h1.completedDates).toEqual([jalaliPartsToISO(1405, 10, 7), '2026-12-29']);

    // Two notes pointing to 2026-12-29 (1 Gregorian, 1 converted Jalali) deduplicated cleanly
    expect(result.payload.dailyNotes.length).toBe(1);
    expect(result.payload.dailyNotes[0].mood).toBe(4);
  });

  it('propagates failure cleanly inside db.transaction for atomic rollback', async () => {
    const clean = sanitizeBackupPayload(
      JSON.stringify({
        categories: [{ id: 'c1', name: 'متفرقه', color: '#94a3b8', icon: 'Layers', order: 1 }],
        tasks: [{ id: 't1', title: 'تست تراکنش', categoryId: 'c1', dateISO: '2026-12-29' }],
        habits: []
      })
    );

    const txSpy = vi.spyOn(db, 'transaction').mockRejectedValueOnce(new Error('Simulated IDB failure'));
    await expect(
      applySanitizedImport(clean, 'merge', { createSafetyBackup: false })
    ).rejects.toThrow('Simulated IDB failure');
    expect(txSpy).toHaveBeenCalledTimes(1);
    txSpy.mockRestore();
  });
});
