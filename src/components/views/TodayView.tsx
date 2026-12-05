import { useEffect, useMemo, useState } from 'react';
import {
  DndContext,
  PointerSensor,
  TouchSensor,
  closestCenter,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent
} from '@dnd-kit/core';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Inbox,
  Moon,
  Plus,
  Search,
  Sparkles,
  Star,
  Sun,
  Sunrise
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { hexToRgba } from '@/components/common/CategoryBadge';
import { EmptyState } from '@/components/common/EmptyState';
import { VirtualList } from '@/components/common/VirtualList';
import { AdaptivePlannerModal } from '@/components/intelligence/AdaptivePlannerModal';
import { DeadlineRiskCard } from '@/components/intelligence/DeadlineRiskCard';
import { CommandCenterBento } from '@/components/os/CommandCenterBento';
import { TaskCard } from '@/components/task/TaskCard';
import { Button, Input } from '@/components/ui/primitives';
import { getIranianCalendarDayInfo } from '@/data/iranianCalendar';
import { categoryRepo } from '@/db/repositories/categoryRepo';
import { settingsRepo } from '@/db/repositories/exportImportRepo';
import { taskRepo } from '@/db/repositories/taskRepo';
import { generateAdaptivePlanProposal } from '@/engines/intelligence/adaptivePlanner';
import { evaluateDeadlineRisks } from '@/engines/intelligence/deadlineEngine';
import { getProjectedTasksForDate } from '@/engines/recurrenceEngine';
import {
  HOUR_HEIGHT_PX,
  TIMELINE_END_MINUTES,
  TIMELINE_START_MINUTES,
  computeFreeTimeGaps,
  computeSideBySideTimeBlocks,
  minutesToTimeString,
  snapMinutesTo15,
  timeStringToMinutes,
  type PositionedTimeBlock
} from '@/engines/timeBlockLayout';
import { useTasksForDateAndInbox } from '@/hooks/useScopedTasks';
import { useFilterStore } from '@/store/useFilterStore';
import { usePomodoroStore } from '@/store/usePomodoroStore';
import { useUiStore } from '@/store/useUiStore';
import { useUndoStore } from '@/store/useUndoStore';
import type { Category, ProjectedTask, Task } from '@/types/models';
import { cn } from '@/utils/cn';
import { addDaysISO, formatJalaliFull, getTodayISO } from '@/utils/jalaliDate';
import { formatMinutesPersian, toPersianDigits } from '@/utils/persianDigits';

function HalfHourDropSlot({
  slotTime,
  topPx,
  isHourMark,
  onClickSlot
}: {
  slotTime: string;
  topPx: number;
  isHourMark: boolean;
  onClickSlot: (time: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `timeline-slot-${slotTime}`,
    data: { kind: 'timeline-slot', slotTime }
  });

  return (
    <div
      ref={setNodeRef}
      onClick={() => onClickSlot(slotTime)}
      style={{ top: `${topPx}px`, height: `${HOUR_HEIGHT_PX / 2}px` }}
      className={cn(
        'absolute inset-x-0 flex items-start cursor-pointer transition-colors',
        isHourMark && 'border-t border-dashed border-[var(--border-hairline)]',
        isOver ? 'bg-indigo-500/20' : 'hover:bg-indigo-500/5'
      )}
    >
      {isHourMark && (
        <span className="w-12 ps-2 pt-0.5 text-[11px] text-[var(--text-muted)] tabular-nums shrink-0 select-none">
          {toPersianDigits(slotTime)}
        </span>
      )}
    </div>
  );
}

function TimelineBlockItem({
  block,
  category,
  overrideEndMinutes,
  onEdit,
  onResizeCommit
}: {
  block: PositionedTimeBlock;
  category: Category | undefined;
  overrideEndMinutes: number | null;
  onEdit: (task: ProjectedTask) => void;
  onResizeCommit: (task: ProjectedTask, nextEndMinutes: number) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `timeline-block-${block.task.id}`,
    data: { kind: 'timeline-move', block }
  });

  const [previewEndMin, setPreviewEndMin] = useState<number | null>(null);

  const effectiveEnd = previewEndMin ?? overrideEndMinutes ?? block.endMinutes;
  const topPx = ((block.startMinutes - TIMELINE_START_MINUTES) / 60) * HOUR_HEIGHT_PX;
  const heightPx = Math.max(24, ((effectiveEnd - block.startMinutes) / 60) * HOUR_HEIGHT_PX - 2);
  const widthPct = 100 / block.columnCount;
  const startPct = block.columnIndex * widthPct;
  const catColor = category?.color ?? '#818cf8';

  const handleResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    const startY = e.clientY;
    const baseEnd = block.endMinutes;

    const onMove = (ev: PointerEvent) => {
      const deltaPx = ev.clientY - startY;
      const deltaMins = snapMinutesTo15((deltaPx / HOUR_HEIGHT_PX) * 60);
      const next = Math.max(
        block.startMinutes + 15,
        Math.min(TIMELINE_END_MINUTES, baseEnd + deltaMins)
      );
      setPreviewEndMin(next);
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      const deltaPx = ev.clientY - startY;
      const deltaMins = snapMinutesTo15((deltaPx / HOUR_HEIGHT_PX) * 60);
      const finalEnd = Math.max(
        block.startMinutes + 15,
        Math.min(TIMELINE_END_MINUTES, baseEnd + deltaMins)
      );
      setPreviewEndMin(null);
      if (finalEnd !== baseEnd) {
        onResizeCommit(block.task, finalEnd);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      onClick={(e) => {
        e.stopPropagation();
        onEdit(block.task);
      }}
      title={`${block.task.title} (${toPersianDigits(minutesToTimeString(block.startMinutes))}–${toPersianDigits(minutesToTimeString(effectiveEnd))})`}
      style={{
        top: `${topPx}px`,
        height: `${heightPx}px`,
        insetInlineStart: `${startPct}%`,
        width: `calc(${widthPct}% - 4px)`,
        backgroundColor: hexToRgba(catColor, 0.16),
        borderColor: hexToRgba(catColor, 0.35),
        borderInlineStartWidth: '3px',
        borderInlineStartColor: catColor,
        transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined
      }}
      className={cn(
        'absolute pointer-events-auto rounded-lg border px-2 py-1 flex flex-col justify-between overflow-hidden cursor-grab active:cursor-grabbing transition-shadow min-w-0 select-none',
        block.task.completed && 'opacity-55 line-through',
        isDragging && 'z-40 shadow-2xl opacity-85'
      )}
    >
      <div className="min-w-0">
        <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
          {block.task.title}
        </div>
        {heightPx >= 38 && (
          <div className="text-[10px] text-[var(--text-secondary)] tabular-nums truncate flex items-center gap-1 mt-0.5">
            <span>{category?.name}</span>
            <span>·</span>
            <span>
              {toPersianDigits(minutesToTimeString(block.startMinutes))}–
              {toPersianDigits(minutesToTimeString(effectiveEnd))}
            </span>
          </div>
        )}
      </div>

      {/* 15-minute Snap Bottom Resize Handle */}
      <div
        onPointerDown={handleResizePointerDown}
        onClick={(e) => e.stopPropagation()}
        className="h-2 -mx-2 -mb-1 cursor-ns-resize flex items-center justify-center group"
        title="کشیدن برای تغییر مدت زمان (گام ۱۵ دقیقه‌ای)"
      >
        <span className="w-8 h-0.5 rounded-full bg-white/25 group-hover:bg-white/70 transition-colors" />
      </div>
    </div>
  );
}

export function TodayView() {
  const {
    selectedDateISO,
    setSelectedDateISO,
    openNewTaskInspector,
    openEditTaskInspector,
    setMorningPlanOpen,
    setShutdownOpen,
    setActiveView
  } = useUiStore(
    useShallow((s) => ({
      selectedDateISO: s.selectedDateISO,
      setSelectedDateISO: s.setSelectedDateISO,
      openNewTaskInspector: s.openNewTaskInspector,
      openEditTaskInspector: s.openEditTaskInspector,
      setMorningPlanOpen: s.setMorningPlanOpen,
      setShutdownOpen: s.setShutdownOpen,
      setActiveView: s.setActiveView
    }))
  );
  const {
    activeCategoryFilterId,
    activeProjectId,
    activeSmartFilterRule,
    searchQuery,
    setSearchQuery
  } = useFilterStore(
    useShallow((s) => ({
      activeCategoryFilterId: s.activeCategoryFilterId,
      activeProjectId: s.activeProjectId,
      activeSmartFilterRule: s.activeSmartFilterRule,
      searchQuery: s.searchQuery,
      setSearchQuery: s.setSearchQuery
    }))
  );
  const { setPomoLinkedTask, startPomodoro } = usePomodoroStore(
    useShallow((s) => ({
      setPomoLinkedTask: s.setPomoLinkedTask,
      startPomodoro: s.startPomodoro
    }))
  );
  const { recordTaskMutation, pushToast } = useUndoStore(
    useShallow((s) => ({
      recordTaskMutation: s.recordTaskMutation,
      pushToast: s.pushToast
    }))
  );

  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'completed'>('all');
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [adaptiveOpen, setAdaptiveOpen] = useState(false);

  const horizonEndISO = useMemo(() => addDaysISO(selectedDateISO, 7), [selectedDateISO]);
  const categories = useLiveQuery(() => categoryRepo.list(), [], []);
  const allTasks = useTasksForDateAndInbox(selectedDateISO);
  const horizonTasks = useLiveQuery(
    () => taskRepo.listUpcomingPendingRange(selectedDateISO, horizonEndISO),
    [selectedDateISO, horizonEndISO],
    []
  );
  const settings = useLiveQuery(() => settingsRepo.get(), []);
  const completedArchive =
    useLiveQuery(
      () => (archiveOpen ? taskRepo.listCompletedPaginated(0, 500) : Promise.resolve([] as Task[])),
      [archiveOpen]
    ) ?? [];

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const todayISO = getTodayISO();
  const isToday = selectedDateISO === todayISO;

  const dayTasks = useMemo(
    () => getProjectedTasksForDate(allTasks, selectedDateISO),
    [allTasks, selectedDateISO]
  );

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dayTasks.filter((t) => {
      if (q && !t.title.toLowerCase().includes(q) && !t.description.toLowerCase().includes(q)) {
        return false;
      }
      if (activeCategoryFilterId && t.categoryId !== activeCategoryFilterId) return false;
      if (activeProjectId && t.projectId !== activeProjectId) return false;
      if (activeSmartFilterRule === 'under_15m' && t.estimatedMinutes >= 15) return false;
      if (activeSmartFilterRule === 'rollover_gt_2' && t.rolloverCount <= 2) return false;
      if (activeSmartFilterRule === 'deep_focus' && t.energyLevel !== 'deep') return false;
      if (activeSmartFilterRule === 'high_priority' && t.priority !== 'high') return false;
      if (statusFilter === 'pending' && t.completed) return false;
      if (statusFilter === 'completed' && !t.completed) return false;
      return true;
    });
  }, [
    dayTasks,
    searchQuery,
    activeCategoryFilterId,
    activeProjectId,
    activeSmartFilterRule,
    statusFilter
  ]);

  const top3Tasks = useMemo(() => dayTasks.filter((t) => t.isTop3).slice(0, 3), [dayTasks]);
  const daySplitTasks = useMemo(
    () => filteredTasks.filter((t) => t.timeOfDay !== 'evening'),
    [filteredTasks]
  );
  const eveningSplitTasks = useMemo(
    () => filteredTasks.filter((t) => t.timeOfDay === 'evening'),
    [filteredTasks]
  );
  const inboxTasks = useMemo(
    () =>
      allTasks
        .filter((t) => !t.rrule && !t.dateISO && !t.completed)
        .map((t) => ({ ...t, masterId: t.id, instanceDateISO: todayISO, isRecurring: false })),
    [allTasks, todayISO]
  );

  // Daily Capacity Bar calculations
  const capacityMinutes = (settings?.dailyCapacityHours ?? 7) * 60;

  const deadlineRisks = useMemo(
    () =>
      evaluateDeadlineRisks({
        tasks: horizonTasks,
        todayISO: selectedDateISO,
        dailyCapacityHours: settings?.dailyCapacityHours ?? 7,
        horizonDays: 7
      }),
    [horizonTasks, selectedDateISO, settings?.dailyCapacityHours]
  );

  const adaptiveProposal = useMemo(
    () =>
      adaptiveOpen
        ? generateAdaptivePlanProposal({
            dayTasks,
            inboxTasks,
            dateISO: selectedDateISO,
            dailyCapacityHours: settings?.dailyCapacityHours ?? 7
          })
        : null,
    [adaptiveOpen, dayTasks, inboxTasks, selectedDateISO, settings?.dailyCapacityHours]
  );
  const scheduledMinutes = useMemo(
    () => dayTasks.filter((t) => !t.completed).reduce((sum, t) => sum + t.estimatedMinutes, 0),
    [dayTasks]
  );
  const capacityPct = Math.min(100, Math.round((scheduledMinutes / Math.max(60, capacityMinutes)) * 100));
  const isOverloaded = scheduledMinutes > capacityMinutes;

  // Timeline Geometry & Free Gaps
  const timelineBlocks = useMemo(() => computeSideBySideTimeBlocks(dayTasks), [dayTasks]);
  const freeGaps = useMemo(() => computeFreeTimeGaps(timelineBlocks), [timelineBlocks]);

  const halfHourSlots = useMemo(() => {
    const slots: Array<{ slotTime: string; topPx: number; isHourMark: boolean }> = [];
    for (let m = TIMELINE_START_MINUTES; m < TIMELINE_END_MINUTES; m += 30) {
      const idx = (m - TIMELINE_START_MINUTES) / 30;
      slots.push({
        slotTime: minutesToTimeString(m),
        topPx: idx * (HOUR_HEIGHT_PX / 2),
        isHourMark: m % 60 === 0
      });
    }
    return slots;
  }, []);

  const [nowMinutes, setNowMinutes] = useState(() => {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  });

  useEffect(() => {
    const id = setInterval(() => {
      const d = new Date();
      setNowMinutes(d.getHours() * 60 + d.getMinutes());
    }, 60 * 1000);
    return () => clearInterval(id);
  }, []);

  const currentTimeTopPx =
    isToday && nowMinutes >= TIMELINE_START_MINUTES && nowMinutes <= TIMELINE_END_MINUTES
      ? ((nowMinutes - TIMELINE_START_MINUTES) / 60) * HOUR_HEIGHT_PX
      : null;

  const selectedDayInfo = useMemo(() => getIranianCalendarDayInfo(selectedDateISO), [selectedDateISO]);

  const timelineCollisionDetection: CollisionDetection = (args) => {
    const pointer = pointerWithin(args);
    return pointer.length > 0 ? pointer : closestCenter(args);
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } })
  );

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over) return;
    const overData = over.data.current as { kind?: string; slotTime?: string } | undefined;
    if (overData?.kind !== 'timeline-slot' || !overData.slotTime) return;

    const activeData = active.data.current as
      | { kind?: 'task-schedule'; task?: ProjectedTask }
      | { kind?: 'timeline-move'; block?: PositionedTimeBlock }
      | undefined;

    const targetTask =
      activeData?.kind === 'task-schedule'
        ? activeData.task
        : activeData?.kind === 'timeline-move'
          ? activeData.block?.task
          : undefined;
    if (!targetTask) return;

    const duration =
      activeData?.kind === 'timeline-move' && activeData.block
        ? activeData.block.endMinutes - activeData.block.startMinutes
        : Math.max(15, targetTask.estimatedMinutes || 30);

    const startMins = timeStringToMinutes(overData.slotTime);
    if (startMins === null) return;
    const endMins = Math.min(TIMELINE_END_MINUTES - 15, startMins + duration);
    const endTime = minutesToTimeString(endMins);

    const res = await taskRepo.updateScheduleOverride(targetTask.masterId, selectedDateISO, {
      startTime: overData.slotTime,
      endTime,
      estimatedMinutes: endMins - startMins
    });
    if (res) {
      recordTaskMutation(
        `زمان‌بندی در ساعت ${toPersianDigits(overData.slotTime)} ذخیره شد`,
        res
      );
    }
  };

  const handleToggleComplete = async (task: ProjectedTask) => {
    const res = await taskRepo.toggleComplete(task.masterId, selectedDateISO);
    if (res) recordTaskMutation('وضعیت کار تغییر کرد', res);
  };

  const handleToggleTop3 = async (task: ProjectedTask) => {
    const outcome = await taskRepo.toggleTop3(task.masterId, selectedDateISO);
    if (!outcome.ok && outcome.reason === 'limit_reached') {
      pushToast('حداکثر ۳ کار حیاتی برای هر روز مجاز است.', 'warning');
    } else if (outcome.result) {
      recordTaskMutation('اولویت حیاتی به‌روزرسانی شد', outcome.result, false);
    }
  };

  const handleFocusPomodoro = (task: ProjectedTask) => {
    setPomoLinkedTask(task.masterId);
    startPomodoro();
    setActiveView('zen');
  };

  const handleToggleTimeOfDay = async (task: ProjectedTask) => {
    const nextTod = task.timeOfDay === 'day' ? 'evening' : 'day';
    const res = await taskRepo.update(task.masterId, { timeOfDay: nextTod });
    if (res) {
      recordTaskMutation(nextTod === 'evening' ? 'به بخش امشب منتقل شد' : 'به برنامه روز منتقل شد', res);
    }
  };

  const handleResizeCommit = async (task: ProjectedTask, nextEndMinutes: number) => {
    const startMins = timeStringToMinutes(task.startTime);
    if (startMins === null) return;
    const clampedEnd = Math.min(23 * 60 + 59, nextEndMinutes);
    const res = await taskRepo.updateScheduleOverride(task.masterId, selectedDateISO, {
      startTime: task.startTime,
      endTime: minutesToTimeString(clampedEnd),
      estimatedMinutes: Math.max(15, clampedEnd - startMins)
    });
    if (res) {
      recordTaskMutation('مدت زمان بلوک تغییر یافت', res);
    }
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={timelineCollisionDetection}
      onDragEnd={(e) => void handleDragEnd(e)}
    >
      <div className="flex flex-col gap-5">
        {/* Header & Rituals Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap min-w-0">
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
              {isToday ? 'برنامه امروز' : 'برنامه روز'}
            </h1>
            <span className="px-3 py-1 rounded-xl bento-card text-xs font-medium text-[var(--text-secondary)] tabular-nums">
              {formatJalaliFull(selectedDateISO)}
            </span>
            {selectedDayInfo.events[0] && (
              <span
                className={cn(
                  'inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-medium border',
                  selectedDayInfo.isOfficialHoliday
                    ? 'bg-rose-500/12 border-rose-500/30 text-[var(--status-danger)]'
                    : 'bg-amber-500/12 border-amber-500/30 text-amber-300'
                )}
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>{selectedDayInfo.events[0].title}</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <Button
              size="sm"
              variant="primary"
              onClick={() => setAdaptiveOpen(true)}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>برنامه‌ریز تطبیقی</span>
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setMorningPlanOpen(true)}
              className="text-amber-300 border-amber-500/20"
            >
              <Sunrise className="w-3.5 h-3.5" />
              <span>برنامه‌ریزی صبحگاهی</span>
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setShutdownOpen(true)}
              className="text-sky-300 border-sky-500/20"
            >
              <Moon className="w-3.5 h-3.5" />
              <span>بستن روز</span>
            </Button>
            <div className="flex items-center gap-1">
              <Button
                size="icon"
                variant="secondary"
                onClick={() => setSelectedDateISO(addDaysISO(selectedDateISO, -1))}
                aria-label="روز قبل"
              >
                <ChevronRight className="w-4 h-4" />
              </Button>
              {!isToday && (
                <Button size="sm" variant="secondary" onClick={() => setSelectedDateISO(todayISO)}>
                  امروز
                </Button>
              )}
              <Button
                size="icon"
                variant="secondary"
                onClick={() => setSelectedDateISO(addDaysISO(selectedDateISO, 1))}
                aria-label="روز بعد"
              >
                <ChevronLeft className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </div>

        {/* ALTA Command Center Dynamic Bento Grid */}
        <CommandCenterBento dateISO={selectedDateISO} scopedTasks={allTasks} />

        {/* Deadline Intelligence Strip */}
        <DeadlineRiskCard
          risks={deadlineRisks}
          onOpenTask={(id) => openEditTaskInspector(id)}
        />

        {/* Daily Capacity Bento Bar */}
        <section className="rounded-2xl bento-card p-4 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-indigo-400" />
              ظرفیت روزانه ({toPersianDigits(settings?.dailyCapacityHours ?? 7)} ساعت استاندارد)
            </span>
            <span
              className={cn(
                'font-bold tabular-nums',
                isOverloaded ? 'text-rose-400' : 'text-emerald-400'
              )}
            >
              {formatMinutesPersian(scheduledMinutes)} برنامه‌ریزی‌شده
              {isOverloaded ? ' (تراکم بالا!)' : ''}
            </span>
          </div>
          <div className="h-2 rounded-full bg-[var(--bg-input)] overflow-hidden">
            <div
              className={cn(
                'h-full rounded-full transition-[width] duration-300',
                isOverloaded
                  ? 'bg-gradient-to-r from-amber-500 to-rose-500'
                  : 'bg-gradient-to-r from-[var(--accent-primary)] to-emerald-400'
              )}
              style={{ width: `${capacityPct}%` }}
            />
          </div>
        </section>

        {/* Main Bento Grid: Left/Start Tasks + Right/End Timeline */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Tasks Column (7 cols) */}
          <div className="xl:col-span-7 flex flex-col gap-5 min-w-0">
            {/* Daily Top 3 Bento Card */}
            <section className="rounded-2xl bento-card p-4 sm:p-5 relative overflow-hidden">
              <div
                className="pointer-events-none absolute -top-24 -end-24 w-56 h-56 rounded-full opacity-20 blur-3xl"
                style={{ background: 'radial-gradient(circle, var(--accent-primary), transparent 70%)' }}
              />
              <div className="flex items-center justify-between gap-2 mb-3 relative">
                <h2 className="text-sm font-bold flex items-center gap-2">
                  <Star className="w-4 h-4 text-amber-400" fill="currentColor" />
                  <span>۳ کار حیاتی امروز</span>
                </h2>
                <span className="text-xs text-[var(--text-muted)] tabular-nums">
                  {toPersianDigits(top3Tasks.length)} از ۳ انتخاب شده
                </span>
              </div>

              {top3Tasks.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--border-hairline)] py-5 text-center text-xs text-[var(--text-muted)]">
                  با کلیک روی ستاره ☆ کنار هر کار، مهم‌ترین اولویت‌های امروز را اینجا سنجاق کنید.
                </div>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {top3Tasks.map((t) => (
                    <TaskCard
                      key={`top3-${t.id}`}
                      task={t}
                      category={catMap.get(t.categoryId)}
                      compact
                      onToggleComplete={(tk) => void handleToggleComplete(tk)}
                      onToggleTop3={(tk) => void handleToggleTop3(tk)}
                      onEdit={(tk) => openEditTaskInspector(tk.masterId)}
                      onFocusPomodoro={handleFocusPomodoro}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* Today vs This Evening Split List */}
            <section className="rounded-2xl bento-card p-4 sm:p-5 flex flex-col gap-4 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                  <div className="relative flex-1 min-w-0">
                    <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute top-1/2 -translate-y-1/2 start-3" />
                    <Input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="جستجو در کارهای امروز..."
                      className="ps-8 h-8 text-xs"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-1 rounded-xl bg-[var(--bg-input)] p-1 border border-[var(--border-hairline)]">
                  {(
                    [
                      ['all', 'همه'],
                      ['pending', 'باقی‌مانده'],
                      ['completed', 'انجام‌شده']
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setStatusFilter(val)}
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition-colors',
                        statusFilter === val
                          ? 'bg-indigo-500 text-white'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      )}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              {/* Daytime Tasks */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
                    <Sun className="w-3.5 h-3.5 text-amber-400" />
                    در طول روز ({toPersianDigits(daySplitTasks.length)})
                  </span>
                  <span className="text-[11px] text-[var(--text-subtle)]">
                    برای زمان‌بندی، کار را روی ساعت‌های جدول بکشید
                  </span>
                </div>
                {daySplitTasks.length === 0 ? (
                  <EmptyState
                    compact
                    icon={Sun}
                    title="برنامه روزانه خالی است"
                    description="کاری برای این بازه وجود ندارد؛ یک کار جدید اضافه یا از صندوق منتقل کنید."
                    actionLabel="افزودن کار"
                    onAction={() => openNewTaskInspector({ dateISO: selectedDateISO })}
                  />
                ) : (
                  <div className="flex flex-col gap-2">
                    {daySplitTasks.map((t) => (
                      <TaskCard
                        key={t.id}
                        task={t}
                        category={catMap.get(t.categoryId)}
                        draggableId={`today-list-${t.id}`}
                        dragData={{ kind: 'task-schedule', task: t }}
                        onToggleComplete={(tk) => void handleToggleComplete(tk)}
                        onToggleTop3={(tk) => void handleToggleTop3(tk)}
                        onEdit={(tk) => openEditTaskInspector(tk.masterId)}
                        onFocusPomodoro={handleFocusPomodoro}
                        onToggleTimeOfDay={(tk) => void handleToggleTimeOfDay(tk)}
                      />
                    ))}
                  </div>
                )}
              </div>

              {/* This Evening Split (Things 3 style) */}
              <div className="flex flex-col gap-2 pt-3 border-t border-[var(--border-hairline)]">
                <span className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
                  <Moon className="w-3.5 h-3.5 text-indigo-400" />
                  امشب ({toPersianDigits(eveningSplitTasks.length)})
                </span>
                {eveningSplitTasks.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[var(--border-hairline)] py-4 text-center text-xs text-[var(--text-muted)]">
                    کارهای شبانه اینجا نمایش داده می‌شوند.
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {eveningSplitTasks.map((t) => (
                      <TaskCard
                        key={`eve-${t.id}`}
                        task={t}
                        category={catMap.get(t.categoryId)}
                        draggableId={`today-list-eve-${t.id}`}
                        dragData={{ kind: 'task-schedule', task: t }}
                        onToggleComplete={(tk) => void handleToggleComplete(tk)}
                        onToggleTop3={(tk) => void handleToggleTop3(tk)}
                        onEdit={(tk) => openEditTaskInspector(tk.masterId)}
                        onFocusPomodoro={handleFocusPomodoro}
                        onToggleTimeOfDay={(tk) => void handleToggleTimeOfDay(tk)}
                      />
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* Unscheduled Inbox */}
            <section className="rounded-2xl bento-card p-4 sm:p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold flex items-center gap-2">
                  <Inbox className="w-4 h-4 text-sky-400" />
                  <span>صندوق ورودی بدون تاریخ ({toPersianDigits(inboxTasks.length)})</span>
                </h2>
                <Button size="sm" variant="secondary" onClick={() => openNewTaskInspector({ dateISO: null })}>
                  <Plus className="w-3.5 h-3.5" />
                  افزودن به صندوق
                </Button>
              </div>
              {inboxTasks.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">تمام کارها زمان‌بندی شده‌اند.</p>
              ) : inboxTasks.length > 40 ? (
                <VirtualList
                  items={inboxTasks}
                  estimateSize={52}
                  className="max-h-72 pe-1"
                  getItemKey={(t) => t.id}
                  renderItem={(t) => (
                    <div className="pb-2">
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/60 px-3 py-2 min-w-0">
                        <button
                          type="button"
                          onClick={() => openEditTaskInspector(t.id)}
                          className="text-xs font-medium text-[var(--text-primary)] truncate min-w-0 text-start cursor-pointer hover:text-indigo-300"
                        >
                          {t.title}
                        </button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={async () => {
                            const res = await taskRepo.update(t.id, { dateISO: selectedDateISO });
                            if (res) recordTaskMutation('کار به امروز منتقل شد', res);
                          }}
                        >
                          زمان‌بندی برای این روز
                        </Button>
                      </div>
                    </div>
                  )}
                />
              ) : (
                <div className="flex flex-col gap-2">
                  {inboxTasks.map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/60 px-3 py-2 min-w-0"
                    >
                      <button
                        type="button"
                        onClick={() => openEditTaskInspector(t.id)}
                        className="text-xs font-medium text-[var(--text-primary)] truncate min-w-0 text-start cursor-pointer hover:text-indigo-300"
                      >
                        {t.title}
                      </button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={async () => {
                          const res = await taskRepo.update(t.id, { dateISO: selectedDateISO });
                          if (res) recordTaskMutation('کار به امروز منتقل شد', res);
                        }}
                      >
                        زمان‌بندی برای این روز
                      </Button>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-2 border-t border-[var(--border-hairline)] flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text-muted)]">
                    آرشیو کارهای تکمیل‌شده (تاریخچه)
                  </span>
                  <Button size="sm" variant="ghost" onClick={() => setArchiveOpen((o) => !o)}>
                    {archiveOpen ? 'بستن آرشیو' : 'مشاهده آرشیو'}
                  </Button>
                </div>
                {archiveOpen && (
                  completedArchive.length === 0 ? (
                    <p className="text-xs text-[var(--text-subtle)]">هنوز کار تکمیل‌شده‌ای ثبت نشده است.</p>
                  ) : (
                    <VirtualList
                      items={completedArchive}
                      estimateSize={52}
                      className="max-h-64 pe-1"
                      getItemKey={(t) => t.id}
                      renderItem={(t) => (
                        <div className="pb-1.5">
                          <div className="archive-card flex items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] px-3 py-2 min-w-0">
                            <button
                              type="button"
                              onClick={() => openEditTaskInspector(t.id)}
                              className="text-xs text-[var(--text-secondary)] truncate text-start cursor-pointer hover:text-[var(--text-primary)] line-through"
                            >
                              {t.title}
                            </button>
                            <span className="text-[10px] text-[var(--text-subtle)] tabular-nums shrink-0">
                              {t.dateISO ?? 'صندوق'}
                            </span>
                          </div>
                        </div>
                      )}
                    />
                  )
                )}
              </div>
            </section>
          </div>

          {/* Interactive Hourly Time-Blocking Column (5 cols) */}
          <div className="xl:col-span-5 flex flex-col gap-4 min-w-0">
            <section className="rounded-2xl bento-card p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-sky-400" />
                    <span>تایم‌بلاکینگ ساعتی</span>
                  </h2>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    ۰۶:۰۰ تا ۲۳:۳۰ · کشیدن بلوک یا تغییر ارتفاع با دستگیره پایین (گام ۱۵ دقیقه‌ای)
                  </p>
                </div>
              </div>

              {/* Automatic Free-Gap Pills (>= 30 mins) */}
              {freeGaps.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {freeGaps.slice(0, 4).map((gap) => (
                    <button
                      key={`${gap.startTime}-${gap.endTime}`}
                      type="button"
                      onClick={() =>
                        openNewTaskInspector({
                          dateISO: selectedDateISO,
                          startTime: gap.startTime
                        })
                      }
                      className="px-2 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-[11px] text-emerald-300 hover:bg-emerald-500/20 transition-colors cursor-pointer tabular-nums"
                    >
                      {toPersianDigits(gap.durationMinutes)} دقیقه زمان خالی ({toPersianDigits(gap.startTime)}) +
                    </button>
                  ))}
                </div>
              )}

              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] max-h-[650px] overflow-y-auto p-2">
                <div
                  className="relative"
                  style={{
                    height: `${((TIMELINE_END_MINUTES - TIMELINE_START_MINUTES) / 60) * HOUR_HEIGHT_PX}px`
                  }}
                >
                  {halfHourSlots.map((slot) => (
                    <HalfHourDropSlot
                      key={slot.slotTime}
                      slotTime={slot.slotTime}
                      topPx={slot.topPx}
                      isHourMark={slot.isHourMark}
                      onClickSlot={(time) =>
                        openNewTaskInspector({
                          dateISO: selectedDateISO,
                          startTime: time
                        })
                      }
                    />
                  ))}

                  {currentTimeTopPx !== null && (
                    <div
                      aria-label="زمان کنونی"
                      style={{ top: `${currentTimeTopPx}px` }}
                      className="absolute inset-x-0 z-20 pointer-events-none flex items-center"
                    >
                      <span className="w-2.5 h-2.5 rounded-full bg-[var(--status-danger)] shadow-[0_0_8px_var(--status-danger)] -ms-1 shrink-0" />
                      <div className="flex-1 h-[2px] bg-[var(--status-danger)]/85" />
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[var(--status-danger)] text-white tabular-nums me-1">
                        {toPersianDigits(minutesToTimeString(nowMinutes))}
                      </span>
                    </div>
                  )}

                  <div className="absolute top-0 bottom-0 start-14 end-1 pointer-events-none">
                    {timelineBlocks.map((block) => (
                      <TimelineBlockItem
                        key={block.task.id}
                        block={block}
                        category={catMap.get(block.task.categoryId)}
                        overrideEndMinutes={null}
                        onEdit={(tk) => openEditTaskInspector(tk.masterId)}
                        onResizeCommit={(tk, endMin) => void handleResizeCommit(tk, endMin)}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </section>
          </div>
        </div>
      </div>

      {adaptiveProposal && (
        <AdaptivePlannerModal
          open={adaptiveOpen}
          onOpenChange={setAdaptiveOpen}
          proposal={adaptiveProposal}
        />
      )}
    </DndContext>
  );
}
