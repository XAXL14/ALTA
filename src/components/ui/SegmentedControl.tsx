import { useId } from 'react';
import { motion } from 'motion/react';
import { cn } from '@/utils/cn';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

interface SegmentedControlProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: readonly SegmentedOption<T>[];
  size?: 'sm' | 'md';
  className?: string;
  ariaLabel?: string;
}

export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  size = 'sm',
  className,
  ariaLabel
}: SegmentedControlProps<T>) {
  const groupId = useId();

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        'inline-flex w-fit max-w-full items-center rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] p-0.5 gap-0.5',
        className
      )}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={cn(
              'relative rounded-[9px] font-medium cursor-pointer transition-colors duration-150 select-none whitespace-nowrap',
              size === 'sm' ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs',
              active
                ? 'text-[var(--text-primary)] font-semibold'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            )}
          >
            {active && (
              <motion.span
                layoutId={`seg-thumb-${groupId}`}
                transition={{ type: 'spring', stiffness: 520, damping: 38, mass: 0.5 }}
                className="absolute inset-0 rounded-[9px] bg-[var(--bg-elevated)] border border-[var(--border-strong)] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                aria-hidden="true"
              />
            )}
            <span className="relative z-10">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
