import { useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Mic, MicOff, Plus, X, Zap } from 'lucide-react';
import { Button } from '@/components/ui/primitives';
import { categoryRepo } from '@/db/repositories/categoryRepo';
import { taskRepo } from '@/db/repositories/taskRepo';
import { useUiStore } from '@/store/useUiStore';
import { useUndoStore } from '@/store/useUndoStore';
import { getTodayISO } from '@/utils/jalaliDate';
import { parsePersianTaskText } from '@/utils/persianNLP';

interface SpeechRecLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

export function QuickInboxBar() {
  const [text, setText] = useState('');
  const [listening, setListening] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const recRef = useRef<SpeechRecLike | null>(null);

  const selectedDateISO = useUiStore((s) => s.selectedDateISO);
  const recordTaskMutation = useUndoStore((s) => s.recordTaskMutation);
  const pushToast = useUndoStore((s) => s.pushToast);
  const categories = useLiveQuery(() => categoryRepo.list(), [], []);

  const parsed = useMemo(
    () => parsePersianTaskText(text, categories, getTodayISO()),
    [text, categories]
  );

  const handleToggleVoice = () => {
    if (listening && recRef.current) {
      recRef.current.stop();
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecLike;
      webkitSpeechRecognition?: new () => SpeechRecLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      pushToast(
        'مرورگر شما از ورودی صوتی فارسی پشتیبانی نمی‌کند؛ متن را با میانبر هوشمند تایپ کنید.',
        'info'
      );
      inputRef.current?.focus();
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = 'fa-IR';
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.onresult = (ev) => {
        const lastIdx = ev.results.length - 1;
        if (lastIdx >= 0) {
          const transcript = ev.results[lastIdx][0]?.transcript ?? '';
          setText(transcript);
        }
      };
      rec.onerror = () => {
        setListening(false);
        pushToast('دریافت صدا ناموفق بود؛ لطفاً دسترسی میکروفون را بررسی کنید.', 'warning');
      };
      rec.onend = () => {
        setListening(false);
      };
      recRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
      pushToast('امکان فعال‌سازی ضبط صدا در این محیط وجود ندارد.', 'warning');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!parsed) return;

    const fallbackCat = categories[0]?.id;
    if (!fallbackCat) return;

    const res = await taskRepo.create({
      title: parsed.title,
      categoryId: parsed.categoryId ?? fallbackCat,
      dateISO: parsed.dateISO,
      startTime: parsed.startTime,
      endTime: parsed.endTime,
      estimatedMinutes: parsed.estimatedMinutes,
      priority: parsed.priority,
      isUrgent: parsed.isUrgent,
      isImportant: parsed.isImportant,
      rrule: parsed.rrule,
      recurrenceStartISO: parsed.rrule ? parsed.dateISO ?? selectedDateISO : null,
      tags: parsed.tags
    });

    recordTaskMutation(
      parsed.dateISO ? 'کار ثبت و زمان‌بندی شد' : 'کار به صندوق ورودی اضافه شد',
      res
    );
    setText('');
  };

  return (
    <form onSubmit={handleSubmit} className="flex-1 min-w-0 flex flex-col gap-1.5">
      <div className="flex items-center gap-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-hairline)] px-3 h-9 focus-within:border-[var(--accent-primary-ink)]/65 focus-within:ring-2 focus-within:ring-[var(--accent-primary-soft)] transition-[border-color,box-shadow] duration-150">
        <Zap className="w-3.5 h-3.5 text-[var(--accent-primary-ink)] shrink-0" />
        <input
          ref={inputRef}
          id="quick-inbox-input"
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="ثبت هوشمند: «فردا ساعت ۱۸:۳۰ مرور شبکه‌ها تا ۲۰:۰۰ هر هفته #دانشگاهی !۱» (Alt+N)"
          className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-subtle)] focus:outline-none"
        />
        {text.length > 0 && (
          <button
            type="button"
            onClick={() => setText('')}
            aria-label="پاک کردن متن"
            className="text-[var(--text-subtle)] hover:text-[var(--text-primary)] cursor-pointer p-1"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={handleToggleVoice}
          aria-label="ثبت صوتی فارسی"
          title="ثبت صوتی هوشمند (fa-IR)"
          className={`h-7 w-7 rounded-lg inline-flex items-center justify-center cursor-pointer transition-colors ${
            listening
              ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
          }`}
        >
          {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
        </button>
        <Button type="submit" variant="primary" size="sm" className="h-7 px-2.5 text-xs shrink-0">
          <Plus className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">ثبت</span>
        </Button>
      </div>

      {text.trim().length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 px-1">
          {parsed && parsed.chips.length > 0 ? (
            parsed.chips.map((chip) => (
              <span
                key={chip.key}
                className="px-2 py-0.5 rounded-md text-[11px] font-medium border border-[var(--border-hairline)] bg-[var(--bg-elevated)] tabular-nums"
                style={chip.color ? { color: chip.color, borderColor: `${chip.color}40` } : undefined}
              >
                {chip.label}
              </span>
            ))
          ) : (
            <span className="px-2 py-0.5 rounded-md text-[11px] text-[var(--text-muted)] bg-[var(--bg-elevated)] border border-[var(--border-hairline)]">
              ذخیره در صندوق ورودی (بدون تاریخ)
            </span>
          )}
        </div>
      )}
    </form>
  );
}
