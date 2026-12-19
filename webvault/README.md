# WebVault

جعبه‌ابزار آنلاین با Flask — ۱۱ ابزار که همگی سمت مرورگر (JavaScript) اجرا می‌شوند.

## اجرا
```bash
python -m venv venv
source venv/bin/activate        # ویندوز: venv\Scripts\activate
pip install -r requirements.txt
python app.py
```
سپس http://127.0.0.1:5000 را باز کنید. (پورت: `PORT=8000 python app.py`)

## لاگ‌ها (ذخیره روی سرور)
مرورگر رویدادهای استفاده از ابزارها را به `POST /api/log` می‌فرستد و بازدید صفحات هم سمت سرور ثبت می‌شود.
لاگ‌ها در پوشه‌ی `logs/` ذخیره می‌شوند: پایگاه SQLite (`webvault.db`) و فایل متنی چرخشی (`webvault.log`).
هر رویداد شامل زمان، ابزار، عملیات، طول ورودی/خروجی، پیش‌نمایش کوتاه ورودی (۲۰۰ کاراکتر)، IP و User-Agent است.

- مشاهده: `/admin/logs?token=...` (با `ADMIN_TOKEN=رمز python app.py` توکن را خودتان تعیین کنید؛ وگرنه در هر اجرا یکی ساخته و در کنسول چاپ می‌شود)
- خاموش‌کردن ذخیره‌ی پیش‌نمایش ورودی: `LOG_CONTENT=0`
- تغییر مسیر لاگ‌ها: `LOG_DIR=/path`

## ساختار
```
app.py                 مسیرها و فهرست ابزارها
templates/             base، index، tool_base و tools/<slug>.html
static/css/style.css   استایل (تیره/روشن، واکنش‌گرا)
static/js/app.js       تم، جست‌وجو، کپی، توست
static/js/tools.js     منطق ۱۱ ابزار
static/js/qr.js        انکودر QR بدون وابستگی
static/fonts/          IRANYekanXVF.woff
```
برای افزودن ابزار: یک آیتم در `TOOLS` (app.py)، یک قالب در `templates/tools/` و یک تابع در `tools.js`.
