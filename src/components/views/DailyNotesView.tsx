import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, ChevronRight, Eye, Link2, NotebookPen, Pencil, Search } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { JalaliDatePicker } from '@/components/common/JalaliDatePicker';
import { VirtualList } from '@/components/common/VirtualList';
import { Button, Input, Popover, PopoverContent, PopoverTrigger, Textarea } from '@/components/ui/primitives';
import { noteRepo } from '@/db/repositories/noteRepo';
import { useTasksForDateAndInbox } from '@/hooks/useScopedTasks';
import { useUiStore } from '@/store/useUiStore';
import type { DailyNote } from '@/types/models';
import { cn } from '@/utils/cn';
import { addDaysISO, formatJalaliFull, formatJalaliShort, getTodayISO } from '@/utils/jalaliDate';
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
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (trimmed.startsWith('### ')) {
      blocks.push(
        <h3 key={i} className="text-sm font-bold text-[var(--text-primary)] mt-3 mb-1">
          {renderInlineTokens(trimmed.slice(4), taskMap, onOpenTask)}
        </h3>
      );
      i += 1;
      continue;
    }
    if (trimmed.startsWith('## ')) {
      blocks.push(
        <h2 key={i} className="text-base font-extrabold text-[var(--text-primary)] mt-3 mb-1">
          {renderInlineTokens(trimmed.slice(3), taskMap, onOpenTask)}
        </h2>
      );
      i += 1;
      continue;
    }
    if (trimmed.startsWith('# ')) {
      blocks.push(
        <h1 key={i} className="text-lg font-extrabold text-[var(--text-primary)] mt-3 mb-1">
          {renderInlineTokens(trimmed.slice(2), taskMap, onOpenTask)}
        </h1>
      );
      i += 1;
      continue;
    }
    if (trimmed.startsWith('> ')) {
      blocks.push(
        <blockquote
          key={i}
          className="my-2 ps-3 border-s-2 border-[var(--accent-primary-ink)] text-xs text-[var(--text-muted)] italic"
        >
          {renderInlineTokens(trimmed.slice(2), taskMap, onOpenTask)}
        </blockquote>
      );
      i += 1;
      continue;
    }
    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      const items: React.ReactNode[] = [];
      const startIdx = i;
      while (i < lines.length) {
        const cur = lines[i].trim();
        if (!(cur.startsWith('- ') || cur.startsWith('* '))) break;
        items.push(
          <li key={i} className="text-sm text-[var(--text-secondary)]">
            {renderInlineTokens(cur.slice(2), taskMap, onOpenTask)}
          </li>
        );
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${startIdx}`} className="list-disc ps-6 my-1 flex flex-col gap-1">
          {items}
        </ul>
      );
      continue;
    }

    const olMatch = /^(?:[0-9\u06F0-\u06F9]+)[.)]\s+(.*)$/.exec(trimmed);
    if (olMatch) {
      const items: React.ReactNode[] = [];
      const startIdx = i;
      while (i < lines.length) {
        const cur = lines[i].trim();
        const m = /^(?:[0-9\u06F0-\u06F9]+)[.)]\s+(.*)$/.exec(cur);
        if (!m) break;
        items.push(
          <li key={i} className="text-sm text-[var(--text-secondary)]">
            {renderInlineTokens(m[1], taskMap, onOpenTask)}
          </li>
        );
        i += 1;
      }
      blocks.push(
        <ol
          key={`ol-${startIdx}`}
          style={{ listStyleType: 'persian' }}
          className="ps-6 my-1 flex flex-col gap-1"
        >
          {items}
        </ol>
      );
      continue;
    }

    if (!trimmed) {
      blocks.push(<div key={i} className="h-2" />);
      i += 1;
      continue;
    }

    blocks.push(
      <p key={i} className="text-sm text-[var(--text-secondary)] leading-relaxed my-1">
        {renderInlineTokens(line, taskMap, onOpenTask)}
      </p>
    );
    i += 1;
  }

  return blocks;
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
          className="inline-flex items-center gap-1 px-1.5 py-0.5 mx-0.5 rounded-md bg-[var(--accent-primary-soft)] text-[var(--accent-primary-ink)] border border-[var(--accent-primary-border)] text-xs font-medium hover:brightness-110 cursor-pointer"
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
  const { selectedDateISO, setSelectedDateISO, openEditTaskInspector } = useUiStore(
    useShallow((s) => ({
      selectedDateISO: s.selectedDateISO,
      setSelectedDateISO: s.setSelectedDateISO,
      openEditTaskInspector: s.openEditTaskInspector
    }))
  );

  const note = useLiveQuery(() => noteRepo.getByDate(selectedDateISO), [selectedDateISO]);
  const recentNotes = useLiveQuery(() => noteRepo.listRecent(400), [], []);
  const scopedTasks = useTasksForDateAndInbox(selectedDateISO);

  const [content, setContent] = useState('');
  const [mood, setMood] = useState<DailyNote['mood']>(3);
  const [linkedTaskIds, setLinkedTaskIds] = useState<string[]>([]);
  const [previewMode, setPreviewMode] = useState(false);
  const [archiveSearch, setArchiveSearch] = useState('');

  useEffect(() => {
    setContent(note?.content ?? '');
    setMood(note?.mood ?? 3);
    setLinkedTaskIds(note?.linkedTaskIds ?? []);
  }, [note?.id, selectedDateISO]);

  const taskMap = useMemo(() => new Map(scopedTasks.map((t) => [t.id, t.title])), [scopedTasks]);

  const filteredNotes = useMemo(() => {
    const q = archiveSearch.trim().toLowerCase();
    if (!q) return recentNotes;
    return recentNotes.filter(
      (n) => n.content.toLowerCase().includes(q) || n.dateISO.includes(q) || formatJalaliShort(n.dateISO).includes(q)
    );
  }, [recentNotes, archiveSearch]);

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
    <div className="flex flex-col gap-5 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold flex items-center gap-2">
            <NotebookPen className="w-5 h-5 text-[var(--accent-primary-ink)]" />
            <span>یادداشت روزانه و آرشیو</span>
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Virtualized Notes Archive (120+ items smooth 60fps) */}
        <aside className="lg:col-span-4 rounded-2xl bento-card p-3.5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-bold text-[var(--text-primary)]">
              آرشیو یادداشت‌ها ({toPersianDigits(filteredNotes.length)})
            </h2>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[var(--text-subtle)] absolute start-2.5 top-2.5" />
            <Input
              value={archiveSearch}
              onChange={(e) => setArchiveSearch(e.target.value)}
              placeholder="جست‌وجو در آرشیو یادداشت‌ها…"
              className="ps-8 h-8 text-xs"
            />
          </div>
          {filteredNotes.length === 0 ? (
            <p className="text-xs text-[var(--text-subtle)] py-6 text-center">یادداشتی یافت نشد.</p>
          ) : (
            <VirtualList
              items={filteredNotes}
              estimateSize={74}
              className="h-[360px] lg:h-[420px] pe-1"
              getItemKey={(n) => n.id}
              renderItem={(item) => {
                const active = item.dateISO === selectedDateISO;
                return (
                  <div className="pb-2">
                    <button
                      type="button"
                      onClick={() => setSelectedDateISO(item.dateISO)}
                      className={cn(
                        'archive-card w-full rounded-xl border p-2.5 text-start flex flex-col gap-1 transition-colors cursor-pointer',
                        active
                          ? 'border-[var(--accent-primary-border)] bg-[var(--accent-primary-soft)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-input)] hover:bg-[var(--bg-hover)]'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-[var(--text-primary)] tabular-nums">
                          {formatJalaliShort(item.dateISO)}
                        </span>
                        <span className="text-[10px] text-[var(--text-muted)] tabular-nums">
                          حس: {toPersianDigits(item.mood)}/۵
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)] truncate">
                        {item.content.replace(/\s+/g, ' ').trim() || 'بدون متن'}
                      </p>
                    </button>
                  </div>
                );
              }}
            />
          )}
        </aside>

        <section className="lg:col-span-8 rounded-2xl bento-card p-5 flex flex-col gap-4">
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
                      ? 'bg-[var(--accent-primary)] border-[var(--accent-primary-border)] text-white'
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
                  {scopedTasks.slice(0, 20).map((t) => (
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
          <div className="prose-fa min-h-[280px] rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] p-4">
            {renderSafeMarkdownNodes(content, taskMap, openEditTaskInspector)}
          </div>
        ) : (
          <Textarea
            rows={12}
            value={content}
            onChange={(e) => handleContentChange(e.target.value)}
            placeholder="یادداشت‌ها، تأملات، ایده‌ها یا ارجاع به کارها با مارک‌داون…"
            className="min-h-[280px] leading-relaxed"
          />
        )}

        <div className="text-[11px] text-[var(--text-subtle)] flex items-center justify-between flex-wrap gap-2">
          <span>
            پشتیبانی از # تیتر، **پررنگ**، - فهرست، ۱. شماره‌گذاری، &gt; نقل‌قول و ارجاع <bdi dir="ltr">@کار</bdi>
          </span>
          <span className="tabular-nums">
            کلید ذخیره‌سازی میلادی: <bdi dir="ltr">{selectedDateISO}</bdi>
          </span>
        </div>
        </section>
      </div>
    </div>
  );
}
