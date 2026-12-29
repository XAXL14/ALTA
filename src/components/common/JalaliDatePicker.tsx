import { useState } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { Button, Input, Popover, PopoverContent, PopoverTrigger } from '@/components/ui/primitives';
import { getIranianCalendarDayInfo } from '@/data/iranianCalendar';
import { cn } from '@/utils/cn';
import {
  PERSIAN_MONTH_NAMES,
  PERSIAN_WEEKDAYS_SAT_START,
  addDaysISO,
  formatJalaliFull,
  formatJalaliShort,
  getJalaliMonthDaysCount,
  getJalaliParts,
  getNextSaturdayISO,
  getSatWeekIndex,
  getTodayISO,
  jalaliPartsToISO,
  parseJalaliInputToISO
} from '@/utils/jalaliDate';
import { toPersianDigits } from '@/utils/persianDigits';

interface JalaliDatePickerProps {
  valueISO: string | null;
  onChange: (iso: string | null) => void;
  allowNull?: boolean;
  placeholder?: string;
  className?: string;
}

export function JalaliDatePicker({
  valueISO,
  onChange,
  allowNull = true,
  placeholder = 'بدون تاریخ (صندوق ورودی)',
  className
}: JalaliDatePickerProps) {
  const todayISO = getTodayISO();
  const initialParts = getJalaliParts(valueISO ?? todayISO);
  const [open, setOpen] = useState(false);
  const [viewJy, setViewJy] = useState(initialParts.jy);
  const [viewJm, setViewJm] = useState(initialParts.jm);
  const [typedDraft, setTypedDraft] = useState(valueISO ? formatJalaliShort(valueISO) : '');
  const [typedError, setTypedError] = useState<string | null>(null);

  const todayParts = getJalaliParts(todayISO);
  const monthDays = getJalaliMonthDaysCount(viewJy, viewJm);
  const firstDayISO = jalaliPartsToISO(viewJy, viewJm, 1);
  const leadingEmpty = getSatWeekIndex(firstDayISO);

  const years: number[] = [];
  const minY = Math.min(todayParts.jy - 2, viewJy - 1);
  const maxY = Math.max(todayParts.jy + 5, viewJy + 2);
  for (let y = minY; y <= maxY; y += 1) years.push(y);

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      const p = getJalaliParts(valueISO ?? todayISO);
      setViewJy(p.jy);
      setViewJm(p.jm);
      setTypedDraft(valueISO ? formatJalaliShort(valueISO) : '');
      setTypedError(null);
    }
    setOpen(nextOpen);
  };

  const handleApplyTyped = () => {
    const trimmed = typedDraft.trim();
    if (!trimmed && allowNull) {
      selectDate(null);
      return;
    }
    const iso = parseJalaliInputToISO(trimmed);
    if (!iso) {
      setTypedError('تاریخ واردشده معتبر نیست. نمونهٔ درست: ۱۴۰۵/۱۰/۰۹');
      return;
    }
    setTypedError(null);
    selectDate(iso);
  };

  const stepMonth = (delta: number) => {
    let m = viewJm + delta;
    let y = viewJy;
    if (m < 1) {
      m = 12;
      y -= 1;
    } else if (m > 12) {
      m = 1;
      y += 1;
    }
    setViewJm(m);
    setViewJy(y);
  };

  const selectDate = (iso: string | null) => {
    onChange(iso);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            'w-full h-9 rounded-lg bg-[var(--bg-input)] border border-[var(--border-hairline)] px-3 text-sm flex items-center justify-between gap-2 text-start hover:border-[var(--border-strong)] transition-colors cursor-pointer',
            className
          )}
        >
          <span className="truncate text-[var(--text-primary)]">
            {valueISO ? formatJalaliFull(valueISO) : placeholder}
          </span>
          <CalendarIcon className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
        </button>
      </PopoverTrigger>

      <PopoverContent className="w-[310px]" align="start">
        <div className="flex flex-col gap-3">
          {/* Quick Presets */}
          <div className="flex flex-wrap gap-1.5">
            <Button
              size="sm"
              variant="secondary"
              className="text-xs h-7 px-2"
              onClick={() => selectDate(todayISO)}
            >
              امروز
            </Button>
            <Button
              size="sm"
              variant="secondary"
              className="text-xs h-7 px-2"
              onClick={() => selectDate(addDaysISO(todayISO, 1))}
            >
              فردا
            </Button>
            <Button
              size="sm"
              variant="secondary"
              className="text-xs h-7 px-2"
              onClick={() => selectDate(getNextSaturdayISO(todayISO))}
            >
              شنبه آینده
            </Button>
            {allowNull && (
              <Button
                size="sm"
                variant="ghost"
                className="text-xs h-7 px-2 ms-auto text-rose-400"
                onClick={() => selectDate(null)}
              >
                <X className="w-3 h-3" />
                حذف تاریخ
              </Button>
            )}
          </div>

          {/* Month / Year Navigation */}
          <div className="flex items-center justify-between gap-1.5">
            <Button size="icon" variant="secondary" className="h-7 w-7" onClick={() => stepMonth(-1)} aria-label="ماه قبل">
              <ChevronRight className="w-4 h-4" />
            </Button>
            <div className="flex items-center gap-1.5">
              <select
                aria-label="ماه شمسی"
                value={viewJm}
                onChange={(e) => setViewJm(Number(e.target.value))}
                className="h-7 rounded-lg bg-[var(--bg-input)] border border-[var(--border-hairline)] px-2 text-xs text-[var(--text-primary)]"
              >
                {PERSIAN_MONTH_NAMES.map((name, idx) => (
                  <option key={name} value={idx + 1}>
                    {name}
                  </option>
                ))}
              </select>
              <select
                aria-label="سال شمسی"
                value={viewJy}
                onChange={(e) => setViewJy(Number(e.target.value))}
                className="h-7 rounded-lg bg-[var(--bg-input)] border border-[var(--border-hairline)] px-2 text-xs text-[var(--text-primary)] tabular-nums"
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {toPersianDigits(y)}
                  </option>
                ))}
              </select>
            </div>
            <Button size="icon" variant="secondary" className="h-7 w-7" onClick={() => stepMonth(1)} aria-label="ماه بعد">
              <ChevronLeft className="w-4 h-4" />
            </Button>
          </div>

          {/* Typed Jalali Input (supports Persian/Latin digits with / or -) */}
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-1.5">
              <Input
                dir="ltr"
                value={typedDraft}
                onChange={(e) => {
                  const next = e.target.value;
                  setTypedDraft(next);
                  setTypedError(null);
                  const previewIso = parseJalaliInputToISO(next);
                  if (previewIso) {
                    const p = getJalaliParts(previewIso);
                    setViewJy(p.jy);
                    setViewJm(p.jm);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleApplyTyped();
                  }
                }}
                aria-label="ورود دستی تاریخ شمسی"
                placeholder="۱۴۰۵/۱۰/۰۹ یا 1405-10-09"
                className="h-7 flex-1 text-xs tabular-nums text-start px-2"
              />
              <Button size="sm" variant="secondary" className="h-7 px-2 text-[11px]" onClick={handleApplyTyped}>
                اعمال
              </Button>
            </div>
            {typedError && (
              <span className="text-[10px] text-[var(--status-danger)]">{typedError}</span>
            )}
          </div>

          {/* Weekday Headers (Saturday -> Friday) */}
          <div className="grid grid-cols-7 gap-1 text-center">
            {PERSIAN_WEEKDAYS_SAT_START.map((wd) => (
              <span key={wd.rruleCode} className="text-[11px] font-medium text-[var(--text-muted)] py-1">
                {wd.short}
              </span>
            ))}
          </div>

          {/* True Jalali Day Cells */}
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: leadingEmpty }, (_, i) => (
              <span key={`empty-${i}`} />
            ))}
            {Array.from({ length: monthDays }, (_, idx) => {
              const jd = idx + 1;
              const iso = jalaliPartsToISO(viewJy, viewJm, jd);
              const isSelected = iso === valueISO;
              const isToday = iso === todayISO;
              const info = getIranianCalendarDayInfo(iso);

              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => selectDate(iso)}
                  title={info.primaryLabel ?? formatJalaliFull(iso)}
                  className={cn(
                    'h-8 rounded-lg text-xs font-medium tabular-nums transition-colors cursor-pointer flex flex-col items-center justify-center relative',
                    isSelected
                      ? 'bg-[var(--accent-primary)] text-white font-bold shadow-sm'
                      : isToday
                        ? 'border border-sky-400/70 text-[var(--accent-cyan)] hover:bg-[var(--bg-hover)]'
                        : info.isHolidayOrFriday
                          ? 'text-[var(--status-danger)] hover:bg-rose-500/10 font-semibold'
                          : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                  )}
                >
                  <span>{toPersianDigits(jd)}</span>
                  {info.events.length > 0 && (
                    <span
                      aria-hidden="true"
                      className={cn(
                        'w-1.5 h-1.5 rounded-full absolute bottom-1',
                        isSelected
                          ? 'bg-white'
                          : info.isOfficialHoliday
                            ? 'bg-[var(--status-danger)]'
                            : 'bg-[var(--status-warning)]'
                      )}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
