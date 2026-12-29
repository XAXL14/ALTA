import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Check,
  ListTree,
  MapPin,
  Plus,
  Repeat,
  Star,
  Trash2,
  X,
  Zap
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { CategoryIcon, hexToRgba } from '@/components/common/CategoryBadge';
import { JalaliDatePicker } from '@/components/common/JalaliDatePicker';
import { Button, Input, Switch, Textarea } from '@/components/ui/primitives';
import { categoryRepo } from '@/db/repositories/categoryRepo';
import { projectRepo } from '@/db/repositories/projectRepo';
import { taskRepo } from '@/db/repositories/taskRepo';
import { evaluateEnergyAlignment } from '@/engines/intelligence/energyEngine';
import { defaultBreakdownProvider } from '@/engines/intelligence/taskBreakdown';
import { buildRRuleString, getProjectedTasksForDate, parseRRuleSummary } from '@/engines/recurrenceEngine';
import { findTimeConflict, minutesToTimeString, timeStringToMinutes } from '@/engines/timeBlockLayout';
import { useUiStore } from '@/store/useUiStore';
import { useUndoStore } from '@/store/useUndoStore';
import type { EnergyLevel, Subtask, TaskPriority, TimeOfDay } from '@/types/models';
import { cn } from '@/utils/cn';
import { PERSIAN_WEEKDAYS_SAT_START, getJalaliParts, getTodayISO } from '@/utils/jalaliDate';
import { toPersianDigits } from '@/utils/persianDigits';

function build15MinSlots(): string[] {
  const slots: string[] = [];
  for (let h = 6; h <= 23; h += 1) {
    for (let m = 0; m < 60; m += 15) {
      slots.push(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
    }
  }
  for (let h = 0; h < 6; h += 1) {
    for (let m = 0; m < 60; m += 30) {
      slots.push(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
    }
  }
  return slots;
}

const TIME_SLOTS = build15MinSlots();

export function TaskInspectorDrawer() {
  const { open, taskId, defaultDateISO, defaultStartTime, closeInspector } = useUiStore(
    useShallow((s) => ({
      open: s.inspectorOpen,
      taskId: s.inspectorTaskId,
      defaultDateISO: s.inspectorDefaultDateISO,
      defaultStartTime: s.inspectorDefaultStartTime,
      closeInspector: s.closeInspector
    }))
  );
  const { recordTaskMutation, pushToast } = useUndoStore(
    useShallow((s) => ({
      recordTaskMutation: s.recordTaskMutation,
      pushToast: s.pushToast
    }))
  );

  const categories = useLiveQuery(() => categoryRepo.list(), [], []);
  const projects = useLiveQuery(() => projectRepo.list(), [], []);
  const existingTask = useLiveQuery(
    () => (open && taskId ? taskRepo.getById(taskId) : Promise.resolve(null)),
    [open, taskId],
    null
  );

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [projectId, setProjectId] = useState<string | null>(null);
  const [dateISO, setDateISO] = useState<string | null>(getTodayISO());
  const [isAllDay, setIsAllDay] = useState(false);
  const [startTime, setStartTime] = useState<string>('');
  const [endTime, setEndTime] = useState<string>('');
  const [estimatedMinutes, setEstimatedMinutes] = useState(30);
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [energyLevel, setEnergyLevel] = useState<EnergyLevel>('medium');
  const [isUrgent, setIsUrgent] = useState(false);
  const [isImportant, setIsImportant] = useState(true);
  const [isTop3, setIsTop3] = useState(false);
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('day');
  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState('');
  const [locationOrLink, setLocationOrLink] = useState('');
  const [subtasks, setSubtasks] = useState<Subtask[]>([]);
  const [subtaskDraft, setSubtaskDraft] = useState('');

  // Recurrence fields
  const [recFreq, setRecFreq] = useState<'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY'>('NONE');
  const [recDays, setRecDays] = useState<string[]>(['SA']);
  const [recEndISO, setRecEndISO] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;

    if (existingTask) {
      setTitle(existingTask.title);
      setDescription(existingTask.description);
      setCategoryId(existingTask.categoryId);
      setProjectId(existingTask.projectId);
      setDateISO(existingTask.dateISO);
      setIsAllDay(existingTask.isAllDay);
      setStartTime(existingTask.startTime ?? '');
      setEndTime(existingTask.endTime ?? '');
      setEstimatedMinutes(existingTask.estimatedMinutes);
      setPriority(existingTask.priority);
      setEnergyLevel(existingTask.energyLevel);
      setIsUrgent(existingTask.isUrgent);
      setIsImportant(existingTask.isImportant);
      setIsTop3(existingTask.isTop3);
      setTimeOfDay(existingTask.timeOfDay);
      setTags(existingTask.tags ?? []);
      setLocationOrLink(existingTask.locationOrLink ?? '');
      setSubtasks(existingTask.subtasks ?? []);
      const summary = parseRRuleSummary(existingTask.rrule);
      setRecFreq(summary.freq);
      setRecDays(summary.byDays.length > 0 ? summary.byDays : ['SA']);
      setRecEndISO(existingTask.recurrenceEndISO);
    } else {
      const defStart = defaultStartTime ?? '';
      let defEnd = '';
      let defEst = 30;
      if (defStart) {
        const sMin = timeStringToMinutes(defStart);
        if (sMin !== null) {
          defEnd = minutesToTimeString(Math.min(23 * 60 + 45, sMin + 60));
          defEst = 60;
        }
      }
      setTitle('');
      setDescription('');
      setCategoryId(categories[0]?.id ?? '');
      setProjectId(null);
      setDateISO(defaultDateISO);
      setIsAllDay(false);
      setStartTime(defStart);
      setEndTime(defEnd);
      setEstimatedMinutes(defEst);
      setPriority('medium');
      setEnergyLevel('medium');
      setIsUrgent(false);
      setIsImportant(true);
      setIsTop3(false);
      setTimeOfDay('day');
      setTags([]);
      setLocationOrLink('');
      setSubtasks([]);
      setRecFreq('NONE');
      setRecDays(['SA']);
      setRecEndISO(null);
    }
    setTagDraft('');
    setSubtaskDraft('');
  }, [open, existingTask, defaultDateISO, defaultStartTime, categories]);

  const timeValidationError = useMemo(() => {
    if (isAllDay || !startTime || !endTime) return null;
    const s = timeStringToMinutes(startTime);
    const e = timeStringToMinutes(endTime);
    if (s !== null && e !== null && e <= s) {
      return 'ساعت پایان باید بعد از ساعت شروع باشد.';
    }
    return null;
  }, [isAllDay, startTime, endTime]);

  const dateRangeTasks = useLiveQuery(
    () => (open && dateISO ? taskRepo.listForDateRange(dateISO, dateISO) : Promise.resolve([])),
    [open, dateISO],
    []
  );

  const dayProjected = useMemo(
    () => (dateISO ? getProjectedTasksForDate(dateRangeTasks, dateISO) : []),
    [dateRangeTasks, dateISO]
  );

  const conflictTask = useMemo(() => {
    if (isAllDay || !dateISO || !startTime || !endTime || timeValidationError) return null;
    return findTimeConflict(existingTask?.id ?? null, dateISO, startTime, endTime, dayProjected);
  }, [dayProjected, dateISO, endTime, existingTask?.id, isAllDay, startTime, timeValidationError]);

  const energyMatch = useMemo(
    () => evaluateEnergyAlignment(energyLevel, startTime || null, dayProjected),
    [energyLevel, startTime, dayProjected]
  );

  const handleSmartBreakdown = async () => {
    const suggestions = await defaultBreakdownProvider.suggestSubtasks(title, description);
    if (suggestions.length === 0) return;
    setSubtasks((prev) => {
      const existingTitles = new Set(prev.map((s) => s.title.trim()));
      const additions = suggestions
        .filter((s) => !existingTitles.has(s.trim()))
        .map((s) => ({ id: crypto.randomUUID(), title: s, done: false }));
      return [...prev, ...additions];
    });
    pushToast('زیرکارهای پیشنهادی با موفقیت اضافه شدند.', 'success');
  };

  const handleStartChange = (nextStart: string) => {
    setStartTime(nextStart);
    if (!nextStart) {
      setEndTime('');
      return;
    }
    const sMin = timeStringToMinutes(nextStart);
    if (sMin === null) return;
    const currentEMin = timeStringToMinutes(endTime);
    if (currentEMin === null || currentEMin <= sMin) {
      const autoEnd = Math.min(23 * 60 + 45, sMin + estimatedMinutes);
      setEndTime(minutesToTimeString(autoEnd));
      setEstimatedMinutes(Math.max(15, autoEnd - sMin));
    } else {
      setEstimatedMinutes(currentEMin - sMin);
    }
  };

  const handleEndChange = (nextEnd: string) => {
    setEndTime(nextEnd);
    const sMin = timeStringToMinutes(startTime);
    const eMin = timeStringToMinutes(nextEnd);
    if (sMin !== null && eMin !== null && eMin > sMin) {
      setEstimatedMinutes(eMin - sMin);
    }
  };

  const addSubtask = () => {
    const trimmed = subtaskDraft.trim();
    if (!trimmed) return;
    setSubtasks((prev) => [...prev, { id: crypto.randomUUID(), title: trimmed, done: false }]);
    setSubtaskDraft('');
  };

  const addTag = () => {
    const cleaned = tagDraft.trim().replace(/^#/, '');
    if (!cleaned) return;
    const formatted = `#${cleaned}`;
    if (!tags.includes(formatted)) {
      setTags((prev) => [...prev, formatted]);
    }
    setTagDraft('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || timeValidationError) return;

    const resolvedCatId = categoryId || categories[0]?.id;
    if (!resolvedCatId) return;

    const effectiveDate = recFreq !== 'NONE' && !dateISO ? getTodayISO() : dateISO;
    const monthDay = effectiveDate ? getJalaliParts(effectiveDate).jd : 1;
    const rrule = buildRRuleString({
      freq: recFreq,
      byDays: recDays,
      monthDay
    });

    if (isTop3 && effectiveDate && recFreq === 'NONE') {
      const currentTop3 = await taskRepo.countTop3ForDate(effectiveDate, existingTask?.id);
      if (currentTop3 >= 3) {
        pushToast('حداکثر ۳ کار حیاتی برای هر روز مجاز است.', 'warning');
        return;
      }
    }

    const payload = {
      title: title.trim(),
      description: description.trim(),
      categoryId: resolvedCatId,
      projectId,
      subtasks,
      dateISO: effectiveDate,
      isAllDay,
      startTime: isAllDay || !startTime ? null : startTime,
      endTime: isAllDay || !startTime || !endTime ? null : endTime,
      estimatedMinutes: Math.max(5, estimatedMinutes),
      priority,
      energyLevel,
      isUrgent,
      isImportant,
      isTop3,
      timeOfDay,
      tags,
      locationOrLink: locationOrLink.trim(),
      rrule,
      recurrenceStartISO: rrule ? effectiveDate ?? getTodayISO() : null,
      recurrenceEndISO: rrule ? recEndISO : null
    };

    if (existingTask) {
      const res = await taskRepo.update(existingTask.id, payload);
      if (res) recordTaskMutation('تغییرات کار ذخیره شد', res);
    } else {
      const res = await taskRepo.create(payload);
      recordTaskMutation('کار جدید ایجاد شد', res);
    }

    closeInspector();
  };

  const handleDelete = async () => {
    if (!existingTask) return;
    const res = await taskRepo.softDelete(existingTask.id);
    if (res) {
      recordTaskMutation('کار حذف شد', res);
    }
    closeInspector();
  };

  return (
    <AnimatePresence>
      {open && (
        <div dir="rtl" lang="fa" className="fixed inset-0 z-50 flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeInspector}
            className="fixed inset-0 bg-black/65"
          />

          <motion.aside
            role="dialog"
            aria-modal="true"
            dir="rtl"
            lang="fa"
            layoutId={existingTask ? `alta-task-drawer-${existingTask.id}` : undefined}
            initial={{ x: '-100%', opacity: 0.6 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: '-100%', opacity: 0.6 }}
            transition={{ duration: 0.17, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 w-full max-w-lg h-full bg-[var(--bg-card)] border-e border-[var(--border-hairline)] shadow-2xl flex flex-col"
            aria-label="جزئیات کار"
          >
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[var(--border-hairline)]">
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                {existingTask ? 'ویرایش و جزئیات کار' : 'ایجاد کار جدید'}
              </h2>
              <button
                type="button"
                onClick={closeInspector}
                className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
                aria-label="بستن پنل"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-5 flex flex-col gap-5">
              {/* Title & Description */}
              <div className="flex flex-col gap-2">
                <label className="text-xs font-medium text-[var(--text-muted)]" htmlFor="ins-title">
                  عنوان کار
                </label>
                <Input
                  id="ins-title"
                  autoFocus
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="عنوان دقیق و قابل انجام…"
                  className="text-sm font-semibold h-10"
                />
                <Textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="یادداشت‌ها، معیار انجام یا جزئیات تکمیلی…"
                />
              </div>

              {/* Category Picker */}
              <div className="flex flex-col gap-2">
                <span className="text-xs font-medium text-[var(--text-muted)]">دسته‌بندی</span>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {categories.map((cat) => {
                    const active = categoryId === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setCategoryId(cat.id)}
                        className={cn(
                          'px-2.5 py-2 rounded-xl border text-xs font-medium flex items-center gap-2 transition-[background-color,border-color,color] cursor-pointer min-w-0',
                          active
                            ? 'text-[var(--text-primary)] shadow-sm'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        )}
                        style={
                          active
                            ? {
                                backgroundColor: hexToRgba(cat.color, 0.16),
                                borderColor: hexToRgba(cat.color, 0.55)
                              }
                            : undefined
                        }
                      >
                        <CategoryIcon icon={cat.icon} className="w-3.5 h-3.5 shrink-0" style={{ color: cat.color }} />
                        <span className="truncate">{cat.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Date & Time Scheduling */}
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/50 p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text-secondary)]">زمان‌بندی دقیق (تقویم شمسی)</span>
                  <label className="flex items-center gap-2 text-xs text-[var(--text-muted)] cursor-pointer">
                    <span>تمام‌روز</span>
                    <Switch checked={isAllDay} onCheckedChange={setIsAllDay} ariaLabel="تمام روز" />
                  </label>
                </div>

                <JalaliDatePicker valueISO={dateISO} onChange={setDateISO} />

                {!isAllDay && (
                  <div className="grid grid-cols-3 gap-2">
                    <div className="flex flex-col gap-1">
                      <label className="text-[11px] text-[var(--text-muted)]" htmlFor="ins-start">
                        شروع
                      </label>
                      <select
                        id="ins-start"
                        value={startTime}
                        onChange={(e) => handleStartChange(e.target.value)}
                        className="h-9 rounded-lg bg-[var(--bg-input)] border border-[var(--border-hairline)] px-2 text-xs text-[var(--text-primary)] tabular-nums"
                      >
                        <option value="">بدون ساعت</option>
                        {TIME_SLOTS.map((slot) => (
                          <option key={slot} value={slot}>
                            {toPersianDigits(slot)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-col gap-1">
                      <label className="text-[11px] text-[var(--text-muted)]" htmlFor="ins-end">
                        پایان
                      </label>
                      <select
                        id="ins-end"
                        value={endTime}
                        disabled={!startTime}
                        onChange={(e) => handleEndChange(e.target.value)}
                        className="h-9 rounded-lg bg-[var(--bg-input)] border border-[var(--border-hairline)] px-2 text-xs text-[var(--text-primary)] tabular-nums disabled:opacity-45"
                      >
                        <option value="">بدون ساعت</option>
                        {TIME_SLOTS.map((slot) => (
                          <option key={slot} value={slot}>
                            {toPersianDigits(slot)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-col gap-1">
                      <label className="text-[11px] text-[var(--text-muted)]" htmlFor="ins-est">
                        مدت (دقیقه)
                      </label>
                      <Input
                        id="ins-est"
                        type="number"
                        min={5}
                        max={720}
                        step={5}
                        value={estimatedMinutes}
                        onChange={(e) => setEstimatedMinutes(Number(e.target.value) || 30)}
                        className="tabular-nums text-xs"
                      />
                    </div>
                  </div>
                )}

                {timeValidationError && (
                  <p className="text-xs text-rose-400 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    {timeValidationError}
                  </p>
                )}

                {conflictTask && (
                  <div className="rounded-xl bg-amber-500/12 border border-amber-500/30 px-3 py-2 text-xs text-amber-200 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <span>
                      تداخل زمانی غیرمسدودکننده با «{conflictTask.title}» ({toPersianDigits(conflictTask.startTime ?? '')} تا{' '}
                      {toPersianDigits(conflictTask.endTime ?? '')})
                    </span>
                  </div>
                )}

                {!isAllDay && (
                  <div className="rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] px-3 py-2 text-[11px] flex items-center justify-between gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                      <Zap className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      <span>{energyMatch.reason}</span>
                    </span>
                    {energyMatch.alignment !== 'optimal' && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!dateISO) setDateISO(getTodayISO());
                          handleStartChange(energyMatch.idealStart);
                        }}
                        className="px-2 py-0.5 rounded-md bg-[var(--accent-primary-soft)] text-[var(--accent-primary-ink)] border border-[var(--accent-primary-border)] hover:brightness-110 font-semibold cursor-pointer tabular-nums"
                      >
                        تنظیم برای ساعت {toPersianDigits(energyMatch.idealStart)}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Subtasks Checklist */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[var(--text-muted)]">زیرکارها (چک‌لیست)</span>
                  <button
                    type="button"
                    onClick={() => void handleSmartBreakdown()}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--accent-primary-soft)] border border-[var(--accent-primary-border)] text-[11px] font-semibold text-[var(--accent-primary-ink)] hover:brightness-110 cursor-pointer transition-colors"
                  >
                    <ListTree className="w-3 h-3" />
                    خرد کردن هوشمند کار
                  </button>
                </div>
                <div className="flex gap-2">
                  <Input
                    value={subtaskDraft}
                    onChange={(e) => setSubtaskDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addSubtask();
                      }
                    }}
                    placeholder="افزودن گام کوچک…"
                  />
                  <Button variant="secondary" onClick={addSubtask}>
                    <Plus className="w-4 h-4" />
                  </Button>
                </div>
                {subtasks.length > 0 && (
                  <div className="flex flex-col gap-1.5 mt-1">
                    {subtasks.map((st) => (
                      <div
                        key={st.id}
                        className="flex items-center gap-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-hairline)] px-2.5 py-1.5"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setSubtasks((prev) =>
                              prev.map((item) => (item.id === st.id ? { ...item, done: !item.done } : item))
                            )
                          }
                          className={cn(
                            'w-4 h-4 rounded border flex items-center justify-center shrink-0 cursor-pointer',
                            st.done ? 'bg-emerald-500 border-emerald-400 text-white' : 'border-[var(--border-strong)]'
                          )}
                        >
                          {st.done && <Check className="w-3 h-3" />}
                        </button>
                        <span className={cn('text-xs flex-1 min-w-0 truncate', st.done && 'line-through text-[var(--text-muted)]')}>
                          {st.title}
                        </span>
                        <button
                          type="button"
                          onClick={() => setSubtasks((prev) => prev.filter((item) => item.id !== st.id))}
                          className="text-[var(--text-subtle)] hover:text-rose-400 cursor-pointer"
                          aria-label="حذف زیرکار"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Project, Priority, Energy, Time of Day */}
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-[var(--text-muted)]" htmlFor="ins-proj">
                    پروژه
                  </label>
                  <select
                    id="ins-proj"
                    value={projectId ?? ''}
                    onChange={(e) => setProjectId(e.target.value || null)}
                    className="h-9 rounded-lg bg-[var(--bg-input)] border border-[var(--border-hairline)] px-2.5 text-xs text-[var(--text-primary)]"
                  >
                    <option value="">بدون پروژه</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-[var(--text-muted)]" htmlFor="ins-prio">
                    اولویت
                  </label>
                  <select
                    id="ins-prio"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as TaskPriority)}
                    className="h-9 rounded-lg bg-[var(--bg-input)] border border-[var(--border-hairline)] px-2.5 text-xs text-[var(--text-primary)]"
                  >
                    <option value="high">بالا</option>
                    <option value="medium">متوسط</option>
                    <option value="low">پایین</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-[var(--text-muted)]" htmlFor="ins-energy">
                    سطح انرژی
                  </label>
                  <select
                    id="ins-energy"
                    value={energyLevel}
                    onChange={(e) => setEnergyLevel(e.target.value as EnergyLevel)}
                    className="h-9 rounded-lg bg-[var(--bg-input)] border border-[var(--border-hairline)] px-2.5 text-xs text-[var(--text-primary)]"
                  >
                    <option value="deep">تمرکز عمیق</option>
                    <option value="medium">متوسط</option>
                    <option value="light">سبک و اداری</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-[var(--text-muted)]" htmlFor="ins-tod">
                    بخش روز (Things 3)
                  </label>
                  <select
                    id="ins-tod"
                    value={timeOfDay}
                    onChange={(e) => setTimeOfDay(e.target.value as TimeOfDay)}
                    className="h-9 rounded-lg bg-[var(--bg-input)] border border-[var(--border-hairline)] px-2.5 text-xs text-[var(--text-primary)]"
                  >
                    <option value="day">در طول روز</option>
                    <option value="evening">امشب</option>
                  </select>
                </div>
              </div>

              {/* Eisenhower & Top 3 Switches */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <label className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] px-3 py-2 text-xs cursor-pointer">
                  <span className="flex items-center gap-1.5">
                    <Star className="w-3.5 h-3.5 text-amber-400" />
                    ۳ کار حیاتی
                  </span>
                  <Switch checked={isTop3} onCheckedChange={setIsTop3} />
                </label>
                <label className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] px-3 py-2 text-xs cursor-pointer">
                  <span>فوری</span>
                  <Switch checked={isUrgent} onCheckedChange={setIsUrgent} />
                </label>
                <label className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] px-3 py-2 text-xs cursor-pointer">
                  <span>مهم</span>
                  <Switch checked={isImportant} onCheckedChange={setIsImportant} />
                </label>
              </div>

              {/* Tags & Location */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-[var(--text-muted)]">برچسب‌ها</span>
                  <div className="flex gap-1.5">
                    <Input
                      value={tagDraft}
                      onChange={(e) => setTagDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addTag();
                        }
                      }}
                      placeholder="#امتحان…"
                    />
                    <Button variant="secondary" size="icon" onClick={addTag}>
                      <Plus className="w-4 h-4" />
                    </Button>
                  </div>
                  {tags.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {tags.map((tg) => (
                        <button
                          key={tg}
                          type="button"
                          onClick={() => setTags((prev) => prev.filter((item) => item !== tg))}
                          className="px-2 py-0.5 rounded-md bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)] hover:text-rose-400 cursor-pointer"
                        >
                          {tg} ×
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-[var(--text-muted)] flex items-center gap-1" htmlFor="ins-loc">
                    <MapPin className="w-3.5 h-3.5" />
                    مکان یا لینک جلسه
                  </label>
                  <Input
                    id="ins-loc"
                    dir="auto"
                    value={locationOrLink}
                    onChange={(e) => setLocationOrLink(e.target.value)}
                    placeholder="اتاق ۳۰۲ یا پیوند جلسه…"
                  />
                </div>
              </div>

              {/* RFC 5545 Recurrence */}
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/50 p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
                    <Repeat className="w-3.5 h-3.5 text-[var(--accent-primary-ink)]" />
                    <span>
                      تکرار استاندارد (<bdi dir="ltr">RFC 5545</bdi>)
                    </span>
                  </span>
                  <select
                    aria-label="نوع تکرار"
                    value={recFreq}
                    onChange={(e) => setRecFreq(e.target.value as typeof recFreq)}
                    className="h-8 rounded-lg bg-[var(--bg-input)] border border-[var(--border-hairline)] px-2.5 text-xs text-[var(--text-primary)]"
                  >
                    <option value="NONE">بدون تکرار</option>
                    <option value="DAILY">روزانه</option>
                    <option value="WEEKLY">هفتگی</option>
                    <option value="MONTHLY">ماهانه</option>
                  </select>
                </div>

                {recFreq === 'WEEKLY' && (
                  <div className="flex flex-wrap gap-1.5">
                    {PERSIAN_WEEKDAYS_SAT_START.map((wd) => {
                      const active = recDays.includes(wd.rruleCode);
                      return (
                        <button
                          key={wd.rruleCode}
                          type="button"
                          onClick={() =>
                            setRecDays((prev) =>
                              prev.includes(wd.rruleCode)
                                ? prev.length > 1
                                  ? prev.filter((d) => d !== wd.rruleCode)
                                  : prev
                                : [...prev, wd.rruleCode]
                            )
                          }
                          className={cn(
                            'px-2.5 py-1 rounded-lg text-xs border transition-colors cursor-pointer',
                            active
                              ? 'bg-[var(--accent-primary)] border-[var(--accent-primary-border)] text-white font-semibold'
                              : 'bg-[var(--bg-input)] border-[var(--border-hairline)] text-[var(--text-muted)]'
                          )}
                        >
                          {wd.full}
                        </button>
                      );
                    })}
                  </div>
                )}

                {recFreq !== 'NONE' && (
                  <div className="flex flex-col gap-1">
                    <span className="text-[11px] text-[var(--text-muted)]">پایان تکرار (اختیاری)</span>
                    <JalaliDatePicker
                      valueISO={recEndISO}
                      onChange={setRecEndISO}
                      placeholder="بدون تاریخ پایان (ادامه‌دار)"
                    />
                  </div>
                )}
              </div>

              {/* Sticky Footer Actions */}
              <div className="pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2 mt-auto">
                {existingTask ? (
                  <Button variant="danger" onClick={handleDelete}>
                    <Trash2 className="w-4 h-4" />
                    حذف
                  </Button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2">
                  <Button variant="secondary" onClick={closeInspector}>
                    انصراف
                  </Button>
                  <Button type="submit" variant="primary" disabled={!title.trim() || Boolean(timeValidationError)}>
                    {existingTask ? 'ذخیره تغییرات' : 'ایجاد کار'}
                  </Button>
                </div>
              </div>
            </form>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
