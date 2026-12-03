/* =========================================================================
   Further Engine — motion & home leaderboard preview
   -------------------------------------------------------------------------
   Two jobs:
     1. Scroll reveals. Sections fade/rise into place once, then the observer
        lets them go. Nothing is hidden until JS confirms it can un-hide it
        (html.js-reveal), so a failed script never leaves a blank page.
     2. The "Who's on top right now" strip on the home page, fed by the same
        leaderboard view the /leaderboard page uses.

   Everything here is decorative and fails silently.
   ========================================================================= */
(function () {
  'use strict';

  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------------------------------------------------------- scroll reveal
  // corentinbernadou.com tarzi: bolumler asagi kaydirildikca yumusak fade-in
  // + yukari kayma, kartlar sirayla (stagger), sayilar 0'dan hedefe sayar.
  // Hepsi dekoratif: JS calismazsa icerik zaten gorunur durumda.
  var reduceQ = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  function motionOff() { return !!(reduceQ && reduceQ.matches); }

  // Hangi ogeler, hangi sirayla, ne kadar gecikmeyle acilsin
  var GROUPS = [
    { sel: '.fe-hero-copy > *',                                     step: 70, kind: 'rise' },
    { sel: '.fe-hero-visual',                                       step: 0,  kind: 'zoom' },
    { sel: '.fe-sec-head',                                          step: 0,  kind: 'rise' },
    { sel: '.fe-kicker',                                            step: 0,  kind: 'rise' },
    { sel: '.fe-gal-item',                                          step: 60, kind: 'rise' },
    { sel: '.fe-feat',                                              step: 55, kind: 'rise' },
    { sel: '.faq-item',                                             step: 40, kind: 'rise' },
    { sel: '.podium-card-fe',                                       step: 70, kind: 'rise' },
    { sel: '.modpack-card',                                         step: 55, kind: 'rise' },
    { sel: '#home-top li',                                          step: 50, kind: 'rise' },
    { sel: '.lb-row, #lb-table tbody tr',                           step: 22, kind: 'rise' }
  ];

  var io = null;
  function ensureIO() {
    if (!('IntersectionObserver' in window)) return null;
    if (io) return io;
    io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        io.unobserve(e.target);
        var el = e.target;
        if (el.hasAttribute('data-rv')) el.classList.add('is-in');
        var cnt = el.getAttribute('data-count');
        if (cnt !== null) runCount(el, parseFloat(cnt), parseInt(el.getAttribute('data-dec') || '0', 10));
      });
    }, { rootMargin: '0px 0px -7% 0px', threshold: 0.12 });
    return io;
  }

  function fmtNum(v, dec) {
    if (dec > 0) {
      var f = v.toFixed(dec);
      // 1.0 -> 1.0, 850.25 -> 850.3 (binlik ayirici ile)
      var p = f.split('.');
      return Number(p[0]).toLocaleString() + '.' + p[1] + (window.FE_COUNT_SUFFIX || '');
    }
    return Math.round(v).toLocaleString() + (window.FE_COUNT_SUFFIX || '');
  }

  var counting = new WeakSet();
  function runCount(el, target, dec, dur) {
    if (!el || !isFinite(target) || counting.has(el)) return;
    if (motionOff() || target === 0) { el.textContent = fmtNum(target, dec); return; }
    counting.add(el);
    var from = parseFloat(String(el.textContent).replace(/[^\d.-]/g, '')) || 0;
    if (from > target) from = 0;
    var start = performance.now();
    dur = dur || Math.min(1400, 620 + Math.log10(Math.max(target, 10)) * 260);
    (function frame(now) {
      var p = Math.min(1, (now - start) / dur);
      var eased = 1 - Math.pow(1 - p, 3);              // easeOutCubic
      el.textContent = fmtNum(from + (target - from) * eased, dec);
      if (p < 1) requestAnimationFrame(frame);
      else { el.textContent = fmtNum(target, dec); counting.delete(el); }
    })(start);
  }

  function tagEl(el, delay, kind) {
    if (!el || el.hasAttribute('data-rv')) return;
    el.setAttribute('data-rv', kind || 'rise');
    if (delay) el.style.setProperty('--rv-d', delay + 'ms');
    var ob = ensureIO();
    if (ob) ob.observe(el); else el.classList.add('is-in');
  }

  function scan() {
    if (motionOff()) return;
    document.documentElement.classList.add('js-reveal');
    GROUPS.forEach(function (g) {
      var list = document.querySelectorAll(g.sel);
      for (var i = 0; i < list.length; i++) {
        var delay = g.step ? Math.min(i, 9) * g.step : 0;
        tagEl(list[i], delay, g.kind);
      }
    });
    // [data-count] isaretli sayilar (HTML'den veya JS'ten)
    var nums = document.querySelectorAll('[data-count]');
    for (var j = 0; j < nums.length; j++) {
      var el = nums[j];
      if (el.getAttribute('data-count-done') === '1') continue;
      var ob2 = ensureIO();
      if (ob2) ob2.observe(el); else el.textContent = el.getAttribute('data-count');
      el.setAttribute('data-count-done', '1');
    }
  }
  window.feRevealScan = scan;

  // Sayac API'si: window.FE_COUNT(el, 150, {decimals:1})   -> 0'dan 150'ye
  window.FE_COUNT = function (el, value, opts) {
    if (!el) return;
    opts = opts || {};
    var dec = opts.decimals || 0;
    if (motionOff() || !('IntersectionObserver' in window)) { el.textContent = fmtNum(value, dec); return; }
    el.setAttribute('data-count', String(value));
    if (dec) el.setAttribute('data-dec', String(dec));
    var ob = ensureIO();
    if (!ob) { el.textContent = fmtNum(value, dec); return; }
    // Sayfa zaten ekrandaysa gözlemciyi beklemeden say (SPA geçişlerinde
    // gözlemci geç tetiklenebiliyor).
    var r = el.getBoundingClientRect();
    var vis = r.width > 0 && r.height > 0 && r.top < window.innerHeight && r.bottom > 0;
    if (vis) { counting.delete(el); runCount(el, value, dec); }
    else { ob.observe(el); }
  };

  function initReveal() {
    scan();
    // SPA: sayfa degisince ve gec gelen icerik (liderlik tablosu, surumler) icin yeniden tara
    var t = null;
    function rescan() { clearTimeout(t); t = setTimeout(scan, 120); }
    window.addEventListener('hashchange', rescan);
    window.addEventListener('load', rescan);
    setTimeout(scan, 900);
    setTimeout(scan, 2600);
    if ('MutationObserver' in window) {
      var mo = new MutationObserver(function () { rescan(); });
      document.querySelectorAll('.page').forEach(function (pg) {
        mo.observe(pg, { childList: true, subtree: true });
      });
      // Sadece ilk 20 sn dinle: sonsuz gozlem maliyeti olmasin
      setTimeout(function () { mo.disconnect(); }, 20000);
    }
    // Guvenlik agi: observer bir sekilde calismazsa icerik asla gizli kalmasin
    setTimeout(function () {
      document.querySelectorAll('[data-rv]:not(.is-in)').forEach(function (el) {
        var r = el.getBoundingClientRect();
        if (r.top < window.innerHeight * 1.4) el.classList.add('is-in');
      });
    }, 4000);
    if (window.matchMedia) {
      var showAll = function () { document.querySelectorAll('[data-rv]').forEach(function (el) { el.classList.add('is-in'); }); };
      window.addEventListener('beforeprint', showAll);
      var mqp = window.matchMedia('print');
      if (mqp.addEventListener) mqp.addEventListener('change', function (e) { if (e.matches) showAll(); });
    }
  }

  // --------------------------------------------------- header + yukari cik
  function initScrollUI() {
    var bar = document.querySelector('.Bar') || document.querySelector('header');
    var lastY = -1;
    function onScroll() {
      var y = window.pageYOffset || document.documentElement.scrollTop || 0;
      if (y === lastY) return;
      lastY = y;
      if (bar) bar.classList.toggle('fe-scrolled', y > 8);
      var t = document.getElementById('fe-to-top');
      if (t) t.classList.toggle('is-on', y > 620);
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    var btn = document.getElementById('fe-to-top');
    if (!btn) {
      btn = document.createElement('button');
      btn.id = 'fe-to-top';
      btn.type = 'button';
      btn.setAttribute('aria-label', 'Yukari cik');
      btn.innerHTML = '<i class="fa-solid fa-chevron-down" aria-hidden="true"></i>';
      btn.addEventListener('click', function () {
        window.scrollTo({ top: 0, behavior: motionOff() ? 'auto' : 'smooth' });
      });
      document.body.appendChild(btn);
    }
  }

  // ------------------------------------------------------- hero frame tilt
  function initHero() {
    var frame = document.getElementById('hero-frame');
    if (!frame) return;
    if (reduced) { frame.classList.add('is-level'); return; }
    // Straighten shortly after paint so the tilt is actually seen.
    setTimeout(function () { frame.classList.add('is-level'); }, 420);
  }

  // -------------------------------------------------- home leaderboard strip
  function esc(v) {
    if (v === null || v === undefined) return '';
    return String(v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  var FLAGS = null;
  function flagFor(country) {
    if (!country) return '';
    if (!FLAGS && window.FE && window.FE.FLAGS) FLAGS = window.FE.FLAGS;
    return (FLAGS && FLAGS[country]) || '';
  }

  function renderTop(rows) {
    var host = document.getElementById('home-top');
    if (!host) return;

    if (!rows || !rows.length) {
      host.innerHTML = '<li class="text-center text-sm text-slate-500 py-6">Rankings are warming up — check back shortly.</li>';
      return;
    }

    host.innerHTML = rows.slice(0, 5).map(function (r, i) {
      var rank = i + 1;
      var chip = rank <= 3 ? 'rank-chip rank-' + rank : 'rank-chip bg-white/5 text-slate-400';
      var initials = (r.username || '?').substring(0, 2).toUpperCase();

      // avatar_url is a bare filename in storage, not a URL — app.js knows the bucket.
      var fe = window.FE || window.FurtherEngine || {};
      var src = (r.avatar_url && r.id && typeof fe.getAvatarUrl === 'function')
        ? fe.getAvatarUrl(r.id, r.avatar_url) : null;

      // Initials sit underneath; a broken image just hides itself and reveals them.
      var avatar =
        '<span class="relative w-8 h-8 shrink-0 rounded-full bg-violet-500/15 text-violet-300 ' +
        'text-[11px] font-bold flex items-center justify-center overflow-hidden">' +
          esc(initials) +
          (src ? '<img src="' + esc(src) + '" alt="" width="32" height="32" loading="lazy" ' +
                 'class="absolute inset-0 w-full h-full object-cover" ' +
                 'data-fb-remove>' : '') +
        '</span>';

      return '<li class="flex items-center gap-3 px-3 py-2.5 rounded-2xl bg-white/[0.03] border border-white/5 hover:border-white/15 transition-colors">' +
               '<span class="' + chip + '">' + rank + '</span>' +
               avatar +
               '<span class="font-semibold text-sm truncate">' + esc(r.username || 'Unknown') + '</span>' +
               '<span class="text-sm">' + esc(flagFor(r.country)) + '</span>' +
               '<span class="ml-auto font-display text-sm font-semibold text-violet-200 tabular-nums whitespace-nowrap">' +
                 esc(parseFloat(r.ultra_points || 0).toFixed(1)) + ' UP</span>' +
             '</li>';
    }).join('');
  }

  function loadTop() {
    var host = document.getElementById('home-top');
    if (!host) return;

    var fe = window.FE || window.FurtherEngine || {};
    var url = fe.SB_URL, key = fe.SB_KEY;
    if (!url || !key) return;   // app.js has not booted yet; retried by caller

    fetch(url + '/rest/v1/global_leaderboard?select=id,username,country,avatar_url,ultra_points&order=ultra_points.desc&limit=5', {
      headers: { 'apikey': key, 'Accept': 'application/json' }
    })
      .then(function (r) { return r.ok ? r.json() : []; })
      .then(renderTop)
      .catch(function () {
        host.innerHTML = '<li class="text-center text-sm text-slate-500 py-6">Could not reach the leaderboard right now.</li>';
      });
    return true;
  }

  function bootTop() {
    if (loadTop()) return;
    var tries = 0;
    var t = setInterval(function () {
      if (loadTop() || ++tries > 40) clearInterval(t);
    }, 100);
  }

  function boot() {
    initReveal();
    initScrollUI();
    initHero();
    bootTop();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
