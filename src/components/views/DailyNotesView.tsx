import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, ChevronRight, Eye, Link2, NotebookPen, Pencil } from 'lucide-react';
import { JalaliDatePicker } from '@/components/common/JalaliDatePicker';
import { Button, Popover, PopoverContent, PopoverTrigger, Textarea } from '@/components/ui/primitives';
import { noteRepo } from '@/db/repositories/noteRepo';
import { taskRepo } from '@/db/repositories/taskRepo';
import { useAppStore } from '@/store/useAppStore';
import type { DailyNote } from '@/types/models';
import { cn } from '@/utils/cn';
import { addDaysISO, formatJalaliFull, getTodayISO } from '@/utils/jalaliDate';
import { toPersianDigits } from '@/utils/persianDigits';

const MOOD_LABELS: Record<DailyNote['mood'], string> = {
  1: 'بسیار خسته',
  2: 'کم‌انرژی',
  3: 'معمولی',
  4: 'خوب',
  5: 'عالی و پرانرژی'
};

function renderSafeMarkdownNodes(
  content: string,
  taskMap: Map<string, string>,
  onOpenTask: (id: string) => void
) {
  if (!content.trim()) {
    return <p className="text-xs text-[var(--text-subtle)]">یادداشتی برای این روز ثبت نشده است.</p>;
  }

  const lines = content.split('\n');
  return lines.map((line, idx) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('### ')) {
      return (
        <h3 key={idx} className="text-sm font-bold text-[var(--text-primary)] mt-3 mb-1">
          {renderInlineTokens(trimmed.slice(4), taskMap, onOpenTask)}
        </h3>
      );
    }
    if (trimmed.startsWith('## ')) {
      return (
        <h2 key={idx} className="text-base font-extrabold text-[var(--text-primary)] mt-3 mb-1">
          {renderInlineTokens(trimmed.slice(3), taskMap, onOpenTask)}
        </h2>
      );
    }
    if (trimmed.startsWith('# ')) {
      return (
        <h1 key={idx} className="text-lg font-extrabold text-[var(--text-primary)] mt-3 mb-1">
          {renderInlineTokens(trimmed.slice(2), taskMap, onOpenTask)}
        </h1>
      );
    }
    if (trimmed.startsWith('> ')) {
      return (
        <blockquote
          key={idx}
          className="my-2 ps-3 border-s-2 border-indigo-400 text-xs text-[var(--text-muted)] italic"
        >
          {renderInlineTokens(trimmed.slice(2), taskMap, onOpenTask)}
        </blockquote>
      );
    }
    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      return (
        <div key={idx} className="flex items-start gap-2 text-sm text-[var(--text-secondary)] ps-2 my-0.5">
          <span className="text-indigo-400 mt-1">•</span>
          <span>{renderInlineTokens(trimmed.slice(2), taskMap, onOpenTask)}</span>
        </div>
      );
    }
    if (!trimmed) {
      return <div key={idx} className="h-2" />;
    }
    return (
      <p key={idx} className="text-sm text-[var(--text-secondary)] leading-relaxed my-1">
        {renderInlineTokens(line, taskMap, onOpenTask)}
      </p>
    );
  });
}

function renderInlineTokens(
  text: string,
  taskMap: Map<string, string>,
  onOpenTask: (id: string) => void
): React.ReactNode[] {
  const tokenRegex = /(@\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*|`([^`]+)`)/g;
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(tokenRegex)) {
    const start = match.index ?? 0;
    if (start > lastIndex) {
      nodes.push(text.slice(lastIndex, start));
    }

    if (match[2] && match[3]) {
      const taskId = match[3];
      const label = taskMap.get(taskId) ?? match[2];
      nodes.push(
        <button
          key={`link-${start}`}
          type="button"
          onClick={() => onOpenTask(taskId)}
          className="inline-flex items-center gap-1 px-1.5 py-0.5 mx-0.5 rounded-md bg-indigo-500/15 text-indigo-300 border border-indigo-500/25 text-xs font-medium hover:bg-indigo-500/25 cursor-pointer"
        >
          @{label}
        </button>
      );
    } else if (match[4]) {
      nodes.push(
        <strong key={`b-${start}`} className="font-bold text-[var(--text-primary)]">
          {match[4]}
        </strong>
      );
    } else if (match[5]) {
      nodes.push(
        <code key={`c-${start}`} className="px-1.5 py-0.5 rounded bg-[var(--bg-input)] text-sky-300 text-xs">
          {match[5]}
        </code>
      );
    }

    lastIndex = start + match[0].length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

export function DailyNotesView() {
  const selectedDateISO = useAppStore((s) => s.selectedDateISO);
  const setSelectedDateISO = useAppStore((s) => s.setSelectedDateISO);
  const openEditTaskInspector = useAppStore((s) => s.openEditTaskInspector);

  const note = useLiveQuery(() => noteRepo.getByDate(selectedDateISO), [selectedDateISO]);
  const allTasks = useLiveQuery(() => taskRepo.listActive(), [], []);

  const [content, setContent] = useState('');
  const [mood, setMood] = useState<DailyNote['mood']>(3);
  const [linkedTaskIds, setLinkedTaskIds] = useState<string[]>([]);
  const [previewMode, setPreviewMode] = useState(false);

  useEffect(() => {
    setContent(note?.content ?? '');
    setMood(note?.mood ?? 3);
    setLinkedTaskIds(note?.linkedTaskIds ?? []);
  }, [note?.id, selectedDateISO]);

  const taskMap = useMemo(() => new Map(allTasks.map((t) => [t.id, t.title])), [allTasks]);

  const handleContentChange = (nextContent: string) => {
    setContent(nextContent);
    void noteRepo.upsert(selectedDateISO, { content: nextContent, mood, linkedTaskIds });
  };

  const handleMoodChange = (nextMood: DailyNote['mood']) => {
    setMood(nextMood);
    void noteRepo.upsert(selectedDateISO, { content, mood: nextMood, linkedTaskIds });
  };

  const insertTaskMention = (taskId: string, title: string) => {
    const token = `@[${title}](${taskId})`;
    const nextContent = content ? `${content}\n${token}` : token;
    const nextLinks = linkedTaskIds.includes(taskId) ? linkedTaskIds : [...linkedTaskIds, taskId];
    setContent(nextContent);
    setLinkedTaskIds(nextLinks);
    void noteRepo.upsert(selectedDateISO, {
      content: nextContent,
      mood,
      linkedTaskIds: nextLinks
    });
  };

  return (
    <div className="flex flex-col gap-5 max-w-4xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold flex items-center gap-2">
            <NotebookPen className="w-5 h-5 text-indigo-400" />
            <span>یادداشت روزانه</span>
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-1">{formatJalaliFull(selectedDateISO)}</p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button
            size="icon"
            variant="secondary"
            onClick={() => setSelectedDateISO(addDaysISO(selectedDateISO, -1))}
            aria-label="روز قبل"
          >
            <ChevronRight className="w-4 h-4" />
          </Button>
          <div className="w-56">
            <JalaliDatePicker
              valueISO={selectedDateISO}
              allowNull={false}
              onChange={(iso) => {
                if (iso) setSelectedDateISO(iso);
              }}
            />
          </div>
          <Button
            size="icon"
            variant="secondary"
            onClick={() => setSelectedDateISO(addDaysISO(selectedDateISO, 1))}
            aria-label="روز بعد"
          >
            <ChevronLeft className="w-4 h-4" />
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setSelectedDateISO(getTodayISO())}>
            امروز
          </Button>
        </div>
      </div>

      <section className="rounded-2xl bento-card p-5 flex flex-col gap-4">
        {/* Toolbar: Mood + @task linker + Edit/Preview */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-hairline)]">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs text-[var(--text-muted)]">رضایت روزانه:</span>
            <div className="flex items-center gap-1">
              {([1, 2, 3, 4, 5] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  title={MOOD_LABELS[m]}
                  onClick={() => handleMoodChange(m)}
                  className={cn(
                    'w-8 h-8 rounded-lg border text-xs font-bold tabular-nums cursor-pointer transition-colors',
                    mood === m
                      ? 'bg-indigo-500 border-indigo-400 text-white'
                      : 'bg-[var(--bg-input)] border-[var(--border-hairline)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  )}
                >
                  {toPersianDigits(m)}
                </button>
              ))}
            </div>
            <span className="text-[11px] text-[var(--text-subtle)]">({MOOD_LABELS[mood]})</span>
          </div>

          <div className="flex items-center gap-2">
            <Popover>
              <PopoverTrigger asChild>
                <Button size="sm" variant="secondary">
                  <Link2 className="w-3.5 h-3.5" />
                  پیوند به کار (@)
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-72" align="end">
                <div className="flex flex-col gap-1 max-h-60 overflow-y-auto">
                  <span className="text-[11px] font-semibold text-[var(--text-muted)] px-1 pb-1">
                    انتخاب کار برای ارجاع در یادداشت
                  </span>
                  {allTasks.slice(0, 20).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => insertTaskMention(t.id, t.title)}
                      className="rounded-lg px-2.5 py-1.5 text-xs text-start hover:bg-[var(--bg-hover)] truncate cursor-pointer"
                    >
                      @{t.title}
                    </button>
                  ))}
                </div>
              </PopoverContent>
            </Popover>

            <Button
              size="sm"
              variant={previewMode ? 'primary' : 'secondary'}
              onClick={() => setPreviewMode((p) => !p)}
            >
              {previewMode ? <Pencil className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>{previewMode ? 'ویرایش' : 'پیش‌نمایش'}</span>
            </Button>
          </div>
        </div>

        {previewMode ? (
          <div className="min-h-[280px] rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] p-4">
            {renderSafeMarkdownNodes(content, taskMap, openEditTaskInspector)}
          </div>
        ) : (
          <Textarea
            rows={12}
            value={content}
            onChange={(e) => handleContentChange(e.target.value)}
            placeholder="یادداشت‌ها، تاملات، ایده‌ها یا ارجاع به کارها با مارک‌داون..."
            className="min-h-[280px] leading-relaxed"
          />
        )}

        <div className="text-[11px] text-[var(--text-subtle)] flex items-center justify-between">
          <span>پشتیبانی از # تیتر، **پررنگ**، - لیست، &gt; نقل‌قول و ارجاع @کار</span>
          <span className="tabular-nums">کلید ذخیره‌سازی میلادی: {selectedDateISO}</span>
        </div>
      </section>
    </div>
  );
}
