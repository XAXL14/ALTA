# راهنمای ساخت و انتشار نسخه‌های ALTA

این پروژه با معماری **Tauri v2 + Vite + React 19** پیکربندی شده است تا هم به‌صورت **وب / PWA** و هم به‌صورت اپلیکیشن نیتیو برای **Windows (.exe)**، **macOS ARM64 (.dmg)** و **Android arm64-v8a (.apk)** ساخته شود.

---

## ۱. انتشار خودکار از طریق GitHub Actions

### الف) انتشار با تگ نسخه (پیشنهادی)
با زدن یک تگ با پیشوند `v`، پایپلاین به‌صورت خودکار هر ۳ نسخه را می‌سازد و در بخش **GitHub Releases** منتشر می‌کند:

```bash
git add .
git commit -m "chore: configure ALTA Tauri v2 and multi-platform CI/CD"
git tag v1.0.0
git push origin main --tags
```

### ب) اجرای دستی از تب Actions
در مخزن GitHub وارد تب **Actions** شوید، ورک‌فلوی **ALTA Cross-Platform Release** را انتخاب کنید و دکمه **Run workflow** را بزنید:
- اگر گزینه `create_release` خاموش باشد (`false`)، فایل‌های خروجی صرفاً به‌عنوان **Workflow Artifacts** آماده دانلود می‌شوند.
- اگر `create_release` را روشن (`true`) کنید، یک GitHub Release نیز منتشر می‌شود.

خروجی‌های نهایی:
- `ALTA-windows-x64-setup.exe` (نصب‌کننده NSIS در حالت `currentUser` بدون نیاز به دسترسی Admin)
- `ALTA-macos-arm64.dmg` (مخصوص مک‌های Apple Silicon)
- `ALTA-android-arm64-v8a.apk` (امضاشده و آماده نصب مستقیم روی گوشی‌های اندروید `arm64-v8a`)
- `checksums.txt` (هش‌های SHA-256 برای اطمینان از سلامت فایل‌ها)

---

## ۲. تنظیم کلید امضای دائمی اندروید (اختیاری اما مهم برای آپدیت‌ها)

به‌صورت پیش‌فرض، در صورتی که Secretهای امضای اندروید در مخزن تنظیم نشده باشند، پایپلاین یک کلید موقت PKCS12 می‌سازد تا بیلد همیشه موفق شود و APK بلافاصله قابل نصب باشد.  
اما برای اینکه در آینده بتوانید نسخه‌های جدید ALTA APK را **روی نسخه قبلی بدون پاک شدن داده‌های کاربر** نصب (آپدیت) کنید، یک Keystore دائمی بسازید و به Secrets مخزن اضافه کنید:

### ساخت Keystore محلی
```bash
keytool -genkeypair -v \
  -keystore alta-release.jks \
  -storetype PKCS12 \
  -alias alta \
  -keyalg RSA \
  -keysize 2048 \
  -validity 10000
```

### تبدیل به Base64 برای افزودن در GitHub
در لینوکس/مک:
```bash
base64 -w 0 alta-release.jks
```
در ویندوز (PowerShell):
```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("alta-release.jks")) | Set-Clipboard
```

سپس در GitHub مسیر **Settings → Secrets and variables → Actions** این ۴ متغیر را تعریف کنید:
- `ANDROID_KEYSTORE_BASE64`: خروجی Base64 فایل `.jks`
- `ANDROID_KEYSTORE_PASS`: رمز عبور Keystore
- `ANDROID_KEY_ALIAS`: نام مستعار کلید (مثلاً `alta`)
- `ANDROID_KEY_PASS`: رمز عبور کلید

---

## ۳. باز کردن فایل `ALTA-macos-arm64.dmg` روی مک (Apple Silicon)

از آنجا که نسخه macOS بدون گواهی پولی Apple Developer Notarization امضا می‌شود، ممکن است macOS در اولین اجرا پیام امنیتی نمایش دهد. پس از کشیدن `ALTA.app` به پوشه `Applications`، کافی است یک بار در Terminal دستور زیر را اجرا کنید:

```bash
xattr -cr /Applications/ALTA.app
```

---

## ۴. دستورات توسعه محلی

```bash
# اجرای نسخه وب / PWA
npm run dev
npm run build

# اجرای نسخه دسکتاپ Tauri
npm run tauri:dev
npm run tauri:build

# بیلد اندروید (در صورت نصب بودن Android SDK و NDK)
npm run tauri:android:build
```
