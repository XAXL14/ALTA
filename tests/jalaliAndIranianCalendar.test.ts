import { describe, expect, it } from 'vitest';
import { getIranianCalendarDayInfo } from '@/data/iranianCalendar';
import {
  addDaysISO,
  getJalaliMonthDaysCount,
  getJalaliParts,
  getJalaliWeekDaysISO,
  getSatWeekIndex,
  jalaliPartsToISO
} from '@/utils/jalaliDate';

describe('Jalali & Iranian Calendar Engines', () => {
  it('converts accurately between Gregorian ISO and Jalali 1404/1405/1406/1407', () => {
    // Norouz 1404 = 2025-03-21, Leap 1403 had 30 Esfand
    expect(getJalaliParts('2025-03-20')).toEqual({ jy: 1403, jm: 12, jd: 30 });
    expect(getJalaliParts('2025-03-21')).toEqual({ jy: 1404, jm: 1, jd: 1 });
    expect(jalaliPartsToISO(1405, 1, 1)).toBe('2026-03-21');
    expect(getJalaliMonthDaysCount(1403, 12)).toBe(30);
    expect(getJalaliMonthDaysCount(1404, 12)).toBe(29);
    expect(getJalaliMonthDaysCount(1405, 12)).toBe(29);
    expect(getJalaliMonthDaysCount(1406, 12)).toBe(29);
    expect(getJalaliMonthDaysCount(1407, 12)).toBe(29);
    expect(getJalaliMonthDaysCount(1408, 12)).toBe(30);
  });

  it('aligns Jalali weeks strictly Saturday (index 0) -> Friday (index 6)', () => {
    const week = getJalaliWeekDaysISO('2026-12-05'); // Saturday 14 Azar 1405
    expect(week).toHaveLength(7);
    expect(getSatWeekIndex(week[0])).toBe(0);
    expect(getSatWeekIndex(week[6])).toBe(6);
    expect(addDaysISO(week[0], 6)).toBe(week[6]);
  });

  it('surfaces Iranian solar holidays, cultural occasions, and 1404-1407 lunar holidays', () => {
    const norouz = getIranianCalendarDayInfo('2026-03-21');
    expect(norouz.isOfficialHoliday).toBe(true);
    expect(norouz.events.some((e) => e.title.includes('نوروز'))).toBe(true);

    const natureDay = getIranianCalendarDayInfo(jalaliPartsToISO(1405, 1, 13));
    expect(natureDay.isOfficialHoliday).toBe(true);
    expect(natureDay.events.some((e) => e.title.includes('طبیعت'))).toBe(true);

    const yalda = getIranianCalendarDayInfo(jalaliPartsToISO(1405, 9, 30));
    expect(yalda.isOfficialHoliday).toBe(false);
    expect(yalda.events.some((e) => e.title.includes('یلدا'))).toBe(true);

    const eidFitr1406 = getIranianCalendarDayInfo('2028-02-26');
    expect(eidFitr1406.isOfficialHoliday).toBe(true);
    expect(eidFitr1406.events[0]?.title).toContain('فطر');

    const ashura1407 = getIranianCalendarDayInfo('2028-06-03');
    expect(ashura1407.isOfficialHoliday).toBe(true);
    expect(ashura1407.events.some((e) => e.title.includes('عاشورا'))).toBe(true);
  });
});
