/* Further Engine — tema denetleyicisi (koyu varsayılan, açık opsiyonel)
   <html data-theme="dark|light"> üzerinden çalışır; tercih localStorage'da tutulur.
   CSP nedeniyle satır içi script yok: bu dosya <head>'de bloklayıcı yüklenir,
   böylece sayfa boyanmadan tema uygulanmış olur (flash yok). */
(function () {
  'use strict';
  var KEY = 'fe_theme';
  var root = document.documentElement;

  function stored() {
    try { return localStorage.getItem(KEY); } catch (e) { return null; }
  }
  function current() {
    var t = root.getAttribute('data-theme');
    return (t === 'light' || t === 'dark') ? t : 'dark';
  }
  function syncButtons(theme) {
    var btns = document.querySelectorAll('[data-act="toggle-theme"]');
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i];
      b.setAttribute('aria-label', theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
      b.setAttribute('aria-pressed', theme === 'light' ? 'true' : 'false');
      b.setAttribute('title', theme === 'dark' ? 'Koyu tema — açığa geç' : 'Açık tema — koyuya geç');
      b.setAttribute('data-theme-state', theme);
      var ic = b.querySelector('i');           /* eski ikon varsa uyum icin */
      if (ic && ic.classList.contains('fa-sun')) ic.classList.remove('fa-sun');
    }
  }
  function apply(theme, persist) {
    root.setAttribute('data-theme', theme);
    if (persist) { try { localStorage.setItem(KEY, theme); } catch (e) {} }
    syncButtons(theme);
    try {
      document.dispatchEvent(new CustomEvent('fe:theme', { detail: { theme: theme } }));
    } catch (e) {}
  }

  // ilk boyama: kayıtlı tercih, yoksa koyu
  root.setAttribute('data-theme', stored() === 'light' ? 'light' : 'dark');

  document.addEventListener('DOMContentLoaded', function () {
    syncButtons(current());
  });

  document.addEventListener('click', function (ev) {
    var t = ev.target;
    var btn = t && t.closest ? t.closest('[data-act="toggle-theme"]') : null;
    if (!btn) return;
    ev.preventDefault();
    apply(current() === 'dark' ? 'light' : 'dark', true);
  });

  window.FE_THEME = {
    get: current,
    set: function (t) { apply(t === 'light' ? 'light' : 'dark', true); },
    toggle: function () { apply(current() === 'dark' ? 'light' : 'dark', true); }
  };
})();
