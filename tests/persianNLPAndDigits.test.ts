import { describe, expect, it } from 'vitest';
import type { Category } from '@/types/models';
import { toEnglishDigits, toPersianDigits } from '@/utils/persianDigits';
import { parsePersianTaskText } from '@/utils/persianNLP';

const SAMPLE_CATS: Category[] = [
  {
    id: 'cat-uni',
    name: 'دانشگاهی',
    color: '#8B5CF6',
    icon: 'GraduationCap',
    order: 1,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    deletedAt: null
  }
];

describe('Persian NLP & Digit Utilities', () => {
  it('converts Persian and English digits cleanly', () => {
    expect(toPersianDigits('1405/09/14')).toBe('۱۴۰۵/۰۹/۱۴');
    expect(toEnglishDigits('۱۸:۳۰')).toBe('18:30');
  });

  it('parses natural Persian quick-capture syntax accurately', () => {
    const parsed = parsePersianTaskText(
      'فردا ساعت ۱۸:۳۰ مرور شبکه‌ها تا ۲۰:۰۰ هر هفته #دانشگاهی !۱',
      SAMPLE_CATS,
      '2026-12-05'
    );
    expect(parsed).not.toBeNull();
    expect(parsed?.title).toBe('مرور شبکه‌ها');
    expect(parsed?.dateISO).toBe('2026-12-06');
    expect(parsed?.startTime).toBe('18:30');
    expect(parsed?.endTime).toBe('20:00');
    expect(parsed?.estimatedMinutes).toBe(90);
    expect(parsed?.priority).toBe('high');
    expect(parsed?.categoryId).toBe('cat-uni');
    expect(parsed?.rrule).toContain('FREQ=WEEKLY');
  });
});
