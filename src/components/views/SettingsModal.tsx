import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Activity, Download, FileText, Gauge, Layers, Plus, Trash2, Upload } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { validateImportJsonBridge } from '@/bridge/nativeEngine';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Button, Dialog, DialogContent, Input, PrecisionSlider, Switch } from '@/components/ui/primitives';
import { ImportPreviewDialog } from '@/components/views/ImportPreviewDialog';
import { type ImportValidationResult } from '@/db/importGatekeeper';
import { categoryRepo } from '@/db/repositories/categoryRepo';
import { exportImportRepo, settingsRepo } from '@/db/repositories/exportImportRepo';
import { projectRepo } from '@/db/repositories/projectRepo';
import { usePomodoroStore } from '@/store/usePomodoroStore';
import { useUiStore } from '@/store/useUiStore';
import { useUndoStore } from '@/store/useUndoStore';
import type { AccentPreset, CategoryIconName, PerformanceMode } from '@/types/models';
import { getTodayISO } from '@/utils/jalaliDate';
import { toPersianDigits } from '@/utils/persianDigits';

const ICON_OPTIONS: Array<{ value: CategoryIconName; label: string }> = [
  { value: 'GraduationCap', label: 'دانشگاهی' },
  { value: 'Code2', label: 'فنی' },
  { value: 'Gamepad2', label: 'تفریح' },
  { value: 'Dumbbell', label: 'ورزش' },
  { value: 'Wallet', label: 'مالی' },
  { value: 'Layers', label: 'عمومی' },
  { value: 'BookOpen', label: 'مطالعه' },
  { value: 'Briefcase', label: 'کاری' }
];

export function SettingsModal({ onOpenDiagnostics }: { onOpenDiagnostics?: () => void }) {
  const {
    open,
    setOpen,
    theme,
    setTheme,
    density,
    setDensity,
    accentPreset,
    setAccentPreset,
    surfaceEffectsEnabled,
    setSurfaceEffectsEnabled,
    surfaceDepth,
    setSurfaceDepth,
    performanceMode,
    setPerformanceMode,
    resolvedPerformanceMode
  } = useUiStore(
    useShallow((s) => ({
      open: s.settingsOpen,
      setOpen: s.setSettingsOpen,
      theme: s.theme,
      setTheme: s.setTheme,
      density: s.density,
      setDensity: s.setDensity,
      accentPreset: s.accentPreset,
      setAccentPreset: s.setAccentPreset,
      surfaceEffectsEnabled: s.surfaceEffectsEnabled,
      setSurfaceEffectsEnabled: s.setSurfaceEffectsEnabled,
      surfaceDepth: s.surfaceDepth,
      setSurfaceDepth: s.setSurfaceDepth,
      performanceMode: s.performanceMode,
      setPerformanceMode: s.setPerformanceMode,
      resolvedPerformanceMode: s.resolvedPerformanceMode
    }))
  );
  const syncPomodoroSettings = usePomodoroStore((s) => s.syncPomodoroSettings);
  const pushToast = useUndoStore((s) => s.pushToast);

  const settings = useLiveQuery(() => settingsRepo.get(), []);
  const categories = useLiveQuery(() => categoryRepo.list(), [], []);
  const projects = useLiveQuery(() => projectRepo.list(), [], []);

  const [capacityHours, setCapacityHours] = useState(7);
  const [pomoWork, setPomoWork] = useState(25);
  const [pomoShort, setPomoShort] = useState(5);
  const [pomoLong, setPomoLong] = useState(15);
  const [chimeEnabled, setChimeEnabled] = useState(true);

  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState('#3b82f6');
  const [newCatIcon, setNewCatIcon] = useState<CategoryIconName>('Briefcase');

  const [newProjName, setNewProjName] = useState('');
  const [newProjCatId, setNewProjCatId] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [pendingImport, setPendingImport] = useState<ImportValidationResult | null>(null);

  useEffect(() => {
    if (!settings) return;
    setCapacityHours(settings.dailyCapacityHours);
    setPomoWork(settings.pomodoroWorkMinutes);
    setPomoShort(settings.pomodoroShortBreakMinutes);
    setPomoLong(settings.pomodoroLongBreakMinutes);
    setChimeEnabled(settings.soundChimeEnabled);
  }, [settings]);

  useEffect(() => {
    if (!newProjCatId && categories[0]) {
      setNewProjCatId(categories[0].id);
    }
  }, [categories, newProjCatId]);

  const handleSavePreferences = async () => {
    const updated = await settingsRepo.update({
      dailyCapacityHours: Math.max(1, Math.min(18, capacityHours)),
      pomodoroWorkMinutes: Math.max(1, Math.min(120, pomoWork)),
      pomodoroShortBreakMinutes: Math.max(1, Math.min(60, pomoShort)),
      pomodoroLongBreakMinutes: Math.max(1, Math.min(90, pomoLong)),
      soundChimeEnabled: chimeEnabled
    });
    syncPomodoroSettings({
      work: updated.pomodoroWorkMinutes,
      shortBreak: updated.pomodoroShortBreakMinutes,
      longBreak: updated.pomodoroLongBreakMinutes,
      ambient: updated.ambientSound,
      chime: updated.soundChimeEnabled
    });
    pushToast('تنظیمات ذخیره شدند.', 'success');
  };

  const handleExportJSON = async () => {
    const json = await exportImportRepo.exportJSON();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `alta-backup-${getTodayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('نسخه پشتیبان JSON دانلود شد.', 'success');
  };

  const handleExportMarkdown = async () => {
    const md = await exportImportRepo.exportMarkdownSummary(getTodayISO());
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `alta-report-${getTodayISO()}.md`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('گزارش مارک‌داون دانلود شد.', 'success');
  };

  const handleImportJSON = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const validation = await validateImportJsonBridge(text);
      setPendingImport(validation);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'خطا در خواندن یا تحلیل فایل JSON', 'danger');
    }
  };

  const isForcedMatte = resolvedPerformanceMode === 'performance';

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) setConfirmClear(false);
        setOpen(v);
      }}
    >
      <DialogContent title="تنظیمات ظاهر، دسته‌بندی‌ها و پشتیبان‌گیری" className="max-w-2xl">
        <div className="flex flex-col gap-5">
          {/* Appearance & Precision Surface Craft */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-[var(--text-muted)]">تم ظاهری</span>
              <SegmentedControl<'dark' | 'light'>
                value={theme}
                onChange={(val) => {
                  setTheme(val);
                  void settingsRepo.update({ theme: val });
                }}
                options={[
                  { value: 'dark', label: 'تاریک (آبسیدین)' },
                  { value: 'light', label: 'روشن' }
                ]}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-[var(--text-muted)]">تراکم نمایش</span>
              <SegmentedControl<'comfortable' | 'compact'>
                value={density}
                onChange={(val) => {
                  setDensity(val);
                  void settingsRepo.update({ density: val });
                }}
                options={[
                  { value: 'comfortable', label: 'راحت' },
                  { value: 'compact', label: 'فشرده' }
                ]}
              />
            </div>

            <div className="sm:col-span-2 flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-[var(--text-muted)]">رنگ تاکید (Accent)</span>
              <SegmentedControl<AccentPreset>
                value={accentPreset}
                onChange={(val) => {
                  setAccentPreset(val);
                  void settingsRepo.update({ accentPreset: val });
                }}
                options={[
                  { value: 'cobalt', label: 'کبالت دقیق' },
                  { value: 'silver', label: 'نقره‌ای مینیمال' },
                  { value: 'emerald', label: 'زمردی آرام' }
                ]}
              />
            </div>

            {/* WinUI 3 Surface Craft Section */}
            <div className="sm:col-span-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] p-3.5 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Layers className="w-4 h-4 text-[var(--accent-primary-ink)] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--text-primary)]">افکت‌های بصری سطح</div>
                    <div className="text-[11px] text-[var(--text-subtle)]">
                      {isForcedMatte
                        ? 'در حالت عملکرد حداکثری، سطوح به‌صورت مات ۶۰ فریم قفل می‌شوند.'
                        : 'عمق نیمه‌شفاف و لطافت لبه‌های پنجره مشابه سطوح بومی دسکتاپ'}
                    </div>
                  </div>
                </div>
                <Switch
                  checked={!isForcedMatte && surfaceEffectsEnabled}
                  disabled={isForcedMatte}
                  ariaLabel="افکت‌های بصری سطح"
                  onCheckedChange={(checked) => {
                    setSurfaceEffectsEnabled(checked);
                    void settingsRepo.update({ surfaceEffectsEnabled: checked });
                  }}
                />
              </div>

              <div className="flex items-center gap-3">
                <span className="text-[11px] text-[var(--text-muted)] shrink-0">شفافیت لایه‌ها</span>
                <PrecisionSlider
                  min={0}
                  max={100}
                  value={isForcedMatte || !surfaceEffectsEnabled ? 0 : surfaceDepth}
                  disabled={isForcedMatte || !surfaceEffectsEnabled}
                  ariaLabel="شفافیت لایه‌ها"
                  onChange={(val) => {
                    setSurfaceDepth(val);
                    void settingsRepo.update({ surfaceDepth: val });
                  }}
                />
                <span className="text-[11px] font-bold text-[var(--text-secondary)] tabular-nums w-12 text-end shrink-0">
                  {isForcedMatte || !surfaceEffectsEnabled ? 'مات' : `${toPersianDigits(surfaceDepth)}٪`}
                </span>
              </div>
            </div>

            <div className="sm:col-span-2 flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--text-muted)] flex items-center gap-1.5">
                  <Gauge className="w-3.5 h-3.5 text-emerald-400" />
                  <span>حالت رندر تطبیقی و عملکرد</span>
                </span>
                <span className="text-[11px] text-[var(--text-subtle)]">
                  وضعیت فعال: {isForcedMatte ? 'عملکرد بالا (مات و سبک)' : 'کیفیت کامل'}
                </span>
              </div>
              <SegmentedControl<PerformanceMode>
                value={performanceMode}
                onChange={(val) => {
                  setPerformanceMode(val);
                  void settingsRepo.update({ performanceMode: val });
                }}
                options={[
                  { value: 'auto', label: 'خودکار (تطبیقی)' },
                  { value: 'quality', label: 'کیفیت حداکثری' },
                  { value: 'performance', label: 'عملکرد حداکثری (مات)' }
                ]}
              />
            </div>
          </div>

          {/* Capacity & Pomodoro Settings */}
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] p-3.5 flex flex-col gap-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="flex flex-col gap-1">
                <label className="text-[11px] text-[var(--text-muted)]" htmlFor="set-cap">
                  ظرفیت روزانه (ساعت)
                </label>
                <Input
                  id="set-cap"
                  type="number"
                  min={1}
                  max={18}
                  value={capacityHours}
                  onChange={(e) => setCapacityHours(Number(e.target.value) || 7)}
                  className="tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[11px] text-[var(--text-muted)]" htmlFor="set-pw">
                  پومودورو (دقیقه)
                </label>
                <Input
                  id="set-pw"
                  type="number"
                  min={1}
                  max={120}
                  value={pomoWork}
                  onChange={(e) => setPomoWork(Number(e.target.value) || 25)}
                  className="tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[11px] text-[var(--text-muted)]" htmlFor="set-ps">
                  استراحت کوتاه
                </label>
                <Input
                  id="set-ps"
                  type="number"
                  min={1}
                  max={60}
                  value={pomoShort}
                  onChange={(e) => setPomoShort(Number(e.target.value) || 5)}
                  className="tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[11px] text-[var(--text-muted)]" htmlFor="set-pl">
                  استراحت بلند
                </label>
                <Input
                  id="set-pl"
                  type="number"
                  min={1}
                  max={90}
                  value={pomoLong}
                  onChange={(e) => setPomoLong(Number(e.target.value) || 15)}
                  className="tabular-nums"
                />
              </div>
            </div>
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                <Switch checked={chimeEnabled} onCheckedChange={setChimeEnabled} />
                <span>پخش زنگ اتمام پومودورو</span>
              </label>
              <Button size="sm" variant="primary" onClick={() => void handleSavePreferences()}>
                ذخیره تنظیمات
              </Button>
            </div>
          </div>

          {/* Categories CRUD */}
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-[var(--text-muted)]">
              دسته‌بندی‌ها ({toPersianDigits(categories.length)})
            </span>
            <div className="flex flex-col gap-1.5 max-h-44 overflow-y-auto">
              {categories.map((cat) => (
                <div key={cat.id} className="flex items-center gap-2">
                  <input
                    type="color"
                    defaultValue={cat.color}
                    onBlur={(e) => void categoryRepo.update(cat.id, { color: e.target.value })}
                    className="w-8 h-8 rounded border border-[var(--border-hairline)] bg-transparent shrink-0"
                  />
                  <Input
                    defaultValue={cat.name}
                    onBlur={(e) => void categoryRepo.update(cat.id, { name: e.target.value })}
                    className="h-8 text-xs flex-1"
                  />
                  {categories.length > 1 && (
                    <Button
                      size="icon"
                      variant="danger"
                      className="h-8 w-8"
                      onClick={() => void categoryRepo.softDelete(cat.id)}
                      aria-label="حذف دسته"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newCatName.trim()) return;
                await categoryRepo.create({ name: newCatName, color: newCatColor, icon: newCatIcon });
                setNewCatName('');
                pushToast('دسته‌بندی جدید اضافه شد.', 'success');
              }}
              className="flex flex-wrap items-center gap-2 pt-1"
            >
              <input
                type="color"
                value={newCatColor}
                onChange={(e) => setNewCatColor(e.target.value)}
                className="w-8 h-8 rounded border border-[var(--border-hairline)] bg-transparent"
              />
              <Input
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="نام دستهٔ جدید…"
                className="flex-1 min-w-[140px] h-8 text-xs"
              />
              <select
                value={newCatIcon}
                onChange={(e) => setNewCatIcon(e.target.value as CategoryIconName)}
                className="h-8 rounded-lg bg-[var(--bg-input)] border border-[var(--border-hairline)] px-2 text-xs text-[var(--text-primary)]"
              >
                {ICON_OPTIONS.map((ic) => (
                  <option key={ic.value} value={ic.value}>
                    {ic.label}
                  </option>
                ))}
              </select>
              <Button type="submit" size="sm" variant="secondary">
                <Plus className="w-3.5 h-3.5" />
                افزودن
              </Button>
            </form>
          </div>

          {/* Projects Quick CRUD */}
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-[var(--text-muted)]">پروژه‌ها</span>
            <div className="flex flex-wrap gap-1.5">
              {projects.map((p) => (
                <span
                  key={p.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--bg-input)] border border-[var(--border-hairline)] text-xs"
                >
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: p.color }} />
                  <span>{p.name}</span>
                  <button
                    type="button"
                    onClick={() => void projectRepo.softDelete(p.id)}
                    className="text-[var(--text-subtle)] hover:text-rose-400 cursor-pointer"
                    aria-label="حذف پروژه"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newProjName.trim() || !newProjCatId) return;
                const cat = categories.find((c) => c.id === newProjCatId);
                await projectRepo.create({
                  name: newProjName,
                  categoryId: newProjCatId,
                  color: cat?.color ?? '#60a5fa'
                });
                setNewProjName('');
                pushToast('پروژه اضافه شد.', 'success');
              }}
              className="flex gap-2"
            >
              <Input
                value={newProjName}
                onChange={(e) => setNewProjName(e.target.value)}
                placeholder="نام پروژهٔ جدید…"
                className="flex-1 h-8 text-xs"
              />
              <Button type="submit" size="sm" variant="secondary">
                افزودن پروژه
              </Button>
            </form>
          </div>

          {/* Export / Import / Clear Sample Data */}
          <div className="pt-3 border-t border-[var(--border-hairline)] flex flex-col gap-2.5">
            <span className="text-xs font-semibold text-[var(--text-muted)]">پشتیبان‌گیری و مدیریت داده‌ها</span>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => void handleExportJSON()}>
                <Download className="w-3.5 h-3.5" />
                <span>خروجی <bdi dir="ltr">JSON</bdi></span>
              </Button>
              <label className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs font-medium cursor-pointer hover:bg-[var(--bg-hover)]">
                <Upload className="w-3.5 h-3.5" />
                <span>وارد کردن <bdi dir="ltr">JSON</bdi></span>
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={(e) => void handleImportJSON(e)}
                  className="hidden"
                />
              </label>
              <Button size="sm" variant="secondary" onClick={() => void handleExportMarkdown()}>
                <FileText className="w-3.5 h-3.5" />
                <span>خروجی <bdi dir="ltr">Markdown</bdi></span>
              </Button>
              <Button size="sm" variant="danger" onClick={() => setConfirmClear(true)}>
                <Trash2 className="w-3.5 h-3.5" />
                پاک کردن داده‌های نمونه
              </Button>
              {import.meta.env.DEV && onOpenDiagnostics && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setOpen(false);
                    onOpenDiagnostics();
                  }}
                >
                  <Activity className="w-3.5 h-3.5 text-[var(--accent-primary-ink)]" />
                  پنل عیب‌یابی (DEV)
                </Button>
              )}
            </div>

            {confirmClear && (
              <div className="rounded-xl bg-rose-500/12 border border-rose-500/30 p-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-rose-200">
                  تمام کارها، پروژه‌ها، عادت‌ها و یادداشت‌های نمونه پاک می‌شوند. ادامه می‌دهید؟
                </span>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={async () => {
                      await exportImportRepo.clearSampleData();
                      setConfirmClear(false);
                      setOpen(false);
                      pushToast('داده‌های نمونه پاک شدند.', 'success');
                    }}
                  >
                    بله، پاک شود
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmClear(false)}>
                    انصراف
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </DialogContent>
      <ImportPreviewDialog
        open={Boolean(pendingImport)}
        validation={pendingImport}
        onClose={() => setPendingImport(null)}
        onImported={() => {
          setPendingImport(null);
          setOpen(false);
        }}
      />
    </Dialog>
  );
}
