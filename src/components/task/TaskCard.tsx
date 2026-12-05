import { useDraggable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import {
  AlertCircle,
  ArrowDown,
  Check,
  Clock,
  Flame,
  GripVertical,
  Minus,
  Moon,
  Pencil,
  Repeat,
  RotateCcw,
  Star,
  Sun,
  Timer
} from 'lucide-react';
import { CategoryBadge, hexToRgba } from '@/components/common/CategoryBadge';
import { describeRRulePersian } from '@/engines/recurrenceEngine';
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

const PRIORITY_STYLES = {
  high: { label: 'بالا', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/30', icon: AlertCircle },
  medium: { label: 'متوسط', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30', icon: Minus },
  low: { label: 'پایین', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30', icon: ArrowDown }
} as const;

const ENERGY_LABELS = {
  deep: 'تمرکز عمیق',
  medium: 'متوسط',
  light: 'سبک'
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

  const catColor = category?.color ?? '#818cf8';
  const doneSubtasks = task.subtasks.filter((s) => s.done).length;
  const totalSubtasks = task.subtasks.length;
  const pStyle = PRIORITY_STYLES[task.priority];
  const PriorityIcon = pStyle.icon;

  const style: React.CSSProperties = {
    borderInlineStartWidth: '3px',
    borderInlineStartColor: catColor,
    backgroundColor: isDragging ? hexToRgba(catColor, 0.14) : undefined,
    ...(transform ? { transform: CSS.Translate.toString(transform) } : {})
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        'group rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/85 hover:border-[var(--border-strong)] transition-[background-color,border-color,opacity,transform] duration-150 flex items-start gap-2.5 min-w-0',
        compact ? 'p-2.5' : 'p-3.5',
        task.completed && 'opacity-60',
        isDragging && 'opacity-80 shadow-2xl z-30'
      )}
    >
      {draggableId && (
        <button
          type="button"
          {...listeners}
          {...attributes}
          className="mt-1 text-[var(--text-subtle)] hover:text-[var(--text-secondary)] cursor-grab active:cursor-grabbing shrink-0"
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
          'mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer',
          task.completed
            ? 'bg-emerald-500 border-emerald-400 text-white'
            : 'border-[var(--border-strong)] hover:border-indigo-400'
        )}
      >
        {task.completed && <Check className="w-3.5 h-3.5" strokeWidth={2.7} />}
      </button>

      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2 min-w-0">
          <button
            type="button"
            onClick={() => onEdit(task)}
            title={task.title}
            className={cn(
              'text-start text-sm font-semibold text-[var(--text-primary)] hover:text-indigo-300 transition-colors cursor-pointer min-w-0 truncate block',
              task.completed && 'line-through text-[var(--text-muted)]'
            )}
          >
            {task.title}
          </button>
        </div>

        {/* Subtask Mini Progress Bar */}
        {totalSubtasks > 0 && (
          <div className="mt-2 flex items-center gap-2 min-w-0">
            <div className="flex-1 h-1.5 rounded-full bg-[var(--bg-input)] overflow-hidden">
              <div
                className="h-full rounded-full transition-[width] duration-200"
                style={{
                  width: `${Math.round((doneSubtasks / totalSubtasks) * 100)}%`,
                  backgroundColor: catColor
                }}
              />
            </div>
            <span className="text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
              {toPersianDigits(doneSubtasks)}/{toPersianDigits(totalSubtasks)}
            </span>
          </div>
        )}

        {/* Badges & Time Chips */}
        <div className="mt-2 flex flex-wrap items-center gap-1.5 min-w-0">
          <CategoryBadge category={category} compact />

          {task.startTime && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)] tabular-nums shrink-0">
              <Clock className="w-3 h-3 text-sky-400" />
              {toPersianDigits(task.startTime)}
              {task.endTime ? `–${toPersianDigits(task.endTime)}` : ''}
            </span>
          )}

          {!task.startTime && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
              {formatMinutesPersian(task.estimatedMinutes)}
            </span>
          )}

          <span className={cn('inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[11px] font-medium shrink-0', pStyle.cls)}>
            <PriorityIcon className="w-3 h-3 shrink-0" />
            <span>{pStyle.label}</span>
          </span>

          <span className="px-1.5 py-0.5 rounded-md bg-[var(--bg-input)] text-[11px] text-[var(--text-muted)] shrink-0">
            <Flame className="w-3 h-3 inline me-0.5 text-amber-400/80" />
            {ENERGY_LABELS[task.energyLevel]}
          </span>

          {task.isRecurring && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-indigo-500/15 text-indigo-300 border border-indigo-500/25 text-[11px] shrink-0">
              <Repeat className="w-3 h-3" />
              <span className="truncate max-w-[120px]">{describeRRulePersian(task.rrule)}</span>
            </span>
          )}

          {task.rolloverCount > 0 && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[11px] font-medium tabular-nums shrink-0">
              <RotateCcw className="w-3 h-3" />
              {toPersianDigits(task.rolloverCount)} بار به تعویق افتاده
            </span>
          )}

          {task.tags.slice(0, 2).map((tag) => (
            <span
              key={tag}
              className="px-1.5 py-0.5 rounded-md bg-[var(--bg-input)] text-[11px] text-[var(--text-muted)] truncate max-w-[90px]"
            >
              {tag}
            </span>
          ))}
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex items-center gap-0.5 shrink-0">
        {onToggleTimeOfDay && (
          <button
            type="button"
            onClick={() => onToggleTimeOfDay(task)}
            title={task.timeOfDay === 'day' ? 'انتقال به امشب' : 'انتقال به برنامه روز'}
            className="h-7 w-7 rounded-lg inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            {task.timeOfDay === 'day' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
          </button>
        )}
        <button
          type="button"
          onClick={() => onToggleTop3(task)}
          title="۳ کار حیاتی امروز"
          className={cn(
            'h-7 w-7 rounded-lg inline-flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer',
            task.isTop3 ? 'text-amber-400' : 'text-[var(--text-subtle)] hover:text-amber-300'
          )}
        >
          <Star className="w-3.5 h-3.5" fill={task.isTop3 ? 'currentColor' : 'none'} />
        </button>
        <button
          type="button"
          onClick={() => onFocusPomodoro(task)}
          title="شروع تمرکز پومودورو"
          className="h-7 w-7 rounded-lg inline-flex items-center justify-center text-[var(--text-subtle)] hover:text-sky-400 hover:bg-[var(--bg-hover)] cursor-pointer"
        >
          <Timer className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onEdit(task)}
          title="جزئیات و ویرایش"
          className="h-7 w-7 rounded-lg inline-flex items-center justify-center text-[var(--text-subtle)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
        >
          <Pencil className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
