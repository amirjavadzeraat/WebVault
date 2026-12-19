/* WebVault — منطق ۱۱ ابزار (همه سمت مرورگر) */
(function () {
  'use strict';

  const { copy, toast, normDigits } = window.WV;
  const $ = (id) => document.getElementById(id);
  const on = (el, ev, fn) => el && el.addEventListener(ev, fn);
  const debounce = (fn, ms = 120) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

  function setStatus(el, state, msg) {
    el.dataset.state = state;
    el.textContent = msg;
  }

  /* خواندن عدد از ورودی کاربر (اعداد فارسی، جداکننده‌ی هزارگان) → عدد | null (خالی) | NaN (نامعتبر) */
  function parseNum(raw) {
    const s = normDigits(String(raw).replace(/٬/g, '')).replace(/[,\s_]/g, '');
    if (s === '') return null;
    if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return NaN;
    return Number(s);
  }

  /* قالب‌بندی عدد بدون خطای ممیز شناور */
  function fmt(n, maxFrac = 8) {
    if (!isFinite(n)) return '—';
    if (n === 0) return '0';
    const a = Math.abs(n);
    if (a >= 1e15 || a < 1e-9) return n.toExponential(6).replace(/\.?0+e/, 'e');
    return Number(n.toPrecision(12)).toLocaleString('en-US', { maximumFractionDigits: maxFrac });
  }
  const plain = (n) => (Math.abs(n) >= 1e15 || (n !== 0 && Math.abs(n) < 1e-9)) ? String(n) : String(Number(n.toPrecision(12)));

  const tools = {};

  /* ======================================================================
     ۱) شمارش کلمات، حروف و جملات
     ====================================================================== */
  tools['word-counter'] = function () {
    const input = $('input');
    const out = {};
    document.querySelectorAll('[data-s]').forEach((el) => (out[el.dataset.s] = el));
    const hasText = (s) => /[\p{L}\p{N}]/u.test(s);

    function run() {
      const t = input.value;
      const words = t.split(/\s+/).filter(hasText).length;
      const sentences = t.split(/[.!?؟…]+(?=\s|$)|\n+/).filter(hasText).length;
      const paragraphs = t.split(/\n\s*\n/).filter(hasText).length;
      const lines = t === '' ? 0 : t.split(/\r?\n/).length;
      const vals = {
        words, sentences, paragraphs, lines,
        chars: Array.from(t).length,
        charsNoSpace: Array.from(t.replace(/\s/g, '')).length,
      };
      for (const k in vals) out[k].textContent = vals[k].toLocaleString('en-US');
      const mins = words / 200;
      $('readTime').textContent = words === 0 ? 'زمان مطالعه: —'
        : mins < 1 ? 'زمان مطالعه: کمتر از ۱ دقیقه'
        : 'زمان مطالعه: حدود ' + Math.round(mins).toLocaleString('en-US') + ' دقیقه';
    }
    on(input, 'input', run);
    on($('clear'), 'click', () => { input.value = ''; run(); input.focus(); });
    run();
  };

  /* ======================================================================
     ۲) تبدیل حروف بزرگ و کوچک
     ====================================================================== */
  tools['case-converter'] = function () {
    const input = $('input');
    const history = [];
    const words = (line) =>
      line.replace(/([\p{Ll}\d])(\p{Lu})/gu, '$1 $2').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    const perLine = (s, f) => s.split('\n').map(f).join('\n');

    const modes = {
      upper: (s) => s.toUpperCase(),
      lower: (s) => s.toLowerCase(),
      title: (s) => s.toLowerCase().replace(/(^|[\s\-–—(["'])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()),
      sentence: (s) => s.toLowerCase().replace(/(^\s*|[.!?؟]\s+|\n\s*)(\p{L})/gu, (m, a, b) => a + b.toUpperCase()),
      toggle: (s) => Array.from(s).map((c) => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase())).join(''),
      camel: (s) => perLine(s, (l) => words(l).map((w, i) => (i ? cap(w) : w.toLowerCase())).join('')),
      pascal: (s) => perLine(s, (l) => words(l).map(cap).join('')),
      snake: (s) => perLine(s, (l) => words(l).map((w) => w.toLowerCase()).join('_')),
      kebab: (s) => perLine(s, (l) => words(l).map((w) => w.toLowerCase()).join('-')),
      constant: (s) => perLine(s, (l) => words(l).map((w) => w.toUpperCase()).join('_')),
    };

    document.querySelectorAll('[data-mode]').forEach((b) =>
      on(b, 'click', () => {
        if (!input.value) { toast('ابتدا متنی وارد کنید'); return; }
        history.push(input.value);
        if (history.length > 50) history.shift();
        input.value = modes[b.dataset.mode](input.value);
      }));
    on($('undo'), 'click', () => { if (history.length) input.value = history.pop(); else toast('چیزی برای بازگردانی نیست'); });
    on($('copy'), 'click', () => copy(input.value));
  };

  /* ======================================================================
     ۳) حذف خطوط تکراری
     ====================================================================== */
  tools['remove-duplicate-lines'] = function () {
    const input = $('input'), output = $('output'), info = $('info');
    const opt = { c: $('optCase'), t: $('optTrim'), e: $('optEmpty'), s: $('optSort') };

    function run() {
      if (input.value === '') { output.value = ''; info.textContent = '—'; return; }
      let lines = input.value.split(/\r?\n/);
      const total = lines.length;
      if (opt.t.checked) lines = lines.map((l) => l.trim());
      if (opt.e.checked) lines = lines.filter((l) => l.trim() !== '');
      const seen = new Set(), res = [];
      for (const l of lines) {
        const k = opt.c.checked ? l.toLowerCase() : l;
        if (!seen.has(k)) { seen.add(k); res.push(l); }
      }
      if (opt.s.checked) res.sort((a, b) => a.localeCompare(b, 'fa'));
      output.value = res.join('\n');
      info.textContent = `${total} خط ورودی ← ${res.length} خط یکتا (${total - res.length} خط حذف شد)`;
    }
    on(input, 'input', run);
    Object.values(opt).forEach((o) => on(o, 'change', run));
    on($('clear'), 'click', () => { input.value = ''; run(); input.focus(); });
    on($('copy'), 'click', () => copy(output.value));
    run();
  };

  /* ======================================================================
     ۴) فرمت و اعتبارسنجی JSON
     ====================================================================== */
  tools['json-formatter'] = function () {
    const input = $('input'), output = $('output'), status = $('status');
    let mode = 'format';

    const sortDeep = (v) => {
      if (Array.isArray(v)) return v.map(sortDeep);
      if (v && typeof v === 'object') {
        const o = {};
        Object.keys(v).sort().forEach((k) => (o[k] = sortDeep(v[k])));
        return o;
      }
      return v;
    };
    const describe = (v) => Array.isArray(v) ? `آرایه با ${v.length} عضو`
      : v === null ? 'null' : typeof v === 'object' ? `شیء با ${Object.keys(v).length} کلید`
      : ({ string: 'رشته', number: 'عدد', boolean: 'مقدار منطقی' })[typeof v];

    function locate(err, src) {
      const m = String(err.message);
      let line, col, pos;
      let r = m.match(/line (\d+) column (\d+)/i);
      if (r) { line = +r[1]; col = +r[2]; }
      else if ((r = m.match(/position (\d+)/i))) {
        pos = +r[1];
        const before = src.slice(0, pos).split('\n');
        line = before.length; col = before[before.length - 1].length + 1;
      }
      if (line && pos === undefined) {
        const ls = src.split('\n');
        pos = ls.slice(0, line - 1).reduce((a, l) => a + l.length + 1, 0) + col - 1;
      }
      return { line, col, pos, m };
    }

    function run(focusOnError) {
      const src = input.value;
      if (!src.trim()) { output.value = ''; setStatus(status, 'idle', 'منتظر ورودی…'); return; }
      try {
        let v = JSON.parse(src);
        if (mode === 'minify' || mode === 'format') {
          if ($('sortKeys').checked) v = sortDeep(v);
          const ind = $('indent').value;
          output.value = mode === 'minify' ? JSON.stringify(v) : JSON.stringify(v, null, ind === 'tab' ? '\t' : +ind);
        }
        setStatus(status, 'ok', `✓ JSON معتبر است — ${describe(v)}`);
      } catch (err) {
        output.value = '';
        const { line, col, pos, m } = locate(err, src);
        setStatus(status, 'err', `✗ خطا${line ? ` (خط ${line}، ستون ${col})` : ''}: ${m}`);
        if (focusOnError && pos !== undefined) {
          input.focus();
          input.setSelectionRange(pos, Math.min(pos + 1, src.length));
        }
      }
    }
    const live = debounce(() => run(false), 200);
    on(input, 'input', live);
    on($('format'), 'click', () => { mode = 'format'; run(true); });
    on($('minify'), 'click', () => { mode = 'minify'; run(true); });
    on($('validate'), 'click', () => { run(true); });
    on($('indent'), 'change', () => { mode = 'format'; run(false); });
    on($('sortKeys'), 'change', () => run(false));
    on($('useOutput'), 'click', () => { if (output.value) { input.value = output.value; run(false); } });
    on($('clear'), 'click', () => { input.value = ''; run(false); input.focus(); });
    on($('copy'), 'click', () => copy(output.value));
  };

  /* ======================================================================
     ۵) Base64
     ====================================================================== */
  tools['base64'] = function () {
    const input = $('input'), output = $('output'), status = $('status');
    let mode = 'encode';

    const enc = (str) => {
      const bytes = new TextEncoder().encode(str);
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      return btoa(bin);
    };
    const dec = (b64) => {
      let s = b64.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
      if (!/^[A-Za-z0-9+/]*={0,2}$/.test(s)) throw new Error('کاراکتر نامعتبر در Base64');
      if (s.length % 4 === 1) throw new Error('طول رشته‌ی Base64 نامعتبر است');
      s += '='.repeat((4 - (s.length % 4)) % 4);
      const bin = atob(s);
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
      catch (e) { throw new Error('داده، متن UTF-8 معتبر نیست (احتمالاً فایل باینری است)'); }
    };

    function run() {
      const src = input.value;
      if (!src) { output.value = ''; setStatus(status, 'idle', 'منتظر ورودی…'); return; }
      try {
        if (mode === 'encode') {
          let r = enc(src);
          if ($('urlSafe').checked) r = r.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
          output.value = r;
          setStatus(status, 'ok', `✓ رمزگذاری شد — ${new TextEncoder().encode(src).length} بایت ← ${r.length} کاراکتر`);
        } else {
          output.value = dec(src);
          setStatus(status, 'ok', '✓ رمزگشایی شد');
        }
      } catch (e) {
        output.value = '';
        setStatus(status, 'err', '✗ ' + e.message);
      }
    }
    function setMode(m) {
      mode = m;
      document.querySelectorAll('#mode .seg__btn').forEach((b) => b.classList.toggle('is-active', b.dataset.mode === m));
      $('inLabel').textContent = m === 'encode' ? 'متن اصلی' : 'متن Base64';
      $('urlSafe').disabled = m === 'decode';
      run();
    }
    document.querySelectorAll('#mode .seg__btn').forEach((b) => on(b, 'click', () => setMode(b.dataset.mode)));
    on(input, 'input', run);
    on($('urlSafe'), 'change', run);
    on($('swap'), 'click', () => {
      const o = output.value;
      input.value = o;
      setMode(mode === 'encode' ? 'decode' : 'encode');
    });
    on($('clear'), 'click', () => { input.value = ''; run(); input.focus(); });
    on($('copy'), 'click', () => copy(output.value));
  };

  /* ======================================================================
     ۶) URL Encoder / Decoder
     ====================================================================== */
  tools['url-encoder'] = function () {
    const input = $('input'), output = $('output'), status = $('status');
    let mode = 'encode';

    function run() {
      const src = input.value;
      if (!src) { output.value = ''; setStatus(status, 'idle', 'منتظر ورودی…'); return; }
      const full = $('scope').value === 'full';
      try {
        if (mode === 'encode') {
          let r = full ? encodeURI(src) : encodeURIComponent(src);
          if ($('plus').checked) r = r.replace(/%20/g, '+');
          output.value = r;
          setStatus(status, 'ok', '✓ کدگذاری شد');
        } else {
          let s = $('plus').checked ? src.replace(/\+/g, ' ') : src;
          output.value = full ? decodeURI(s) : decodeURIComponent(s);
          setStatus(status, 'ok', '✓ رمزگشایی شد');
        }
      } catch (e) {
        output.value = '';
        setStatus(status, 'err', mode === 'decode' ? '✗ دنباله‌ی درصدی (%) نامعتبر است' : '✗ متن شامل کاراکتر یونیکد نامعتبر است');
      }
    }
    function setMode(m) {
      mode = m;
      document.querySelectorAll('#mode .seg__btn').forEach((b) => b.classList.toggle('is-active', b.dataset.mode === m));
      run();
    }
    document.querySelectorAll('#mode .seg__btn').forEach((b) => on(b, 'click', () => setMode(b.dataset.mode)));
    on(input, 'input', run);
    on($('scope'), 'change', run);
    on($('plus'), 'change', run);
    on($('swap'), 'click', () => { input.value = output.value; setMode(mode === 'encode' ? 'decode' : 'encode'); });
    on($('clear'), 'click', () => { input.value = ''; run(); input.focus(); });
    on($('copy'), 'click', () => copy(output.value));
  };

  /* ======================================================================
     ۷) تولید UUID
     ====================================================================== */
  tools['uuid-generator'] = function () {
    const list = $('list');
    let raw = [];
    let lastMs = 0, seq = 0;

    const rnd = (n) => crypto.getRandomValues(new Uint8Array(n));
    const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
    const dashed = (h) => `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;

    function v4() {
      if (crypto.randomUUID) return crypto.randomUUID();
      const b = rnd(16); b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
      return dashed(hex(b));
    }
    function v7() {
      let ms = Date.now();
      if (ms <= lastMs) { ms = lastMs; seq++; if (seq > 0xfff) { ms++; seq = 0; } }
      else seq = (rnd(2)[0] << 3) & 0x7ff;       // شمارنده‌ی اولیه‌ی تصادفی با حاشیه‌ی افزایش
      lastMs = ms;
      const b = rnd(16);
      const hi = Math.floor(ms / 2 ** 32), lo = ms >>> 0;
      b[0] = (hi >>> 8) & 255; b[1] = hi & 255;
      b[2] = lo >>> 24; b[3] = (lo >>> 16) & 255; b[4] = (lo >>> 8) & 255; b[5] = lo & 255;
      b[6] = 0x70 | (seq >>> 8); b[7] = seq & 255;
      b[8] = (b[8] & 0x3f) | 0x80;
      return dashed(hex(b));
    }
    const format = (u) => {
      if ($('nodash').checked) u = u.replace(/-/g, '');
      if ($('upper').checked) u = u.toUpperCase();
      if ($('braces').checked) u = '{' + u + '}';
      return u;
    };
    const formatted = () => raw.map(format);

    function render() {
      list.innerHTML = '';
      formatted().forEach((u) => {
        const li = document.createElement('li');
        const sp = document.createElement('span'); sp.textContent = u;
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'icon-btn'; b.title = 'کپی'; b.setAttribute('aria-label', 'کپی ' + u);
        b.innerHTML = '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
        on(b, 'click', () => copy(u));
        li.append(sp, b); list.append(li);
      });
    }
    function generate() {
      let n = parseInt(normDigits($('count').value), 10);
      if (!(n >= 1)) n = 1;
      n = Math.min(n, 500);
      $('count').value = n;
      const make = $('version').value === '7' ? v7 : v4;
      raw = Array.from({ length: n }, make);
      render();
    }
    on($('generate'), 'click', generate);
    on($('version'), 'change', generate);
    on($('count'), 'change', generate);
    ['upper', 'nodash', 'braces'].forEach((id) => on($(id), 'change', render));
    on($('copy'), 'click', () => copy(formatted().join('\n'), 'همه‌ی شناسه‌ها کپی شد ✓'));
    generate();
  };

  /* ======================================================================
     ۸) درصد و نسبت درصدی
     ====================================================================== */
  tools['percentage'] = function () {
    const sign = (n) => (n > 0 ? '+' : n < 0 ? '−' : '');
    const calcs = {
      of: ({ a, b }) => { const r = (a * b) / 100; return { v: r, html: `<span>${fmt(r)}</span>`, copy: plain(r) }; },
      is: ({ a, b }) => {
        if (b === 0) throw new Error('عدد دوم نمی‌تواند صفر باشد');
        const r = (a / b) * 100; return { html: `<span>${fmt(r)}٪</span>`, copy: plain(r) };
      },
      change: ({ a, b }) => {
        if (a === 0) throw new Error('عدد اولیه نمی‌تواند صفر باشد');
        const r = ((b - a) / Math.abs(a)) * 100;
        const word = r > 0 ? 'افزایش' : r < 0 ? 'کاهش' : 'بدون تغییر';
        return { html: `<span>${sign(r)}${fmt(Math.abs(r))}٪</span><small>${word} (اختلاف: ${sign(b - a)}${fmt(Math.abs(b - a))})</small>`, copy: plain(r) };
      },
      add: ({ a, b, op }) => {
        const delta = (a * b) / 100, r = op === '-' ? a - delta : a + delta;
        return { html: `<span>${fmt(r)}</span><small>(${op === '-' ? '−' : '+'}${fmt(delta)})</small>`, copy: plain(r) };
      },
      ratio: ({ a, b, c }) => {
        if (a === 0) throw new Error('عدد اول نمی‌تواند صفر باشد');
        const r = (c * b) / a; return { html: `<span>${fmt(r)}</span>`, copy: plain(r) };
      },
      whole: ({ a, b }) => {
        if (b === 0) throw new Error('درصد نمی‌تواند صفر باشد');
        const r = (a * 100) / b; return { html: `<span>${fmt(r)}</span>`, copy: plain(r) };
      },
    };

    document.querySelectorAll('.calc').forEach((el) => {
      const out = el.querySelector('[data-out]');
      const fields = {};
      el.querySelectorAll('[data-in]').forEach((i) => (fields[i.dataset.in] = i));
      out.title = 'برای کپی کلیک کنید';
      out.style.cursor = 'pointer';

      function run() {
        const vals = {};
        let missing = false, bad = false;
        for (const k in fields) {
          if (k === 'op') { vals.op = fields[k].value; continue; }
          const n = parseNum(fields[k].value);
          if (n === null) missing = true; else if (Number.isNaN(n)) bad = true; else vals[k] = n;
        }
        out.classList.remove('is-err'); delete out.dataset.copy;
        if (bad) { out.classList.add('is-err'); out.textContent = 'ورودی نامعتبر است'; return; }
        if (missing) { out.textContent = '—'; return; }
        try {
          const r = calcs[el.dataset.calc](vals);
          out.innerHTML = r.html; out.dataset.copy = r.copy;
        } catch (e) {
          out.classList.add('is-err'); out.textContent = e.message;
        }
      }
      Object.values(fields).forEach((f) => { on(f, 'input', run); on(f, 'change', run); });
      on(out, 'click', () => out.dataset.copy && copy(out.dataset.copy));
    });
  };

  /* ======================================================================
     ۹) میانگین
     ====================================================================== */
  tools['average'] = function () {
    const input = $('input'), status = $('status');
    const out = {};
    document.querySelectorAll('[data-s]').forEach((el) => (out[el.dataset.s] = el));
    let meanRaw = '';

    function run() {
      const text = input.value;
      Object.values(out).forEach((e) => (e.textContent = '—'));
      meanRaw = '';
      if (!text.trim()) { setStatus(status, 'idle', 'منتظر ورودی…'); return; }

      const tokens = normDigits(text.replace(/٬/g, '')).split(/[\s,;؛]+/).filter(Boolean);
      const nums = [], bad = [];
      tokens.forEach((t) => { const n = parseNum(t); (n === null || Number.isNaN(n) ? bad : nums).push(n === null || Number.isNaN(n) ? t : n); });
      if (!nums.length) { setStatus(status, 'err', '✗ عدد معتبری پیدا نشد'); return; }

      const d = $('digits').value;
      const f = (n) => (d === 'auto' ? fmt(n, 6) : n.toLocaleString('en-US', { minimumFractionDigits: +d, maximumFractionDigits: +d }));

      const n = nums.length;
      const sum = nums.reduce((a, b) => a + b, 0);
      const mean = sum / n;
      const sorted = [...nums].sort((a, b) => a - b);
      const median = n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
      const freq = new Map();
      nums.forEach((x) => freq.set(x, (freq.get(x) || 0) + 1));
      const top = Math.max(...freq.values());
      const modes = top > 1 ? [...freq].filter(([, c]) => c === top).map(([v]) => v).sort((a, b) => a - b) : [];
      const ss = nums.reduce((a, x) => a + (x - mean) ** 2, 0);

      out.mean.textContent = f(mean);
      out.count.textContent = n.toLocaleString('en-US');
      out.sum.textContent = f(sum);
      out.median.textContent = f(median);
      out.mode.textContent = modes.length ? modes.slice(0, 4).map(f).join('، ') + (modes.length > 4 ? '…' : '') : 'ندارد';
      out.min.textContent = f(sorted[0]);
      out.max.textContent = f(sorted[n - 1]);
      out.range.textContent = f(sorted[n - 1] - sorted[0]);
      out.stdev.textContent = f(Math.sqrt(ss / n));
      out.sstdev.textContent = n > 1 ? f(Math.sqrt(ss / (n - 1))) : '—';
      meanRaw = d === 'auto' ? plain(mean) : mean.toFixed(+d);

      if (bad.length) setStatus(status, 'err', `⚠ ${bad.length} مقدار نامعتبر نادیده گرفته شد: ${bad.slice(0, 4).join('، ')}${bad.length > 4 ? '…' : ''}`);
      else setStatus(status, 'ok', `✓ ${n} عدد خوانده شد`);
    }
    on(input, 'input', run);
    on($('digits'), 'change', run);
    on($('clear'), 'click', () => { input.value = ''; run(); input.focus(); });
    on($('copy'), 'click', () => copy(meanRaw));
    run();
  };

  /* ======================================================================
     ۱۰) تبدیل واحد
     ====================================================================== */
  tools['unit-converter'] = function () {
    const DATA = {
      length: {
        def: ['km', 'mi'],
        units: [
          ['mm', 'میلی‌متر', 0.001], ['cm', 'سانتی‌متر', 0.01], ['m', 'متر', 1], ['km', 'کیلومتر', 1000],
          ['in', 'اینچ', 0.0254], ['ft', 'فوت', 0.3048], ['yd', 'یارد', 0.9144], ['mi', 'مایل', 1609.344],
          ['nmi', 'مایل دریایی', 1852],
        ],
      },
      weight: {
        def: ['kg', 'lb'],
        units: [
          ['mg', 'میلی‌گرم', 1e-6], ['g', 'گرم', 0.001], ['kg', 'کیلوگرم', 1], ['t', 'تن', 1000],
          ['oz', 'اونس', 0.028349523125], ['lb', 'پوند', 0.45359237], ['st', 'استون', 6.35029318],
        ],
      },
    };
    let kind = 'length';
    const from = $('from'), to = $('to'), value = $('value'), result = $('result'), formula = $('formula');
    const tbody = $('table').querySelector('tbody');
    const U = () => DATA[kind].units;
    const factor = (sym) => U().find((u) => u[0] === sym)[2];
    const conv = (v, f, t) => (v * factor(f)) / factor(t);

    function fill() {
      const opts = U().map((u) => `<option value="${u[0]}">${u[1]} (${u[0]})</option>`).join('');
      from.innerHTML = opts; to.innerHTML = opts;
      from.value = DATA[kind].def[0]; to.value = DATA[kind].def[1];
    }
    function run() {
      const v = parseNum(value.value);
      tbody.innerHTML = '';
      if (v === null) { result.textContent = '—'; formula.textContent = ''; return; }
      if (Number.isNaN(v)) { result.textContent = 'عدد نامعتبر'; formula.textContent = ''; return; }
      const r = conv(v, from.value, to.value);
      result.textContent = `${fmt(r, 10)} ${to.value}`;
      formula.textContent = `1 ${from.value} = ${fmt(conv(1, from.value, to.value), 10)} ${to.value}`;
      result.dataset.raw = plain(r);
      U().forEach(([sym, name]) => {
        const tr = document.createElement('tr');
        if (sym === to.value) tr.className = 'is-current';
        tr.style.cursor = 'pointer';
        tr.innerHTML = `<td>${name}</td><td>${fmt(conv(v, from.value, sym), 10)} ${sym}</td>`;
        on(tr, 'click', () => { to.value = sym; run(); });
        tbody.appendChild(tr);
      });
    }
    document.querySelectorAll('#kind .seg__btn').forEach((b) => on(b, 'click', () => {
      kind = b.dataset.kind;
      document.querySelectorAll('#kind .seg__btn').forEach((x) => x.classList.toggle('is-active', x === b));
      fill(); run();
    }));
    on(value, 'input', run); on(from, 'change', run); on(to, 'change', run);
    on($('swap'), 'click', () => { const t = from.value; from.value = to.value; to.value = t; run(); });
    on($('copy'), 'click', () => copy(result.dataset.raw ? `${result.dataset.raw} ${to.value}` : ''));
    fill(); run();
  };

  /* ======================================================================
     ۱۱) QR Code
     ====================================================================== */
  tools['qr-code'] = function () {
    const input = $('input'), canvas = $('canvas'), status = $('status');
    const ctx = canvas.getContext('2d');
    let current = null; // { qr, margin, fg, bg }

    function luminance(hex) {
      const c = [1, 3, 5].map((i) => parseInt(hex.substr(i, 2), 16) / 255)
        .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    }

    function render() {
      const text = input.value;
      const fg = $('fg').value, bg = $('bg').value;
      const margin = Math.max(0, Math.min(12, parseInt(normDigits($('margin').value), 10) || 0));
      const target = +$('size').value;
      ['dlPng', 'dlSvg', 'copyImg'].forEach((id) => ($(id).disabled = !text));
      if (!text) {
        current = null;
        canvas.width = canvas.height = 256; ctx.fillStyle = bg; ctx.fillRect(0, 0, 256, 256);
        setStatus(status, 'idle', 'متن یا لینکی وارد کنید تا QR ساخته شود.');
        return;
      }
      let qr;
      try { qr = QR.encode(text, $('ecc').value); }
      catch (e) {
        current = null; ['dlPng', 'dlSvg', 'copyImg'].forEach((id) => ($(id).disabled = true));
        setStatus(status, 'err', '✗ متن برای ظرفیت QR Code بیش از حد طولانی است؛ سطح تصحیح خطا را کم کنید یا متن را کوتاه‌تر کنید.');
        return;
      }
      const total = qr.size + margin * 2;
      const scale = Math.max(1, Math.floor(target / total));
      canvas.width = canvas.height = total * scale;
      ctx.fillStyle = bg; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = fg;
      for (let y = 0; y < qr.size; y++) for (let x = 0; x < qr.size; x++)
        if (qr.get(x, y)) ctx.fillRect((x + margin) * scale, (y + margin) * scale, scale, scale);
      current = { qr, margin, fg, bg, total };

      const lf = luminance(fg), lb = luminance(bg);
      const ratio = (Math.max(lf, lb) + 0.05) / (Math.min(lf, lb) + 0.05);
      if (lf > lb) setStatus(status, 'err', '⚠ رنگ QR روشن‌تر از پس‌زمینه است؛ بعضی اسکنرها نمی‌خوانند.');
      else if (ratio < 3) setStatus(status, 'err', '⚠ کنتراست رنگ‌ها کم است؛ ممکن است اسکن نشود.');
      else setStatus(status, 'ok', `✓ نسخه ${qr.version} • ${qr.size}×${qr.size} ماژول • تصویر ${canvas.width}×${canvas.height} پیکسل`);
    }

    function download(blob, name) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }
    function svg() {
      const { qr, margin, fg, bg, total } = current;
      let d = '';
      for (let y = 0; y < qr.size; y++) for (let x = 0; x < qr.size; x++)
        if (qr.get(x, y)) d += `M${x + margin} ${y + margin}h1v1h-1z`;
      return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${+$('size').value}" height="${+$('size').value}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="${bg}"/><path d="${d}" fill="${fg}"/></svg>`;
    }

    on($('dlPng'), 'click', () => current && canvas.toBlob((b) => download(b, 'webvault-qr.png'), 'image/png'));
    on($('dlSvg'), 'click', () => current && download(new Blob([svg()], { type: 'image/svg+xml' }), 'webvault-qr.svg'));
    on($('copyImg'), 'click', () => {
      if (!current) return;
      canvas.toBlob(async (b) => {
        try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': b })]); toast('تصویر کپی شد ✓'); }
        catch (e) { toast('مرورگر اجازه‌ی کپی تصویر نداد؛ از دانلود استفاده کنید'); }
      }, 'image/png');
    });

    const live = debounce(render, 100);
    on(input, 'input', live);
    ['ecc', 'size', 'margin', 'fg', 'bg'].forEach((id) => { on($(id), 'input', live); on($(id), 'change', live); });
    render();
  };

  /* ---------- راه‌اندازی ---------- */
  const slug = document.body.dataset.tool;
  if (tools[slug]) tools[slug]();
})();
