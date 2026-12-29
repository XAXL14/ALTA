import { useDraggable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import {
  Check,
  Clock,
  GripVertical,
  Moon,
  Pencil,
  Repeat,
  RotateCcw,
  Star,
  Sun,
  Timer
} from 'lucide-react';
import { CategoryBadge } from '@/components/common/CategoryBadge';
import type { Category, ProjectedTask } from '@/types/models';
import { cn } from '@/utils/cn';
import { formatMinutesPersian, toPersianDigits } from '@/utils/persianDigits';

interface TaskCardProps {
  task: ProjectedTask;
  category: Category | undefined;
  compact?: boolean;
  draggableId?: string;
  dragData?: Record<string, unknown>;
  onToggleComplete: (task: ProjectedTask) => void;
  onToggleTop3: (task: ProjectedTask) => void;
  onEdit: (task: ProjectedTask) => void;
  onFocusPomodoro: (task: ProjectedTask) => void;
  onToggleTimeOfDay?: (task: ProjectedTask) => void;
}

const PRIORITY_DOT_CLS = {
  high: 'bg-rose-400',
  medium: 'bg-amber-400',
  low: 'bg-emerald-400'
} as const;

export function TaskCard({
  task,
  category,
  compact = false,
  draggableId,
  dragData,
  onToggleComplete,
  onToggleTop3,
  onEdit,
  onFocusPomodoro,
  onToggleTimeOfDay
}: TaskCardProps) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: draggableId ?? `task-card-${task.id}-${task.instanceDateISO}`,
    data: dragData ?? { task },
    disabled: !draggableId
  });

  const catColor = category?.color ?? '#60A5FA';
  const subtasks = task.subtasks ?? [];
  const doneSubtasks = subtasks.filter((s) => s.done).length;
  const totalSubtasks = subtasks.length;

  const style: React.CSSProperties = {
    borderInlineStartWidth: '3px',
    borderInlineStartColor: catColor,
    ...(transform ? { transform: CSS.Translate.toString(transform) } : {})
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        'group rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/90 hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] transition-[background-color,border-color,opacity,transform] duration-150 flex flex-col gap-1.5 min-w-0',
        compact ? 'px-2.5 py-2' : 'px-3 py-2.5',
        task.completed && 'opacity-55',
        isDragging && 'opacity-80 z-30'
      )}
    >
      {/* Calm 4-Signal Primary Line */}
      <div className="flex items-center gap-2 min-w-0">
        {draggableId && (
          <button
            type="button"
            {...listeners}
            {...attributes}
            className="text-[var(--text-subtle)] hover:text-[var(--text-secondary)] cursor-grab active:cursor-grabbing shrink-0"
            aria-label="کشیدن کار"
          >
            <GripVertical className="w-3.5 h-3.5" />
          </button>
        )}

        <button
          type="button"
          onClick={() => onToggleComplete(task)}
          aria-label={task.completed ? 'لغو تکمیل کار' : 'تکمیل کار'}
          className={cn(
            'w-[18px] h-[18px] rounded-[6px] border flex items-center justify-center shrink-0 transition-colors duration-150 cursor-pointer',
            task.completed
              ? 'bg-[var(--status-success)] border-emerald-400 text-white'
              : 'border-[var(--border-strong)] hover:border-[var(--accent-primary-ink)]'
          )}
        >
          {task.completed && <Check className="w-3 h-3" strokeWidth={2.7} />}
        </button>

        <span
          aria-hidden="true"
          title={`اولویت ${task.priority === 'high' ? 'بالا' : task.priority === 'medium' ? 'متوسط' : 'پایین'}`}
          className={cn('w-1.5 h-1.5 rounded-full shrink-0', PRIORITY_DOT_CLS[task.priority])}
        />

        <button
          type="button"
          onClick={() => onEdit(task)}
          title={task.title}
          className={cn(
            'flex-1 text-start text-[13px] font-semibold text-[var(--text-primary)] hover:text-[var(--accent-primary-ink)] transition-colors cursor-pointer min-w-0 truncate',
            task.completed && 'line-through text-[var(--text-muted)]'
          )}
        >
          {task.title}
        </button>

        {/* Compact Time Signal */}
        {task.startTime ? (
          <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)] tabular-nums shrink-0">
            <Clock className="w-3 h-3 text-[var(--accent-primary-ink)]" />
            {toPersianDigits(task.startTime)}
            {task.endTime ? `–${toPersianDigits(task.endTime)}` : ''}
          </span>
        ) : (
          <span className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] text-[var(--text-subtle)] tabular-nums shrink-0">
            {formatMinutesPersian(task.estimatedMinutes)}
          </span>
        )}

        {/* Accessible Category Badge */}
        <CategoryBadge category={category} compact className="shrink-0" />
      </div>

      {/* Subtle Compact Metadata & Hover Micro-Actions */}
      {(totalSubtasks > 0 || task.isRecurring || task.rolloverCount > 0 || task.startTime || true) && (
        <div className="flex items-center justify-between gap-2 ps-6 min-w-0">
          <div className="flex items-center gap-2 text-[11px] text-[var(--text-subtle)] min-w-0 tabular-nums">
            {task.startTime && (
              <span className="sm:hidden inline-flex items-center gap-1 text-[10px] text-[var(--text-secondary)]">
                <Clock className="w-2.5 h-2.5 text-[var(--accent-primary-ink)]" />
                {toPersianDigits(task.startTime)}
                {task.endTime ? `–${toPersianDigits(task.endTime)}` : ''}
              </span>
            )}
            {totalSubtasks > 0 && (
              <span className="inline-flex items-center gap-1.5 shrink-0">
                <span className="w-10 h-1 rounded-full bg-[var(--bg-input)] overflow-hidden inline-block">
                  <span
                    className="block h-full rounded-full"
                    style={{
                      width: `${Math.round((doneSubtasks / totalSubtasks) * 100)}%`,
                      backgroundColor: catColor
                    }}
                  />
                </span>
                <span>
                  {toPersianDigits(doneSubtasks)}/{toPersianDigits(totalSubtasks)}
                </span>
              </span>
            )}
            {task.isRecurring && (
              <span className="inline-flex items-center gap-0.5 text-[var(--accent-primary-ink)] shrink-0" title="تکرارشونده">
                <Repeat className="w-3 h-3" />
              </span>
            )}
            {task.rolloverCount > 0 && (
              <span
                className="inline-flex items-center gap-0.5 text-[var(--status-warning)] font-medium shrink-0"
                title={`${toPersianDigits(task.rolloverCount)} بار به تعویق افتاده`}
              >
                <RotateCcw className="w-3 h-3" />
                <span>{toPersianDigits(task.rolloverCount)}×</span>
              </span>
            )}
          </div>

          {/* Floating Micro-Actions (revealed cleanly on hover/focus) */}
          <div className="flex items-center gap-0.5 shrink-0 opacity-100 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 transition-opacity duration-150">
            {onToggleTimeOfDay && (
              <button
                type="button"
                onClick={() => onToggleTimeOfDay(task)}
                title={task.timeOfDay === 'day' ? 'انتقال به امشب' : 'انتقال به برنامه روز'}
                className="h-6 w-6 rounded-md inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                {task.timeOfDay === 'day' ? <Moon className="w-3 h-3" /> : <Sun className="w-3 h-3" />}
              </button>
            )}
            <button
              type="button"
              onClick={() => onToggleTop3(task)}
              title="۳ کار حیاتی امروز"
              className={cn(
                'h-6 w-6 rounded-md inline-flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer',
                task.isTop3 ? 'text-amber-400' : 'text-[var(--text-subtle)] hover:text-amber-400'
              )}
            >
              <Star className="w-3 h-3" fill={task.isTop3 ? 'currentColor' : 'none'} />
            </button>
            <button
              type="button"
              onClick={() => onFocusPomodoro(task)}
              title="شروع تمرکز پومودورو"
              className="h-6 w-6 rounded-md inline-flex items-center justify-center text-[var(--text-subtle)] hover:text-[var(--accent-primary-ink)] hover:bg-[var(--bg-hover)] cursor-pointer"
            >
              <Timer className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onEdit(task)}
              title="جزئیات و ویرایش"
              className="h-6 w-6 rounded-md inline-flex items-center justify-center text-[var(--text-subtle)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
            >
              <Pencil className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
