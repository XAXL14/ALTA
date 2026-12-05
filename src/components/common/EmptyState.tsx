import type { ReactNode } from 'react';
import { Button } from '@/components/ui/primitives';
import { cn } from '@/utils/cn';

interface EmptyStateProps {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  compact?: boolean;
  className?: string;
  children?: ReactNode;
}

export function EmptyState({
  icon: Icon,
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
        'rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-input)]/60 flex flex-col items-center justify-center text-center',
        compact ? 'px-4 py-6 gap-2' : 'px-6 py-10 gap-3',
        className
      )}
    >
      <div
        className={cn(
          'rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--accent-primary-ink)] shadow-sm',
          compact ? 'w-10 h-10' : 'w-12 h-12'
        )}
      >
        <Icon className={compact ? 'w-5 h-5' : 'w-6 h-6'} />
      </div>
      <div className="max-w-xs flex flex-col gap-1">
        <h3 className={cn('font-bold text-[var(--text-primary)]', compact ? 'text-xs' : 'text-sm')}>
          {title}
        </h3>
        <p className="text-xs text-[var(--text-muted)] leading-relaxed">{description}</p>
      </div>
      {actionLabel && onAction && (
        <Button size="sm" variant="primary" onClick={onAction} className="mt-1">
          {actionLabel}
        </Button>
      )}
      {children}
    </div>
  );
}
