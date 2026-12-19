/* WebVault — اسکریپت عمومی: تم، توست، کپی، جست‌وجو و فیلتر */
(function () {
  'use strict';

  const WV = (window.WV = {});
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  WV.$ = $; WV.$$ = $$;

  /* ---------- Toast ---------- */
  let toastTimer;
  WV.toast = function (msg) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-on'), 1800);
  };

  /* ---------- Clipboard ---------- */
  WV.copy = async function (text, okMsg) {
    text = String(text == null ? '' : text);
    if (!text) { WV.toast('چیزی برای کپی وجود ندارد'); return false; }
    try {
      await navigator.clipboard.writeText(text);
    } catch (e) {
      // جایگزین برای مرورگرهای قدیمی یا بدون HTTPS
      const ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
      document.body.appendChild(ta); ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (_) {}
      ta.remove();
      if (!ok) { WV.toast('کپی انجام نشد'); return false; }
    }
    WV.toast(okMsg || 'کپی شد ✓');
    return true;
  };

  /* ---------- اعداد فارسی/عربی → لاتین ---------- */
  WV.normDigits = function (s) {
    return String(s)
      .replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 1776)
      .replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 1632)
      .replace(/٫/g, '.')       // جداکننده‌ی اعشار فارسی
      .replace(/[٬،]/g, ',');   // جداکننده‌ی هزارگان / ویرگول فارسی
  };

  /* ---------- Theme ---------- */
  const root = document.documentElement;
  const themeBtn = $('#themeToggle');
  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      try { localStorage.setItem('wv-theme', next); } catch (e) {}
      document.dispatchEvent(new CustomEvent('wv:theme', { detail: next }));
    });
  }

  /* ---------- جست‌وجو و فیلتر (صفحه‌ی اصلی) ---------- */
  const normText = (s) =>
    WV.normDigits(s).toLowerCase()
      .replace(/ي/g, 'ی').replace(/ك/g, 'ک')
      .replace(/[\u200c\u200f\u200e]/g, ' ')
      .replace(/\s+/g, ' ').trim();

  const input = $('#searchInput');
  if (input && document.body.dataset.page === 'home') {
    const cards = $$('#grid .card');
    const chips = $$('.chip');
    const empty = $('#empty');
    let cat = 'all';

    const apply = () => {
      const terms = normText(input.value).split(' ').filter(Boolean);
      let shown = 0;
      cards.forEach((c) => {
        const hay = normText(c.dataset.search);
        const ok = (cat === 'all' || c.dataset.cat === cat) && terms.every((t) => hay.includes(t));
        c.classList.toggle('is-hidden', !ok);
        if (ok) shown++;
      });
      empty.hidden = shown !== 0;
    };

    input.addEventListener('input', apply);
    chips.forEach((ch) => ch.addEventListener('click', () => {
      cat = ch.dataset.cat;
      chips.forEach((x) => { x.classList.toggle('is-active', x === ch); x.setAttribute('aria-selected', x === ch); });
      apply();
    }));
    $('#resetFilters').addEventListener('click', () => {
      input.value = ''; cat = 'all';
      chips.forEach((x) => { const on = x.dataset.cat === 'all'; x.classList.toggle('is-active', on); x.setAttribute('aria-selected', on); });
      apply(); input.focus();
    });
    // Enter → باز کردن اولین نتیجه
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const first = cards.find((c) => !c.classList.contains('is-hidden'));
        if (first) location.href = first.href;
      }
    });
    if (/[?&]focus=1/.test(location.search)) {
      input.focus();
      history.replaceState(null, '', location.pathname + location.hash);
    }
  }

  /* ---------- میانبر «/» و Ctrl+K ---------- */
  const goSearch = () => {
    const i = $('#searchInput');
    if (i) { i.focus(); i.select(); i.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    else location.href = $('.brand').getAttribute('href') + '?focus=1';
  };
  document.addEventListener('keydown', (e) => {
    const t = e.target;
    const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
    if ((e.key === '/' && !typing && !e.ctrlKey && !e.metaKey) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
      e.preventDefault(); goSearch();
    }
  });
  const openBtn = $('[data-open-search]');
  if (openBtn) openBtn.addEventListener('click', goSearch);

  /* ---------- ارسال لاگ استفاده از ابزار به سرور ---------- */
  const toolSlug = document.body.dataset.tool;
  WV.log = function (action, extra) {
    if (!toolSlug) return;
    const body = JSON.stringify(Object.assign({ tool: toolSlug, action: action }, extra || {}));
    try {
      if (navigator.sendBeacon && navigator.sendBeacon('/api/log', new Blob([body], { type: 'application/json' }))) return;
    } catch (e) {}
    fetch('/api/log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: true }).catch(() => {});
  };
  if (toolSlug) {
    const area = $('#tool-root');
    const snapshot = (field) => {
      const out = $('#output');
      const val = field && typeof field.value === 'string' ? field.value : '';
      return { input_len: val.length, output_len: out ? out.value.length : undefined, preview: val.slice(0, 200) };
    };
    let timer, lastField;
    area.addEventListener('input', (e) => {
      lastField = e.target;
      clearTimeout(timer);
      timer = setTimeout(() => WV.log('use', snapshot(lastField)), 1500); // بعد از توقف تایپ
    });
    area.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || !area.contains(b)) return;
      const action = b.id || (b.dataset.mode && 'mode:' + b.dataset.mode) || (b.dataset.kind && 'kind:' + b.dataset.kind) || 'click';
      WV.log(action, snapshot($('#input') || lastField));
    });
  }
})();
