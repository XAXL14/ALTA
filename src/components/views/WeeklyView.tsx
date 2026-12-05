import { useEffect, useMemo, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent
} from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, ChevronLeft, ChevronRight, Clock, Plus, Repeat } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { CategoryIcon, hexToRgba } from '@/components/common/CategoryBadge';
import { Button } from '@/components/ui/primitives';
import { categoryRepo } from '@/db/repositories/categoryRepo';
import { taskRepo } from '@/db/repositories/taskRepo';
import { useTasksForRange } from '@/hooks/useScopedTasks';
import { useFilterStore } from '@/store/useFilterStore';
import { useUiStore } from '@/store/useUiStore';
import { useUndoStore } from '@/store/useUndoStore';
import type { Category, ProjectedTask } from '@/types/models';
import { cn } from '@/utils/cn';
import {
  addDaysISO,
  formatJalaliMonthDay,
  getJalaliWeekDaysISO,
  getTodayISO,
  getWeekdayFull,
  isFridayISO
} from '@/utils/jalaliDate';
import { toPersianDigits } from '@/utils/persianDigits';
import { runWorkerProjectRange } from '@/workers/workerClient';

function SortableWeekTaskCard({
  task,
  category,
  onToggle,
  onEdit
}: {
  task: ProjectedTask;
  category: Category | undefined;
  onToggle: (t: ProjectedTask) => void;
  onEdit: (t: ProjectedTask) => void;
}) {
  const dragId = `${task.instanceDateISO}::${task.id}`;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: dragId,
    data: { task, dateISO: task.instanceDateISO }
  });

  const catColor = category?.color ?? '#818cf8';

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    backgroundColor: hexToRgba(catColor, 0.14),
    borderColor: hexToRgba(catColor, 0.3),
    borderInlineStartWidth: '3px',
    borderInlineStartColor: catColor
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      className={cn(
        'rounded-xl border p-2.5 flex flex-col gap-1.5 cursor-grab active:cursor-grabbing min-w-0 transition-opacity',
        task.completed && 'opacity-55',
        isDragging && 'opacity-40'
      )}
    >
      <div className="flex items-start gap-2 min-w-0">
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onToggle(task);
          }}
          className={cn(
            'mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 cursor-pointer',
            task.completed
              ? 'bg-emerald-500 border-emerald-400 text-white'
              : 'border-[var(--border-strong)] hover:border-indigo-400'
          )}
          aria-label="تکمیل کار"
        >
          {task.completed && <Check className="w-3 h-3" />}
        </button>

        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => onEdit(task)}
          title={task.title}
          className={cn(
            'text-xs font-semibold text-start text-[var(--text-primary)] line-clamp-2 min-w-0 flex-1 cursor-pointer hover:underline',
            task.completed && 'line-through text-[var(--text-muted)]'
          )}
        >
          {task.title}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1 min-w-0">
        {category && (
          <span className="inline-flex items-center gap-1 text-[10px] font-medium truncate" style={{ color: catColor }}>
            <CategoryIcon icon={category.icon} className="w-3 h-3 shrink-0" />
            <span className="truncate">{category.name}</span>
          </span>
        )}
        {task.startTime && (
          <span className="ms-auto inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[var(--bg-canvas)]/70 text-[10px] text-[var(--text-secondary)] tabular-nums shrink-0">
            <Clock className="w-2.5 h-2.5" />
            {toPersianDigits(task.startTime)}
            {task.endTime ? `–${toPersianDigits(task.endTime)}` : ''}
          </span>
        )}
        {task.isRecurring && (
          <span className="inline-flex items-center text-[10px] text-indigo-300 shrink-0" title="تکرارشونده">
            <Repeat className="w-3 h-3" />
          </span>
        )}
      </div>
    </div>
  );
}

function WeeklyDayColumn({
  dayISO,
  todayISO,
  tasks,
  catMap,
  onAdd,
  onToggle,
  onEdit
}: {
  dayISO: string;
  todayISO: string;
  tasks: ProjectedTask[];
  catMap: Map<string, Category>;
  onAdd: (iso: string) => void;
  onToggle: (t: ProjectedTask) => void;
  onEdit: (t: ProjectedTask) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `week-col-${dayISO}`,
    data: { dateISO: dayISO }
  });

  const isToday = dayISO === todayISO;
  const isFri = isFridayISO(dayISO);
  const itemIds = tasks.map((t) => `${dayISO}::${t.id}`);

  return (
    <section
      ref={setNodeRef}
      data-week-date={dayISO}
      className={cn(
        'rounded-2xl bento-card p-3 flex flex-col gap-2.5 min-h-[340px] min-w-0 transition-colors',
        isToday && 'border-indigo-500/50 ring-1 ring-indigo-500/20',
        isFri && 'bg-rose-500/[0.03]',
        isOver && 'bg-indigo-500/10 border-indigo-400/50'
      )}
    >
      <header className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-hairline)]">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className={cn('text-xs font-bold', isFri && 'text-rose-400')}>{getWeekdayFull(dayISO)}</span>
            {isToday && (
              <span className="px-1.5 py-0.5 rounded-md bg-indigo-500/20 text-indigo-300 text-[10px] font-bold">
                امروز
              </span>
            )}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] tabular-nums">{formatJalaliMonthDay(dayISO)}</div>
        </div>
        <button
          type="button"
          onClick={() => onAdd(dayISO)}
          className="h-7 w-7 rounded-lg bg-[var(--bg-input)] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
          aria-label={`افزودن کار برای ${getWeekdayFull(dayISO)}`}
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </header>

      <SortableContext items={itemIds} strategy={verticalListSortingStrategy}>
        <div className="flex-1 flex flex-col gap-2 min-h-[120px]">
          {tasks.length === 0 ? (
            <div className="flex-1 rounded-xl border border-dashed border-[var(--border-hairline)] flex items-center justify-center text-[11px] text-[var(--text-subtle)] p-2">
              بدون برنامه
            </div>
          ) : (
            tasks.map((t) => (
              <SortableWeekTaskCard
                key={`${dayISO}::${t.id}`}
                task={t}
                category={catMap.get(t.categoryId)}
                onToggle={onToggle}
                onEdit={onEdit}
              />
            ))
          )}
        </div>
      </SortableContext>
    </section>
  );
}

export function WeeklyView() {
  const { anchorISO, setAnchorISO, openNewTaskInspector, openEditTaskInspector } = useUiStore(
    useShallow((s) => ({
      anchorISO: s.weeklyAnchorISO,
      setAnchorISO: s.setWeeklyAnchorISO,
      openNewTaskInspector: s.openNewTaskInspector,
      openEditTaskInspector: s.openEditTaskInspector
    }))
  );
  const { visibleCats, toggleCalendarCategory, resetCalendarCategories } = useFilterStore(
    useShallow((s) => ({
      visibleCats: s.calendarVisibleCategories,
      toggleCalendarCategory: s.toggleCalendarCategory,
      resetCalendarCategories: s.resetCalendarCategories
    }))
  );
  const { recordTaskMutation, pushToast } = useUndoStore(
    useShallow((s) => ({
      recordTaskMutation: s.recordTaskMutation,
      pushToast: s.pushToast
    }))
  );

  const [draggingTask, setDraggingTask] = useState<ProjectedTask | null>(null);

  const todayISO = getTodayISO();
  const weekDays = useMemo(() => getJalaliWeekDaysISO(anchorISO), [anchorISO]);
  const weekStartISO = weekDays[0];
  const weekEndISO = weekDays[6];

  const categories = useLiveQuery(() => categoryRepo.list(), [], []);
  const scopedTasks = useTasksForRange(weekStartISO, weekEndISO);

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const allCatIds = useMemo(() => categories.map((c) => c.id), [categories]);

  const [tasksByDay, setTasksByDay] = useState<Map<string, ProjectedTask[]>>(() => new Map());

  useEffect(() => {
    let cancelled = false;
    void runWorkerProjectRange(scopedTasks, weekStartISO, weekEndISO).then((map) => {
      if (!cancelled) setTasksByDay(map);
    });
    return () => {
      cancelled = true;
    };
  }, [scopedTasks, weekStartISO, weekEndISO]);

  const filteredByDay = useMemo(() => {
    const out = new Map<string, ProjectedTask[]>();
    for (const dayISO of weekDays) {
      const list = tasksByDay.get(dayISO) ?? [];
      out.set(
        dayISO,
        visibleCats.length === 0 ? list : list.filter((t) => visibleCats.includes(t.categoryId))
      );
    }
    return out;
  }, [tasksByDay, weekDays, visibleCats]);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current as { task?: ProjectedTask } | undefined;
    if (data?.task) setDraggingTask(data.task);
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    setDraggingTask(null);
    const { active, over } = event;
    if (!over) return;

    const activeData = active.data.current as { task?: ProjectedTask; dateISO?: string } | undefined;
    const task = activeData?.task;
    const fromDateISO = activeData?.dateISO;
    if (!task || !fromDateISO) return;

    const overIdStr = String(over.id);
    const overData = over.data.current as { dateISO?: string } | undefined;
    const targetDateISO =
      overData?.dateISO ??
      (overIdStr.startsWith('week-col-') ? overIdStr.replace('week-col-', '') : fromDateISO);

    if (task.isRecurring && targetDateISO !== fromDateISO) {
      pushToast('کارهای تکرارشونده از طریق تنظیمات RFC 5545 زمان‌بندی می‌شوند.', 'warning');
      return;
    }

    const currentTargetList = (tasksByDay.get(targetDateISO) ?? []).map((t) => t.masterId);
    let orderedIds = currentTargetList.filter((id) => id !== task.masterId);

    if (overIdStr.includes('::')) {
      const [, overTaskId] = overIdStr.split('::');
      const idx = orderedIds.indexOf(overTaskId);
      if (idx >= 0) {
        orderedIds.splice(idx, 0, task.masterId);
      } else {
        orderedIds.push(task.masterId);
      }
    } else {
      orderedIds.push(task.masterId);
    }

    const res = await taskRepo.moveDayAndReorder(task.masterId, targetDateISO, orderedIds);
    if (res) {
      recordTaskMutation(
        targetDateISO !== fromDateISO
          ? `کار به ${getWeekdayFull(targetDateISO)} منتقل شد`
          : 'ترتیب کارهای روز تغییر کرد',
        res
      );
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Header & Week Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="text-xl sm:text-2xl font-extrabold">نمای هفتگی (شنبه تا جمعه)</h1>
          <span className="px-3 py-1 rounded-xl bento-card text-xs text-[var(--text-secondary)] tabular-nums">
            {formatJalaliMonthDay(weekDays[0])} تا {formatJalaliMonthDay(weekDays[6])}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            size="icon"
            variant="secondary"
            onClick={() => setAnchorISO(addDaysISO(anchorISO, -7))}
            aria-label="هفته قبل"
          >
            <ChevronRight className="w-4 h-4" />
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setAnchorISO(todayISO)}>
            هفته جاری
          </Button>
          <Button
            size="icon"
            variant="secondary"
            onClick={() => setAnchorISO(addDaysISO(anchorISO, 7))}
            aria-label="هفته بعد"
          >
            <ChevronLeft className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {/* Category Filter Bar */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={resetCalendarCategories}
          className={cn(
            'px-2.5 py-1 rounded-lg text-xs border transition-colors cursor-pointer',
            visibleCats.length === 0
              ? 'bg-indigo-500 border-indigo-400 text-white font-semibold'
              : 'bento-card text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          )}
        >
          همه دسته‌ها
        </button>
        {categories.map((cat) => {
          const active = visibleCats.length === 0 || visibleCats.includes(cat.id);
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => toggleCalendarCategory(cat.id, allCatIds)}
              className={cn(
                'px-2.5 py-1 rounded-lg text-xs border flex items-center gap-1.5 transition-all cursor-pointer',
                active
                  ? 'text-[var(--text-primary)]'
                  : 'opacity-40 bento-card text-[var(--text-muted)]'
              )}
              style={
                active
                  ? {
                      backgroundColor: hexToRgba(cat.color, 0.14),
                      borderColor: hexToRgba(cat.color, 0.4)
                    }
                  : undefined
              }
            >
              <CategoryIcon icon={cat.icon} className="w-3.5 h-3.5" style={{ color: cat.color }} />
              <span>{cat.name}</span>
            </button>
          );
        })}
      </div>

      {/* 7-Day Drag-and-Drop Columns */}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={handleDragStart}
        onDragEnd={(e) => void handleDragEnd(e)}
      >
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-7 gap-3">
          {weekDays.map((dayISO) => (
            <WeeklyDayColumn
              key={dayISO}
              dayISO={dayISO}
              todayISO={todayISO}
              tasks={filteredByDay.get(dayISO) ?? []}
              catMap={catMap}
              onAdd={(iso) => openNewTaskInspector({ dateISO: iso })}
              onToggle={async (tk) => {
                const res = await taskRepo.toggleComplete(tk.masterId, tk.instanceDateISO);
                if (res) recordTaskMutation('وضعیت کار تغییر کرد', res);
              }}
              onEdit={(tk) => openEditTaskInspector(tk.masterId)}
            />
          ))}
        </div>

        <DragOverlay>
          {draggingTask && (
            <div className="rounded-xl bento-elevated p-2.5 text-xs font-bold shadow-2xl w-48 truncate">
              {draggingTask.title}
            </div>
          )}
        </DragOverlay>
      </DndContext>
    </div>
  );
}
