/* Further Engine — interaction feel
   ---------------------------------------------------------------------------
   This file used to make the site *slower on purpose* (the comment said so):
   every navigation waited 420 ms, logins 620 ms, leaderboard fetches at least
   650 ms, and during each transition `document.body` got pointer-events:none.
   It also monkey-patched window.fetch and hijacked every download/modpack link
   with preventDefault() + window.open() inside a setTimeout — which popup
   blockers can veto because it is no longer a user gesture.

   The deliberate-friction part is kept, but rewritten as something that cannot
   break behaviour:

     • one 140 ms page transition (router.js owns it) instead of a 420 ms freeze;
     • a thin top progress bar as the affordance;
     • button loading states with a 150 ms floor for network calls;
     • CSS-only hover/press feedback;
     • zero preventDefault on links, zero pointer-events locks, zero fetch
       patches, zero global function wrapping.

   Nothing in here is required for the site to work: if it fails to load, every
   control still works, just without the polish.
   --------------------------------------------------------------------------- */
(function () {
  'use strict';

  const NAV_MIN = 140;      // page transition floor (was 420)
  const AUTH_MIN = 150;     // min "busy" time on login/register/save (was 620)
  const BTN_MIN = 140;      // generic button feedback (was 480-520)

  // ------------------------------------------------------------ progress bar
  function bar() {
    let el = document.getElementById('ux-loading-bar');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'ux-loading-bar';
    document.body.appendChild(el);
    return el;
  }

  let barTimer = null;
  function showBar() {
    const b = bar();
    clearTimeout(barTimer);
    b.classList.add('on');
    b.style.opacity = '';
    b.style.transition = 'none';
    b.style.width = '18%';
    requestAnimationFrame(function () {
      b.style.transition = 'width .5s cubic-bezier(.4,0,.2,1)';
      b.style.width = '72%';
    });
  }
  function hideBar() {
    const b = document.getElementById('ux-loading-bar');
    if (!b) return;
    clearTimeout(barTimer);
    b.style.transition = 'width .25s cubic-bezier(.4,0,.2,1), opacity .2s';
    b.style.width = '100%';
    barTimer = setTimeout(function () {
      b.style.opacity = '0';
      setTimeout(function () { b.classList.remove('on'); b.style.width = '0%'; b.style.opacity = ''; }, 220);
    }, 150);
  }

  // ---------------------------------------------------------- busy buttons
  // Marks a button busy without destroying its label: the label is dimmed and a
  // spinner is prefixed, so layout does not jump and aria-busy is set.
  function setBusy(btn, on) {
    if (!btn) return;
    if (on) {
      if (btn.dataset.busy === '1') return;
      btn.dataset.busy = '1';
      btn.dataset.label = btn.innerHTML;
      btn.setAttribute('aria-busy', 'true');
      btn.style.opacity = '.7';
      btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> ' + btn.dataset.label;
    } else {
      if (btn.dataset.busy !== '1') return;
      btn.dataset.busy = '';
      btn.innerHTML = btn.dataset.label || btn.innerHTML;
      btn.style.opacity = '';
      btn.removeAttribute('aria-busy');
    }
  }

  // Network actions keep a small floor so the state change is perceivable.
  function withMinTime(el, ms) {
    if (!el) return;
    setBusy(el, true);
    setTimeout(function () { setBusy(el, false); }, ms);
  }

  document.addEventListener('click', function (e) {
    const btn = e.target.closest('[data-act="login"], [data-act="register"], [data-act="save-profile"], [data-act="forgot"]');
    if (!btn) return;
    withMinTime(btn, AUTH_MIN);
  }, true);

  // A short press animation on cards/rows that lead somewhere.
  document.addEventListener('pointerdown', function (e) {
    const el = e.target.closest('.Downloads a, .modpack-actions a, .FunkinButton, .TabButton');
    if (!el || el.disabled) return;
    el.classList.add('ux-press');
    setTimeout(function () { el.classList.remove('ux-press'); }, BTN_MIN);
  }, { passive: true });

  // --------------------------------------------------------------- FAQ
  // Native <details> handles open/close (no preventDefault, keyboard included).
  // This only adds the "one panel at a time" behaviour, opt-out via long-press…
  // i.e. it is additive: if this script never runs, the accordion still works.
  document.addEventListener('toggle', function (e) {
    const item = e.target;
    if (!item || !item.classList || !item.classList.contains('faq-item') || !item.open) return;
    document.querySelectorAll('.faq-item[open]').forEach(function (other) {
      if (other !== item) other.open = false;
    });
  }, true);

  // ------------------------------------------------------- reveal stagger
  function stagger() {
    const cards = document.querySelectorAll('.modpack-card, .Coolbox, .Downloads a, .podium-card-fe');
    cards.forEach(function (c, i) { c.style.animationDelay = (i * 0.03) + 's'; });
  }

  function boot() {
    stagger();
    const grid = document.getElementById('mp-grid');
    if (!grid) return;
    new MutationObserver(function () { setTimeout(stagger, 30); })
      .observe(grid, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  Object.assign(window.FE = window.FE || {}, {
    showBar: showBar,
    hideBar: hideBar,
    setBusy: setBusy,
    NAV_MIN: NAV_MIN
  });
})();
