import { useMemo } from 'react';
import {
  DndContext,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent
} from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, GripVertical } from 'lucide-react';
import { CategoryBadge, hexToRgba } from '@/components/common/CategoryBadge';
import { categoryRepo } from '@/db/repositories/categoryRepo';
import { taskRepo } from '@/db/repositories/taskRepo';
import { usePendingTasks } from '@/hooks/useScopedTasks';
import { useUiStore } from '@/store/useUiStore';
import { useUndoStore } from '@/store/useUndoStore';
import type { Category, Task } from '@/types/models';
import { cn } from '@/utils/cn';
import { formatJalaliShort, getTodayISO } from '@/utils/jalaliDate';
import { toPersianDigits } from '@/utils/persianDigits';

type QuadrantId = 'q1' | 'q2' | 'q3' | 'q4';

const QUADRANTS: Array<{
  id: QuadrantId;
  title: string;
  subtitle: string;
  accent: string;
  isUrgent: boolean;
  isImportant: boolean;
}> = [
  {
    id: 'q1',
    title: 'فوری و مهم',
    subtitle: 'انجام فوری (اولویت اول)',
    accent: '#f43f5e',
    isUrgent: true,
    isImportant: true
  },
  {
    id: 'q2',
    title: 'مهم و غیرفوری',
    subtitle: 'برنامه‌ریزی و تمرکز عمیق',
    accent: '#3b82f6',
    isUrgent: false,
    isImportant: true
  },
  {
    id: 'q3',
    title: 'فوری و غیرمهم',
    subtitle: 'واگذاری یا انجام سریع',
    accent: '#fbbf24',
    isUrgent: true,
    isImportant: false
  },
  {
    id: 'q4',
    title: 'غیرفوری و غیرمهم',
    subtitle: 'حذف یا انتقال به اوقات فراغت',
    accent: '#94a3b8',
    isUrgent: false,
    isImportant: false
  }
];

function DraggableQuadTask({
  task,
  category,
  onEdit,
  onToggle
}: {
  task: Task;
  category: Category | undefined;
  onEdit: (id: string) => void;
  onToggle: (t: Task) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `eis-${task.id}`,
    data: { task }
  });

  const catColor = category?.color ?? '#60a5fa';

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Translate.toString(transform),
        borderInlineStartWidth: '3px',
        borderInlineStartColor: catColor,
        backgroundColor: hexToRgba(catColor, 0.08)
      }}
      className={cn(
        'rounded-xl border border-[var(--border-hairline)] p-2.5 flex items-center gap-2 min-w-0',
        isDragging && 'opacity-70 shadow-2xl z-30'
      )}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        className="text-[var(--text-subtle)] hover:text-[var(--text-primary)] cursor-grab active:cursor-grabbing shrink-0"
        aria-label="کشیدن بین بخش‌ها"
      >
        <GripVertical className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={() => onToggle(task)}
        className={cn(
          'w-4 h-4 rounded border flex items-center justify-center shrink-0 cursor-pointer',
          task.completed
            ? 'bg-emerald-500 border-emerald-400 text-white'
            : 'border-[var(--border-strong)]'
        )}
        aria-label="تکمیل"
      >
        {task.completed && <Check className="w-3 h-3" />}
      </button>
      <button
        type="button"
        onClick={() => onEdit(task.id)}
        className="flex-1 text-xs font-semibold text-start truncate min-w-0 cursor-pointer hover:text-[var(--accent-primary-ink)]"
      >
        {task.title}
      </button>
      <CategoryBadge category={category} compact className="hidden sm:inline-flex" />
      {task.dateISO && (
        <span className="text-[10px] text-[var(--text-muted)] tabular-nums shrink-0">
          {formatJalaliShort(task.dateISO)}
        </span>
      )}
    </div>
  );
}

function QuadrantDropBox({
  quadrant,
  tasks,
  catMap,
  onEdit,
  onToggle
}: {
  quadrant: (typeof QUADRANTS)[number];
  tasks: Task[];
  catMap: Map<string, Category>;
  onEdit: (id: string) => void;
  onToggle: (t: Task) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: quadrant.id,
    data: { quadrant }
  });

  return (
    <section
      ref={setNodeRef}
      data-quadrant={quadrant.id}
      className={cn(
        'rounded-2xl bento-card p-4 flex flex-col gap-3 min-h-[260px] transition-[background-color,box-shadow] min-w-0',
        isOver && 'ring-2 ring-[var(--accent-primary-ink)]/50 bg-[var(--accent-primary-soft)]'
      )}
    >
      <header className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-hairline)]">
        <div className="min-w-0">
          <h2 className="text-sm font-bold flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: quadrant.accent }} />
            <span>{quadrant.title}</span>
          </h2>
          <p className="text-[11px] text-[var(--text-muted)] mt-0.5">{quadrant.subtitle}</p>
        </div>
        <span className="px-2 py-0.5 rounded-lg bg-[var(--bg-input)] text-xs font-bold tabular-nums">
          {toPersianDigits(tasks.length)}
        </span>
      </header>

      <div className="flex-1 flex flex-col gap-2">
        {tasks.length === 0 ? (
          <div className="flex-1 rounded-xl border border-dashed border-[var(--border-hairline)] flex items-center justify-center text-xs text-[var(--text-subtle)]">
            کارها را به این بخش بکشید
          </div>
        ) : (
          tasks.map((t) => (
            <DraggableQuadTask
              key={t.id}
              task={t}
              category={catMap.get(t.categoryId)}
              onEdit={onEdit}
              onToggle={onToggle}
            />
          ))
        )}
      </div>
    </section>
  );
}

export function EisenhowerView() {
  const openEditTaskInspector = useUiStore((s) => s.openEditTaskInspector);
  const recordTaskMutation = useUndoStore((s) => s.recordTaskMutation);

  const categories = useLiveQuery(() => categoryRepo.list(), [], []);
  const activeTasks = usePendingTasks(400);
  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const grouped = useMemo(() => {
    const map: Record<QuadrantId, Task[]> = { q1: [], q2: [], q3: [], q4: [] };
    for (const t of activeTasks) {
      if (t.isUrgent && t.isImportant) map.q1.push(t);
      else if (!t.isUrgent && t.isImportant) map.q2.push(t);
      else if (t.isUrgent && !t.isImportant) map.q3.push(t);
      else map.q4.push(t);
    }
    return map;
  }, [activeTasks]);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const todayISO = getTodayISO();

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over) return;
    const task = (active.data.current as { task?: Task } | undefined)?.task;
    const quad = (over.data.current as { quadrant?: (typeof QUADRANTS)[number] } | undefined)?.quadrant;
    if (!task || !quad) return;

    if (task.isUrgent === quad.isUrgent && task.isImportant === quad.isImportant) return;

    const nextPriority =
      quad.id === 'q1' ? 'high' : quad.id === 'q4' ? 'low' : task.priority;

    const res = await taskRepo.update(task.id, {
      isUrgent: quad.isUrgent,
      isImportant: quad.isImportant,
      priority: nextPriority
    });
    if (res) {
      recordTaskMutation(`کار به بخش «${quad.title}» منتقل شد`, res);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold">ماتریس آیزنهاور</h1>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            اولویت‌بندی هوشمند بر اساس فوریت و اهمیت (با کشیدن و رها کردن بین چهار خانه)
          </p>
        </div>
      </div>

      <DndContext sensors={sensors} onDragEnd={(e) => void handleDragEnd(e)}>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {QUADRANTS.map((q) => (
            <QuadrantDropBox
              key={q.id}
              quadrant={q}
              tasks={grouped[q.id]}
              catMap={catMap}
              onEdit={openEditTaskInspector}
              onToggle={async (t) => {
                const res = await taskRepo.toggleComplete(t.id, t.dateISO ?? todayISO);
                if (res) recordTaskMutation('وضعیت کار تغییر کرد', res);
              }}
            />
          ))}
        </div>
      </DndContext>
    </div>
  );
}
