import type { ReactNode } from 'react';
import { Button } from '@/components/ui/primitives';
import { cn } from '@/utils/cn';

export type EmptyMotif = 'tasks' | 'calendar' | 'habits' | 'notes' | 'focus';

interface EmptyStateProps {
  icon?: React.ComponentType<{ className?: string }>;
  motif?: EmptyMotif;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  compact?: boolean;
  className?: string;
  children?: ReactNode;
}

function GeometricMotif({ motif }: { motif: EmptyMotif }) {
  return (
    <svg
      viewBox="0 0 64 48"
      className="w-12 h-9 text-[var(--text-subtle)]"
      fill="none"
      aria-hidden="true"
    >
      {/* Subtle ALTA Architectural A-Horizon Base Motif */}
      <path
        d="M8 40 L26 10 L44 40 M15 29 H37"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.45"
      />
      {motif === 'calendar' && (
        <rect
          x="36"
          y="14"
          width="20"
          height="20"
          rx="3"
          stroke="currentColor"
          strokeWidth="1.2"
          opacity="0.7"
        />
      )}
      {motif === 'habits' && (
        <circle cx="48" cy="22" r="9" stroke="currentColor" strokeWidth="1.2" opacity="0.7" />
      )}
      {motif === 'notes' && (
        <path d="M38 18 H56 M38 25 H52 M38 32 H48" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" opacity="0.7" />
      )}
      {motif === 'focus' && (
        <circle cx="26" cy="24" r="14" stroke="currentColor" strokeWidth="1.1" strokeDasharray="2.5 3.5" opacity="0.65" />
      )}
      {motif === 'tasks' && (
        <path d="M40 24 L45 29 L55 18" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" opacity="0.7" />
      )}
      <circle cx="26" cy="10" r="2.2" fill="var(--accent-primary-ink)" />
    </svg>
  );
}

export function EmptyState({
  icon: Icon,
  motif = 'tasks',
  title,
  description,
  actionLabel,
  onAction,
  compact = false,
  className,
  children
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'rounded-xl border border-dashed border-[var(--border-strong)] bg-transparent flex flex-col items-center justify-center text-center',
        compact ? 'px-4 py-5 gap-2' : 'px-6 py-9 gap-3',
        className
      )}
    >
      <div className="flex items-center justify-center">
        {Icon ? (
          <div className="relative flex items-center justify-center">
            <GeometricMotif motif={motif} />
            <Icon className="w-3.5 h-3.5 text-[var(--accent-primary-ink)] absolute -bottom-0.5 -end-1 opacity-85" />
          </div>
        ) : (
          <GeometricMotif motif={motif} />
        )}
      </div>
      <div className="flex flex-col gap-1 max-w-xs">
        <div className={cn('font-semibold text-[var(--text-primary)]', compact ? 'text-xs' : 'text-sm')}>
          {title}
        </div>
        <p className={cn('text-[var(--text-muted)] leading-relaxed', compact ? 'text-[11px]' : 'text-xs')}>
          {description}
        </p>
      </div>
      {actionLabel && onAction && (
        <Button size="sm" variant="secondary" onClick={onAction} className="mt-1">
          {actionLabel}
        </Button>
      )}
      {children}
    </div>
  );
}
