import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getIranianCalendarDayInfo } from '@/data/iranianCalendar';
import {
  addDaysISO,
  getJalaliParts,
  getTodayISO,
  parseJalaliInputToISO
} from '@/utils/jalaliDate';

const ROOT = path.resolve(__dirname, '..');

function collectSourceFiles(dir: string, exts: RegExp): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (['node_modules', 'dist', 'target', 'gen', '.git', 'reports'].includes(entry.name)) {
        continue;
      }
      out.push(...collectSourceFiles(full, exts));
    } else if (exts.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

describe('Persian Writing v2.1.1 Orthography, Microcopy, RTL & Calendar Audit', () => {
  const uiFiles = [
    ...collectSourceFiles(path.join(ROOT, 'src'), /\.(ts|tsx|css)$/),
    path.join(ROOT, 'index.html'),
    path.join(ROOT, 'vite.config.ts'),
    path.join(ROOT, 'src-tauri', 'src', 'engine', 'json_guard.rs')
  ];

  it('enforces single Ezafe convention (هٔ) with zero precomposed ۀ or mixed ه‌ی forms', () => {
    for (const file of uiFiles) {
      const text = fs.readFileSync(file, 'utf8');
      expect(text, `precomposed ۀ found in ${file}`).not.toMatch(/\u06C0/);
      expect(text, `alternate ه‌ی ezafe mixed in ${file}`).not.toMatch(/\u0647\u200C\u06CC/);
    }
  });

  it('contains zero Arabic characters (ي ك ة) or Arabic-Indic digits (٠-٩) outside normalizers', () => {
    const normalizerAllowlist = new Set([
      path.join(ROOT, 'src', 'utils', 'persianDigits.ts'),
      path.join(ROOT, 'src', 'bridge', 'nativeEngine.ts')
    ]);
    for (const file of uiFiles) {
      if (normalizerAllowlist.has(file)) continue;
      const text = fs.readFileSync(file, 'utf8');
      expect(text, `Arabic letters found in ${file}`).not.toMatch(/[\u064A\u0643\u0629]/);
      expect(text, `Arabic-Indic digits found in ${file}`).not.toMatch(/[\u0660-\u0669]/);
    }
  });

  it('forbids banned spelling traps, colloquial/bureaucratic register leaks, and clickable gesture copy', () => {
    const forbidden =
      /(جستجو|بروزرسانی|بروز\s*رسانی|برنامه\s+ریزی|اطلاع\s+رسانی|ثبت\s+نام|بعنوان|بصورت|بطور|جابجایی|بنظر|تائید|تاييد|تاملات|مساله|ارایه|هیات|بالاخره|بلخره|سپاسگذار|قانونگذار|پنجشنبه|اطاق|می\s+باشد|می‌باشد|می\s+گردد|می‌گردد|لازم به ذکر|شایان ذکر|نمایید|نمائید|کاربر گرامی|کلیک|ریزکارها|اکیداً|می‌شه|میشه|میتون|می‌تون|انجام بده)/;
    for (const file of uiFiles) {
      const text = fs.readFileSync(file, 'utf8');
      const match = forbidden.exec(text);
      expect(match, `Forbidden phrasing "${match?.[0]}" in ${path.relative(ROOT, file)}`).toBeNull();
    }
  });

  it('forbids em dashes (—) and en dashes (–) inside Persian lines', () => {
    for (const file of uiFiles) {
      const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
      lines.forEach((line, idx) => {
        if (/[\u0600-\u06FF]/.test(line)) {
          expect(
            line,
            `Em/en dash in Persian text at ${path.relative(ROOT, file)}:${idx + 1}`
          ).not.toMatch(/[\u2013\u2014]/);
        }
      });
    }
  });

  it('enforces letter-spacing: 0 and Persian Vazirmatn typography without tracking-* on Persian labels', () => {
    const indexCss = fs.readFileSync(path.join(ROOT, 'src', 'index.css'), 'utf8');
    const tokensCss = fs.readFileSync(path.join(ROOT, 'src', 'styles', 'tokens.css'), 'utf8');

    expect(tokensCss).toContain("'Vazirmatn Variable', 'Vazirmatn', 'Segoe UI', Tahoma, sans-serif");
    expect(indexCss).toContain('letter-spacing: 0;');
    expect(indexCss).toContain('list-style-type: persian;');
    expect(indexCss).toMatch(/@media \(max-width:\s*767px\)[\s\S]*font-size:\s*16px/);

    const checkedFiles = [
      'src/App.tsx',
      'src/components/os/CommandCenterBento.tsx',
      'src/components/views/ZenFocusView.tsx'
    ];
    for (const rel of checkedFiles) {
      const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      expect(content, `tracking-* or uppercase found in ${rel}`).not.toMatch(/\b(tracking-|uppercase)\b/);
    }
  });

  it('ensures every portal/overlay root explicitly declares dir="rtl" and lang="fa"', () => {
    const portalFiles = [
      'src/components/ui/primitives.tsx',
      'src/components/common/AltaDrawer.tsx',
      'src/components/common/CommandPalette.tsx',
      'src/components/common/UndoToast.tsx',
      'src/components/diagnostics/DiagnosticsPanel.tsx',
      'src/components/ErrorBoundary.tsx',
      'src/components/views/WeeklyView.tsx'
    ];
    for (const rel of portalFiles) {
      const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      expect(content, `Missing dir="rtl" in ${rel}`).toContain('dir="rtl"');
      expect(content, `Missing lang="fa" in ${rel}`).toContain('lang="fa"');
    }
  });

  it('validates Jalali typed input with Persian or Latin digits and slashes or hyphens', () => {
    expect(parseJalaliInputToISO('۱۴۰۵/۰۱/۰۱')).toBe('2026-03-21');
    expect(parseJalaliInputToISO('1405-1-1')).toBe('2026-03-21');
    expect(parseJalaliInputToISO('۱۴۰۳/۱۲/۳۰')).toBe('2025-03-20'); // 1403 leap year
    expect(parseJalaliInputToISO('۱۴۰۵/۱۲/۳۰')).toBeNull(); // 1405 non-leap year rejected
    expect(parseJalaliInputToISO('1405/13/01')).toBeNull();
    expect(/^\d{4}-\d{2}-\d{2}$/.test(getTodayISO())).toBe(true);
    expect(getJalaliParts('2026-03-21')).toEqual({ jy: 1405, jm: 1, jd: 1 });
  });

  it('marks algorithmic lunar holidays outside mapped 1404-1407 years as approximate (تقریبی)', () => {
    const mapped = getIranianCalendarDayInfo('2028-02-26'); // Eid al-Fitr 1406
    expect(mapped.events.some((e) => e.kind === 'lunar' && e.isApproximate === false)).toBe(true);
    expect(mapped.events.some((e) => e.title.includes('تقریبی'))).toBe(false);

    // Scan forward in 2031 until an algorithmic lunar holiday appears
    let foundApprox = false;
    for (let i = 0; i < 365; i += 1) {
      const iso = addDaysISO('2031-01-01', i);
      const info = getIranianCalendarDayInfo(iso);
      const lunar = info.events.find((e) => e.kind === 'lunar');
      if (lunar) {
        expect(lunar.isApproximate).toBe(true);
        expect(lunar.title).toContain('تقریبی');
        foundApprox = true;
        break;
      }
    }
    expect(foundApprox).toBe(true);
  });

  it('avoids Persian text .slice() truncation on Breakdown generator and HTML metadata starts cleanly', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    expect(html).toContain('<html lang="fa" dir="rtl"');
    expect(html).toMatch(/<title>[\u0600-\u06FF]/);
    const breakdownSrc = fs.readFileSync(
      path.join(ROOT, 'src', 'engines', 'intelligence', 'taskBreakdown.ts'),
      'utf8'
    );
    expect(breakdownSrc).not.toContain('.slice(');
  });
});
