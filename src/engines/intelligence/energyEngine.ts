import type { EnergyLevel, ProjectedTask } from '@/types/models';
import {
  computeFreeTimeGaps,
  computeSideBySideTimeBlocks,
  minutesToTimeString,
  timeStringToMinutes
} from '@/engines/timeBlockLayout';

export interface EnergySlotMatch {
  slotWindowLabel: string;
  idealStart: string;
  alignment: 'optimal' | 'acceptable' | 'mismatch' | 'unscheduled';
  reason: string;
}

const ENERGY_WINDOWS: Record<
  EnergyLevel,
  { startMin: number; endMin: number; defaultStart: string; label: string }
> = {
  deep: { startMin: 6 * 60, endMin: 12 * 60, defaultStart: '09:00', label: '۰۶:۰۰ تا ۱۲:۰۰ (اوج تمرکز صبح)' },
  medium: { startMin: 12 * 60, endMin: 17 * 60 + 30, defaultStart: '14:00', label: '۱۲:۰۰ تا ۱۷:۳۰ (انرژی میانه روز)' },
  light: { startMin: 17 * 60 + 30, endMin: 23 * 60, defaultStart: '19:00', label: '۱۷:۳۰ تا ۲۳:۰۰ (عصر و کار سبک)' }
};

export function evaluateEnergyAlignment(
  energyLevel: EnergyLevel,
  startTime: string | null,
  dayTasks: ProjectedTask[] = []
): EnergySlotMatch {
  const win = ENERGY_WINDOWS[energyLevel];

  // Find best open gap matching ideal window
  const blocks = computeSideBySideTimeBlocks(dayTasks);
  const gaps = computeFreeTimeGaps(blocks);
  let idealStart = win.defaultStart;
  for (const g of gaps) {
    const gs = timeStringToMinutes(g.startTime) ?? 0;
    const ge = timeStringToMinutes(g.endTime) ?? 0;
    const overlapStart = Math.max(gs, win.startMin);
    if (ge - overlapStart >= 30 && overlapStart < win.endMin) {
      idealStart = minutesToTimeString(overlapStart);
      break;
    }
  }

  if (!startTime) {
    return {
      slotWindowLabel: win.label,
      idealStart,
      alignment: 'unscheduled',
      reason: `پیشنهاد هم‌سو با انرژی: ${idealStart}`
    };
  }

  const startMin = timeStringToMinutes(startTime);
  if (startMin === null) {
    return {
      slotWindowLabel: win.label,
      idealStart,
      alignment: 'unscheduled',
      reason: win.label
    };
  }

  if (startMin >= win.startMin && startMin < win.endMin) {
    return {
      slotWindowLabel: win.label,
      idealStart,
      alignment: 'optimal',
      reason: 'هماهنگی کامل ساعت اجرا با سطح انرژی کار'
    };
  }

  if (energyLevel === 'deep' && startMin >= 18 * 60) {
    return {
      slotWindowLabel: win.label,
      idealStart,
      alignment: 'mismatch',
      reason: `کار عمیق در شب برنامه‌ریزی شده؛ زمان بهینه: ${idealStart}`
    };
  }

  return {
    slotWindowLabel: win.label,
    idealStart,
    alignment: 'acceptable',
    reason: `قابل اجرا؛ بازه بهینه: ${win.label}`
  };
}
