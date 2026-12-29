import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  format,
  getDate,
  getDaysInMonth,
  getMonth,
  getYear,
  newDate,
  startOfWeek
} from 'date-fns-jalali';
import { faIR } from 'date-fns-jalali/locale/fa-IR';
import { toEnglishDigits, toPersianDigits } from './persianDigits';

export const PERSIAN_MONTH_NAMES = [
  'فروردین',
  'اردیبهشت',
  'خرداد',
  'تیر',
  'مرداد',
  'شهریور',
  'مهر',
  'آبان',
  'آذر',
  'دی',
  'بهمن',
  'اسفند'
] as const;

export const PERSIAN_WEEKDAYS_SAT_START = [
  { satIndex: 0, jsDay: 6, rruleCode: 'SA', short: 'ش', full: 'شنبه' },
  { satIndex: 1, jsDay: 0, rruleCode: 'SU', short: 'ی', full: 'یکشنبه' },
  { satIndex: 2, jsDay: 1, rruleCode: 'MO', short: 'د', full: 'دوشنبه' },
  { satIndex: 3, jsDay: 2, rruleCode: 'TU', short: 'س', full: 'سه‌شنبه' },
  { satIndex: 4, jsDay: 3, rruleCode: 'WE', short: 'چ', full: 'چهارشنبه' },
  { satIndex: 5, jsDay: 4, rruleCode: 'TH', short: 'پ', full: 'پنج‌شنبه' },
  { satIndex: 6, jsDay: 5, rruleCode: 'FR', short: 'ج', full: 'جمعه' }
] as const;

export function formatLocalDateToISO(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayISO(): string {
  try {
    const formatted = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Tehran',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date());
    if (/^\d{4}-\d{2}-\d{2}$/.test(formatted)) {
      return formatted;
    }
  } catch {
    // Fallback to local clock when Intl timeZone is unavailable
  }
  return formatLocalDateToISO(new Date());
}

export function parseJalaliInputToISO(raw: string): string | null {
  const normalized = toEnglishDigits(raw).trim();
  const match = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(normalized);
  if (!match) return null;
  const jy = Number(match[1]);
  const jm = Number(match[2]);
  const jd = Number(match[3]);
  if (jy < 1300 || jy > 1550 || jm < 1 || jm > 12 || jd < 1 || jd > 31) {
    return null;
  }
  const iso = jalaliPartsToISO(jy, jm, jd);
  const roundTrip = getJalaliParts(iso);
  if (roundTrip.jy !== jy || roundTrip.jm !== jm || roundTrip.jd !== jd) {
    return null;
  }
  return iso;
}

export function parseISODate(iso: string): Date {
  const [yStr, mStr, dStr] = iso.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

export function addDaysISO(iso: string, delta: number): string {
  return formatLocalDateToISO(addDays(parseISODate(iso), delta));
}

export function addMonthsJalaliISO(iso: string, deltaMonths: number): string {
  return formatLocalDateToISO(addMonths(parseISODate(iso), deltaMonths));
}

export function diffDaysISO(fromISO: string, toISO: string): number {
  return differenceInCalendarDays(parseISODate(toISO), parseISODate(fromISO));
}

export function getSatWeekIndex(iso: string): number {
  return (parseISODate(iso).getDay() + 1) % 7;
}

export function isFridayISO(iso: string): boolean {
  return parseISODate(iso).getDay() === 5;
}

export function getWeekdayFull(iso: string): string {
  return PERSIAN_WEEKDAYS_SAT_START[getSatWeekIndex(iso)]?.full ?? '';
}

export function getWeekdayShort(iso: string): string {
  return PERSIAN_WEEKDAYS_SAT_START[getSatWeekIndex(iso)]?.short ?? '';
}

export function getJalaliParts(iso: string): { jy: number; jm: number; jd: number } {
  const d = parseISODate(iso);
  return {
    jy: getYear(d),
    jm: getMonth(d) + 1,
    jd: getDate(d)
  };
}

export function jalaliPartsToISO(jy: number, jm: number, jd: number): string {
  const d = newDate(jy, jm - 1, jd, 12, 0, 0, 0);
  return formatLocalDateToISO(d);
}

export function getJalaliMonthDaysCount(jy: number, jm: number): number {
  return getDaysInMonth(newDate(jy, jm - 1, 1, 12, 0, 0, 0));
}

export function formatJalaliFull(iso: string | null): string {
  if (!iso) return 'صندوق ورودی (بدون تاریخ)';
  const d = parseISODate(iso);
  const weekday = getWeekdayFull(iso);
  const formatted = format(d, 'd MMMM yyyy', { locale: faIR });
  return `${weekday} ${toPersianDigits(formatted)}`;
}

export function formatJalaliMonthDay(iso: string): string {
  const d = parseISODate(iso);
  return toPersianDigits(format(d, 'd MMMM', { locale: faIR }));
}

export function formatJalaliShort(iso: string | null): string {
  if (!iso) return 'بدون تاریخ';
  const { jy, jm, jd } = getJalaliParts(iso);
  return `${toPersianDigits(jy)}/${toPersianDigits(String(jm).padStart(2, '0'))}/${toPersianDigits(String(jd).padStart(2, '0'))}`;
}

export function formatJalaliMonthYear(jy: number, jm: number): string {
  const monthName = PERSIAN_MONTH_NAMES[jm - 1] ?? '';
  return `${monthName} ${toPersianDigits(jy)}`;
}

export function getJalaliWeekDaysISO(anchorISO: string): string[] {
  const satStart = startOfWeek(parseISODate(anchorISO), { weekStartsOn: 6 });
  return Array.from({ length: 7 }, (_, i) => formatLocalDateToISO(addDays(satStart, i)));
}

export function getLastNDaysISO(n: number, endISO = getTodayISO()): string[] {
  return Array.from({ length: n }, (_, idx) => addDaysISO(endISO, idx - (n - 1)));
}

export function getNextSaturdayISO(fromISO = getTodayISO()): string {
  const idx = getSatWeekIndex(fromISO);
  const delta = idx === 0 ? 7 : 7 - idx;
  return addDaysISO(fromISO, delta);
}
