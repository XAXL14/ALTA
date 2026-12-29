import { db } from '@/db/database';
import { computeCanonicalSha256 } from '@/db/canonicalSha256';
import { withTaskDerivedFields } from '@/db/normalizeTask';
import { parseRRuleSummary } from '@/engines/recurrenceEngine';
import type {
  AppSettings,
  Category,
  DailyNote,
  Habit,
  PlannerBackupPayload,
  PomodoroLog,
  Project,
  SmartFilter,
  Task
} from '@/types/models';

export const MAX_IMPORT_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_JSON_DEPTH = 32;
export const MAX_TASKS_IMPORT = 100_000;
export const MAX_OTHER_COLLECTION_IMPORT = 25_000;
export const SUPPORTED_EXPORT_SCHEMA_VERSION = 3;

export type ValidationSeverity = 'security' | 'technical';

export interface GatekeeperIssue {
  code: string;
  severity: ValidationSeverity;
  path: string;
  messageFa: string;
}

export interface GatekeeperSummary {
  tasksCount: number;
  categoriesCount: number;
  projectsCount: number;
  habitsCount: number;
  notesCount: number;
  logsCount: number;
  smartFiltersCount: number;
  signedEnvelope: boolean;
  computedSha256: string | null;
  expectedSha256: string | null;
}

export interface SignedExportEnvelope {
  app: 'ALTA';
  schemaVersion: number;
  exportedAt: string;
  sha256: string;
  data: PlannerBackupPayload;
}

export interface ImportValidationResult {
  ok: boolean;
  integrityStatus: 'verified' | 'unsigned-valid' | 'rejected';
  engine: 'rust-native' | 'ts-strict';
  durationMs: number;
  summary: GatekeeperSummary;
  issues: GatekeeperIssue[];
  payload: PlannerBackupPayload | null;
}

const PROTOTYPE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const VALID_ICONS = new Set([
  'GraduationCap',
  'Code2',
  'Gamepad2',
  'Dumbbell',
  'Wallet',
  'Layers',
  'BookOpen',
  'Briefcase',
  'HeartPulse',
  'Sparkles'
]);

function pushIssue(
  issues: GatekeeperIssue[],
  code: string,
  severity: ValidationSeverity,
  path: string,
  messageFa: string
): void {
  if (issues.length < 120) {
    issues.push({ code, severity, path, messageFa });
  }
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function isValidStrictGregorianISO(raw: unknown): raw is string {
  if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return false;
  const [yStr, mStr, dStr] = raw.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (y < 1970 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const probe = new Date(Date.UTC(y, m - 1, d));
  return (
    probe.getUTCFullYear() === y &&
    probe.getUTCMonth() === m - 1 &&
    probe.getUTCDate() === d
  );
}

function parseStrictHHMM(raw: unknown): number | null {
  if (typeof raw !== 'string' || !/^\d{2}:\d{2}$/.test(raw)) return null;
  const h = Number(raw.slice(0, 2));
  const m = Number(raw.slice(3, 5));
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

function isValidHexColor(raw: unknown): raw is string {
  return typeof raw === 'string' && /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(raw);
}

function isValidIsoTimestamp(raw: unknown): raw is string {
  if (typeof raw !== 'string' || raw.trim().length < 10) return false;
  return !Number.isNaN(Date.parse(raw));
}

function detectControlOrBidiChar(s: string): string | null {
  for (let i = 0; i < s.length; i += 1) {
    const code = s.charCodeAt(i);
    if (code === 0) return 'کاراکتر مخرب NUL (\\u0000) شناسایی شد';
    if ((code >= 0x202a && code <= 0x202e) || (code >= 0x2066 && code <= 0x2069)) {
      return 'کاراکتر مخفی تغییر جهت متن (Unicode BiDi Override) شناسایی شد';
    }
    if (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) {
      return 'کاراکتر کنترلی غیرمجاز در متن شناسایی شد';
    }
  }
  return null;
}

function hasXssOrUnsafeScheme(s: string): boolean {
  const lower = s.toLowerCase();
  if (
    lower.includes('<script') ||
    lower.includes('</script') ||
    lower.includes('javascript:') ||
    lower.includes('vbscript:') ||
    lower.includes('data:text/html')
  ) {
    return true;
  }
  return /(?:^|[^a-z0-9])on[a-z]+\s*=/i.test(lower);
}

function isValidLocationOrUrl(val: string): boolean {
  const trimmed = val.trim();
  if (!trimmed) return true;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('http://') || lower.startsWith('https://')) {
    return trimmed.length > 8 && !/\s/.test(trimmed);
  }
  const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(trimmed);
  if (schemeMatch && !/\s/.test(trimmed)) {
    return false;
  }
  return true;
}

function precheckDepthAndDangerousKeys(raw: string, issues: GatekeeperIssue[]): void {
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{' || ch === '[') {
      depth += 1;
      if (depth > MAX_JSON_DEPTH) {
        pushIssue(
          issues,
          'NESTING_TOO_DEEP',
          'security',
          '$',
          `عمق ساختار JSON بیش از حد مجاز (${MAX_JSON_DEPTH} لایه) است.`
        );
        return;
      }
    } else if (ch === '}' || ch === ']') {
      depth = Math.max(0, depth - 1);
    }
  }
}

function auditAstSecurity(
  val: unknown,
  path: string,
  depth: number,
  issues: GatekeeperIssue[]
): void {
  if (depth > MAX_JSON_DEPTH) {
      pushIssue(
        issues,
        'NESTING_TOO_DEEP',
        'security',
        path,
        `عمق تودرتویی JSON از ${MAX_JSON_DEPTH} لایه فراتر رفته است.`
      );
    return;
  }

  if (typeof val === 'string') {
    const badCtrl = detectControlOrBidiChar(val);
    if (badCtrl) {
      pushIssue(issues, 'CONTROL_OR_BIDI_CHAR', 'security', path, badCtrl);
    } else if (hasXssOrUnsafeScheme(val)) {
      pushIssue(
        issues,
        'XSS_OR_UNSAFE_URI',
        'security',
        path,
        'الگوی خطرناک اسکریپت یا پروتکل ناامن (XSS / javascript:) در داده یافت شد.'
      );
    }
    return;
  }

  if (Array.isArray(val)) {
    for (let i = 0; i < val.length; i += 1) {
      auditAstSecurity(val[i], `${path}[${i}]`, depth + 1, issues);
    }
    return;
  }

  if (val !== null && typeof val === 'object') {
    const ownKeys = Object.getOwnPropertyNames(val);
    const rec = val as Record<string, unknown>;
    for (const k of ownKeys) {
      if (PROTOTYPE_KEYS.has(k)) {
        pushIssue(
          issues,
          'PROTOTYPE_POLLUTION_KEY',
          'security',
          `${path}.${k}`,
          `کلید غیرمجاز آلوده‌کننده آبجکت («${k}») شناسایی شد.`
        );
      }
      auditAstSecurity(rec[k], `${path}.${k}`, depth + 1, issues);
    }
  }
}

function isStrictValidRRule(rule: string): boolean {
  const trimmed = rule.trim();
  if (!trimmed || trimmed.length > 220) return false;
  const parts = trimmed.split(';');
  let hasFreq = false;
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq <= 0) return false;
    const k = part.slice(0, eq);
    const v = part.slice(eq + 1);
    if (k === 'FREQ') {
      if (v !== 'DAILY' && v !== 'WEEKLY' && v !== 'MONTHLY' && v !== 'YEARLY') return false;
      hasFreq = true;
    } else if (k === 'INTERVAL' || k === 'COUNT') {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 1 || n > 366) return false;
    } else if (k === 'BYDAY') {
      const validDays = new Set(['SA', 'SU', 'MO', 'TU', 'WE', 'TH', 'FR']);
      if (v.split(',').some((d) => !validDays.has(d))) return false;
    } else if (k === 'BYMONTHDAY') {
      if (v.split(',').some((d) => !Number.isInteger(Number(d)) || Number(d) < 1 || Number(d) > 31)) {
        return false;
      }
    } else if (k === 'UNTIL') {
      if (v.length < 8) return false;
    } else if (k === 'WKST') {
      if (v !== 'SA' && v !== 'SU' && v !== 'MO') return false;
    } else {
      return false;
    }
  }
  if (!hasFreq) return false;
  const parsed = parseRRuleSummary(trimmed);
  return parsed.freq !== 'NONE';
}

export function validateImportJsonStrict(
  rawText: string,
  options?: { existingCategories?: Category[] }
): ImportValidationResult {
  const t0 = performance.now();
  const issues: GatekeeperIssue[] = [];
  const summary: GatekeeperSummary = {
    tasksCount: 0,
    categoriesCount: 0,
    projectsCount: 0,
    habitsCount: 0,
    notesCount: 0,
    logsCount: 0,
    smartFiltersCount: 0,
    signedEnvelope: false,
    computedSha256: null,
    expectedSha256: null
  };

  const fail = (): ImportValidationResult => ({
    ok: false,
    integrityStatus: 'rejected',
    engine: 'ts-strict',
    durationMs: Number((performance.now() - t0).toFixed(2)),
    summary,
    issues,
    payload: null
  });

  if (typeof rawText !== 'string') {
    pushIssue(issues, 'EMPTY_PAYLOAD', 'technical', '$', 'فایل JSON انتخاب‌شده خالی است.');
    return fail();
  }

  // O(1) UTF-16 length fast fail before scanning characters, plus exact UTF-8 byte cap check
  if (rawText.length > MAX_IMPORT_BYTES || new TextEncoder().encode(rawText).byteLength > MAX_IMPORT_BYTES) {
    pushIssue(
      issues,
      'PAYLOAD_TOO_LARGE',
      'security',
      '$',
      'حجم فایل بیشتر از سقف مجاز ۱۵ مگابایت است.'
    );
    return fail();
  }

  if (!rawText.trim()) {
    pushIssue(issues, 'EMPTY_PAYLOAD', 'technical', '$', 'فایل JSON انتخاب‌شده خالی است.');
    return fail();
  }

  if (rawText.includes('\0')) {
    pushIssue(
      issues,
      'CONTROL_OR_BIDI_CHAR',
      'security',
      '$',
      'کاراکتر مخرب NUL (\\u0000) در محتوای فایل شناسایی شد.'
    );
    return fail();
  }

  precheckDepthAndDangerousKeys(rawText, issues);
  if (issues.length > 0) return fail();

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    pushIssue(
      issues,
      'MALFORMED_JSON',
      'technical',
      '$',
      `ساختار JSON نامعتبر است: ${err instanceof Error ? err.message : 'parse error'}`
    );
    return fail();
  }

  auditAstSecurity(parsed, '$', 1, issues);

  if (!isPlainRecord(parsed)) {
    pushIssue(issues, 'INVALID_ROOT_TYPE', 'technical', '$', 'ریشه فایل JSON باید یک آبجکت باشد.');
    return fail();
  }

  let dataObj: Record<string, unknown> | null = null;
  let dataPath = '$';

  if ('data' in parsed && 'app' in parsed) {
    summary.signedEnvelope = true;
    if (parsed.app !== 'ALTA') {
      pushIssue(
        issues,
        'INVALID_ENVELOPE_APP',
        'security',
        '$.app',
        'شناسهٔ برنامهٔ امضاشده در این فایل پشتیبان متعلق به ALTA نیست.'
      );
    }
    if (
      typeof parsed.schemaVersion !== 'number' ||
      !Number.isInteger(parsed.schemaVersion) ||
      parsed.schemaVersion < 1 ||
      parsed.schemaVersion > SUPPORTED_EXPORT_SCHEMA_VERSION
    ) {
      pushIssue(
        issues,
        'UNSUPPORTED_SCHEMA_VERSION',
        'technical',
        '$.schemaVersion',
        'نسخهٔ ساختار این فایل پشتیبان پشتیبانی نمی‌شود.'
      );
    }

    if (typeof parsed.sha256 === 'string' && parsed.data !== undefined) {
      const computed = computeCanonicalSha256(parsed.data);
      summary.expectedSha256 = parsed.sha256;
      summary.computedSha256 = computed;
      if (parsed.sha256.toLowerCase() !== computed.toLowerCase()) {
        pushIssue(
          issues,
          'CHECKSUM_MISMATCH',
          'security',
          '$.sha256',
          'امضای یکپارچگی SHA-256 با محتوای فایل مطابقت ندارد (احتمال دست‌کاری فایل).'
        );
      }
    } else {
      pushIssue(
        issues,
        'MISSING_SIGNATURE',
        'security',
        '$.sha256',
        'فیلد امضای SHA-256 در بستهٔ پشتیبان معتبر وجود ندارد.'
      );
    }

    if (!isPlainRecord(parsed.data)) {
      pushIssue(
        issues,
        'MISSING_DATA_OBJECT',
        'technical',
        '$.data',
        'بخش «data» در فایل پشتیبان باید ساختار آبجکت داشته باشد.'
      );
      return fail();
    }
    dataObj = parsed.data;
    dataPath = '$.data';
  } else {
    if ('sha256' in parsed) {
      pushIssue(
        issues,
        'INVALID_ENVELOPE',
        'security',
        '$.sha256',
        'ساختار امضای فایل پشتیبان ناقص است.'
      );
    }
    dataObj = parsed;
  }

  const getReqArray = (key: string, maxLen: number): unknown[] | null => {
    const val = dataObj![key];
    if (val === undefined) {
      pushIssue(
        issues,
        'MISSING_COLLECTION',
        'technical',
        `${dataPath}.${key}`,
        `فیلد ضروری «${key}» در ساختار فایل وجود ندارد.`
      );
      return null;
    }
    if (!Array.isArray(val)) {
      pushIssue(
        issues,
        'INVALID_TYPE',
        'technical',
        `${dataPath}.${key}`,
        `فیلد «${key}» باید آرایه باشد.`
      );
      return null;
    }
    if (val.length > maxLen) {
      pushIssue(
        issues,
        'COLLECTION_LIMIT_EXCEEDED',
        'security',
        `${dataPath}.${key}`,
        `تعداد آیتم‌های «${key}» بیش از سقف مجاز است.`
      );
      return null;
    }
    return val;
  };

  const categoriesRaw = getReqArray('categories', MAX_OTHER_COLLECTION_IMPORT);
  const projectsRaw = getReqArray('projects', MAX_OTHER_COLLECTION_IMPORT);
  const tasksRaw = getReqArray('tasks', MAX_TASKS_IMPORT);
  const habitsRaw = getReqArray('habits', MAX_OTHER_COLLECTION_IMPORT);
  const notesRaw = getReqArray('dailyNotes', MAX_OTHER_COLLECTION_IMPORT);
  const logsRaw = getReqArray('pomodoroLogs', MAX_TASKS_IMPORT);
  const smartFiltersRaw = Array.isArray(dataObj.smartFilters) ? dataObj.smartFilters : [];
  if (dataObj.smartFilters !== undefined && !Array.isArray(dataObj.smartFilters)) {
    pushIssue(
      issues,
      'INVALID_TYPE',
      'technical',
      `${dataPath}.smartFilters`,
      'فیلد «smartFilters» باید آرایه باشد.'
    );
  }
  summary.smartFiltersCount = smartFiltersRaw.length;

  const catIds = new Set<string>(
    (options?.existingCategories ?? []).filter((c) => !c.deletedAt).map((c) => c.id)
  );
  const fileCatIds = new Set<string>();
  const categories: Category[] = [];

  if (categoriesRaw) {
    summary.categoriesCount = categoriesRaw.length;
    categoriesRaw.forEach((item, idx) => {
      const p = `${dataPath}.categories[${idx}]`;
      if (!isPlainRecord(item)) {
        pushIssue(issues, 'INVALID_ENTITY', 'technical', p, 'دسته‌بندی باید آبجکت باشد.');
        return;
      }
      if (typeof item.id !== 'string' || !item.id.trim()) {
        pushIssue(issues, 'INVALID_REQUIRED_STRING', 'technical', `${p}.id`, 'شناسه دسته‌بندی خالی یا نامعتبر است.');
      } else if (fileCatIds.has(item.id)) {
        pushIssue(issues, 'DUPLICATE_ID', 'technical', `${p}.id`, 'شناسه دسته‌بندی تکراری است.');
      } else {
        fileCatIds.add(item.id);
        catIds.add(item.id);
      }

      if (typeof item.name !== 'string' || !item.name.trim()) {
        pushIssue(issues, 'INVALID_REQUIRED_STRING', 'technical', `${p}.name`, 'نام دسته‌بندی نامعتبر است.');
      }
      if (!isValidHexColor(item.color)) {
        pushIssue(issues, 'INVALID_COLOR', 'technical', `${p}.color`, 'کد رنگ Hex دسته‌بندی نامعتبر است.');
      }
      if (!isValidIsoTimestamp(item.createdAt)) {
        pushIssue(issues, 'INVALID_TIMESTAMP', 'technical', `${p}.createdAt`, 'زمان ایجاد دسته‌بندی نامعتبر است.');
      }
      if (!isValidIsoTimestamp(item.updatedAt)) {
        pushIssue(issues, 'INVALID_TIMESTAMP', 'technical', `${p}.updatedAt`, 'زمان به‌روزرسانی دسته‌بندی نامعتبر است.');
      }
      if (typeof item.id === 'string' && typeof item.name === 'string' && isValidHexColor(item.color)) {
        categories.push({
          id: item.id,
          name: item.name,
          color: item.color,
          icon: VALID_ICONS.has(String(item.icon)) ? (item.icon as Category['icon']) : 'Layers',
          order: typeof item.order === 'number' ? item.order : idx,
          createdAt: String(item.createdAt ?? ''),
          updatedAt: String(item.updatedAt ?? ''),
          deletedAt: typeof item.deletedAt === 'string' ? item.deletedAt : null
        });
      }
    });
  }

  const projIds = new Set<string>();
  const projects: Project[] = [];
  if (projectsRaw) {
    summary.projectsCount = projectsRaw.length;
    projectsRaw.forEach((item, idx) => {
      const p = `${dataPath}.projects[${idx}]`;
      if (!isPlainRecord(item)) {
        pushIssue(issues, 'INVALID_ENTITY', 'technical', p, 'پروژه باید آبجکت باشد.');
        return;
      }
      if (typeof item.id !== 'string' || !item.id.trim()) {
        pushIssue(issues, 'INVALID_REQUIRED_STRING', 'technical', `${p}.id`, 'شناسه پروژه نامعتبر است.');
      } else if (projIds.has(item.id)) {
        pushIssue(issues, 'DUPLICATE_ID', 'technical', `${p}.id`, 'شناسه پروژه تکراری است.');
      } else {
        projIds.add(item.id);
      }

      if (typeof item.name !== 'string' || !item.name.trim()) {
        pushIssue(issues, 'INVALID_REQUIRED_STRING', 'technical', `${p}.name`, 'نام پروژه نامعتبر است.');
      }
      if (typeof item.categoryId !== 'string' || !catIds.has(item.categoryId)) {
        pushIssue(issues, 'ORPHAN_REFERENCE', 'technical', `${p}.categoryId`, 'شناسه دسته‌بندی پروژه وجود ندارد.');
      }
      if (typeof item.id === 'string' && typeof item.name === 'string' && typeof item.categoryId === 'string') {
        projects.push({
          id: item.id,
          name: item.name,
          description: typeof item.description === 'string' ? item.description : '',
          categoryId: item.categoryId,
          color: isValidHexColor(item.color) ? item.color : '#3B82F6',
          createdAt: String(item.createdAt ?? ''),
          updatedAt: String(item.updatedAt ?? ''),
          deletedAt: typeof item.deletedAt === 'string' ? item.deletedAt : null
        });
      }
    });
  }

  const taskIds = new Set<string>();
  const tasks: Task[] = [];
  if (tasksRaw) {
    summary.tasksCount = tasksRaw.length;
    tasksRaw.forEach((item, idx) => {
      const p = `${dataPath}.tasks[${idx}]`;
      if (!isPlainRecord(item)) {
        pushIssue(issues, 'INVALID_ENTITY', 'technical', p, 'آیتم کار باید آبجکت باشد.');
        return;
      }
      if (typeof item.id !== 'string' || !item.id.trim()) {
        pushIssue(issues, 'INVALID_REQUIRED_STRING', 'technical', `${p}.id`, 'شناسه کار نامعتبر است.');
      } else if (taskIds.has(item.id)) {
        pushIssue(issues, 'DUPLICATE_ID', 'technical', `${p}.id`, 'شناسه کار تکراری است.');
      } else {
        taskIds.add(item.id);
      }

      if (typeof item.title !== 'string' || !item.title.trim()) {
        pushIssue(issues, 'INVALID_REQUIRED_STRING', 'technical', `${p}.title`, 'عنوان کار نامعتبر یا خالی است.');
      }
      if (!isValidIsoTimestamp(item.createdAt)) {
        pushIssue(issues, 'INVALID_TIMESTAMP', 'technical', `${p}.createdAt`, 'زمان ایجاد کار نامعتبر است.');
      }
      if (!isValidIsoTimestamp(item.updatedAt)) {
        pushIssue(issues, 'INVALID_TIMESTAMP', 'technical', `${p}.updatedAt`, 'زمان به‌روزرسانی کار نامعتبر است.');
      }
      if (typeof item.categoryId !== 'string' || !catIds.has(item.categoryId)) {
        pushIssue(issues, 'ORPHAN_REFERENCE', 'technical', `${p}.categoryId`, 'شناسه دسته‌بندی کار نامعتبر یا حذف‌شده است.');
      }
      if (item.projectId !== undefined && item.projectId !== null) {
        if (typeof item.projectId !== 'string' || !projIds.has(item.projectId)) {
          pushIssue(issues, 'ORPHAN_REFERENCE', 'technical', `${p}.projectId`, 'شناسه پروژه ارجاع‌شده وجود ندارد.');
        }
      }

      for (const dk of ['dateISO', 'recurrenceStartISO', 'recurrenceEndISO'] as const) {
        const dv = item[dk];
        if (dv !== undefined && dv !== null && !isValidStrictGregorianISO(dv)) {
          pushIssue(
            issues,
            'INVALID_DATE_ISO',
            'technical',
            `${p}.${dk}`,
            `تاریخ میلادی ایزو (${dk}) نامعتبر است (تاریخ شمسی یا نادرست پذیرفته نمی‌شود).`
          );
        }
      }

      let startMin: number | null = null;
      if (item.startTime !== undefined && item.startTime !== null) {
        startMin = parseStrictHHMM(item.startTime);
        if (startMin === null) {
          pushIssue(issues, 'INVALID_TIME', 'technical', `${p}.startTime`, 'فرمت ساعت شروع (HH:mm) نامعتبر است.');
        }
      }
      let endMin: number | null = null;
      if (item.endTime !== undefined && item.endTime !== null) {
        endMin = parseStrictHHMM(item.endTime);
        if (endMin === null) {
          pushIssue(issues, 'INVALID_TIME', 'technical', `${p}.endTime`, 'فرمت ساعت پایان (HH:mm) نامعتبر است.');
        }
      }
      if (startMin !== null && endMin !== null && endMin <= startMin) {
        pushIssue(
          issues,
          'INVALID_TIME_RANGE',
          'technical',
          `${p}.endTime`,
          'ساعت پایان باید پس از ساعت شروع باشد.'
        );
      }

      if (item.priority !== 'high' && item.priority !== 'medium' && item.priority !== 'low') {
        pushIssue(issues, 'INVALID_ENUM', 'technical', `${p}.priority`, 'مقدار اولویت کار نامعتبر است.');
      }
      if (item.energyLevel !== 'deep' && item.energyLevel !== 'medium' && item.energyLevel !== 'light') {
        pushIssue(issues, 'INVALID_ENUM', 'technical', `${p}.energyLevel`, 'مقدار سطح انرژی کار نامعتبر است.');
      }
      if (item.subtasks !== undefined && !Array.isArray(item.subtasks)) {
        pushIssue(issues, 'INVALID_TYPE', 'technical', `${p}.subtasks`, 'فیلد زیرکارها باید آرایه باشد.');
      }
      if (item.tags !== undefined && !Array.isArray(item.tags)) {
        pushIssue(issues, 'INVALID_TYPE', 'technical', `${p}.tags`, 'فیلد برچسب‌ها باید آرایه باشد.');
      }
      if (typeof item.locationOrLink === 'string' && !isValidLocationOrUrl(item.locationOrLink)) {
        pushIssue(
          issues,
          'XSS_OR_UNSAFE_URI',
          'security',
          `${p}.locationOrLink`,
          'نشانی در فیلد مکان یا پیوند فقط می‌تواند با «http://» یا «https://» آغاز شود.'
        );
      }
      if (item.rrule !== undefined && item.rrule !== null) {
        if (typeof item.rrule !== 'string' || !isStrictValidRRule(item.rrule)) {
          pushIssue(issues, 'INVALID_RRULE', 'technical', `${p}.rrule`, 'قانون تکرار RRULE نامعتبر است.');
        }
      }

      if (typeof item.id === 'string' && typeof item.title === 'string' && typeof item.categoryId === 'string') {
        const completed = Boolean(item.completed);
        tasks.push(
          withTaskDerivedFields({
            id: item.id,
            title: item.title,
            description: typeof item.description === 'string' ? item.description : '',
            categoryId: item.categoryId,
            projectId: typeof item.projectId === 'string' ? item.projectId : null,
            subtasks: Array.isArray(item.subtasks) ? (item.subtasks as Task['subtasks']) : [],
            dateISO: typeof item.dateISO === 'string' ? item.dateISO : null,
            isAllDay: Boolean(item.isAllDay),
            startTime: typeof item.startTime === 'string' ? item.startTime : null,
            endTime: typeof item.endTime === 'string' ? item.endTime : null,
            estimatedMinutes:
              typeof item.estimatedMinutes === 'number' && Number.isFinite(item.estimatedMinutes)
                ? Math.max(5, Math.min(1440, Math.round(item.estimatedMinutes)))
                : 30,
            actualMinutes:
              typeof item.actualMinutes === 'number' && Number.isFinite(item.actualMinutes)
                ? Math.max(0, Math.round(item.actualMinutes))
                : 0,
            priority:
              item.priority === 'high' || item.priority === 'medium' || item.priority === 'low'
                ? item.priority
                : 'medium',
            energyLevel:
              item.energyLevel === 'deep' || item.energyLevel === 'medium' || item.energyLevel === 'light'
                ? item.energyLevel
                : 'medium',
            isUrgent: Boolean(item.isUrgent),
            isImportant: Boolean(item.isImportant),
            isTop3: Boolean(item.isTop3),
            timeOfDay: item.timeOfDay === 'evening' ? 'evening' : 'day',
            tags: Array.isArray(item.tags) ? item.tags.filter((x): x is string => typeof x === 'string') : [],
            locationOrLink: typeof item.locationOrLink === 'string' ? item.locationOrLink : '',
            completed,
            completedAt: typeof item.completedAt === 'string' ? item.completedAt : null,
            rolloverCount: typeof item.rolloverCount === 'number' ? Math.max(0, Math.round(item.rolloverCount)) : 0,
            order: typeof item.order === 'number' ? item.order : idx,
            rrule: typeof item.rrule === 'string' ? item.rrule : null,
            recurrenceStartISO: typeof item.recurrenceStartISO === 'string' ? item.recurrenceStartISO : null,
            recurrenceEndISO: typeof item.recurrenceEndISO === 'string' ? item.recurrenceEndISO : null,
            completions: isPlainRecord(item.completions) ? (item.completions as Record<string, boolean>) : {},
            overrides: isPlainRecord(item.overrides) ? (item.overrides as Task['overrides']) : {},
            createdAt: String(item.createdAt ?? ''),
            updatedAt: String(item.updatedAt ?? ''),
            deletedAt: typeof item.deletedAt === 'string' ? item.deletedAt : null
          })
        );
      }
    });
  }

  const habitIds = new Set<string>();
  const habits: Habit[] = [];
  if (habitsRaw) {
    summary.habitsCount = habitsRaw.length;
    habitsRaw.forEach((item, idx) => {
      const p = `${dataPath}.habits[${idx}]`;
      if (!isPlainRecord(item)) {
        pushIssue(issues, 'INVALID_ENTITY', 'technical', p, 'عادت باید آبجکت باشد.');
        return;
      }
      if (typeof item.id !== 'string' || !item.id.trim()) {
        pushIssue(issues, 'INVALID_REQUIRED_STRING', 'technical', `${p}.id`, 'شناسه عادت نامعتبر است.');
      } else if (habitIds.has(item.id)) {
        pushIssue(issues, 'DUPLICATE_ID', 'technical', `${p}.id`, 'شناسه عادت تکراری است.');
      } else {
        habitIds.add(item.id);
      }

      if (typeof item.title !== 'string' || !item.title.trim()) {
        pushIssue(issues, 'INVALID_REQUIRED_STRING', 'technical', `${p}.title`, 'عنوان عادت نامعتبر است.');
      }
      if (typeof item.categoryId !== 'string' || !catIds.has(item.categoryId)) {
        pushIssue(issues, 'ORPHAN_REFERENCE', 'technical', `${p}.categoryId`, 'شناسه دسته‌بندی عادت نامعتبر است.');
      }
      if ('streak' in item) {
        pushIssue(
          issues,
          'FORBIDDEN_STATIC_STREAK',
          'technical',
          `${p}.streak`,
          'فیلد «streak» در مدل عادت مجاز نیست؛ پیوستگی به‌صورت پویا از «completedDates» محاسبه می‌شود.'
        );
      }
      if (!Array.isArray(item.completedDates)) {
        pushIssue(issues, 'MISSING_COLLECTION', 'technical', `${p}.completedDates`, 'آرایهٔ «completedDates» برای عادت لازم است.');
      } else {
        item.completedDates.forEach((d, di) => {
          if (!isValidStrictGregorianISO(d)) {
            pushIssue(
              issues,
              'INVALID_DATE_ISO',
              'technical',
              `${p}.completedDates[${di}]`,
              'تاریخ تکمیل عادت باید ایزوی میلادی معتبر باشد.'
            );
          }
        });
      }
      if (typeof item.id === 'string' && typeof item.title === 'string' && typeof item.categoryId === 'string') {
        const rawTarget =
          typeof item.targetDaysPerWeek === 'number'
            ? item.targetDaysPerWeek
            : typeof item.targetPerWeek === 'number'
              ? item.targetPerWeek
              : 5;
        habits.push({
          id: item.id,
          title: item.title,
          categoryId: item.categoryId,
          color: isValidHexColor(item.color) ? item.color : '#34d399',
          completedDates: Array.isArray(item.completedDates)
            ? Array.from(new Set(item.completedDates.filter((d): d is string => typeof d === 'string'))).sort()
            : [],
          targetDaysPerWeek: Number.isFinite(rawTarget) ? Math.max(1, Math.min(7, Math.round(rawTarget))) : 5,
          createdAt: String(item.createdAt ?? ''),
          updatedAt: String(item.updatedAt ?? ''),
          deletedAt: typeof item.deletedAt === 'string' ? item.deletedAt : null
        });
      }
    });
  }

  const noteIds = new Set<string>();
  const activeNoteDates = new Set<string>();
  const dailyNotes: DailyNote[] = [];
  if (notesRaw) {
    summary.notesCount = notesRaw.length;
    notesRaw.forEach((item, idx) => {
      const p = `${dataPath}.dailyNotes[${idx}]`;
      if (!isPlainRecord(item)) {
        pushIssue(issues, 'INVALID_ENTITY', 'technical', p, 'یادداشت باید آبجکت باشد.');
        return;
      }
      if (typeof item.id !== 'string' || !item.id.trim()) {
        pushIssue(issues, 'INVALID_REQUIRED_STRING', 'technical', `${p}.id`, 'شناسه یادداشت نامعتبر است.');
      } else if (noteIds.has(item.id)) {
        pushIssue(issues, 'DUPLICATE_ID', 'technical', `${p}.id`, 'شناسه یادداشت تکراری است.');
      } else {
        noteIds.add(item.id);
      }

      if (!isValidStrictGregorianISO(item.dateISO)) {
        pushIssue(issues, 'INVALID_DATE_ISO', 'technical', `${p}.dateISO`, 'تاریخ یادداشت باید ایزوی میلادی معتبر باشد.');
      } else if (!item.deletedAt) {
        if (activeNoteDates.has(item.dateISO)) {
          pushIssue(issues, 'DUPLICATE_NOTE_DATE', 'technical', `${p}.dateISO`, 'برای یک تاریخ میلادی بیش از یک یادداشت فعال ثبت شده است.');
        } else {
          activeNoteDates.add(item.dateISO);
        }
      }

      if (typeof item.mood !== 'number' || !Number.isInteger(item.mood) || item.mood < 1 || item.mood > 5) {
        pushIssue(issues, 'INVALID_MOOD', 'technical', `${p}.mood`, 'امتیاز رضایت روزانه باید عددی بین ۱ تا ۵ باشد.');
      }
      if (typeof item.id === 'string' && typeof item.dateISO === 'string') {
        dailyNotes.push({
          id: item.id,
          dateISO: item.dateISO,
          content: typeof item.content === 'string' ? item.content : '',
          mood: (typeof item.mood === 'number' ? item.mood : 3) as 1 | 2 | 3 | 4 | 5,
          linkedTaskIds: Array.isArray(item.linkedTaskIds)
            ? item.linkedTaskIds.filter((x): x is string => typeof x === 'string')
            : [],
          createdAt: String(item.createdAt ?? ''),
          updatedAt: String(item.updatedAt ?? ''),
          deletedAt: typeof item.deletedAt === 'string' ? item.deletedAt : null
        });
      }
    });
  }

  const logIds = new Set<string>();
  const pomodoroLogs: PomodoroLog[] = [];
  if (logsRaw) {
    summary.logsCount = logsRaw.length;
    logsRaw.forEach((item, idx) => {
      const p = `${dataPath}.pomodoroLogs[${idx}]`;
      if (!isPlainRecord(item)) {
        pushIssue(issues, 'INVALID_ENTITY', 'technical', p, 'لاگ پومودورو باید آبجکت باشد.');
        return;
      }
      if (typeof item.id !== 'string' || !item.id.trim()) {
        pushIssue(issues, 'INVALID_REQUIRED_STRING', 'technical', `${p}.id`, 'شناسه لاگ پومودورو نامعتبر است.');
      } else if (logIds.has(item.id)) {
        pushIssue(issues, 'DUPLICATE_ID', 'technical', `${p}.id`, 'شناسه لاگ پومودورو تکراری است.');
      } else {
        logIds.add(item.id);
      }
      if (!isValidStrictGregorianISO(item.dateISO)) {
        pushIssue(issues, 'INVALID_DATE_ISO', 'technical', `${p}.dateISO`, 'تاریخ لاگ پومودورو نامعتبر است.');
      }
      if (typeof item.minutes !== 'number' || !Number.isFinite(item.minutes) || item.minutes < 1 || item.minutes > 1440) {
        pushIssue(issues, 'INVALID_MINUTES', 'technical', `${p}.minutes`, 'مدت دقیقه لاگ پومودورو نامعتبر است.');
      }
      if (typeof item.id === 'string' && typeof item.dateISO === 'string') {
        pomodoroLogs.push({
          id: item.id,
          taskId: typeof item.taskId === 'string' ? item.taskId : null,
          categoryId: typeof item.categoryId === 'string' ? item.categoryId : null,
          dateISO: item.dateISO,
          minutes: Number(item.minutes ?? 25),
          createdAt: String(item.createdAt ?? ''),
          updatedAt: String(item.updatedAt ?? ''),
          deletedAt: typeof item.deletedAt === 'string' ? item.deletedAt : null
        });
      }
    });
  }

  const ok = issues.length === 0;
  if (!ok) {
    return fail();
  }

  const fallbackSettings: AppSettings = {
    id: 'singleton',
    theme: 'dark',
    density: 'comfortable',
    performanceMode: 'auto',
    accentPreset: 'cobalt',
    surfaceEffectsEnabled: true,
    surfaceDepth: 35,
    railCollapsed: false,
    dailyCapacityHours: 7,
    pomodoroWorkMinutes: 25,
    pomodoroShortBreakMinutes: 5,
    pomodoroLongBreakMinutes: 15,
    ambientSound: 'silent',
    soundChimeEnabled: true,
    seededSampleData: false,
    updatedAt: new Date().toISOString()
  };

  const payload: PlannerBackupPayload = {
    version: typeof dataObj.version === 'number' ? dataObj.version : 3,
    exportedAt: typeof dataObj.exportedAt === 'string' ? dataObj.exportedAt : new Date().toISOString(),
    categories,
    projects,
    tasks,
    habits,
    dailyNotes,
    pomodoroLogs,
    smartFilters: smartFiltersRaw as SmartFilter[],
    settings: isPlainRecord(dataObj.settings)
      ? { ...fallbackSettings, ...(dataObj.settings as Partial<AppSettings>), id: 'singleton' }
      : fallbackSettings
  };

  return {
    ok: true,
    integrityStatus: summary.signedEnvelope ? 'verified' : 'unsigned-valid',
    engine: 'ts-strict',
    durationMs: Number((performance.now() - t0).toFixed(2)),
    summary,
    issues: [],
    payload
  };
}

export async function exportRawDatabaseJSON(): Promise<string> {
  const [categories, projects, tasks, habits, dailyNotes, pomodoroLogs, smartFilters, settings] =
    await Promise.all([
      db.categories.toArray(),
      db.projects.toArray(),
      db.tasks.toArray(),
      db.habits.toArray(),
      db.dailyNotes.toArray(),
      db.pomodoroLogs.toArray(),
      db.smartFilters.toArray(),
      db.settings.get('singleton')
    ]);

  return JSON.stringify(
    {
      version: 3,
      exportedAt: new Date().toISOString(),
      categories,
      projects,
      tasks,
      habits,
      dailyNotes,
      pomodoroLogs,
      smartFilters,
      settings
    },
    null,
    2
  );
}

export async function applyVerifiedImport(
  validated: ImportValidationResult,
  mode: 'merge' | 'replace',
  options?: { createSafetyBackup?: boolean }
): Promise<{ safetyBackupJSON: string | null }> {
  if (!validated.ok || !validated.payload || validated.issues.length > 0) {
    throw new Error('فایل انتخاب‌شده به دلیل نقص فنی یا امنیتی مسدود شد و در پایگاه‌داده ثبت نمی‌شود.');
  }

  let safetyBackupJSON: string | null = null;
  if (mode === 'replace' && options?.createSafetyBackup !== false) {
    safetyBackupJSON = await exportRawDatabaseJSON();
  }

  const p = validated.payload;

  await db.transaction(
    'rw',
    [
      db.categories,
      db.projects,
      db.tasks,
      db.habits,
      db.dailyNotes,
      db.pomodoroLogs,
      db.smartFilters,
      db.settings
    ],
    async () => {
      if (mode === 'replace') {
        await Promise.all([
          db.categories.clear(),
          db.projects.clear(),
          db.tasks.clear(),
          db.habits.clear(),
          db.dailyNotes.clear(),
          db.pomodoroLogs.clear(),
          db.smartFilters.clear()
        ]);
      }

      if (p.categories.length > 0) await db.categories.bulkPut(p.categories);
      if (p.projects.length > 0) await db.projects.bulkPut(p.projects);
      if (p.tasks.length > 0) await db.tasks.bulkPut(p.tasks);
      if (p.habits.length > 0) await db.habits.bulkPut(p.habits);
      if (p.dailyNotes.length > 0) await db.dailyNotes.bulkPut(p.dailyNotes);
      if (p.pomodoroLogs.length > 0) await db.pomodoroLogs.bulkPut(p.pomodoroLogs);
      if (p.smartFilters && p.smartFilters.length > 0) await db.smartFilters.bulkPut(p.smartFilters);
      if (mode === 'replace' && p.settings) {
        await db.settings.put({ ...p.settings, id: 'singleton' });
      }
    }
  );

  return { safetyBackupJSON };
}

export async function safeResetDatabase(): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.categories,
      db.projects,
      db.tasks,
      db.habits,
      db.dailyNotes,
      db.pomodoroLogs,
      db.smartFilters
    ],
    async () => {
      await Promise.all([
        db.categories.clear(),
        db.projects.clear(),
        db.tasks.clear(),
        db.habits.clear(),
        db.dailyNotes.clear(),
        db.pomodoroLogs.clear(),
        db.smartFilters.clear()
      ]);
    }
  );
}
