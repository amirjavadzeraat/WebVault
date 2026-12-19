"""WebVault — جعبه‌ابزار آنلاین.

اجرا:
    pip install -r requirements.txt
    python app.py
"""
import json
import logging
import os
import secrets
import sqlite3
from datetime import datetime, timezone
from logging.handlers import RotatingFileHandler

from flask import Flask, abort, jsonify, render_template, request

app = Flask(__name__)
app.config["TEMPLATES_AUTO_RELOAD"] = True
app.config["SEND_FILE_MAX_AGE_DEFAULT"] = 3600
app.config["MAX_CONTENT_LENGTH"] = 64 * 1024  # حداکثر حجم درخواست لاگ

# ---------------------------------------------------------------------------
# لاگ‌ها (SQLite + فایل متنی چرخشی) — بدون نیاز به کتابخانه‌ی اضافه
# ---------------------------------------------------------------------------
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
LOG_DIR = os.environ.get("LOG_DIR", os.path.join(BASE_DIR, "logs"))
DB_PATH = os.path.join(LOG_DIR, "webvault.db")
# ذخیره‌ی پیش‌نمایش کوتاه ورودی کاربر در لاگ (برای خاموش‌کردن: LOG_CONTENT=0)
LOG_CONTENT = os.environ.get("LOG_CONTENT", "1") == "1"
# توکن دسترسی به /admin/logs ؛ اگر تنظیم نشود، در هر اجرا یکی ساخته و در کنسول چاپ می‌شود
ADMIN_TOKEN = os.environ.get("ADMIN_TOKEN") or secrets.token_urlsafe(12)
ADMIN_TOKEN_IS_RANDOM = "ADMIN_TOKEN" not in os.environ

os.makedirs(LOG_DIR, exist_ok=True)
file_logger = logging.getLogger("webvault")
file_logger.setLevel(logging.INFO)
if not file_logger.handlers:
    _h = RotatingFileHandler(os.path.join(LOG_DIR, "webvault.log"), maxBytes=2_000_000, backupCount=5, encoding="utf-8")
    _h.setFormatter(logging.Formatter("%(message)s"))
    file_logger.addHandler(_h)


def _db():
    conn = sqlite3.connect(DB_PATH, timeout=10)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    with _db() as c:
        c.execute(
            """CREATE TABLE IF NOT EXISTS logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                ts TEXT NOT NULL,
                kind TEXT NOT NULL,
                tool TEXT,
                action TEXT,
                input_len INTEGER,
                output_len INTEGER,
                preview TEXT,
                ip TEXT,
                user_agent TEXT
            )"""
        )
        c.execute("CREATE INDEX IF NOT EXISTS idx_logs_tool ON logs(tool)")


def client_ip():
    fwd = request.headers.get("X-Forwarded-For", "")
    return (fwd.split(",")[0].strip() if fwd else request.remote_addr) or "-"


def log_event(kind, tool=None, action=None, input_len=None, output_len=None, preview=None):
    row = {
        "ts": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "kind": kind,
        "tool": tool,
        "action": action,
        "input_len": input_len,
        "output_len": output_len,
        "preview": preview,
        "ip": client_ip(),
        "user_agent": (request.headers.get("User-Agent") or "")[:300],
    }
    with _db() as c:
        c.execute(
            "INSERT INTO logs (ts,kind,tool,action,input_len,output_len,preview,ip,user_agent) "
            "VALUES (:ts,:kind,:tool,:action,:input_len,:output_len,:preview,:ip,:user_agent)",
            row,
        )
    file_logger.info(json.dumps(row, ensure_ascii=False))


init_db()

# ---------------------------------------------------------------------------
# دسته‌بندی‌ها و ابزارها
# ---------------------------------------------------------------------------
CATEGORIES = [
    {"id": "text", "title": "متن"},
    {"id": "dev", "title": "برنامه‌نویسی"},
    {"id": "math", "title": "محاسبات"},
    {"id": "convert", "title": "تبدیل و ساخت"},
]

TOOLS = [
    {
        "slug": "word-counter",
        "title": "شمارش کلمات و حروف",
        "desc": "کلمه، حرف، جمله، پاراگراف و زمان مطالعه را همزمان با تایپ ببینید.",
        "category": "text",
        "icon": "type",
        "keywords": "word counter character sentence count شمارش کلمه حرف جمله پاراگراف",
    },
    {
        "slug": "case-converter",
        "title": "تبدیل حروف بزرگ و کوچک",
        "desc": "UPPER، lower، Title، camelCase، snake_case و kebab-case برای متن انگلیسی.",
        "category": "text",
        "icon": "case",
        "keywords": "uppercase lowercase title camel snake kebab case حروف بزرگ کوچک",
    },
    {
        "slug": "remove-duplicate-lines",
        "title": "حذف خطوط تکراری",
        "desc": "خطوط تکراری را حذف کنید؛ با گزینه‌های مرتب‌سازی، نادیده‌گرفتن فاصله و حروف.",
        "category": "text",
        "icon": "dedupe",
        "keywords": "duplicate lines remove unique dedupe خط تکراری حذف یکتا",
    },
    {
        "slug": "json-formatter",
        "title": "فرمت و اعتبارسنجی JSON",
        "desc": "JSON را زیبا، فشرده یا مرتب کنید و محل دقیق خطا را ببینید.",
        "category": "dev",
        "icon": "braces",
        "keywords": "json format validate beautify minify prettify جیسون فرمت اعتبارسنجی",
    },
    {
        "slug": "base64",
        "title": "رمزگذاری Base64",
        "desc": "متن (از جمله فارسی و ایموجی) را به Base64 تبدیل کنید یا برگردانید.",
        "category": "dev",
        "icon": "lock",
        "keywords": "base64 encode decode رمزگذاری رمزگشایی بیس۶۴",
    },
    {
        "slug": "url-encoder",
        "title": "URL Encoder / Decoder",
        "desc": "کدگذاری و رمزگشایی آدرس و پارامترهای URL با پشتیبانی کامل از یونیکد.",
        "category": "dev",
        "icon": "link",
        "keywords": "url encode decode percent-encoding uri آدرس لینک کدگذاری",
    },
    {
        "slug": "uuid-generator",
        "title": "تولید UUID",
        "desc": "شناسه‌ی یکتای نسخه‌ی ۴ و ۷ بسازید؛ تکی یا دسته‌ای، با قالب دلخواه.",
        "category": "dev",
        "icon": "hash",
        "keywords": "uuid guid generator v4 v7 شناسه یکتا تولید",
    },
    {
        "slug": "percentage",
        "title": "محاسبه درصد",
        "desc": "درصد یک عدد، نسبت درصدی، تغییر درصدی و افزودن یا کسر درصد.",
        "category": "math",
        "icon": "percent",
        "keywords": "percentage percent ratio change increase decrease درصد نسبت تخفیف",
    },
    {
        "slug": "average",
        "title": "محاسبه میانگین",
        "desc": "میانگین، میانه، مد، جمع، انحراف معیار و بیشینه و کمینه‌ی لیست اعداد.",
        "category": "math",
        "icon": "sigma",
        "keywords": "average mean median mode sum standard deviation میانگین معدل میانه",
    },
    {
        "slug": "unit-converter",
        "title": "تبدیل واحد طول و وزن",
        "desc": "از میلی‌متر تا مایل و از میلی‌گرم تا تن؛ با جدول همه‌ی تبدیل‌ها.",
        "category": "convert",
        "icon": "ruler",
        "keywords": "unit converter length weight meter km mile kg pound طول وزن تبدیل واحد",
    },
    {
        "slug": "qr-code",
        "title": "ساخت QR Code",
        "desc": "از هر متن یا لینک QR بسازید و به‌صورت PNG یا SVG دانلود کنید.",
        "category": "convert",
        "icon": "qr",
        "keywords": "qr code generator barcode کیوآر کد بارکد ساخت",
    },
]
TOOLS_BY_SLUG = {t["slug"]: t for t in TOOLS}
CATEGORY_TITLES = {c["id"]: c["title"] for c in CATEGORIES}

# آیکون‌های SVG (stroke) — داخل <svg viewBox="0 0 24 24"> قرار می‌گیرند
ICONS = {
    "type": '<path d="M4 7V4h16v3"/><path d="M9 20h6"/><path d="M12 4v16"/>',
    "case": '<path d="m3 15 4-8 4 8"/><path d="M4 13h6"/><circle cx="18" cy="12" r="3"/><path d="M21 9v6"/>',
    "dedupe": '<path d="M4 6h16"/><path d="M4 12h8"/><path d="M4 18h16"/><path d="m16 10 5 5m0-5-5 5"/>',
    "braces": '<path d="M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5c0 1.1.9 2 2 2h1"/><path d="M16 21h1a2 2 0 0 0 2-2v-5c0-1.1.9-2 2-2a2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1"/>',
    "lock": '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    "link": '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    "hash": '<path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18"/>',
    "percent": '<path d="M19 5 5 19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>',
    "sigma": '<path d="M18 7V5H6l6 7-6 7h12v-2"/>',
    "ruler": '<path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0Z"/><path d="m14.5 12.5 2-2"/><path d="m11.5 9.5 2-2"/><path d="m8.5 6.5 2-2"/><path d="m17.5 15.5 2-2"/>',
    "qr": '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h3M20 17v4"/>',
    "search": '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
    "sun": '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    "moon": '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    "copy": '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    "check": '<path d="M20 6 9 17l-5-5"/>',
    "download": '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
    "swap": '<path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/>',
    "refresh": '<path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M8 16H3v5"/>',
    "trash": '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    "arrow": '<path d="M19 12H5"/><path d="m12 19-7-7 7-7"/>',
    "shield": '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
    "vault": '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="12" cy="12" r="3.5"/><path d="M12 8.5v-1M12 16.5v-1M8.5 12h-1M16.5 12h-1"/>',
}


@app.context_processor
def inject_globals():
    return {
        "ICONS": ICONS,
        "CATEGORIES": CATEGORIES,
        "CATEGORY_TITLES": CATEGORY_TITLES,
        "ALL_TOOLS": TOOLS,
    }


@app.route("/")
def index():
    log_event("page", action="home")
    return render_template("index.html", tools=TOOLS)


@app.route("/tool/<slug>")
def tool(slug):
    t = TOOLS_BY_SLUG.get(slug)
    if t is None:
        abort(404)
    log_event("page", tool=slug, action="view")
    related = [x for x in TOOLS if x["category"] == t["category"] and x["slug"] != slug]
    if len(related) < 3:
        related += [x for x in TOOLS if x["category"] != t["category"] and x["slug"] != slug][: 3 - len(related)]
    return render_template(f"tools/{slug}.html", tool=t, related=related[:3])


def _int(v):
    try:
        return max(0, min(int(v), 10_000_000))
    except (TypeError, ValueError):
        return None


@app.post("/api/log")
def api_log():
    """دریافت رویدادهای استفاده از ابزارها از مرورگر و ذخیره در سرور."""
    data = request.get_json(silent=True) or {}
    tool_slug = data.get("tool")
    if tool_slug not in TOOLS_BY_SLUG:
        return jsonify(ok=False, error="unknown tool"), 400
    action = str(data.get("action") or "use")[:40]
    preview = str(data.get("preview") or "")[:200] if LOG_CONTENT else None
    log_event("tool", tool_slug, action, _int(data.get("input_len")), _int(data.get("output_len")), preview)
    return jsonify(ok=True)


@app.route("/admin/logs")
def admin_logs():
    token = request.args.get("token") or request.headers.get("X-Admin-Token", "")
    if not secrets.compare_digest(token, ADMIN_TOKEN):
        abort(403)
    tool_filter = request.args.get("tool")
    q, args = "SELECT * FROM logs", []
    if tool_filter:
        q += " WHERE tool = ?"
        args.append(tool_filter)
    q += " ORDER BY id DESC LIMIT 300"
    with _db() as c:
        rows = c.execute(q, args).fetchall()
        stats = c.execute(
            "SELECT tool, COUNT(*) n FROM logs WHERE kind='tool' GROUP BY tool ORDER BY n DESC"
        ).fetchall()
        total = c.execute("SELECT COUNT(*) FROM logs").fetchone()[0]
    return render_template(
        "admin_logs.html", rows=rows, stats=stats, total=total, token=token, tool_filter=tool_filter, titles={t["slug"]: t["title"] for t in TOOLS}
    )


@app.errorhandler(403)
def forbidden(_):
    return render_template("404.html"), 403


@app.errorhandler(404)
def not_found(_):
    return render_template("404.html"), 404


if __name__ == "__main__":
    if ADMIN_TOKEN_IS_RANDOM:
        print(f" * مشاهده‌ی لاگ‌ها: http://127.0.0.1:{os.environ.get('PORT', 5000)}/admin/logs?token={ADMIN_TOKEN}")
    app.run(
        host=os.environ.get("HOST", "127.0.0.1"),
        port=int(os.environ.get("PORT", 5000)),
        debug=os.environ.get("FLASK_DEBUG", "1") == "1",
    )
