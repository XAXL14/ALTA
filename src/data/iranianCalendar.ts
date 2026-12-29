import { getJalaliParts, isFridayISO, parseISODate } from '@/utils/jalaliDate';

export interface IranianCalendarEvent {
  title: string;
  isOfficialHoliday: boolean;
  kind: 'solar' | 'lunar' | 'cultural';
  isApproximate?: boolean;
}

export interface IranianDayInfo {
  dateISO: string;
  jy: number;
  jm: number;
  jd: number;
  isFriday: boolean;
  isOfficialHoliday: boolean;
  isHolidayOrFriday: boolean;
  events: IranianCalendarEvent[];
  primaryLabel: string | null;
}

const SOLAR_EVENTS: Record<string, IranianCalendarEvent[]> = {
  '01-01': [{ title: 'آغاز نوروز و سال نو', isOfficialHoliday: true, kind: 'solar' }],
  '01-02': [{ title: 'عید نوروز', isOfficialHoliday: true, kind: 'solar' }],
  '01-03': [{ title: 'عید نوروز', isOfficialHoliday: true, kind: 'solar' }],
  '01-04': [{ title: 'عید نوروز', isOfficialHoliday: true, kind: 'solar' }],
  '01-06': [{ title: 'روز امید و شادباش‌نویسی', isOfficialHoliday: false, kind: 'cultural' }],
  '01-12': [{ title: 'روز جمهوری اسلامی', isOfficialHoliday: true, kind: 'solar' }],
  '01-13': [{ title: 'روز طبیعت (سیزده‌بدر)', isOfficialHoliday: true, kind: 'solar' }],
  '02-12': [{ title: 'روز معلم و بزرگداشت مطهری', isOfficialHoliday: false, kind: 'cultural' }],
  '03-14': [{ title: 'رحلت امام خمینی (ره)', isOfficialHoliday: true, kind: 'solar' }],
  '03-15': [{ title: 'قیام ۱۵ خرداد', isOfficialHoliday: true, kind: 'solar' }],
  '07-01': [{ title: 'آغاز سال تحصیلی و پاییز', isOfficialHoliday: false, kind: 'cultural' }],
  '07-10': [{ title: 'جشن مهرگان', isOfficialHoliday: false, kind: 'cultural' }],
  '08-13': [{ title: 'روز دانش‌آموز', isOfficialHoliday: false, kind: 'cultural' }],
  '09-16': [{ title: 'روز دانشجو', isOfficialHoliday: false, kind: 'cultural' }],
  '09-30': [{ title: 'شب یلدا (چله)', isOfficialHoliday: false, kind: 'cultural' }],
  '11-22': [{ title: 'پیروزی انقلاب اسلامی', isOfficialHoliday: true, kind: 'solar' }],
  '12-05': [{ title: 'روز مهندس و بزرگداشت خواجه نصیر', isOfficialHoliday: false, kind: 'cultural' }],
  '12-29': [{ title: 'روز ملی‌شدن صنعت نفت', isOfficialHoliday: true, kind: 'solar' }]
};

const LUNAR_HOLIDAYS_ISO: Record<string, string> = {
  // 1404 (2025-03-21 .. 2026-03-20)
  '2025-03-30': 'عید سعید فطر',
  '2025-03-31': 'تعطیل عید سعید فطر',
  '2025-04-23': 'شهادت امام جعفر صادق (ع)',
  '2025-06-06': 'عید سعید قربان',
  '2025-06-14': 'عید سعید غدیر خم',
  '2025-07-04': 'تاسوعای حسینی',
  '2025-07-05': 'عاشورای حسینی',
  '2025-08-14': 'اربعین حسینی',
  '2025-08-22': 'رحلت پیامبر اکرم (ص) و شهادت امام حسن (ع)',
  '2025-08-23': 'شهادت امام رضا (ع)',
  '2025-08-31': 'شهادت امام حسن عسکری (ع)',
  '2025-09-09': 'ولادت پیامبر اکرم (ص) و امام جعفر صادق (ع)',
  '2025-11-24': 'شهادت حضرت فاطمه زهرا (س)',
  '2026-01-02': 'ولادت امام علی (ع) و روز پدر',
  '2026-01-16': 'مبعث پیامبر اکرم (ص)',
  '2026-02-03': 'نیمه شعبان، ولادت حضرت مهدی (عج)',
  '2026-03-10': 'شهادت حضرت علی (ع)',
  '2026-03-20': 'عید سعید فطر',

  // 1405 (2026-03-21 .. 2027-03-20)
  '2026-03-21': 'تعطیل عید سعید فطر',
  '2026-04-13': 'شهادت امام جعفر صادق (ع)',
  '2026-05-27': 'عید سعید قربان',
  '2026-06-04': 'عید سعید غدیر خم',
  '2026-06-24': 'تاسوعای حسینی',
  '2026-06-25': 'عاشورای حسینی',
  '2026-08-03': 'اربعین حسینی',
  '2026-08-11': 'رحلت پیامبر اکرم (ص) و شهادت امام حسن (ع)',
  '2026-08-13': 'شهادت امام رضا (ع)',
  '2026-08-21': 'شهادت امام حسن عسکری (ع)',
  '2026-08-30': 'ولادت پیامبر اکرم (ص) و امام جعفر صادق (ع)',
  '2026-11-13': 'شهادت حضرت فاطمه زهرا (س)',
  '2026-12-22': 'ولادت امام علی (ع) و روز پدر',
  '2027-01-05': 'مبعث پیامبر اکرم (ص)',
  '2027-01-23': 'نیمه شعبان، ولادت حضرت مهدی (عج)',
  '2027-02-28': 'شهادت حضرت علی (ع)',
  '2027-03-09': 'عید سعید فطر',
  '2027-03-10': 'تعطیل عید سعید فطر',

  // 1406 (2027-03-21 .. 2028-03-19)
  '2027-04-02': 'شهادت امام جعفر صادق (ع)',
  '2027-05-16': 'عید سعید قربان',
  '2027-05-24': 'عید سعید غدیر خم',
  '2027-06-14': 'تاسوعای حسینی',
  '2027-06-15': 'عاشورای حسینی',
  '2027-07-24': 'اربعین حسینی',
  '2027-08-01': 'رحلت پیامبر اکرم (ص) و شهادت امام حسن (ع)',
  '2027-08-02': 'شهادت امام رضا (ع)',
  '2027-08-10': 'شهادت امام حسن عسکری (ع)',
  '2027-08-19': 'ولادت پیامبر اکرم (ص) و امام جعفر صادق (ع)',
  '2027-11-02': 'شهادت حضرت فاطمه زهرا (س)',
  '2027-12-11': 'ولادت امام علی (ع) و روز پدر',
  '2027-12-25': 'مبعث پیامبر اکرم (ص)',
  '2028-01-12': 'نیمه شعبان، ولادت حضرت مهدی (عج)',
  '2028-02-17': 'شهادت حضرت علی (ع)',
  '2028-02-26': 'عید سعید فطر',
  '2028-02-27': 'تعطیل عید سعید فطر',

  // 1407 (2028-03-20 .. 2029-03-19)
  '2028-03-21': 'شهادت امام جعفر صادق (ع)',
  '2028-05-05': 'عید سعید قربان',
  '2028-05-13': 'عید سعید غدیر خم',
  '2028-06-02': 'تاسوعای حسینی',
  '2028-06-03': 'عاشورای حسینی',
  '2028-07-13': 'اربعین حسینی',
  '2028-07-21': 'رحلت پیامبر اکرم (ص) و شهادت امام حسن (ع)',
  '2028-07-22': 'شهادت امام رضا (ع)',
  '2028-07-30': 'شهادت امام حسن عسکری (ع)',
  '2028-08-08': 'ولادت پیامبر اکرم (ص) و امام جعفر صادق (ع)',
  '2028-10-21': 'شهادت حضرت فاطمه زهرا (س)',
  '2028-11-30': 'ولادت امام علی (ع) و روز پدر',
  '2028-12-14': 'مبعث پیامبر اکرم (ص)',
  '2028-12-31': 'نیمه شعبان، ولادت حضرت مهدی (عج)',
  '2029-02-05': 'شهادت حضرت علی (ع)',
  '2029-02-14': 'عید سعید فطر',
  '2029-02-15': 'تعطیل عید سعید فطر',
  '2029-03-10': 'شهادت امام جعفر صادق (ع)'
};

const MAPPED_LUNAR_START_ISO = '2025-03-21';
const MAPPED_LUNAR_END_ISO = '2029-03-20';

const ALGORITHMIC_LUNAR_OCCASIONS: Record<string, string> = {
  '1-9': 'تاسوعای حسینی',
  '1-10': 'عاشورای حسینی',
  '2-20': 'اربعین حسینی',
  '2-28': 'رحلت پیامبر اکرم (ص) و شهادت امام حسن (ع)',
  '2-30': 'شهادت امام رضا (ع)',
  '3-8': 'شهادت امام حسن عسکری (ع)',
  '3-17': 'ولادت پیامبر اکرم (ص) و امام جعفر صادق (ع)',
  '6-3': 'شهادت حضرت فاطمه زهرا (س)',
  '7-13': 'ولادت امام علی (ع) و روز پدر',
  '7-27': 'مبعث پیامبر اکرم (ص)',
  '8-15': 'نیمه شعبان، ولادت حضرت مهدی (عج)',
  '9-21': 'شهادت حضرت علی (ع)',
  '10-1': 'عید سعید فطر',
  '10-2': 'تعطیل عید سعید فطر',
  '10-25': 'شهادت امام جعفر صادق (ع)',
  '12-10': 'عید سعید قربان',
  '12-18': 'عید سعید غدیر خم'
};

let hijriFormatter: Intl.DateTimeFormat | null = null;
function getApproximateLunarTitle(dateISO: string): string | null {
  if (dateISO >= MAPPED_LUNAR_START_ISO && dateISO <= MAPPED_LUNAR_END_ISO) {
    return null;
  }
  try {
    if (!hijriFormatter) {
      hijriFormatter = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
        timeZone: 'Asia/Tehran',
        month: 'numeric',
        day: 'numeric'
      });
    }
    const parts = hijriFormatter.formatToParts(parseISODate(dateISO));
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (!m || !d) return null;
    const base = ALGORITHMIC_LUNAR_OCCASIONS[`${Number(m)}-${Number(d)}`];
    return base ? `${base} (تقریبی)` : null;
  } catch {
    return null;
  }
}

const dayInfoCache = new Map<string, IranianDayInfo>();

export function getIranianCalendarDayInfo(dateISO: string): IranianDayInfo {
  const cached = dayInfoCache.get(dateISO);
  if (cached) return cached;

  const { jy, jm, jd } = getJalaliParts(dateISO);
  const mmdd = `${String(jm).padStart(2, '0')}-${String(jd).padStart(2, '0')}`;
  const events: IranianCalendarEvent[] = [];

  if (SOLAR_EVENTS[mmdd]) {
    events.push(...SOLAR_EVENTS[mmdd]);
  }
  if (LUNAR_HOLIDAYS_ISO[dateISO]) {
    events.push({
      title: LUNAR_HOLIDAYS_ISO[dateISO],
      isOfficialHoliday: true,
      kind: 'lunar',
      isApproximate: false
    });
  } else {
    const approxTitle = getApproximateLunarTitle(dateISO);
    if (approxTitle) {
      events.push({
        title: approxTitle,
        isOfficialHoliday: true,
        kind: 'lunar',
        isApproximate: true
      });
    }
  }

  const isFri = isFridayISO(dateISO);
  const isOfficialHoliday = events.some((e) => e.isOfficialHoliday);

  const info: IranianDayInfo = {
    dateISO,
    jy,
    jm,
    jd,
    isFriday: isFri,
    isOfficialHoliday,
    isHolidayOrFriday: isFri || isOfficialHoliday,
    events,
    primaryLabel: events[0]?.title ?? (isFri ? 'جمعه (تعطیل پایان هفته)' : null)
  };
  if (dayInfoCache.size > 1500) dayInfoCache.clear();
  dayInfoCache.set(dateISO, info);
  return info;
}
