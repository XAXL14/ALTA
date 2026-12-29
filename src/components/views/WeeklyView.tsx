import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCorners,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Calendar,
  CalendarX2,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Inbox,
  Plus,
  Repeat
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { CategoryIcon, hexToRgba } from '@/components/common/CategoryBadge';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/primitives';
import { getIranianCalendarDayInfo } from '@/data/iranianCalendar';
import { categoryRepo } from '@/db/repositories/categoryRepo';
import { taskRepo } from '@/db/repositories/taskRepo';
import { useTasksForRangeAndInbox } from '@/hooks/useScopedTasks';
import { useFilterStore } from '@/store/useFilterStore';
import { useUiStore } from '@/store/useUiStore';
import { useUndoStore } from '@/store/useUndoStore';
import type { Category, ProjectedTask } from '@/types/models';
import { cn } from '@/utils/cn';
import { blendOnSurface, ensureAccessibleColor } from '@/utils/contrastAudit';
import {
  addDaysISO,
  formatJalaliMonthDay,
  getJalaliWeekDaysISO,
  getTodayISO,
  getWeekdayFull
} from '@/utils/jalaliDate';
import { formatMinutesPersian, toPersianDigits } from '@/utils/persianDigits';
import { runWorkerProjectRange } from '@/workers/workerClient';

const DRAG_ID_SEP = '::';

function resolveDayCollisionTarget(
  overId: string,
  overData: { type?: string; dateISO?: string } | undefined
): { kind: 'day'; dateISO: string } | { kind: 'inbox' } | null {
  if (overId === 'inbox-rail' || overData?.type === 'inbox') {
    return { kind: 'inbox' };
  }
  if (overId.startsWith('day-')) {
    return { kind: 'day', dateISO: overId.slice(4) };
  }
  if (overData?.dateISO) {
    return { kind: 'day', dateISO: overData.dateISO };
  }
  if (overId.includes(DRAG_ID_SEP)) {
    const [prefix] = overId.split(DRAG_ID_SEP);
    if (prefix === 'inbox') return { kind: 'inbox' };
    return { kind: 'day', dateISO: prefix };
  }
  return null;
}

const weeklyCollisionDetection: CollisionDetection = (args) => {
  const pointerCollisions = pointerWithin(args);
  if (pointerCollisions.length > 0) {
    return pointerCollisions;
  }
  return closestCorners(args);
};

const SortableWeekTaskCard = memo(function SortableWeekTaskCard({
  task,
  category,
  surfaceTheme,
  dragPrefix,
  onToggle,
  onEdit
}: {
  task: ProjectedTask;
  category: Category | undefined;
  surfaceTheme: 'dark' | 'light';
  dragPrefix: string;
  onToggle: (t: ProjectedTask) => void;
  onEdit: (t: ProjectedTask) => void;
}) {
  const dragId = `${dragPrefix}${DRAG_ID_SEP}${task.id}`;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: dragId,
    data: { task, dateISO: dragPrefix === 'inbox' ? null : task.instanceDateISO }
  });

  const rawCatColor = category?.color ?? '#60a5fa';
  const baseBg = surfaceTheme === 'dark' ? '#12141A' : '#FFFFFF';
  const cardSurface = blendOnSurface(rawCatColor, baseBg, surfaceTheme === 'dark' ? 0.14 : 0.09);
  const catFg = ensureAccessibleColor(rawCatColor, cardSurface, 4.5);

  const style: React.CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition,
    backgroundColor: cardSurface,
    borderColor: hexToRgba(rawCatColor, 0.34),
    borderInlineStartWidth: '3px',
    borderInlineStartColor: rawCatColor
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      className={cn(
        'rounded-xl border p-2.5 flex flex-col gap-1.5 cursor-grab active:cursor-grabbing min-w-0 transition-opacity touch-none',
        task.completed && 'opacity-55',
        isDragging && 'opacity-35'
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
              : 'border-[var(--border-strong)] hover:border-[var(--accent-primary-ink)]'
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
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold truncate" style={{ color: catFg }}>
            <CategoryIcon icon={category.icon} className="w-3 h-3 shrink-0" />
            <span className="truncate">{category.name}</span>
          </span>
        )}
        {task.startTime && (
          <span className="ms-auto inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[var(--bg-canvas)]/75 text-[10px] text-[var(--text-secondary)] tabular-nums shrink-0">
            <Clock className="w-2.5 h-2.5" />
            {toPersianDigits(task.startTime)}
            {task.endTime ? `–${toPersianDigits(task.endTime)}` : ''}
          </span>
        )}
        {task.isRecurring && (
          <span className="inline-flex items-center gap-0.5 text-[10px] text-[var(--accent-primary-ink)] shrink-0" title="تکرارشونده">
            <Repeat className="w-3 h-3" />
          </span>
        )}
      </div>
    </div>
  );
});

const WeeklyDayColumn = memo(function WeeklyDayColumn({
  dayISO,
  todayISO,
  tasks,
  catMap,
  surfaceTheme,
  onAdd,
  onToggle,
  onEdit
}: {
  dayISO: string;
  todayISO: string;
  tasks: ProjectedTask[];
  catMap: Map<string, Category>;
  surfaceTheme: 'dark' | 'light';
  onAdd: (iso: string) => void;
  onToggle: (t: ProjectedTask) => void;
  onEdit: (t: ProjectedTask) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `day-${dayISO}`,
    data: { type: 'day', dateISO: dayISO }
  });

  const isToday = dayISO === todayISO;
  const calInfo = getIranianCalendarDayInfo(dayISO);
  const itemIds = tasks.map((t) => `${dayISO}${DRAG_ID_SEP}${t.id}`);
  const pendingMins = tasks.filter((t) => !t.completed).reduce((s, t) => s + t.estimatedMinutes, 0);

  return (
    <section
      ref={setNodeRef}
      data-week-date={dayISO}
      data-droppable-id={`day-${dayISO}`}
      className={cn(
        'rounded-2xl bento-card p-3 flex flex-col gap-2.5 min-h-[340px] min-w-[240px] lg:min-w-0 snap-start transition-colors',
        isToday && 'border-[var(--accent-primary)]/60 ring-1 ring-[var(--accent-primary)]/25',
        calInfo.isHolidayOrFriday && 'bg-rose-500/[0.04]',
        isOver && 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary-border)] ring-1 ring-[var(--accent-primary-ink)]/35'
      )}
    >
      <header className="flex items-start justify-between gap-2 pb-2 border-b border-[var(--border-hairline)]">
        <div className="min-w-0 flex flex-col gap-0.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className={cn('text-xs font-bold', calInfo.isHolidayOrFriday && 'text-[var(--status-danger)]')}>
              {getWeekdayFull(dayISO)}
            </span>
            {isToday && (
              <span className="px-1.5 py-0.5 rounded-md bg-[var(--accent-primary-soft)] text-[var(--accent-primary-ink)] text-[10px] font-bold">
                امروز
              </span>
            )}
            {calInfo.events.length > 0 && (
              <span
                title={calInfo.primaryLabel ?? ''}
                className={cn(
                  'inline-flex items-center gap-0.5 text-[10px]',
                  calInfo.isOfficialHoliday ? 'text-[var(--status-danger)]' : 'text-[var(--status-warning)]'
                )}
              >
                <Calendar className="w-3 h-3" />
              </span>
            )}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] tabular-nums flex flex-col gap-0.5 mt-0.5">
            <span className="whitespace-nowrap font-medium">{formatJalaliMonthDay(dayISO)}</span>
            {pendingMins > 0 && (
              <span className="text-[10px] text-[var(--text-subtle)] whitespace-nowrap">
                {formatMinutesPersian(pendingMins)}
              </span>
            )}
          </div>
          {calInfo.events[0] && (
            <span
              className={cn(
                'text-[10px] truncate',
                calInfo.isOfficialHoliday ? 'text-[var(--status-danger)]' : 'text-[var(--text-muted)]'
              )}
              title={calInfo.events.map((e) => e.title).join(' · ')}
            >
              {calInfo.events[0].title}
            </span>
          )}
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
        <div className="flex-1 flex flex-col gap-2 min-h-[160px]">
          {tasks.length === 0 ? (
            <EmptyState
              compact
              icon={CalendarX2}
              title="بدون برنامه"
              description="کارها را به این ستون بکشید یا اضافه کنید."
              className="flex-1"
            />
          ) : (
            tasks.map((t) => (
              <SortableWeekTaskCard
                key={`${dayISO}${DRAG_ID_SEP}${t.id}`}
                task={t}
                category={catMap.get(t.categoryId)}
                surfaceTheme={surfaceTheme}
                dragPrefix={dayISO}
                onToggle={onToggle}
                onEdit={onEdit}
              />
            ))
          )}
        </div>
      </SortableContext>
    </section>
  );
});

function WeeklyInboxRail({
  inboxTasks,
  catMap,
  surfaceTheme,
  onAdd,
  onToggle,
  onEdit
}: {
  inboxTasks: ProjectedTask[];
  catMap: Map<string, Category>;
  surfaceTheme: 'dark' | 'light';
  onAdd: () => void;
  onToggle: (t: ProjectedTask) => void;
  onEdit: (t: ProjectedTask) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: 'inbox-rail',
    data: { type: 'inbox', dateISO: null }
  });

  const itemIds = inboxTasks.map((t) => `inbox${DRAG_ID_SEP}${t.id}`);

  return (
    <section
      ref={setNodeRef}
      data-droppable-id="inbox-rail"
      className={cn(
        'rounded-2xl bento-card p-3 flex flex-col gap-2.5 transition-colors',
        isOver && 'bg-sky-500/12 border-sky-400/60 ring-1 ring-sky-400/35'
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Inbox className="w-4 h-4 text-sky-400" />
          <h2 className="text-xs font-bold text-[var(--text-primary)]">
            صندوق ورودی هفته ({toPersianDigits(inboxTasks.length)})
          </h2>
          <span className="text-[11px] text-[var(--text-muted)] hidden sm:inline">
            برای زمان‌بندی، کارها را مستقیم به ستون روزهای هفته بکشید
          </span>
        </div>
        <Button size="sm" variant="secondary" onClick={onAdd} className="h-7 text-xs">
          <Plus className="w-3.5 h-3.5" />
          افزودن به صندوق
        </Button>
      </div>

      <SortableContext items={itemIds} strategy={verticalListSortingStrategy}>
        {inboxTasks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border-hairline)] py-3 px-4 text-center text-[11px] text-[var(--text-subtle)]">
            همه کارهای صندوق ورودی زمان‌بندی شده‌اند؛ برای بازگرداندن کار به صندوق، آن را اینجا رها کنید.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 max-h-44 overflow-y-auto pe-1">
            {inboxTasks.slice(0, 24).map((t) => (
              <SortableWeekTaskCard
                key={`inbox${DRAG_ID_SEP}${t.id}`}
                task={t}
                category={catMap.get(t.categoryId)}
                surfaceTheme={surfaceTheme}
                dragPrefix="inbox"
                onToggle={onToggle}
                onEdit={onEdit}
              />
            ))}
          </div>
        )}
      </SortableContext>
    </section>
  );
}

export function WeeklyView() {
  const { anchorISO, setAnchorISO, openNewTaskInspector, openEditTaskInspector, theme } = useUiStore(
    useShallow((s) => ({
      anchorISO: s.weeklyAnchorISO,
      setAnchorISO: s.setWeeklyAnchorISO,
      openNewTaskInspector: s.openNewTaskInspector,
      openEditTaskInspector: s.openEditTaskInspector,
      theme: s.theme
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
  const [showInboxRail, setShowInboxRail] = useState(true);

  const todayISO = getTodayISO();
  const weekDays = useMemo(() => getJalaliWeekDaysISO(anchorISO), [anchorISO]);
  const weekStartISO = weekDays[0];
  const weekEndISO = weekDays[6];

  const categories = useLiveQuery(() => categoryRepo.list(), [], []);
  const scopedTasks = useTasksForRangeAndInbox(weekStartISO, weekEndISO);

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

  const inboxTasks = useMemo<ProjectedTask[]>(() => {
    const raw = scopedTasks.filter((t) => !t.rrule && t.dateISO === null && !t.completed && !t.deletedAt);
    return raw
      .filter((t) => visibleCats.length === 0 || visibleCats.includes(t.categoryId))
      .sort((a, b) => a.order - b.order)
      .map((t) => ({
        ...t,
        masterId: t.id,
        instanceDateISO: todayISO,
        isRecurring: false
      }));
  }, [scopedTasks, visibleCats, todayISO]);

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

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current as { task?: ProjectedTask } | undefined;
    if (data?.task) setDraggingTask(data.task);
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    setDraggingTask(null);
    const { active, over } = event;
    if (!over) return;

    const activeData = active.data.current as { task?: ProjectedTask; dateISO?: string | null } | undefined;
    const task = activeData?.task;
    if (!task) return;
    const fromDateISO = activeData?.dateISO ?? null;

    const overIdStr = String(over.id);
    const overData = over.data.current as { type?: string; dateISO?: string } | undefined;
    const target = resolveDayCollisionTarget(overIdStr, overData);
    if (!target) return;

    if (target.kind === 'inbox') {
      if (task.isRecurring) {
        pushToast('کارهای تکرارشونده را نمی‌توان به صندوق ورودی منتقل کرد.', 'info');
        return;
      }
      if (fromDateISO === null) return;
      const orderedIds = inboxTasks.map((t) => t.masterId);
      orderedIds.push(task.masterId);
      const res = await taskRepo.moveDayAndReorder(task.masterId, null, orderedIds, fromDateISO);
      if (res) recordTaskMutation('کار به صندوق ورودی برگردانده شد', res);
      return;
    }

    const targetDateISO = target.dateISO;
    if (!weekDays.includes(targetDateISO)) return;

    const targetList = filteredByDay.get(targetDateISO) ?? [];
    let orderedIds = targetList.map((t) => t.masterId);

    if (fromDateISO === targetDateISO) {
      const oldIdx = targetList.findIndex((t) => `${targetDateISO}${DRAG_ID_SEP}${t.id}` === String(active.id));
      const newIdx = targetList.findIndex((t) => `${targetDateISO}${DRAG_ID_SEP}${t.id}` === overIdStr);
      if (oldIdx !== -1 && newIdx !== -1 && oldIdx !== newIdx) {
        orderedIds = arrayMove(orderedIds, oldIdx, newIdx);
      }
    } else {
      const overTaskIdx = targetList.findIndex((t) => `${targetDateISO}${DRAG_ID_SEP}${t.id}` === overIdStr);
      orderedIds = orderedIds.filter((id) => id !== task.masterId);
      if (overTaskIdx >= 0) {
        orderedIds.splice(overTaskIdx, 0, task.masterId);
      } else {
        orderedIds.push(task.masterId);
      }
    }

    const res = await taskRepo.moveDayAndReorder(task.masterId, targetDateISO, orderedIds, fromDateISO);
    if (res) {
      const msg =
        targetDateISO !== fromDateISO
          ? task.isRecurring
            ? `این نوبت به ${getWeekdayFull(targetDateISO)} جابه‌جا شد`
            : `کار به ${getWeekdayFull(targetDateISO)} منتقل شد`
          : 'ترتیب کارهای روز تغییر کرد';
      recordTaskMutation(msg, res);
    }
  };

  const handleToggleWeekTask = useCallback(
    async (tk: ProjectedTask) => {
      const res = await taskRepo.toggleComplete(tk.masterId, tk.instanceDateISO);
      if (res) recordTaskMutation('وضعیت کار تغییر کرد', res);
    },
    [recordTaskMutation]
  );

  const handleEditWeekTask = useCallback(
    (tk: ProjectedTask) => openEditTaskInspector(tk.masterId),
    [openEditTaskInspector]
  );

  const handleAddWeekDayTask = useCallback(
    (iso: string) => openNewTaskInspector({ dateISO: iso }),
    [openNewTaskInspector]
  );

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

        <div className="flex items-center gap-1.5 flex-wrap">
          <Button
            size="sm"
            variant={showInboxRail ? 'primary' : 'secondary'}
            onClick={() => setShowInboxRail((v) => !v)}
          >
            <Inbox className="w-3.5 h-3.5" />
            <span>صندوق ورودی ({toPersianDigits(inboxTasks.length)})</span>
          </Button>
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

      {/* Accessible Category Filter Bar */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={resetCalendarCategories}
          className={cn(
            'px-2.5 py-1 rounded-lg text-xs border transition-colors cursor-pointer',
            visibleCats.length === 0
              ? 'bg-[var(--accent-primary)] border-white/15 text-white font-semibold'
              : 'bento-card text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          )}
        >
          همه دسته‌ها
        </button>
        {categories.map((cat) => {
          const active = visibleCats.length === 0 || visibleCats.includes(cat.id);
          const baseSurface = theme === 'dark' ? '#181818' : '#ffffff';
          const pillBg = blendOnSurface(cat.color, baseSurface, theme === 'dark' ? 0.16 : 0.1);
          const iconFg = ensureAccessibleColor(cat.color, pillBg, 4.5);
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => toggleCalendarCategory(cat.id, allCatIds)}
              className={cn(
                'px-2.5 py-1 rounded-lg text-xs border flex items-center gap-1.5 transition-[background-color,border-color,opacity] cursor-pointer',
                active ? 'text-[var(--text-primary)]' : 'opacity-45 bento-card text-[var(--text-muted)]'
              )}
              style={
                active
                  ? {
                      backgroundColor: pillBg,
                      borderColor: hexToRgba(cat.color, 0.42)
                    }
                  : undefined
              }
            >
              <CategoryIcon icon={cat.icon} className="w-3.5 h-3.5" style={{ color: iconFg }} />
              <span>{cat.name}</span>
            </button>
          );
        })}
      </div>

      {/* 7-Day Drag-and-Drop Columns + Inbox Rail */}
      <DndContext
        sensors={sensors}
        collisionDetection={weeklyCollisionDetection}
        onDragStart={handleDragStart}
        onDragEnd={(e) => void handleDragEnd(e)}
        onDragCancel={() => setDraggingTask(null)}
      >
        {showInboxRail && (
          <WeeklyInboxRail
            inboxTasks={inboxTasks}
            catMap={catMap}
            surfaceTheme={theme}
            onAdd={() => openNewTaskInspector({ dateISO: null })}
            onToggle={async (tk) => {
              const res = await taskRepo.toggleComplete(tk.masterId, tk.instanceDateISO);
              if (res) recordTaskMutation('وضعیت کار تغییر کرد', res);
            }}
            onEdit={(tk) => openEditTaskInspector(tk.masterId)}
          />
        )}

        <div className="flex lg:grid lg:grid-cols-7 gap-3 overflow-x-auto lg:overflow-x-visible snap-x snap-mandatory pb-2">
          {weekDays.map((dayISO) => (
            <WeeklyDayColumn
              key={dayISO}
              dayISO={dayISO}
              todayISO={todayISO}
              tasks={filteredByDay.get(dayISO) ?? []}
              catMap={catMap}
              surfaceTheme={theme}
              onAdd={handleAddWeekDayTask}
              onToggle={handleToggleWeekTask}
              onEdit={handleEditWeekTask}
            />
          ))}
        </div>

        {typeof document !== 'undefined' &&
          createPortal(
            <DragOverlay dropAnimation={null}>
              {draggingTask && (
                <div
                  dir="rtl"
                  lang="fa"
                  className="rounded-xl bento-elevated p-2.5 border-s-4 border-s-[var(--accent-primary)] w-56 shadow-2xl pointer-events-none"
                >
                  <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                    {draggingTask.title}
                  </div>
                  <div className="flex items-center gap-2 mt-1 text-[10px] text-[var(--text-muted)]">
                    <span>{formatMinutesPersian(draggingTask.estimatedMinutes)}</span>
                    {draggingTask.isRecurring && <span>· تکراری</span>}
                  </div>
                </div>
              )}
            </DragOverlay>,
            document.body
          )}
      </DndContext>
    </div>
  );
}
