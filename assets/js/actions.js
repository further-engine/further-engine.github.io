/* Further Engine — delegated UI actions
   ---------------------------------------------------------------------------
   The markup used to carry 50 inline `onclick="..."` attributes. That forced
   `script-src 'unsafe-inline'` in the CSP, which made the CSP decorative: any
   injected HTML could execute.

   Now the markup only declares *intent* (`data-act="open-modal" data-arg="login"`)
   and this file resolves it against window.FE. Two consequences:

     • the CSP can ship `script-src 'self'` with no inline allowance;
     • handlers survive innerHTML re-renders, because there is nothing to rebind.

   Conventions
     data-act="name"      click action
     data-arg="value"     argument for the action
     data-val / data-name extra arguments where an action needs two
     data-close="menu"    close the user menu after running the action
     data-close-mobile    close the mobile drawer after running the action
     data-input="name"    fires on every keystroke
     data-live="name"     same as data-input but debounced
     data-change="name"   select / file-input changes
     data-fb="text"       <img> fallback: replaced by this text if it fails
     data-fb-remove       <img> fallback: remove the element if it fails
   --------------------------------------------------------------------------- */
(function () {
  'use strict';

  function FE() { return window.FE || {}; }

  function call(name, args) {
    const fn = FE()[name];
    if (typeof fn !== 'function') {
      console.warn('[Further Engine] no handler for FE.' + name);
      return;
    }
    try { fn.apply(FE(), args); }
    catch (e) { console.error('[Further Engine] handler "' + name + '" failed', e); }
  }

  function afterAction(el) {
    if (!el) return;
    if (el.dataset.close === 'menu') call('closeUserMenu', []);
    if (el.dataset.closeMobile) call('closeMobileNav', []);
  }

  // ---------------------------------------------------------------- clicks
  const CLICK_ACTIONS = {
    'open-modal':          (el) => call('openModal', [el.dataset.arg || 'login']),
    'toggle-mobile-nav':   () => call('toggleMobileNav', []),
    'close-mobile-nav':    () => call('closeMobileNav', []),
    'toggle-user-menu':    () => call('toggleUserMenu', []),
    'go':                  (el) => call('showPage', [el.dataset.arg]),
    'profile-settings':    () => call('openProfileSettings', []),
    'sign-out':            () => call('signOut', []),
    'auth-tab':            (el) => call('switchTab', [el.dataset.arg || 'login']),
    'login':               () => call('doLogin', []),
    'register':            () => call('doRegister', []),
    'forgot':              () => call('doForgot', []),
    'reset-save':          () => call('doResetSave', []),
    'reset-close':         () => call('feResetClose', []),
    'verify-email':        () => call('doVerifyEmail', []),
    'resend-verification': () => call('doResendVerification', []),
    'delete-account':      () => call('openDeleteAccount', []),
    'close-delete-modal':  () => call('closeDeleteAccount', []),
    'confirm-delete-account': () => call('deleteMyAccount', []),
    'close-modal-outside': (el, e) => {
      // Only the backdrop itself closes the dialog — clicks inside the card
      // bubble up to the overlay and must be ignored.
      if (e.target.closest('[data-modal-box]')) return;
      call('closeModal', []);
    },
    'close-profile-outside': (el, e) => {
      if (e.target.closest('[data-modal-box]')) return;
      call('closeProfileSettings', []);
    },
    'close-profile-settings': () => call('closeProfileSettings', []),
    'pick-file':           (el) => {
      const input = document.getElementById(el.dataset.arg);
      if (input) input.click();
    },
    'remove-avatar':       () => call('removeAvatar', []),
    'remove-banner':       () => call('removeBanner', []),
    'save-profile':        () => call('saveProfile', []),
    'check-username':      () => call('checkUsernameAvail', []),
    'copy-profile-link':   () => call('profileCopyLink', []),
    'settings-tab':        (el) => call('settingsTab', [el.dataset.arg]),
    'set-theme':           (el) => call('stSetTheme', [el.dataset.arg]),
    'twofa-toggle':        () => call('twofaToggle', []),
    'twofa-confirm':       () => call('twofaConfirm', []),
    'twofa-cancel':        () => call('twofaCancel', []),
    'twofa-resend':        () => call('twofaToggle', []),
    'twofa-login-verify':  () => call('twofaLoginVerify', []),
    'twofa-login-resend':  () => call('twofaLoginResend', []),
    'twofa-login-cancel':  () => call('twofaLoginCancel', []),
    'change-pass':         () => call('changePassword', []),
    'email-change-start':  () => call('emailChangeStart', []),
    'email-change-confirm':() => call('emailChangeConfirm', []),
    'email-change-cancel': () => call('emailChangeCancel', []),
    'signout-others':      () => call('signoutOthers', []),
    'notify-toggle':       (el) => call('notifyToggle', [el.dataset.arg]),
    'privacy-toggle':      () => call('privacyToggle', []),
    'settings-send-reset': () => call('settingsSendReset', []),
    'modpacks-refresh':    () => call('loadModpacks', [true]),
    'lb-tab':              (el) => call('switchLBTab', [el.dataset.arg]),
    'lb-country-chip':     (el) => call('setLBCountry', [el.dataset.arg]),
    'lb-page':             (el) => call('lbGoToPage', [parseInt(el.dataset.arg, 10)]),
    'lb-clear-search':     () => call('clearLBSearch', []),
    'lb-clear-filters':    () => call('clearLBFilters', []),
    'lb-reset-filters':    () => call('lbResetFilters', []),
    'close-player-viewer': () => {
      const v = document.getElementById('player-viewer');
      if (v) v.remove();
    },
    'admin-tab':           (el) => call('adminTab', [el.dataset.arg]),
    'admin-refresh':       () => call('adminRefresh', []),
    'media-dry':           () => call('mediaDryScan', []),
    'media-cleanup':       () => call('mediaCleanup', []),
    'admin-toggle-hidden': (el) => call('adminToggleHidden', [el.dataset.arg, el.dataset.val === 'true']),
    'admin-toggle-banned': (el) => call('adminToggleBanned', [el.dataset.arg, el.dataset.val === 'true', el.dataset.name]),
    'admin-hide-group':    (el) => call('adminHideGroup', [el.dataset.arg])
  };

  document.addEventListener('click', function (e) {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const handler = CLICK_ACTIONS[el.dataset.act];
    if (!handler) {
      console.warn('[Further Engine] unknown data-act:', el.dataset.act);
      return;
    }
    // Let modified clicks (new tab/window) behave natively on real links.
    if (el.tagName === 'A' && (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0)) return;
    handler(el, e);
    afterAction(el);
  });

  // ----------------------------------------------------------------- inputs
  const INPUT_ACTIONS = {
    'username': () => call('onUsernameInput', []),
    'lb-search': (el) => call('lbSearch', [el.value])
  };

  // 6 haneli kod alanlarında Enter = onayla
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return;
    const id = e.target && e.target.id;
    if (id === 't2-code') { e.preventDefault(); call('twofaLoginVerify', []); }
    else if (id === 'st-2fa-code') { e.preventDefault(); call('twofaConfirm', []); }
    else if (id === 'st-mail-code') { e.preventDefault(); call('emailChangeConfirm', []); }
  });

  document.addEventListener('input', function (e) {
    const el = e.target.closest('[data-input]');
    if (!el) return;
    const handler = INPUT_ACTIONS[el.dataset.input];
    if (handler) handler(el, e);
  });

  // Debounced variants (search boxes) — 140 ms is enough to feel immediate.
  const timers = new WeakMap();
  const LIVE_ACTIONS = {
    'modpacks-filter': (el) => call('filterModpacks', []),
    'lb-search': (el) => call('lbSearch', [el.value])
  };

  document.addEventListener('input', function (e) {
    const el = e.target.closest('[data-live]');
    if (!el) return;
    const handler = LIVE_ACTIONS[el.dataset.live];
    if (!handler) return;
    clearTimeout(timers.get(el));
    timers.set(el, setTimeout(function () { handler(el, e); }, 140));
  });

  // ---------------------------------------------------------------- changes
  const CHANGE_ACTIONS = {
    'modpacks-filter': () => call('filterModpacks', []),
    'lb-country': (el) => call('setLBCountry', [el.value]),
    'lb-sort': (el) => call('setLBSort', [el.value])
  };

  document.addEventListener('change', function (e) {
    const el = e.target.closest('[data-change]');
    if (!el) return;
    const kind = el.dataset.change;
    // File inputs hand the event to app.js, which reads e.target.files.
    if (kind === 'avatar-file') return call('handleAvatarFile', [e]);
    if (kind === 'banner-file') return call('handleBannerFile', [e]);
    const handler = CHANGE_ACTIONS[kind];
    if (handler) handler(el, e);
  });

  // ------------------------------------------------- image fallbacks (CSP-safe)
  // `onerror="..."` is an inline handler too, so avatars/banners cannot use it.
  // The error event does not bubble, but it is capturable at the document level.
  document.addEventListener('error', function (e) {
    const img = e.target;
    if (!img || img.tagName !== 'IMG' || !img.dataset) return;

    if (img.dataset.fbRemove !== undefined) { img.remove(); return; }

    const text = img.dataset.fb;
    if (text === undefined) return;

    const span = document.createElement('span');
    if (img.dataset.fbClass) span.className = img.dataset.fbClass;
    span.textContent = text;
    span.style.cssText = 'display:flex;align-items:center;justify-content:center;width:100%;height:100%;';
    if (img.parentNode) img.parentNode.replaceChild(span, img);
  }, true);
})();
