export type CircadianPhase = 'dawn' | 'day' | 'dusk' | 'night';

export interface CircadianInfo {
  phase: CircadianPhase;
  label: string;
  greeting: string;
}

export function getCircadianInfo(date = new Date()): CircadianInfo {
  const minutes = date.getHours() * 60 + date.getMinutes();

  if (minutes >= 5 * 60 && minutes < 8 * 60 + 30) {
    return {
      phase: 'dawn',
      label: 'سحرگاه و شروع آرام',
      greeting: 'صبح به‌خیر؛ زمان مناسب شفاف‌سازی اهداف روز'
    };
  }
  if (minutes >= 8 * 60 + 30 && minutes < 17 * 60) {
    return {
      phase: 'day',
      label: 'اوج تمرکز روزانه',
      greeting: 'روز پربازده؛ زمان انجام کارهای عمیق'
    };
  }
  if (minutes >= 17 * 60 && minutes < 20 * 60) {
    return {
      phase: 'dusk',
      label: 'غروب و جمع‌بندی',
      greeting: 'عصر به‌خیر؛ جمع‌بندی پیشرفت‌ها و آماده‌سازی فردا'
    };
  }
  return {
    phase: 'night',
    label: 'شب آرام و بازیابی',
    greeting: 'شب به‌خیر؛ کارهای سبک و مرور آرام روز'
  };
}

export function applyCircadianAttribute(phase: CircadianPhase): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-circadian', phase);
}
