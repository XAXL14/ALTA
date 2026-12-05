export interface TaskBreakdownProvider {
  readonly id: string;
  suggestSubtasks(title: string, description?: string): Promise<string[]>;
}

const KEYWORD_TEMPLATES: Array<{ keywords: string[]; steps: string[] }> = [
  {
    keywords: ['مطالعه', 'فصل', 'کتاب', 'مقاله', 'درس', 'الگوریتم', 'امتحان'],
    steps: [
      'مرور اجمالی تیترها و سرفصل‌ها (۱۰ دقیقه)',
      'مطالعه عمیق و یادداشت‌برداری مفاهیم کلیدی',
      'حل ۲ تا ۳ تمرین یا مثال کاربردی برای تثبیت',
      'خلاصه‌سازی ۳ نکته اصلی در یادداشت روزانه'
    ]
  },
  {
    keywords: ['کد', 'پروژه', 'باگ', 'ماژول', 'api', 'تست', 'برنامه', 'ساخت'],
    steps: [
      'تعریف دقیق ورودی، خروجی و موارد مرزی',
      'پیاده‌سازی هسته اصلی ماژول',
      'نوشتن و اجرای تست واحد یا بررسی دستی عملکرد',
      'بازبینی تمیزی کد و ثبت تغییرات'
    ]
  },
  {
    keywords: ['جلسه', 'ارائه', 'اسلاید', 'گزارش', 'ایمیل'],
    steps: [
      'جمع‌آوری داده‌ها و نکات کلیدی مورد نیاز',
      'تدوین ساختار و رئوس مطالب اصلی',
      'نگارش پیش‌نویس نهایی و ویراستاری',
      'بررسی نهایی زمان‌بندی و ارسال یا ارائه'
    ]
  },
  {
    keywords: ['ورزش', 'تمرین', 'دویدن', 'باشگاه', 'سلامت'],
    steps: [
      'گرم‌کردن و حرکات کششی اولیه (۱۰ دقیقه)',
      'اجرای ست‌های اصلی تمرین با ریتم کنترل‌شده',
      'سردکردن و کشش عضلانی پایان تمرین',
      'ثبت وضعیت عادت و مصرف آب کافی'
    ]
  },
  {
    keywords: ['مالی', 'بودجه', 'خرید', 'پرداخت', 'بانک'],
    steps: [
      'بررسی مانده حساب و فهرست موارد ضروری',
      'ثبت اولویت‌بندی و سقف هزینه مجاز',
      'انجام پرداخت‌ها و ذخیره رسیدها'
    ]
  }
];

export class DeterministicPersianBreakdownProvider implements TaskBreakdownProvider {
  public readonly id = 'deterministic-persian-v1';

  async suggestSubtasks(title: string, description = ''): Promise<string[]> {
    const haystack = `${title} ${description}`.toLowerCase();

    for (const tpl of KEYWORD_TEMPLATES) {
      if (tpl.keywords.some((kw) => haystack.includes(kw))) {
        return [...tpl.steps];
      }
    }

    const shortTitle = title.trim().slice(0, 36) || 'کار';
    return [
      `شفاف‌سازی هدف و پیش‌نیازهای «${shortTitle}»`,
      'تخصیص یک بازه ۲۵ دقیقه‌ای تمرکز عمیق برای شروع',
      'تکمیل بخش اصلی و بررسی کیفیت نتیجه',
      'جمع‌بندی نهایی و بستن کار'
    ];
  }
}

export const defaultBreakdownProvider: TaskBreakdownProvider =
  new DeterministicPersianBreakdownProvider();
