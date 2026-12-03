/* =========================================================================
   Further Engine — client-side router
   -------------------------------------------------------------------------
   The site used to switch "pages" with onclick="showPage('faq')", which meant
   the URL never changed: no deep links, no browser back button, and search
   engines only ever saw the home page.

   This wraps the existing showPage() so that every navigation also:
     • writes a real URL   (#/leaderboard, #/faq, #/credits)
     • updates <title> and <meta name="description">
     • updates the canonical link + nav highlighting
     • responds to back/forward and to a shared link opened cold
   No markup rewrite required — the anchors are real <a href> links now, and
   everything else calls FE.showPage() (data-act="go" in the markup).

   This file is also the single owner of the page transition: it shows the top
   progress bar, waits FE.NAV_MIN (140 ms) and then reveals the target page, so
   ux.js no longer has to monkey-patch anything.
   ========================================================================= */
(function () {
  'use strict';

  var ROUTES = {
    home:     { hash: '',            title: 'Further Engine — Built for All | Free FNF Engine',                    desc: 'Further Engine is a free, open-source Psych Engine fork for Friday Night Funkin\u2019 with global leaderboards, cloud saves and native Android, Windows, Linux, macOS and iOS builds.' },
    download: { hash: 'download',    title: 'Download — Further Engine',                                           desc: 'Download Further Engine for Android, Windows, Linux, macOS and iOS — free, open-source, Apache 2.0.' },
    modpacks: { hash: 'modpacks',    title: 'Modpacks — Further Engine',                                           desc: 'Official Further Engine modpacks: Lite, Medium and Further — curated collections installable in-game.' },
    online:   { hash: 'leaderboard', title: 'Global Leaderboard — Further Engine',                                 desc: 'Live global leaderboard for Further Engine: top scores, achievements, and player rankings from every platform.' },
    shop:     { hash: 'shop',        title: 'Cosmetics Shop — Further Engine',                             desc: 'Spend Ultra Points on profile frames, banners, titles and name colours in the Further Engine cosmetics shop.' },
    faq:      { hash: 'faq',         title: 'FAQ — Further Engine',                                                desc: 'Answers to the most common Further Engine questions: installation, mod support, accounts, cloud saves and platform availability.' },
    credits:  { hash: 'credits',     title: 'Credits — Further Engine',                                            desc: 'The people and projects behind Further Engine, the community-built Psych Engine fork.' },
    profile:  { hash: 'u',           title: 'Player Profile — Further Engine',                                     desc: 'View player profile, stats, level, Ultra Points and achievements on Further Engine.' },
    settings: { hash: 'settings',    title: 'Ayarlar — Further Engine',                                           desc: 'Hesap, güvenlik, görünüm ve gizlilik ayarları.', noindex: true },
    admin:    { hash: 'admin',       title: 'Moderation — Further Engine',                                         desc: 'Staff-only moderation tools.', noindex: true }
  };

  var HASH_TO_PAGE = {};
  Object.keys(ROUTES).forEach(function (id) { HASH_TO_PAGE[ROUTES[id].hash] = id; });

  var SITE_URL = 'https://further-engine.github.io/';
  var suppress = false; // guards the hashchange we trigger ourselves

  function setMeta(id) {
    var route = ROUTES[id];
    if (!route) return;
    document.title = route.title;

    // Staff pages must never enter a search index or overwrite the canonical URL.
    var robots = document.querySelector('meta[name="robots"]');
    if (!robots) {
      robots = document.createElement('meta');
      robots.setAttribute('name', 'robots');
      document.head.appendChild(robots);
    }
    if (!robots.dataset.default) robots.dataset.default = robots.getAttribute('content') || 'index, follow';

    if (route.noindex) {
      robots.setAttribute('content', 'noindex, nofollow');
      return;   // leave title/canonical/OG pointing at the last public page
    }
    robots.setAttribute('content', robots.dataset.default);

    var desc = document.querySelector('meta[name="description"]');
    if (desc) desc.setAttribute('content', route.desc);

    var ogT = document.querySelector('meta[property="og:title"]');
    if (ogT) ogT.setAttribute('content', route.title);

    var ogD = document.querySelector('meta[property="og:description"]');
    if (ogD) ogD.setAttribute('content', route.desc);

    var url = SITE_URL + (route.hash ? '#/' + route.hash : '');
    var canon = document.querySelector('link[rel="canonical"]');
    if (canon) canon.setAttribute('href', url);

    var ogU = document.querySelector('meta[property="og:url"]');
    if (ogU) ogU.setAttribute('content', url);
  }

  function highlight(id) {
    document.querySelectorAll('[data-nav]').forEach(function (a) {
      var on = a.getAttribute('data-nav') === id;
      a.classList.toggle('nav-active', on);
      if (on) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  }

  function pageFromHash() {
    var rawFull = (window.location.hash || '').split('?')[0].replace(/^#\/?/, '').replace(/\/$/, '');
    var raw = rawFull.toLowerCase();
    if (raw === 'downloads') raw = 'download';
    // profile: #/u/username  #/user/xxx  #/profile/xxx
    if (raw.indexOf('u/')===0 || raw.indexOf('user/')===0 || raw.indexOf('profile/')===0) {
      var parts = rawFull.split('/');
      var name = decodeURIComponent(parts.slice(1).join('/').trim());
      if (name) return { id: 'profile', param: name, scrollTo: null };
    }
    if (raw.indexOf('u/')===0) { /* empty */ }
    if (HASH_TO_PAGE[raw]) return { id: HASH_TO_PAGE[raw], scrollTo: null };
    // also handle #/u without name -> home
    if (raw==='u' || raw==='user' || raw==='profile') return { id: 'home', scrollTo: null };
    return { id: 'home', scrollTo: null };
  }

  function install() {
    var FE = window.FE;
    if (!FE || typeof FE.showPage !== 'function') return false;
    if (FE.showPage._routed) return true;

    var base = FE.showPage;
    // Read at call time, not install time: ux.js may execute after this file
    // (deferred scripts run in order but the router may boot immediately).
    function navMin() { return (window.FE && window.FE.NAV_MIN) || 0; }

    FE.showPage = function (id, el, opts) {
      // profile param handling: opts && opts.param  or el is string name
      var profileParam = null;
      if (id === 'profile') {
        if (opts && opts.param) profileParam = opts.param;
        else if (typeof el === 'string' && el) profileParam = el;
        else if (window.FE.profileRequested) profileParam = window.FE.profileRequested;
      }
      if (profileParam) window.FE.profileRequested = profileParam;
      if (!ROUTES[id]) id = 'home';
      reveal(id, (typeof el === 'string' ? null : el));

      function reveal(pageId, navEl) {
        var target = document.getElementById('page-' + pageId);
        var from = document.querySelector('.page.active');
        var same = target && from === target;

        // Same page (e.g. clicking the tab you are already on): no transition.
        if (same || !target || !navMin() || !window.FE.showBar) {
          base(pageId, navEl);
          return;
        }
        if (from) from.classList.add('is-switching');
        window.FE.showBar();
        setTimeout(function () {
          base(pageId, navEl);
          if (from) from.classList.remove('is-switching');
          var now = document.getElementById('page-' + pageId);
          if (now) { now.classList.add('is-switching'); void now.offsetWidth; now.classList.remove('is-switching'); }
          if (window.FE.hideBar) window.FE.hideBar();
        }, navMin());
      }

      highlight(id);
      // for profile, set dynamic title if we have param
      if (id === 'profile' && profileParam) {
        var tEl = document.querySelector('title');
        if (tEl) tEl.textContent = profileParam + ' — Player Profile — Further Engine';
      } else {
        setMeta(id);
      }
      if (id === 'admin' && typeof FE.adminOpen === 'function') FE.adminOpen();
      if (id === 'profile' && typeof FE.loadProfilePage === 'function') {
        // delay slightly to let page become active
        setTimeout(function () { FE.loadProfilePage(profileParam); }, 40);
      }

      if (!opts || opts.updateHash !== false) {
        var want = '';
        if (id === 'profile' && profileParam) {
          want = '#/u/' + encodeURIComponent(profileParam);
        } else {
          want = ROUTES[id].hash ? '#/' + ROUTES[id].hash : '';
        }
        var curHash = (window.location.hash || '').split('?')[0];
        // for profile, compare without case
        var isSame = curHash.toLowerCase() === want.toLowerCase();
        if (!isSame && !(want === '' && curHash === '')) {
          suppress = true;
          if (want) window.location.hash = want;
          else history.pushState('', document.title, window.location.pathname + window.location.search);
          setTimeout(function () { suppress = false; }, 0);
        }
      }
      return true;
    };
    FE.showPage._routed = true;

    window.addEventListener('hashchange', function () {
      if (suppress) { suppress = false; return; }
      var r = pageFromHash();
      if (r.id === 'profile' && r.param) FE.profileRequested = r.param;
      FE.showPage(r.id, r.param || null, { updateHash: false });
      if (r.scrollTo) {
        var target = document.getElementById(r.scrollTo);
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });

    // Cold start / shared link
    var initial = pageFromHash();
    if (initial.param) FE.profileRequested = initial.param;
    FE.showPage(initial.id, initial.param || null, { updateHash: false });
    if (initial.scrollTo) {
      setTimeout(function () {
        var target = document.getElementById(initial.scrollTo);
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 300);
    }
    return true;
  }

  function boot() {
    // app.js runs before this file (both are deferred, in order), so FE exists.
    if (install()) return;
    // Defensive: if app.js failed to boot, keep the links usable rather than
    // leaving the site on a dead page.
    console.warn('[Further Engine] router: FE.showPage missing — falling back to plain anchors.');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
