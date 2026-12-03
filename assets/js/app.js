/* Further Engine — application core
   ---------------------------------------------------------------------------
   Everything lives inside this IIFE. The only window-level surface is
   `window.FE` (plus a `window.FurtherEngine` alias kept for older callers), so
   the previous ~150 implicit globals are gone. Cross-file calls always go
   through window.FE, which also means the markup no longer needs inline
   handlers (see actions.js).
   --------------------------------------------------------------------------- */
(function () {
  'use strict';

    // Example: { "title": "UYARI", "message": "SUNUCU BAKIMDA, LİDERLİK DEVRE DIŞI" }
    async function loadSiteStatus() {
      const bar = document.getElementById('site-status-bar');
      const title = document.getElementById('site-status-title');
      const message = document.getElementById('site-status-message');

      try {
        // Same-origin URL works both on GitHub Pages and on a custom domain.
        // The timestamp avoids GitHub Pages/browser cache delaying an urgent notice.
        const response = await fetch(`./status.json?v=${Date.now()}`, { cache: 'no-store' });
        if (!response.ok) return;

        const status = await response.json();
        if (!status || typeof status !== 'object' || typeof status.message !== 'string' || !status.message.trim()) return;

        const statusTitle = typeof status.title === 'string' ? status.title.trim() : '';
        title.textContent = statusTitle ? `${statusTitle}:` : '';
        message.textContent = status.message.trim();
        bar.classList.remove('hidden');
      } catch (error) {
        // Empty, invalid, or missing JSON deliberately leaves the bar hidden.
        console.info('[Further Engine] No site status message to display.');
      }
    }

    loadSiteStatus();

    // Tailwind script
    function initTailwind() {
      document.documentElement.style.setProperty('--accent', '#6366f1');
    }
    
    // CONFIG (kept from original)
    const SB_URL = "https://ubhglndbbzidunjgnpqi.supabase.co";
    const SB_KEY = "sb_publishable_xShtsNZot0C3cIDqj3s2Ew_V3zJs_1k";
    const AVATAR_BUCKET = "avatars";
    const BANNER_BUCKET = "banners";
    
    // ===================== CAPTCHA (hCaptcha) =====================
    // Sunucuda captcha zorunluysa (Authentication → Attack Protection) her auth
    // çağrısı body.gotrue_meta_security.captcha_token taşımak zorunda.
    // Site anahtarı gizli değildir; secret yalnızca Supabase'de durur.
    //
    // NEDEN YEDEK ANAHTAR: fe-config.js tarayıcıda eski önbellekten, reklam
    // engelleyiciden veya 404'ten dolayı yüklenemezse siteKey boş kalıyor,
    // captcha sessizce devre dışı kalıyor ve sunucu "no_captcha_token found"
    // dönüyordu. Anahtar herkese açık olduğu için yedeği burada tutuyoruz.
    const FE_CAPTCHA_SITEKEY = '0aac7c7c-a9c8-409e-a2bc-fe7e6dba1618';
    const FE_CAPTCHA = (function () {
      const cfg = window.FE_CAPTCHA || {};
      const key = (typeof cfg.siteKey === 'string' && cfg.siteKey.length >= 20) ? cfg.siteKey : FE_CAPTCHA_SITEKEY;
      return { provider: cfg.provider || 'hcaptcha', siteKey: key };
    })();
    const feCapState = { loaded: false, loading: null, widgets: {}, failures: 0 };

    function feCaptchaEnabled() {
      return !!(FE_CAPTCHA.siteKey && FE_CAPTCHA.provider === 'hcaptcha');
    }

    // Gizli sekmede çizilen widget görünmez bir iframe üretir: kullanıcı hiçbir
    // şey görmez, token de hiç gelmez. Bu yüzden önce görünürlük beklenir.
    function feCapVisible(el) {
      // Kendi display'ine BAKMA: boş slot CSS'te `.fe-captcha:empty{display:none}`
      // olduğu için kendini gizli sanıp hiç çizmezdi (kilitlenme).
      let n = el.parentElement;
      while (n && n.nodeType === 1) {
        let cs;
        try { cs = window.getComputedStyle(n); } catch (e) { return true; }
        if (!cs) return true;
        if (cs.display === 'none' || cs.visibility === 'hidden') return false;
        n = n.parentElement;
      }
      return true;
    }

    function feCapRemoveScript() {
      try {
        const old = document.querySelectorAll('script[src*="hcaptcha.com"]');
        for (let i = 0; i < old.length; i++) { if (old[i].parentNode) old[i].parentNode.removeChild(old[i]); }
      } catch (e) { /* ignore */ }
    }

    function feCaptchaLoad(force) {
      if (!feCaptchaEnabled()) return Promise.resolve(false);
      if (!force && feCapState.loaded && window.hcaptcha) return Promise.resolve(true);
      if (!force && feCapState.loading) return feCapState.loading;
      if (force) {
        feCapState.loaded = false;
        feCapState.loading = null;
        try { window.hcaptcha = undefined; } catch (e) { /* ignore */ }
        feCapRemoveScript();
      }

      const p = new Promise(function (resolve, reject) {
        let done = false;
        window.feCaptchaOnLoad = function () {
          if (done) return;
          done = true;
          feCapState.loaded = true;
          feCapState.failures = 0;
          resolve(true);
        };
        const sc = document.createElement('script');
        // cb= önbelleğe takılan api.js'i tazeler (özellikle mobil ağlarda).
        sc.src = 'https://js.hcaptcha.com/1/api.js?render=explicit&onload=feCaptchaOnLoad&cb=' + Date.now();
        sc.async = true;
        sc.defer = true;
        sc.onerror = function () { if (done) return; done = true; reject(new Error('captcha script blocked')); };
        document.head.appendChild(sc);
        setTimeout(function () {
          if (done) return;
          done = true;
          if (window.hcaptcha) { feCapState.loaded = true; resolve(true); }
          else reject(new Error('captcha timeout'));
        }, 12000);
      });

      feCapState.loading = p.catch(function (e) {
        feCapState.loading = null;
        feCapState.failures++;
        feCapRemoveScript();
        throw e;
      });
      return feCapState.loading;
    }

    function feCapRetryUI(slot) {
      const box = document.getElementById('cap-' + slot);
      if (!box || box.getAttribute('data-retry') === '1') return;
      box.setAttribute('data-retry', '1');
      box.innerHTML = '<button type="button" class="fe-cap-retry">Verification did not load — tap to retry</button>';
      const btn = box.querySelector('button');
      if (btn) {
        btn.addEventListener('click', function () {
          box.removeAttribute('data-retry');
          box.innerHTML = '';
          try { delete feCapState.widgets[slot]; } catch (e) { feCapState.widgets[slot] = undefined; }
          feCaptchaEnsure(slot, true).catch(function () { feCapRetryUI(slot); });
        });
      }
    }

    async function feCaptchaEnsure(slot, force) {
      if (!feCaptchaEnabled()) return false;
      const box = document.getElementById('cap-' + slot);
      if (!box) return false;
      if (!force && feCapState.widgets[slot] !== undefined) return true;

      // Sekme/modal henüz açılmadıysa çizmeyi bekle (en fazla ~3.6 sn).
      for (let i = 0; i < 30 && !feCapVisible(box); i++) {
        await new Promise(function (r) { setTimeout(r, 120); });
      }
      if (!feCapVisible(box)) return false;

      try { await feCaptchaLoad(force); } catch (e) { /* aşağıda zorlanır */ }
      if (!window.hcaptcha) {
        try { await feCaptchaLoad(true); } catch (e) { feCapRetryUI(slot); return false; }
      }
      if (!window.hcaptcha) { feCapRetryUI(slot); return false; }

      try {
        box.innerHTML = '';
        box.removeAttribute('data-retry');
        feCapState.widgets[slot] = window.hcaptcha.render(box, {
          sitekey: FE_CAPTCHA.siteKey,
          theme: 'dark',
          size: 'normal'
        });
      } catch (e) {
        feCapRetryUI(slot);
        return false;
      }

      // Widget çizilmediyse (iframe yok) kullanıcıya tekrar-dene düğmesi göster.
      setTimeout(function () {
        try {
          const box2 = document.getElementById('cap-' + slot);
          if (box2 && !box2.querySelector('iframe') && box2.getAttribute('data-retry') !== '1') feCapRetryUI(slot);
        } catch (e) { /* ignore */ }
      }, 2500);
      return true;
    }

    function feCaptchaToken(slot) {
      if (!feCaptchaEnabled()) return '';
      try {
        if (window.hcaptcha && feCapState.widgets[slot] !== undefined) {
          return window.hcaptcha.getResponse(feCapState.widgets[slot]) || '';
        }
      } catch (e) { /* ignore */ }
      return '';
    }

    function feCaptchaReset(slot) {
      if (!feCaptchaEnabled()) return;
      try {
        if (window.hcaptcha && feCapState.widgets[slot] !== undefined) {
          window.hcaptcha.reset(feCapState.widgets[slot]);
        }
      } catch (e) { /* ignore */ }
    }

    // Token döner; captcha kapalıysa '' döner; kullanıcı bir şey yapmalıysa null.
    async function feCaptchaGuard(slot, errEl) {
      if (!feCaptchaEnabled()) return '';
      let ready = false;
      try { ready = await feCaptchaEnsure(slot); } catch (e) { ready = false; }
      if (!ready) {
        // Tek zorlama denemesi: api.js yeniden, önbellek tazeleyerek yüklenir.
        try { ready = await feCaptchaEnsure(slot, true); } catch (e) { ready = false; }
      }
      if (!ready) {
        if (errEl) errEl.textContent = 'Robot doğrulaması yüklenemedi. Reklam engelleyiciyi (uBlock, AdGuard) kapatıp sayfayı yenile (Ctrl+Shift+R).';
        return null;
      }
      const t = feCaptchaToken(slot);
      if (!t) {
        if (errEl) errEl.textContent = 'Lütfen robot doğrulaması kutusunu işaretle.';
        return null;
      }
      return t;
    }

    // Teşhis: konsolda feCaptchaDebug() yazınca durumu döker.
    window.feCaptchaDebug = function () {
      const out = { siteKeyVar: !!(window.FE_CAPTCHA && window.FE_CAPTCHA.siteKey), siteKeyUsed: FE_CAPTCHA.siteKey,
                    scriptLoaded: !!window.hcaptcha, failures: feCapState.failures, widgets: {} };
      Object.keys(feCapState.widgets).forEach(function (k) {
        const box = document.getElementById('cap-' + k);
        out.widgets[k] = { id: feCapState.widgets[k], hasIframe: !!(box && box.querySelector('iframe')) };
      });
      return out;
    };

    const FLAGS = {
      "Afghanistan":"🇦🇫","Albania":"🇦🇱","Algeria":"🇩🇿","Argentina":"🇦🇷",
      "Australia":"🇦🇺","Austria":"🇦🇹","Azerbaijan":"🇦🇿","Bangladesh":"🇧🇩",
      "Belarus":"🇧🇾","Belgium":"🇧🇪","Bolivia":"🇧🇴","Brazil":"🇧🇷",
      "Bulgaria":"🇧🇬","Cambodia":"🇰🇭","Canada":"🇨🇦","Chile":"🇨🇱",
      "China":"🇨🇳","Colombia":"🇨🇴","Croatia":"🇭🇷","Czech Republic":"🇨🇿",
      "Denmark":"🇩🇰","Ecuador":"🇪🇨","Egypt":"🇪🇬","Estonia":"🇪🇪",
      "Ethiopia":"🇪🇹","Finland":"🇫🇮","France":"🇫🇷","Georgia":"🇬🇪",
      "Germany":"🇩🇪","Ghana":"🇬🇭","Greece":"🇬🇷","Guatemala":"🇬🇹",
      "Hungary":"🇭🇺","India":"🇮🇳","Indonesia":"🇮🇩","Iran":"🇮🇷",
      "Iraq":"🇮🇶","Ireland":"🇮🇪","Israel":"🇮🇱","Italy":"🇮🇹",
      "Japan":"🇯🇵","Jordan":"🇯🇴","Kazakhstan":"🇰🇿","Kenya":"🇰🇪",
      "Latvia":"🇱🇻","Lebanon":"🇱🇧","Lithuania":"🇱🇹","Malaysia":"🇲🇾",
      "Mexico":"🇲🇽","Morocco":"🇲🇦","Netherlands":"🇳🇱","New Zealand":"🇳🇿",
      "Nigeria":"🇳🇬","Norway":"🇳🇴","Pakistan":"🇵🇰","Peru":"🇵🇪",
      "Philippines":"🇵🇭","Poland":"🇵🇱","Portugal":"🇵🇹","Romania":"🇷🇴",
      "Russia":"🇷🇺","Saudi Arabia":"🇸🇦","Serbia":"🇷🇸","Singapore":"🇸🇬",
      "Slovakia":"🇸🇰","Slovenia":"🇸🇮","South Africa":"🇿🇦","South Korea":"🇰🇷",
      "Spain":"🇪🇸","Sri Lanka":"🇱🇰","Sweden":"🇸🇪","Switzerland":"🇨🇭",
      "Taiwan":"🇹🇼","Thailand":"🇹🇭","Tunisia":"🇹🇳","Turkey":"🇹🇷",
      "Ukraine":"🇺🇦","United Arab Emirates":"🇦🇪","United Kingdom":"🇬🇧",
      "United States":"🇺🇸","Uruguay":"🇺🇾","Uzbekistan":"🇺🇿",
      "Venezuela":"🇻🇪","Vietnam":"🇻🇳","Other":"🌍"
    };
    
    const BADWORDS = ["fuck","shit","ass","bitch","dick","cunt","nigga","nigger","faggot","retard","sik","orospu","piç","amk","yarrak","ibne","pezevenk"];
    
    // STATE
    let allData = [], lbLoaded = false, currentUser = null;
    let currentFilter = 'all';
    let currentLBTab = 'score';
    let achData = [];
    let pendingAvatarFile = null, pendingAvatarDataURL = null, avatarToRemove = null;
    let pendingBannerFile = null, pendingBannerDataURL = null, bannerToRemove = null;
    let storageAvailable = true;

    // Safe localStorage helpers (bulletproof for sandboxed iframes like Arena preview)
    // NOTE: In strict sandboxes (Arena, file://, cross-origin blobs), direct localStorage access throws SecurityError.
    // We use window. + full try/catch + early flag. Never reference bare `localStorage` outside try.
    function isStorageAvailable() {
      try {
        const testKey = '__fe_test__' + Date.now();
        window.localStorage.setItem(testKey, '1');
        window.localStorage.removeItem(testKey);
        return true;
      } catch (e) {
        return false;
      }
    }

    function safeGet(key) {
      if (!storageAvailable) return null;
      try {
        if (typeof window === 'undefined' || !window.localStorage) return null;
        return window.localStorage.getItem(key);
      } catch (e) {
        storageAvailable = false;
        return null;
      }
    }
    function safeSet(key, value) {
      if (!storageAvailable) return;
      try {
        if (typeof window === 'undefined' || !window.localStorage) { storageAvailable = false; return; }
        window.localStorage.setItem(key, value);
      } catch (e) {
        storageAvailable = false;
      }
    }
    function safeRemove(key) {
      if (!storageAvailable) return;
      try {
        if (typeof window === 'undefined' || !window.localStorage) { storageAvailable = false; return; }
        window.localStorage.removeItem(key);
      } catch (e) { storageAvailable = false; }
    }

    // ---- auth token storage -------------------------------------------------
    // The JWT lives in sessionStorage: a tab-scoped store an XSS payload cannot
    // read with a plain localStorage sweep, and it disappears when the tab
    // closes. Everything non-sensitive (username, avatar, country) stays in
    // localStorage so the header still renders instantly on a cold load.
    const SENSITIVE_KEYS = ['peu_token', 'peu_refresh'];
    function secGet(k) {
      try { return window.sessionStorage.getItem(k); } catch (e) { return null; }
    }
    function secSet(k, v) {
      try { window.sessionStorage.setItem(k, v); } catch (e) {}
    }
    function secRemove(k) {
      try { window.sessionStorage.removeItem(k); } catch (e) {}
    }
    function getToken() { return secGet('peu_token') || ''; }

    // Migrate tokens that older builds left behind in localStorage.
    (function migrateToken() {
      try {
        const legacy = window.localStorage.getItem('peu_token');
        if (!legacy) return;
        secSet('peu_token', legacy);
        const r = window.localStorage.getItem('peu_refresh');
        if (r) secSet('peu_refresh', r);
        window.localStorage.removeItem('peu_token');
        window.localStorage.removeItem('peu_refresh');
      } catch (e) { /* private mode / sandboxed iframe: nothing to migrate */ }
    })();

    // Detect sandbox very early (before any other code runs)
    (function detectSandbox() {
      storageAvailable = isStorageAvailable();
      if (!storageAvailable) {
        console.log('%c[Further Engine] Sandbox / restricted environment detected — storage disabled (graceful mode).', 'color:#64748b');
      }
    })();
    
    // ===================== UTILITIES =====================
    function initTailwindStyles() {
      // Tailwind already loaded via CDN
    }
    
    function buildCountryOptions() {
      const opts = Object.entries(FLAGS).map(([name, flag]) =>
        `<option value="${name}">${flag} ${name}</option>`
      ).join('');
      
      const selects = ['r-country', 'ps-country'];
      selects.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.innerHTML = opts;
      });
    }
    
    function showToast(msg, type = 'ok') {
      const toast = document.createElement('div');
      toast.className = `fixed bottom-5 right-5 px-4 py-[9px] text-xs font-semibold rounded-3xl shadow-xl flex items-center gap-2 z-[90] ${type === 'ok' ? 'bg-emerald-700 text-white' : 'bg-red-700 text-white'}`;
      // textContent, never innerHTML: toast messages carry usernames and API text.
      const inner = document.createElement('div');
      inner.className = 'px-1';
      inner.textContent = msg == null ? '' : String(msg);
      toast.appendChild(inner);

      document.body.appendChild(toast);
      
      setTimeout(() => {
        toast.style.transition = 'all .25s ease';
        toast.style.opacity = '0';
        setTimeout(() => toast.remove(), 250);
      }, 2600);
    }
    
    function sbFetch(path, opts = {}) {
      const headers = {
        'apikey': SB_KEY,
        'Content-Type': 'application/json',
        ...(opts.headers || {})
      };
      
      const token = getToken();
      if (token) headers['Authorization'] = 'Bearer ' + token;
      
      return fetch(SB_URL + path, { ...opts, headers });
    }
    
    function getAvatarUrl(userId, filename) {
      if (!filename || !userId) return null;
      return `${SB_URL}/storage/v1/object/public/${AVATAR_BUCKET}/${userId}/${filename}`;
    }

    function getBannerUrl(userId, filename) {
      if (!filename || !userId) return null;
      return `${SB_URL}/storage/v1/object/public/${BANNER_BUCKET}/${userId}/${filename}`;
    }
    
    function formatUP(val) {
      return parseFloat(val || 0).toFixed(1) + ' UP';
    }
    
    function getRoleCls(role) {
      if (role === 'founder') return 'bg-amber-900/30 text-amber-300';
      if (role === 'admin') return 'bg-violet-800/30 text-violet-300';
      if (role === 'moderator') return 'bg-emerald-800/30 text-emerald-300';
      if (role === 'creator') return 'bg-rose-900/30 text-rose-300';
      return '';
    }

    // ===================== PAGE NAV =====================
    function showPage(id, el) {
      // Hide all pages
      document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
      
      // Show target
      const target = document.getElementById('page-' + id);
      if (target) target.classList.add('active');
      
      // Update nav active states
      document.querySelectorAll('nav a[data-nav]').forEach(a => a.classList.remove('nav-active'));
      document.querySelectorAll('.mobile-nav a').forEach(a => a.classList.remove('nav-active'));
      
      if (el) el.classList.add('nav-active');
      
      // Mobile nav active
      const mobileLinks = document.querySelectorAll('#mobile-nav a');
      mobileLinks.forEach(link => {
        if (link.textContent.trim().toLowerCase() === id) {
          link.classList.add('nav-active');
        }
      });
      
      window.scrollTo(0, 0);
      
      // Settings sayfası açıldığında hesap/güvenlik verisini tazele
      if (id === 'settings') { try { settingsLoad(false); } catch (e) { console.warn(e); } }

      // Load leaderboard if needed
      if ((id === 'online' || id === 'home') && !lbLoaded) {
        lbLoaded = true;
        fetchLB();
        if (currentLBTab === 'achievements') fetchAchievementLB();
      } else if(id==='home' && lbLoaded && allData && allData.length){
        try{ updateHomePreview(); }catch(e){}
      }
      
      closeUserMenu();
      closeMobileNav();
    }
    
    function scrollToDownloads() {
      showPage('home');
      setTimeout(() => {
        const dl = document.getElementById('downloads');
        if (dl) dl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 250);
    }
    
    // ===================== MOBILE NAV =====================
    function toggleMobileNav() {
      const nav = document.getElementById('mobile-nav');
      nav.classList.toggle('hidden');
      nav.classList.toggle('flex');
      syncMobileNavA11y();
    }

    function closeMobileNav() {
      const nav = document.getElementById('mobile-nav');
      nav.classList.add('hidden');
      nav.classList.remove('flex');
      syncMobileNavA11y();
    }

    // Keeps the hamburger button's screen-reader state in sync with the panel.
    function syncMobileNavA11y() {
      const nav = document.getElementById('mobile-nav');
      const btn = document.getElementById('mobile-nav-toggle');
      if (!nav || !btn) return;
      const open = !nav.classList.contains('hidden');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      document.body.style.overflow = open ? 'hidden' : '';
    }
    
    // ===================== FAQ =====================
    function toggleFaq(el) {
      const answer = el.nextElementSibling;
      const icon = el.querySelector('i');
      
      const isOpen = !answer.classList.contains('hidden');
      
      // Close all
      document.querySelectorAll('.faq-item .faq-answer').forEach(a => a.classList.add('hidden'));
      document.querySelectorAll('.faq-item i').forEach(i => i.classList.remove('fa-rotate-180'));
      
      if (!isOpen) {
        answer.classList.remove('hidden');
        icon.classList.add('fa-rotate-180');
      }
    }
    
    // ===================== AUTH MODAL =====================
    function openModal(tab) {
      const overlay = document.getElementById('modal-overlay');
      overlay.classList.remove('hidden');
      overlay.classList.add('flex');
      
      switchTab(tab);
      document.body.style.overflow = 'hidden';
    }
    
    function closeModal() {
      const overlay = document.getElementById('modal-overlay');
      // A pending code keeps the dialog open: the account is unusable without it.
      if (verifyLocked) {
        const err = document.getElementById('v-err');
        if (err) err.textContent = 'Enter the code from the e-mail to finish signing up.';
        const code = document.getElementById('v-code');
        if (code) code.focus();
        return;
      }
      overlay.classList.remove('flex');
      overlay.classList.add('hidden');
      document.body.style.overflow = '';
    }
    
    function closeModalOutside(e) {
      if (e.target.id === 'modal-overlay') closeModal();
    }
    
    function switchTab(t) {
      // captcha widget yalnizca o an gorunen adimda cizilir
      if (t === 'register') {
        setTimeout(function () { fePrefillRef(); }, 30);
      }
      if (t === 'login' || t === 'register' || t === 'verify') {
        setTimeout(function () { feCaptchaEnsure(t).catch(function () {}); }, 40);
      }
      const loginForm = document.getElementById('mform-login');
      const regForm = document.getElementById('mform-reg');
      const verifyForm = document.getElementById('mform-verify');
      const tabs = document.getElementById('auth-tabs');

      const loginTab = document.getElementById('mtab-login');
      const regTab = document.getElementById('mtab-reg');

      // The verification step is not a tab: hide the tab strip while it is open.
      if (t === 'verify') {
        if (verifyForm) verifyForm.classList.remove('hidden');
        loginForm.classList.add('hidden');
        regForm.classList.add('hidden');
        if (tabs) tabs.classList.add('hidden');
        document.getElementById('l-err').textContent = '';
        document.getElementById('r-err').textContent = '';
        document.getElementById('r-ok').textContent = '';
        return;
      }
      if (verifyForm) verifyForm.classList.add('hidden');
      if (tabs) tabs.classList.remove('hidden');

      if (t === 'login') {
        loginForm.classList.remove('hidden');
        regForm.classList.add('hidden');
        loginTab.classList.add('bg-white/5', 'text-white');
        loginTab.classList.remove('text-slate-400');
        regTab.classList.remove('bg-white/5', 'text-white');
        regTab.classList.add('text-slate-400');
      } else {
        regForm.classList.remove('hidden');
        loginForm.classList.add('hidden');
        regTab.classList.add('bg-white/5', 'text-white');
        regTab.classList.remove('text-slate-400');
        loginTab.classList.remove('bg-white/5', 'text-white');
        loginTab.classList.add('text-slate-400');
      }
      
      document.getElementById('l-err').textContent = '';
      document.getElementById('r-err').textContent = '';
      document.getElementById('r-ok').textContent = '';
    }
    
    // ===================== USER MENU =====================
    function toggleUserMenu() {
      const menu = document.getElementById('user-menu');
      menu.classList.toggle('hidden');
    }
    
    function closeUserMenu() {
      document.getElementById('user-menu').classList.add('hidden');
    }
    
    // ===================== AUTH =====================
    // ===================== ANTI ALT-ACCOUNT =====================
    // The IP is read server-side from the Cloudflare header inside record_ip();
    // nothing here is trusted and nothing is sent from the browser.
    async function recordSessionIp() {
      const token = getToken();
      if (!token) return;
      try {
        await fetch(`${SB_URL}/rest/v1/rpc/record_ip`, {
          method: 'POST',
          headers: {
            'apikey': SB_KEY,
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          body: '{}'
        });
      } catch (e) {
        // Purely a background signal — never let it affect the session.
      }
    }

    // ---- One account per device -------------------------------------------
    // Stable id for this browser (survives reloads, dies with site data) plus a
    // fingerprint of browser traits (survives clearing site data). The backend
    // hashes both with sha256 and never stores the raw value.
    function feDeviceId() {
      try {
        var k = 'fe_device_id';
        var v = localStorage.getItem(k);
        if (!v || !/^[0-9a-f]{32}$/.test(v)) {
          var b = new Uint8Array(16);
          if (window.crypto && crypto.getRandomValues) {
            crypto.getRandomValues(b);
          } else {
            for (var i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
          }
          v = Array.prototype.map.call(b, function (x) {
            return ('0' + x.toString(16)).slice(-2);
          }).join('');
          localStorage.setItem(k, v);
        }
        return v;
      } catch (e) {
        return '';
      }
    }

    var __feFp = null;
    function feFingerprint() {
      if (__feFp) return __feFp;
      try {
        var parts = [
          navigator.userAgent,
          navigator.language,
          (navigator.languages || []).join(','),
          screen.width + 'x' + screen.height + 'x' + (screen.colorDepth || 0),
          (window.devicePixelRatio || 1).toFixed(2),
          (Intl.DateTimeFormat().resolvedOptions().timeZone || ''),
          navigator.hardwareConcurrency || 0,
          navigator.platform || '',
          navigator.maxTouchPoints || 0
        ];
        try {
          var c = document.createElement('canvas');
          c.width = 60; c.height = 20;
          var x = c.getContext('2d');
          if (x) {
            x.textBaseline = 'top';
            x.font = '11px Arial';
            x.fillStyle = '#0f0'; x.fillRect(0, 0, 60, 20);
            x.fillStyle = '#f00'; x.fillText('FE cihaz', 2, 2);
            parts.push(c.toDataURL().slice(-96));
          }
        } catch (e) { /* canvas blocked: the rest still identifies the device */ }
        var s = parts.join('|'), h = 5381;
        for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
        __feFp = ('0000000' + h.toString(16)).slice(-8) + s.length.toString(16);
      } catch (e) {
        __feFp = '';
      }
      return __feFp;
    }

    // Binds this browser to the logged-in account. Never blocks the session.
    async function feBindDevice() {
      var token = getToken();
      var id = feDeviceId();
      if (!token || !id) return;
      try {
        await fetch(`${SB_URL}/rest/v1/rpc/bind_device`, {
          method: 'POST',
          headers: {
            'apikey': SB_KEY,
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            p_device_id: id,
            p_fingerprint: feFingerprint(),
            p_platform: navigator.platform || ''
          })
        });
      } catch (e) {
        // A signal, not a gate: a network hiccup must never log anyone out.
      }
    }

    // Registration gate: does this device already hold an account?
    // Fails OPEN for the same reason as the IP guard below.
    async function checkDeviceAllowed() {
      var id = feDeviceId();
      if (!id) return { allowed: true };
      try {
        var r = await fetch(`${SB_URL}/rest/v1/rpc/can_register_device`, {
          method: 'POST',
          headers: { 'apikey': SB_KEY, 'Content-Type': 'application/json' },
          body: JSON.stringify({ p_device_id: id, p_fingerprint: feFingerprint() })
        });
        if (!r.ok) return { allowed: true };
        var d = await r.json();
        if (d && typeof d === 'object' && d.allowed === false) return d;
        return { allowed: true };
      } catch (e) {
        return { allowed: true };
      }
    }

    // ---- Referral codes -----------------------------------------------------
    function feRefCode() {
      try { return (localStorage.getItem('fe_ref_code') || '').trim(); } catch (e) { return ''; }
    }
    function feSaveRefCode(v) {
      try { if (v) localStorage.setItem('fe_ref_code', v); } catch (e) { /* ignore */ }
    }
    async function feCheckRefCode(code) {
      if (!code) return null;
      try {
        var r = await fetch(`${SB_URL}/rest/v1/rpc/check_referral_code`, {
          method: 'POST',
          headers: { 'apikey': SB_KEY, 'Content-Type': 'application/json' },
          body: JSON.stringify({ p_code: code })
        });
        if (!r.ok) return null;
        var d = await r.json();
        return !!(d && d.valid);
      } catch (e) {
        return null;
      }
    }

    // Redeems the stored code once the account is verified. Never blocks the session.
    async function feRedeemReferral() {
      var code = feRefCode();
      var token = getToken();
      if (!code || !token) return;
      try {
        var r = await fetch(`${SB_URL}/rest/v1/rpc/redeem_referral`, {
          method: 'POST',
          headers: {
            'apikey': SB_KEY,
            'Authorization': 'Bearer ' + token,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ p_code: code })
        });
        var d = await r.json().catch(function () { return {}; });
        if (d && d.ok) {
          try { localStorage.removeItem('fe_ref_code'); } catch (e) { /* ignore */ }
          if (typeof showToast === 'function') {
            showToast(d.rewarded ? ('Referral applied — +' + d.amount + ' UP') : 'Referral code registered', 'ok');
          }
        }
      } catch (e) {
        // keep the code for the next visit
      }
    }

    // Davet linki: further-engine.github.io/?ref=FE-XXXX-XXXX
    // Temsilci linki paylasir, oyuncu kod yazmak zorunda kalmaz.
    function feCaptureRefFromUrl() {
      try {
        var u = new URL(window.location.href);
        var ref = (u.searchParams.get('ref') || u.searchParams.get('code') || '').trim();
        if (!ref) return;
        ref = ref.toUpperCase().replace(/[^A-Z0-9-]/g, '');
        if (ref.length < 6 || ref.length > 24) return;
        feSaveRefCode(ref);
        try {
          u.searchParams.delete('ref');
          u.searchParams.delete('code');
          window.history.replaceState(null, '', u.pathname + (u.search || '') + (u.hash || ''));
        } catch (e) { /* ignore */ }
      } catch (e) { /* ignore */ }
    }

    // Kayıt formundaki alanı yakalanan kodla doldur.
    function fePrefillRef() {
      try {
        var el = document.getElementById('r-ref');
        var code = feRefCode();
        if (!el || !code || el.value) return;
        el.value = code;
        el.dispatchEvent(new Event('input', { bubbles: true }));
      } catch (e) { /* ignore */ }
    }

    // Live validity hint on the signup field.
    document.addEventListener('input', function (ev) {
      var el = ev.target;
      if (!el || el.id !== 'r-ref') return;
      var hint = document.getElementById('r-ref-hint');
      if (!hint) return;
      var v = (el.value || '').trim().toUpperCase();
      if (!v) { hint.textContent = ''; return; }
      hint.textContent = 'Checking…';
      hint.style.color = '#94a3b8';
      feCheckRefCode(v).then(function (ok) {
        if (!el.value.trim()) { hint.textContent = ''; return; }
        if (ok === true) {
          hint.textContent = '✓ Valid code';
          hint.style.color = '#34d399';
        } else if (ok === false) {
          hint.textContent = '✗ Code not found';
          hint.style.color = '#f87171';
        } else {
          hint.textContent = '';
        }
      });
    });

    // Asks the backend whether this connection may create another account.
    // Fails OPEN: a network error, a missing RPC or an unreadable IP must
    // never stop a legitimate player from registering.
    async function checkRegistrationAllowed() {
      try {
        const r = await fetch(`${SB_URL}/rest/v1/rpc/can_register_from_here`, {
          method: 'POST',
          headers: { 'apikey': SB_KEY, 'Content-Type': 'application/json' },
          body: JSON.stringify({ max_accounts: 3 })
        });
        if (!r.ok) return { allowed: true };
        const d = await r.json();
        if (!d || typeof d !== 'object') return { allowed: true };
        return d;
      } catch (e) {
        return { allowed: true };
      }
    }

    function setLoggedIn(username, email, avatarUrl, bannerUrl) {
      currentUser = { username, email, avatarUrl: avatarUrl || null, bannerUrl: bannerUrl || null };

      // Log this session's IP (multi-account detection). Fire and forget.
      setTimeout(recordSessionIp, 0);

      // Bind this browser to the account (one account per device). Fire and forget.
      setTimeout(feBindDevice, 0);

      // Redeem a stored referral code once this account is verified. Fire and forget.
      setTimeout(feRedeemReferral, 0);

      // Staff accounts get the Admin tab; the check is re-run server-side.
      setTimeout(function () {
        if (window.FE && typeof window.FE.adminCheckAccess === 'function') window.FE.adminCheckAccess();
      }, 0);

      // Giriş yapan herkes Ayarlar sekmesini görür.
      ['nav-settings','nav-settings-mobile'].forEach(function (id) {
        var el = document.getElementById(id);
        if (!el) return;
        el.classList.remove('hidden');
        if (id.indexOf('-mobile') > -1) el.classList.add('flex');
      });
      stData = null;
      const initials = (username || '?').substring(0, 2).toUpperCase();

      // Update user menu banner (beautiful banner strip)
      const menuBanner = document.getElementById('um-banner');
      if (menuBanner) {
        if (bannerUrl) {
          menuBanner.style.backgroundImage = `url('${bannerUrl}')`;
          menuBanner.style.backgroundSize = 'cover';
          menuBanner.style.backgroundPosition = 'center';
          menuBanner.style.backgroundRepeat = 'no-repeat';
        } else {
          menuBanner.style.backgroundImage = '';
          menuBanner.style.background = 'linear-gradient(135deg, #433c6e, #27253a)';
        }
      }
      
      // Everything below is user-controlled (username comes from the DB), so each
      // value is escaped before it reaches innerHTML, and avatars fall back to
      // initials through the delegated error handler (no inline onerror).
      const safeName = escapeHtml(username || '');
      const safeAvatar = avatarUrl ? escapeHtml(avatarUrl) : '';
      const safeInitials = escapeHtml(initials);

      // Desktop nav
      const authArea = document.getElementById('nav-auth-area');
      authArea.innerHTML = `
        <div data-act="toggle-user-menu" class="flex items-center gap-x-2 cursor-pointer px-1 py-1 pr-3 rounded-3xl hover:bg-white/5 transition-colors">
            <div class="w-7 h-7 flex-shrink-0 rounded-2xl overflow-hidden border border-white/10 flex items-center justify-center text-xs font-extrabold">
            ${avatarUrl ? 
              `<img src="${safeAvatar}" alt="" data-fb="${safeInitials}" style="width:100%;height:100%;object-fit:cover">` :
              `<span>${safeInitials}</span>`}
          </div>
          <span class="font-semibold text-sm">${safeName}</span>
        </div>
      `;
      
      // Mobile
      const mobileAuth = document.getElementById('mobile-auth-area');
      if (mobileAuth) {
        mobileAuth.innerHTML = `
          <div data-act="toggle-user-menu" data-close-mobile="1" class="flex items-center gap-x-3 cursor-pointer px-4 py-[10px] bg-white/5 rounded-2xl">
            <div class="w-8 h-8 flex-shrink-0 rounded-2xl overflow-hidden border border-white/10 bg-[#1e1b4b] flex items-center justify-center text-sm font-extrabold">
              ${avatarUrl ? 
                `<img src="${safeAvatar}" alt="" data-fb="${safeInitials}" style="width:100%;height:100%;object-fit:cover">` :
                `<span>${safeInitials}</span>`}
            </div>
            <div>
              <div class="font-semibold">${safeName}</div>
              <div class="text-xs text-slate-300">View profile</div>
            </div>
          </div>
        `;
      }
      
      // User menu
      const bigAv = document.getElementById('um-big-av');
      bigAv.innerHTML = avatarUrl 
        ? `<img src="${safeAvatar}" alt="" data-fb="${safeInitials}" data-fb-class="text-sm font-bold" style="width:100%;height:100%;object-fit:cover">`
        : `<span class="font-extrabold">${safeInitials}</span>`;
      
      document.getElementById('um-name').textContent = username;
      document.getElementById('um-email').textContent = email || '';
    }
    
    function signOut() {
      currentUser = null;
      SENSITIVE_KEYS.forEach(k => secRemove(k));
      ['peu_user','peu_email','peu_avatar','peu_banner','peu_uid','peu_country'].forEach(k => safeRemove(k));

      // Drop the Admin + Settings tabs and bounce off their pages.
      ['nav-admin','nav-admin-mobile','nav-settings','nav-settings-mobile'].forEach(id => {
        const el = document.getElementById(id);
        if (el) { el.classList.add('hidden'); el.classList.remove('flex'); }
      });
      const adminPage = document.getElementById('page-admin');
      if (adminPage && adminPage.classList.contains('active')) showPage('home');
      const stPage = document.getElementById('page-settings');
      if (stPage && stPage.classList.contains('active')) showPage('home');
      stData = null; st2fa = null; stMail = null; pending2fa = null;
      
      const authHtml = `
        <button type="button" data-act="open-modal" data-arg="login" class="px-5 py-[9px] text-xs font-semibold tracking-wider border border-white/10 hover:border-white/20 transition-colors text-slate-300 hover:text-white px-4 rounded-3xl text-[13px]">
          Sign in
        </button>
        <button type="button" data-act="open-modal" data-arg="register" class="px-5 py-[9px] text-xs font-semibold tracking-wider bg-white text-[#0a0a12] hover:bg-slate-100 transition-all rounded-3xl text-[13px] px-4">
          Register
        </button>
      `;
      
      document.getElementById('nav-auth-area').innerHTML = authHtml;
      
      const mobileAuth = document.getElementById('mobile-auth-area');
      if (mobileAuth) {
        mobileAuth.innerHTML = `
          <button type="button" data-act="open-modal" data-arg="login" data-close-mobile="1" class="px-4 py-[9px] w-full text-xs font-semibold tracking-wider border border-white/10 hover:bg-white/5 transition-colors rounded-3xl">Sign in</button>
          <button type="button" data-act="open-modal" data-arg="register" data-close-mobile="1" class="px-4 py-[9px] w-full text-xs font-semibold tracking-wider bg-white text-[#0a0a12] hover:bg-slate-100 transition-all rounded-3xl">Register</button>
        `;
      }
      
      closeUserMenu();
      showToast('Signed out successfully.', 'ok');
    }
    
    // ===================== SETTINGS / SECURITY STATE =====================
    // 2FA girişi sırasında token'lar localStorage'a YAZILMAZ; doğrulama bitene
    // kadar sadece bellekte tutulur. Böylece kodu bilmeyen biri oturumu kalıcı
    // hale getiremez.
    var pending2fa = null;      // { access, refresh, user, challenge, mode }
    var stData = null;          // fe_security_overview() çıktısı
    var st2fa = null;           // { mode:'enable'|'disable'|'verify', challenge }
    var stMail = null;          // { challenge }

    function stToken() { return secGet('peu_token') || ''; }

    function stRpc(name, body) {
      return feFetch(SB_URL + '/rest/v1/rpc/' + name, {
        method: 'POST',
        headers: { 'apikey': SB_KEY, 'Authorization': 'Bearer ' + stToken(), 'Content-Type': 'application/json' },
        body: JSON.stringify(body || {})
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) {
          if (!r.ok) {
            var msg = d.message || d.msg || d.hint || 'istek başarısız';
            if (/twofa_required/i.test(msg)) msg = 'twofa_required';
            var err = new Error(msg); err.data = d ? '' : d; throw err;
          }
          return d;
        });
      });
    }

    function stMsg(id, text, ok) {
      var el = document.getElementById(id);
      if (!el) return;
      el.textContent = text || '';
      el.className = 'st-msg' + (text ? (ok ? ' ok' : ' err') : '');
    }

    var ST_ERR = {
      no_auth: 'Oturum bulunamadı, tekrar giriş yap.',
      cok_hizli: 'Çok sık denedin, biraz bekle.',
      cok_fazla: 'Saatlik kod sınırı doldu, daha sonra tekrar dene.',
      yanlis: 'Kod yanlış.',
      kullanilmis: 'Bu kod zaten kullanıldı, yeni kod iste.',
      suresi_doldu: 'Kodun süresi doldu, yeni kod iste.',
      cok_fazla_deneme: 'Çok fazla yanlış deneme. Yeni kod iste.',
      gecersiz: 'Kod geçersiz, yeni kod iste.',
      gecersiz_eposta: 'Geçerli bir e-posta yaz.',
      ayni_eposta: 'Bu zaten mevcut adresin.',
      eposta_kullanimda: 'Bu adres başka bir hesapta kullanılıyor.',
      eposta_yok: 'Hesabında kayıtlı e-posta yok.',
      eski_sifre_yanlis: 'Mevcut şifre yanlış.',
      kisa: 'Yeni şifre en az 10 karakter olmalı.',
      karisik_degil: 'Şifre hem harf hem rakam içermeli.',
      ayni: 'Yeni şifre eskisiyle aynı olamaz.',
      mail_kuyruk_hatasi: 'E-posta kuyruğa alınamadı, tekrar dene.',
      twofa_required: 'Bu işlem için oturumu doğrulaman gerekiyor.',
      eksik: 'Kod alanı boş.'
    };
    function stErr(r) {
      if (!r) return 'Bilinmeyen hata.';
      var k = r.reason || '';
      var base = ST_ERR[k] || ('Hata: ' + (k || 'bilinmiyor'));
      if (k === 'cok_hizli' && r.bekle) base = 'Çok sık denedin — ' + r.bekle + ' saniye bekle.';
      if (k === 'cok_fazla' && r.kalan_dk) base = 'Saatlik kod sınırı doldu — ' + r.kalan_dk + ' dakika sonra tekrar dene.';
      if (k === 'yanlis' && r.kalan != null) base = 'Kod yanlış. En son gelen maildeki kodu gir. Kalan deneme: ' + r.kalan;
      if (k === 'yanlis' && r.kalan == null) base = 'Kod yanlış. En son gelen maildeki kodu gir.';
      return base;
    }

    // ---- ayarlar sayfası ----
    function settingsTab(name) {
      ['account', 'security', 'appearance', 'notify', 'privacy'].forEach(function (t) {
        var pnl = document.getElementById('st-panel-' + t);
        var tab = document.getElementById('st-tab-' + t);
        var on = (t === name);
        if (pnl) pnl.style.display = on ? '' : 'none';
        if (tab) { tab.classList.toggle('active', on); tab.setAttribute('aria-selected', on ? 'true' : 'false'); }
      });
      if (name === 'appearance') stMarkTheme();
    }

    function stMarkTheme() {
      var cur = (window.FE_THEME && window.FE_THEME.get) ? window.FE_THEME.get() : 'dark';
      var d = document.getElementById('st-theme-dark'), l = document.getElementById('st-theme-light');
      if (d) d.classList.toggle('active', cur === 'dark');
      if (l) l.classList.toggle('active', cur === 'light');
    }

    function stSetTheme(t) {
      if (window.FE_THEME && window.FE_THEME.set) window.FE_THEME.set(t === 'light' ? 'light' : 'dark');
      stMarkTheme();
    }

    function settingsLoad(force) {
      var need = document.getElementById('st-need-login');
      var body = document.getElementById('st-body');
      if (!stToken()) {
        if (need) need.style.display = '';
        if (body) body.style.display = 'none';
        return;
      }
      if (need) need.style.display = 'none';
      if (body) body.style.display = '';
      stFillAccount();
      if (stData && !force) { stRender(); return; }
      stRpc('fe_security_overview').then(function (d) {
        stData = d || {};
        stRender();
      }).catch(function (e) {
        stMsg('st-2fa-msg', 'Ayarlar yüklenemedi: ' + e.message, false);
      });
    }

    function stFillAccount() {
      var u = safeGet('peu_user') || '—';
      var set = function (id, v) { var el = document.getElementById(id); if (el) el.textContent = v; };
      set('st-username', u);
      set('st-email', safeGet('peu_email') || '—');
      set('st-country', safeGet('peu_country') || '—');
      if (stData) {
        set('st-email', stData.email || safeGet('peu_email') || '—');
        set('st-session-count', String(stData.oturum_sayisi != null ? stData.oturum_sayisi : '—'));
      }
    }

    function stRender() {
      if (!stData) return;
      var twofa = !!stData.twofa;
      var pill = document.getElementById('st-2fa-pill');
      if (pill) {
        pill.textContent = twofa ? 'AÇIK' : 'KAPALI';
        pill.className = 'st-pill' + (twofa ? ' on' : '');
      }
      var btn = document.getElementById('st-2fa-btn');
      if (btn) {
        btn.dataset.base = twofa ? 'KAPAT' : 'AÇ';
        if (!btn._cdT) { btn.textContent = btn.dataset.base; btn.disabled = false; }
      }
      var showVerify = twofa && stData.oturum_dogrulandi === false;
      var vs = document.getElementById('st-verify-session');
      if (vs) vs.style.display = showVerify ? '' : 'none';
      var sc = document.getElementById('st-session-count');
      if (sc) sc.textContent = String(stData.oturum_sayisi != null ? stData.oturum_sayisi : '—');

      var prefs = stData.bildirimler || {};
      ['duyuru', 'ozet', 'odul'].forEach(function (k) {
        var el = document.getElementById('st-nf-' + k);
        if (el) el.setAttribute('aria-pressed', prefs[k] === false ? 'false' : 'true');
      });
      var pv = document.getElementById('st-pv-toggle');
      if (pv) pv.setAttribute('aria-pressed', stData.gizli ? 'true' : 'false');

      // son olaylar
      var box = document.getElementById('st-events');
      if (box) {
        var names = {
          '2fa_kod_gonderildi': 'Doğrulama kodu gönderildi',
          '2fa_yanlis_kod': 'Yanlış kod denemesi',
          '2fa_acildi': 'İki adımlı doğrulama açıldı',
          '2fa_kapatildi': 'İki adımlı doğrulama kapatıldı',
          '2fa_giris_dogrulandi': 'Giriş doğrulandı',
          'sifre_degisti': 'Şifre değiştirildi',
          'sifre_degistirme_hatali': 'Hatalı şifre denemesi',
          'eposta_degisti': 'E-posta değiştirildi',
          'diger_oturumlar_kapatildi': 'Diğer oturumlar kapatıldı'
        };
        var list = stData.olaylar || [];
        if (!list.length) { box.innerHTML = '<div class="st-desc">Kayıt yok.</div>'; }
        else {
          box.innerHTML = list.map(function (e) {
            var t = e.tarih ? new Date(e.tarih) : null;
            var ts = t ? (t.toLocaleDateString('tr-TR') + ' ' + t.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })) : '';
            return '<div class="st-ev"><b>' + (names[e.olay] || e.olay) + '</b><span>' + ts + '</span></div>';
          }).join('');
        }
      }
      stMarkTheme();
    }

    // ---- hero gorseli: mainmenu.gif varsa otomatik ona gec ----
    // (CSP script-src 'self' oldugu icin inline onerror kullanilamaz.)
    function feHeroShot() {
      var img = document.getElementById('fe-hero-shot');
      if (!img) return;
      var gif = img.getAttribute('data-gif');
      if (!gif) return;
      var done = function (ok) {
        if (!ok) return;
        img.src = gif;
        img.alt = 'Further Engine main menu — animated preview';
        img.removeAttribute('data-gif');
      };
      if (window.fetch) {
        fetch(gif, { method: 'HEAD', cache: 'no-store' })
          .then(function (r) { done(!!r && r.ok); })
          .catch(function () { done(false); });
      } else {
        var probe = new Image();
        probe.onload = function () { done(true); };
        probe.src = gif;
      }
    }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', feHeroShot);
    } else {
      feHeroShot();
    }

    // ---- 2FA aç/kapat ----
    function stCooldown(sec) {
      var btn = document.getElementById('st-2fa-btn');
      if (!btn) return;
      if (!btn.dataset.base) btn.dataset.base = btn.textContent || 'AÇ';
      if (typeof sec === 'number' && sec > 0) btn.dataset.cd = String(Math.ceil(sec));
      if (btn._cdT) { clearInterval(btn._cdT); btn._cdT = null; }
      var tick = function () {
        var left = parseInt(btn.dataset.cd || '0', 10);
        if (!(left > 0)) {
          if (btn._cdT) { clearInterval(btn._cdT); btn._cdT = null; }
          btn.disabled = false;
          btn.textContent = btn.dataset.base;
          return;
        }
        btn.disabled = true;
        btn.textContent = btn.dataset.base + ' (' + left + ')';
        btn.dataset.cd = String(left - 1);
      };
      btn._cdT = setInterval(tick, 1000);
      tick();
    }

    function twofaToggle() {
      if (!stToken()) { showToast('Önce giriş yap.', 'err'); return; }
      if (!stData) { settingsLoad(true); showToast('Ayarlar yükleniyor — bir saniye sonra tekrar bas.', 'info'); return; }
      var mode = (stData && stData.twofa) ? 'disable' : 'enable';
      // oturum doğrulanmamışsa önce onu doğrula
      if (stData && stData.twofa && stData.oturum_dogrulandi === false) mode = 'verify';

      // Her modun kendi RPC'si var: açmak için enable_start, kapatmak için
      // disable_start, oturum doğrulamak için login_start.
      var modes = { enable: 'fe_2fa_enable_start', disable: 'fe_2fa_disable_start', verify: 'fe_2fa_login_start' };
      var call = modes[mode] || 'fe_2fa_login_start';
      stMsg('st-2fa-msg', 'Kod gönderiliyor…', true);
      stRpc(call).then(function (r) {
        if (r && r.gerekmiyor) { stMsg('st-2fa-msg', 'Bu hesap için doğrulama gerekmiyor.', false); return; }
        if (!r || !r.ok) {
          var em = stErr(r);
          stMsg('st-2fa-msg', em, false);
          if (r && r.reason === 'cok_hizli' && r.bekle) stCooldown(r.bekle);
          else if (r && r.reason === 'cok_fazla' && r.kalan_dk) stCooldown(r.kalan_dk * 60);
          return;
        }
        st2fa = { mode: mode, challenge: r.challenge };
        var box = document.getElementById('st-2fa-box');
        if (box) box.style.display = '';
        var sub = document.getElementById('st-2fa-sub');
        if (sub) sub.textContent = (r.hedef || 'e-posta adresine') + ' adresine 6 haneli kod gönderdik (10 dakika geçerli). Mail gelmezse spam/gereksiz klasörüne bak.';
        stMsg('st-2fa-msg', '', true);
        var inp = document.getElementById('st-2fa-code');
        if (inp) { inp.value = ''; inp.focus(); }
        try { if (box && box.scrollIntoView) box.scrollIntoView({ block: 'nearest' }); } catch (e) {}
        showToast((r.hedef || 'E-posta adresine') + ' kodu gönderildi.', 'ok');
        stCooldown(30);
      }).catch(function (e) {
        var m = e.message === 'twofa_required' ? ST_ERR.twofa_required : ('Kod gönderilemedi: ' + e.message);
        stMsg('st-2fa-msg', m, false);
        showToast(m, 'err');
      });
    }

    function twofaConfirm() {
      if (!st2fa) { stMsg('st-2fa-msg', 'Önce kod iste.', false); return; }
      var inp = document.getElementById('st-2fa-code');
      var code = (inp && inp.value || '').replace(/\D/g, '').slice(0, 6);
      if (code.length !== 6) { stMsg('st-2fa-msg', '6 haneli kodu gir.', false); return; }
      var map = { enable: 'fe_2fa_enable_confirm', disable: 'fe_2fa_disable_confirm', verify: 'fe_2fa_login_verify' };
      var rpc = map[st2fa.mode] || 'fe_2fa_login_verify';
      var btn = document.getElementById('st-2fa-ok');
      if (btn) btn.disabled = true;
      stRpc(rpc, { p_challenge: st2fa.challenge, p_code: code }).then(function (r) {
        if (!r || !r.ok) { stMsg('st-2fa-msg', stErr(r), false); return; }
        var box = document.getElementById('st-2fa-box');
        if (box) box.style.display = 'none';
        st2fa = null;
        var txt = rpc === 'fe_2fa_enable_confirm' ? 'İki adımlı doğrulama açıldı.'
                : rpc === 'fe_2fa_disable_confirm' ? 'İki adımlı doğrulama kapatıldı.'
                : 'Bu oturum doğrulandı.';
        showToast(txt, 'ok');
        stMsg('st-2fa-msg', txt, true);
        settingsLoad(true);
      }).catch(function (e) {
        stMsg('st-2fa-msg', e.message === 'twofa_required' ? ST_ERR.twofa_required : ('Doğrulanamadı: ' + e.message), false);
      }).then(function () { if (btn) btn.disabled = false; });
    }

    function twofaCancel() {
      st2fa = null;
      var box = document.getElementById('st-2fa-box');
      if (box) box.style.display = 'none';
      stMsg('st-2fa-msg', '', true);
    }

    // ---- şifre değiştir ----
    function changePassword() {
      var oldP = (document.getElementById('st-pass-old') || {}).value || '';
      var newP = (document.getElementById('st-pass-new') || {}).value || '';
      var new2 = (document.getElementById('st-pass-new2') || {}).value || '';
      if (!oldP || !newP) { stMsg('st-pass-msg', 'Tüm alanları doldur.', false); return; }
      if (newP !== new2) { stMsg('st-pass-msg', 'Yeni şifreler aynı değil.', false); return; }
      if (newP.length < 10) { stMsg('st-pass-msg', ST_ERR.kisa, false); return; }
      if (!/[A-Za-z]/.test(newP) || !/[0-9]/.test(newP)) { stMsg('st-pass-msg', ST_ERR.karisik_degil, false); return; }
      var btn = document.getElementById('st-pass-btn');
      if (btn) { btn.disabled = true; btn.textContent = 'GÜNCELLENİYOR…'; }
      stMsg('st-pass-msg', '', true);
      stRpc('fe_change_password', { p_old: oldP, p_new: newP }).then(function (r) {
        if (!r || !r.ok) { stMsg('st-pass-msg', stErr(r), false); return; }
        ['st-pass-old', 'st-pass-new', 'st-pass-new2'].forEach(function (id) { var el = document.getElementById(id); if (el) el.value = ''; });
        stMsg('st-pass-msg', 'Şifre güncellendi. Diğer cihazlardaki oturumlar kapatıldı.', true);
        showToast('Şifre güncellendi.', 'ok');
      }).catch(function (e) {
        stMsg('st-pass-msg', e.message === 'twofa_required' ? ST_ERR.twofa_required : ('Değiştirilemedi: ' + e.message), false);
      }).then(function () { if (btn) { btn.disabled = false; btn.textContent = 'ŞİFREYİ GÜNCELLE'; } });
    }

    // ---- e-posta değiştir ----
    function emailChangeStart() {
      var el = document.getElementById('st-mail-new');
      var yeni = (el && el.value || '').trim();
      if (!yeni) { stMsg('st-mail-msg', 'Yeni adresi yaz.', false); return; }
      var btn = document.getElementById('st-mail-btn');
      if (btn) btn.disabled = true;
      stMsg('st-mail-msg', 'Kod gönderiliyor…', true);
      stRpc('fe_change_email_start', { p_new_email: yeni }).then(function (r) {
        if (!r || !r.ok) { stMsg('st-mail-msg', stErr(r), false); return; }
        stMail = { challenge: r.challenge };
        var box = document.getElementById('st-mail-box');
        if (box) box.style.display = '';
        stMsg('st-mail-msg', (r.hedef || yeni) + ' adresine kod gönderdik.', true);
        var c = document.getElementById('st-mail-code');
        if (c) { c.value = ''; c.focus(); }
      }).catch(function (e) {
        stMsg('st-mail-msg', e.message === 'twofa_required' ? ST_ERR.twofa_required : ('Gönderilemedi: ' + e.message), false);
      }).then(function () { if (btn) btn.disabled = false; });
    }

    function emailChangeConfirm() {
      if (!stMail) { stMsg('st-mail-msg', 'Önce kod iste.', false); return; }
      var inp = document.getElementById('st-mail-code');
      var code = (inp && inp.value || '').replace(/\D/g, '').slice(0, 6);
      if (code.length !== 6) { stMsg('st-mail-msg', '6 haneli kodu gir.', false); return; }
      var btn = document.getElementById('st-mail-ok');
      if (btn) btn.disabled = true;
      stRpc('fe_change_email_confirm', { p_challenge: stMail.challenge, p_code: code }).then(function (r) {
        if (!r || !r.ok) { stMsg('st-mail-msg', stErr(r), false); return; }
        stMail = null;
        var box = document.getElementById('st-mail-box');
        if (box) box.style.display = 'none';
        var el = document.getElementById('st-mail-new'); if (el) el.value = '';
        stMsg('st-mail-msg', 'E-posta değişti: ' + (r.email || ''), true);
        showToast('E-posta güncellendi.', 'ok');
        settingsLoad(true);
      }).catch(function (e) {
        stMsg('st-mail-msg', e.message === 'twofa_required' ? ST_ERR.twofa_required : ('Onaylanamadı: ' + e.message), false);
      }).then(function () { if (btn) btn.disabled = false; });
    }

    function emailChangeCancel() {
      stMail = null;
      var box = document.getElementById('st-mail-box');
      if (box) box.style.display = 'none';
      stMsg('st-mail-msg', '', true);
    }

    // ---- oturumlar / tercihler ----
    function signoutOthers() {
      var btn = document.getElementById('st-signout-btn');
      if (btn) btn.disabled = true;
      stRpc('fe_signout_others').then(function (r) {
        if (!r || !r.ok) { stMsg('st-session-msg', stErr(r), false); return; }
        stMsg('st-session-msg', 'Diğer oturumlar kapatıldı (' + (r.kapatilan || 0) + ').', true);
        settingsLoad(true);
      }).catch(function (e) {
        stMsg('st-session-msg', e.message === 'twofa_required' ? ST_ERR.twofa_required : ('Kapatılamadı: ' + e.message), false);
      }).then(function () { if (btn) btn.disabled = false; });
    }

    function notifyToggle(key) {
      var el = document.getElementById('st-nf-' + key);
      if (!el) return;
      var next = el.getAttribute('aria-pressed') !== 'true';
      el.setAttribute('aria-pressed', next ? 'true' : 'false');
      var prefs = Object.assign({}, (stData && stData.bildirimler) || {});
      prefs[key] = next;
      stRpc('fe_notify_prefs_set', { p: prefs }).then(function (r) {
        if (!r || !r.ok) { stMsg('st-nf-msg', stErr(r), false); return; }
        stMsg('st-nf-msg', 'Kaydedildi.', true);
        if (stData) stData.bildirimler = prefs;
      }).catch(function (e) { stMsg('st-nf-msg', 'Kaydedilemedi: ' + e.message, false); });
    }

    function privacyToggle() {
      var el = document.getElementById('st-pv-toggle');
      if (!el) return;
      var next = el.getAttribute('aria-pressed') !== 'true';
      el.setAttribute('aria-pressed', next ? 'true' : 'false');
      stRpc('fe_privacy_set', { p_gizli: next }).then(function (r) {
        if (!r || !r.ok) { stMsg('st-pv-msg', stErr(r), false); return; }
        stMsg('st-pv-msg', next ? 'Profilin liderlik tablosunda gizlendi.' : 'Profilin liderlik tablosunda görünüyor.', true);
        if (stData) stData.gizli = next;
      }).catch(function (e) { stMsg('st-pv-msg', 'Kaydedilemedi: ' + e.message, false); });
    }

    function settingsSendReset() {
      var btn = document.getElementById('st-reset-btn');
      if (btn) btn.disabled = true;
      stMsg('st-reset-msg', 'Gönderiliyor…', true);
      stRpc('password_reset_request', { p_email: safeGet('peu_email') || '' }).then(function () {
        stMsg('st-reset-msg', 'Sıfırlama bağlantısı e-postana gönderildi.', true);
      }).catch(function (e) {
        stMsg('st-reset-msg', 'Gönderilemedi: ' + e.message, false);
      }).then(function () { if (btn) btn.disabled = false; });
    }

    // ---- giriş sırasında 2FA ----
    function twofaLoginShow(mail) {
      var el = document.getElementById('t2-mail');
      if (el) el.textContent = mail || 'e-posta adresin';
      var err = document.getElementById('t2-err');
      if (err) err.textContent = '';
      var inp = document.getElementById('t2-code');
      if (inp) inp.value = '';
      var ov = document.getElementById('twofa-overlay');
      if (ov) { ov.classList.remove('hidden'); ov.classList.add('flex'); }
      setTimeout(function () { var i = document.getElementById('t2-code'); if (i) i.focus(); }, 120);
    }

    function twofaLoginHide() {
      var ov = document.getElementById('twofa-overlay');
      if (ov) { ov.classList.add('hidden'); ov.classList.remove('flex'); }
    }

    function twofaLoginCancel() {
      pending2fa = null;
      twofaLoginHide();
      openModal('login');
    }

    function twofaLoginVerify() {
      if (!pending2fa) { twofaLoginHide(); openModal('login'); return; }
      var inp = document.getElementById('t2-code');
      var errEl = document.getElementById('t2-err');
      var code = (inp && inp.value || '').replace(/\D/g, '').slice(0, 6);
      if (code.length !== 6) { if (errEl) errEl.textContent = '6 haneli kodu gir.'; return; }
      var btn = document.getElementById('t2-btn');
      if (btn) { btn.disabled = true; btn.textContent = 'DOĞRULANIYOR…'; }
      if (errEl) errEl.textContent = '';

      // Kod doğrulanırken mevcut (bellekteki) token kullanılır.
      feFetch(SB_URL + '/rest/v1/rpc/fe_2fa_login_verify', {
        method: 'POST',
        headers: { 'apikey': SB_KEY, 'Authorization': 'Bearer ' + pending2fa.access, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_challenge: pending2fa.challenge, p_code: code })
      }).then(function (r) { return r.json().catch(function () { return {}; }); }).then(function (r) {
        if (!r || !r.ok) { if (errEl) errEl.textContent = stErr(r); return; }
        var p = pending2fa; pending2fa = null;
        twofaLoginHide();
        return establishSession(p.access, p.refresh, p.user).then(function () {
          closeModal();
          showToast('Doğrulandı — hoş geldin, ' + String(safeGet('peu_user') || 'player').slice(0, 32) + '!', 'ok');
        });
      }).catch(function (e) {
        if (errEl) errEl.textContent = 'Bağlantı hatası: ' + e.message;
      }).then(function () {
        if (btn) { btn.disabled = false; btn.textContent = 'DOĞRULA'; }
      });
    }

    function twofaLoginResend() {
      if (!pending2fa) return;
      feFetch(SB_URL + '/rest/v1/rpc/fe_2fa_login_start', {
        method: 'POST',
        headers: { 'apikey': SB_KEY, 'Authorization': 'Bearer ' + pending2fa.access, 'Content-Type': 'application/json' },
        body: '{}'
      }).then(function (r) { return r.json().catch(function () { return {}; }); }).then(function (r) {
        var errEl = document.getElementById('t2-err');
        if (!r || !r.ok) { if (errEl) errEl.textContent = stErr(r); return; }
        pending2fa.challenge = r.challenge;
        if (errEl) errEl.textContent = '';
        showToast('Yeni kod gönderildi.', 'ok');
      });
    }

    // ===================== LOGIN (email + password, no username enumeration) =====================
    async function doLogin() {
      const email = document.getElementById('l-user').value.trim();
      const pass = document.getElementById('l-pass').value;
      const errEl = document.getElementById('l-err');
      const btn = document.getElementById('l-btn');
      
      if (!email || !pass) {
        errEl.textContent = 'Please fill in all fields.';
        return;
      }
      if (!email.includes('@')) {
        errEl.textContent = 'Please enter a valid email address.';
        return;
      }
      
      errEl.textContent = '';
      errEl.style.color = '';

      // robot doğrulaması (sunucuda captcha açıksa zorunlu)
      const capToken = await feCaptchaGuard('login', errEl);
      if (capToken === null) return;

      btn.disabled = true;
      btn.innerHTML = `<span class="flex items-center justify-center gap-2"><i class="fa-solid fa-spinner fa-spin"></i> SIGNING IN...</span>`;
      
      try {
        // Direct Supabase Auth login with email+password (no email leaks)
        const lr = await fetch(`${SB_URL}/auth/v1/token?grant_type=password`, {
          method: 'POST',
          headers: { 'apikey': SB_KEY, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email,
            password: pass,
            grant_type: 'password',
            // GoTrue captcha token'i bu nesnenin icinde ariyor
            gotrue_meta_security: capToken ? { captcha_token: capToken } : {}
          })
        });
        const ld = await lr.json();
        
        if (!ld.access_token) {
          // Unconfirmed address is the one case worth naming: the account exists
          // and the visitor needs a code to get in.
          const code = ld.error_code || (ld.error && ld.error.code) || '';
          const msg = ld.error_description || ld.msg || '';
          if (code === 'captcha_failed' || /captcha/i.test(msg)) {
            btn.disabled = false;
            btn.innerHTML = 'SIGN IN';
            feCaptchaReset('login');
            errEl.textContent = /invalid-input-response/i.test(msg)
              ? 'Doğrulama reddedildi — site key ile secret eşleşmiyor olabilir.'
              : /no captcha_token/i.test(msg)
                ? 'Doğrulama yüklenemedi. Sayfayı yenile (reklam engelleyiciyi kapat).'
                : 'Robot doğrulamasını tamamlayıp tekrar dene.';
            console.warn('[FE] captcha:', msg);
            return;
          }
          if (code === 'email_not_confirmed' || /not confirmed/i.test(msg)) {
            btn.disabled = false;
            btn.innerHTML = 'SIGN IN';
            openVerifyStep(email, 'This address is not verified yet — enter the code from the e-mail.');
            return;
          }
          // Don't reveal whether the email exists or password is wrong
          errEl.textContent = msg || 'Invalid email or password.';
          btn.disabled = false;
          btn.innerHTML = 'SIGN IN';
          return;
        }
        
        // ---- iki adımlı doğrulama kapısı ----
        // Hesapta 2FA açıksa kod doğrulanmadan token'lar diske YAZILMAZ.
        var gate = null, gateFailed = false;
        try {
          const gr = await feFetch(`${SB_URL}/rest/v1/rpc/fe_2fa_login_start`, {
            method: 'POST',
            headers: { 'apikey': SB_KEY, 'Authorization': 'Bearer ' + ld.access_token, 'Content-Type': 'application/json' },
            body: '{}'
          });
          gate = await gr.json().catch(function () { return null; });
        } catch (e) { gate = null; }

        if (gate && gate.ok === false) {
          // Kod üretilemedi (hız sınırı vb.) — girişi tamamlama.
          gateFailed = true;
          errEl.textContent = stErr(gate);
        }
        if (gate && gate.ok === true && !gate.gerekmiyor && gate.challenge) {
          pending2fa = {
            access: ld.access_token,
            refresh: ld.refresh_token || '',
            user: ld.user || { email: email },
            challenge: gate.challenge
          };
          closeModal();
          twofaLoginShow(gate.hedef || '');
          return;
        }
        if (gateFailed) return;

        // Session storage + public-profile mirror live in establishSession().
        await establishSession(ld.access_token, ld.refresh_token || '', ld.user || { email: email });
        closeModal();
        showToast('Welcome back, ' + String(safeGet('peu_user') || 'player').slice(0, 32) + '!', 'ok');
        
      } catch(e) {
        errEl.textContent = 'Connection error. Please try again.';
        console.error(e);
      } finally {
        btn.disabled = false;
        btn.innerHTML = 'SIGN IN';
        feCaptchaReset('login');
      }
    }
    
    // ===================== EMAIL VERIFICATION =====================
    // The project now requires a confirmed address before sign-in. Supabase can
    // deliver either a code (entered here) or a link (handled by
    // consumeAuthRedirect below); both end in establishSession().
    let pendingVerifyEmail = '';

    // While a signup is waiting for its code the dialog cannot be dismissed:
    // closing it would hide the only way to finish the account.
    const VERIFY_PENDING_KEY = 'peu_pending_verify';
    let verifyLocked = false;

    function verifyPendingEmail() {
      return (safeGet(VERIFY_PENDING_KEY) || '').trim();
    }

    // Stores the session and mirrors the profile into local state. Used by
    // password login, code verification and the e-mail link redirect.
    async function establishSession(accessToken, refreshToken, user) {
      if (!accessToken || !user) return false;
      const uid = user.id || '';
      const emailFromAuth = user.email || '';
      const meta = user.user_metadata || {};
      let username = meta.username || emailFromAuth.split('@')[0];
      let country = meta.country || null;
      let avatarFilename = null, bannerFilename = null;

      // Public profile only — the view has no e-mail column at all.
      try {
        const pr = await feFetch(`${SB_URL}/rest/v1/public_profiles?select=username,country,avatar_url,banner_url&id=eq.${uid}`, {
          headers: { 'apikey': SB_KEY, 'Accept': 'application/json', 'Authorization': 'Bearer ' + accessToken }
        });
        const pd = await pr.json();
        if (Array.isArray(pd) && pd[0]) {
          username = pd[0].username || username;
          country = pd[0].country || null;
          avatarFilename = pd[0].avatar_url || null;
          bannerFilename = pd[0].banner_url || null;
        }
      } catch (e) {}

      const avatarUrl = (avatarFilename && uid) ? getAvatarUrl(uid, avatarFilename) : null;
      const bannerUrl = (bannerFilename && uid) ? getBannerUrl(uid, bannerFilename) : null;

      secSet('peu_token', accessToken);
      secSet('peu_refresh', refreshToken || '');
      safeSet('peu_user', username);
      safeSet('peu_email', emailFromAuth);
      safeSet('peu_uid', uid);
      safeSet('peu_country', country || '');
      if (avatarUrl) safeSet('peu_avatar', avatarUrl); else safeRemove('peu_avatar');
      if (bannerUrl) safeSet('peu_banner', bannerUrl); else safeRemove('peu_banner');

      setLoggedIn(username, emailFromAuth, avatarUrl, bannerUrl);
      return true;
    }

    function openVerifyStep(email, note) {
      pendingVerifyEmail = String(email || '').trim();
      if (pendingVerifyEmail) {
        safeSet(VERIFY_PENDING_KEY, pendingVerifyEmail);
        verifyLocked = true;
      }
      const mailEl = document.getElementById('v-email');
      if (mailEl) mailEl.textContent = pendingVerifyEmail || 'your address';
      switchTab('verify');
      const ok = document.getElementById('v-ok');
      const err = document.getElementById('v-err');
      if (err) err.textContent = '';
      if (ok) ok.textContent = note || '';
      const code = document.getElementById('v-code');
      if (code) { code.value = ''; setTimeout(function () { code.focus(); }, 80); }
    }

    async function doVerifyEmail() {
      const codeEl = document.getElementById('v-code');
      const errEl = document.getElementById('v-err');
      const okEl = document.getElementById('v-ok');
      const btn = document.getElementById('v-btn');
      const token = ((codeEl && codeEl.value) || '').replace(/\D/g, '');
      const email = pendingVerifyEmail;

      errEl.textContent = ''; okEl.textContent = '';
      if (!email) { errEl.textContent = 'E-mail missing — please sign in again.'; return; }
      if (token.length < 4) { errEl.textContent = 'Enter the code from the e-mail.'; return; }

      btn.disabled = true; btn.textContent = 'VERIFYING...';
      try {
        const r = await feFetch(`${SB_URL}/auth/v1/verify`, {
          method: 'POST',
          headers: { 'apikey': SB_KEY, 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'signup', email: email, token: token })
        });
        const d = await r.json().catch(function () { return {}; });
        if (!d.access_token) {
          const msg = d.error_description || d.msg || d.error || '';
          errEl.textContent = /expired|invalid|token/i.test(msg)
            ? 'That code is wrong or expired. Request a new one.'
            : (msg || 'Verification failed. Please try again.');
          return;
        }
        const done = await establishSession(d.access_token, d.refresh_token, d.user || { email: email });
        if (done) {
          verifyLocked = false;
          pendingVerifyEmail = '';
          safeRemove(VERIFY_PENDING_KEY);
          closeModal();
          showToast('E-mail verified — welcome to Further Engine!', 'ok');
        }
      } catch (e) {
        errEl.textContent = 'Connection error. Please try again.';
      } finally {
        btn.disabled = false; btn.textContent = 'VERIFY';
      }
    }

    async function doResendVerification() {
      const errEl = document.getElementById('v-err');
      const okEl = document.getElementById('v-ok');
      const btn = document.getElementById('v-resend');
      if (!pendingVerifyEmail) { errEl.textContent = 'E-mail missing — please sign in again.'; return; }
      errEl.textContent = ''; okEl.textContent = '';
      const capToken = await feCaptchaGuard('verify', errEl);
      if (capToken === null) return;

      const label = btn.textContent;
      btn.disabled = true; btn.textContent = 'Sending...';
      try {
        const r = await feFetch(`${SB_URL}/auth/v1/resend`, {
          method: 'POST',
          headers: { 'apikey': SB_KEY, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'signup',
            email: pendingVerifyEmail,
            gotrue_meta_security: capToken ? { captcha_token: capToken } : {}
          })
        });
        if (r.ok) {
          okEl.textContent = 'New code sent — check your inbox.';
        } else {
          const d = await r.json().catch(function () { return {}; });
          errEl.textContent = d.msg || d.error_description || 'Could not resend. Try again in a minute.';
        }
      } catch (e) {
        errEl.textContent = 'Connection error. Please try again.';
      } finally {
        btn.disabled = false; btn.textContent = label;
        feCaptchaReset('verify');
      }
    }

    // Supabase sends the confirmation link to SITE_URL with the session in the
    // hash. Without this the visitor landed on a route called "access_token".
    async function consumeAuthRedirect() {
      const raw = window.location.hash || '';
      if (raw.indexOf('access_token=') === -1 && raw.indexOf('error_description=') === -1) return;
      const params = new URLSearchParams(raw.replace(/^#/, ''));
      const cleanUrl = function () {
        try { history.replaceState(null, '', window.location.pathname + window.location.search + '#/home'); } catch (e) {}
      };
      const errDesc = params.get('error_description') || params.get('error');
      if (errDesc) {
        cleanUrl();
        showToast(String(errDesc).replace(/\+/g, ' '), 'error');
        return;
      }
      const at = params.get('access_token');
      const rt = params.get('refresh_token') || '';
      if (!at) return;
      cleanUrl();
      try {
        const ur = await feFetch(`${SB_URL}/auth/v1/user`, { headers: { 'apikey': SB_KEY, 'Authorization': 'Bearer ' + at } });
        const user = await ur.json();
        if (await establishSession(at, rt, user)) {
          verifyLocked = false;
          pendingVerifyEmail = '';
          safeRemove(VERIFY_PENDING_KEY);
          showToast('E-mail verified — welcome to Further Engine!', 'ok');
        }
      } catch (e) { /* expired link: nothing to do */ }
    }

    // ===================== DELETE ACCOUNT =====================
    // The RPC does the work server-side (auth user + profile + scores + files),
    // so a player never needs anything but their own session token.
    function openDeleteAccount() {
      closeUserMenu();
      const box = document.getElementById('delete-modal');
      if (!box) return;
      const name = (currentUser && currentUser.username) || safeGet('peu_user') || '';
      const label = document.getElementById('del-username');
      if (label) label.textContent = name || 'your username';
      const input = document.getElementById('del-confirm');
      if (input) input.value = '';
      const err = document.getElementById('del-err');
      if (err) err.textContent = '';
      box.classList.remove('hidden');
      box.classList.add('flex');
      document.body.style.overflow = 'hidden';
      setTimeout(function () { if (input) input.focus(); }, 80);
    }

    function closeDeleteAccount() {
      const box = document.getElementById('delete-modal');
      if (!box) return;
      box.classList.add('hidden');
      box.classList.remove('flex');
      document.body.style.overflow = '';
    }

    async function deleteMyAccount() {
      const input = document.getElementById('del-confirm');
      const errEl = document.getElementById('del-err');
      const btn = document.getElementById('del-btn');
      const expected = ((currentUser && currentUser.username) || safeGet('peu_user') || '').trim();
      const typed = ((input && input.value) || '').trim();

      if (errEl) errEl.textContent = '';
      if (!expected) {
        if (errEl) errEl.textContent = 'You need to be signed in.';
        return;
      }
      if (typed.toLowerCase() !== expected.toLowerCase()) {
        if (errEl) errEl.textContent = 'Type your username exactly to confirm.';
        return;
      }
      const token = getToken();
      if (!token) {
        if (errEl) errEl.textContent = 'Session expired — sign in again.';
        return;
      }

      const label = btn ? btn.textContent : '';
      if (btn) { btn.disabled = true; btn.textContent = 'DELETING...'; }
      try {
        // Hesap silinmeden once kendi avatar/banner dosyalarini temizle:
        // aksi halde depolamada sahipsiz (orphan) dosyalar kaliyor.
        try {
          const uid0 = safeGet('peu_uid');
          const av0 = safeGet('peu_avatar');
          const bn0 = safeGet('peu_banner');
          if (uid0) {
            if (av0) await deleteOldAvatar(uid0, av0).catch(() => {});
            if (bn0) await deleteOldBanner(uid0, bn0).catch(() => {});
          }
        } catch (e) {}

        const r = await feFetch(`${SB_URL}/rest/v1/rpc/delete_my_account`, {
          method: 'POST',
          headers: { 'apikey': SB_KEY, 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: '{}'
        });
        if (!r.ok) {
          const d = await r.json().catch(function () { return {}; });
          const msg = d.message || d.msg || d.hint || '';
          if (errEl) errEl.textContent = /admin_account/i.test(msg)
            ? 'Admin accounts cannot delete themselves. Contact the owner.'
            : (msg || 'Could not delete the account. Please try again.');
          return;
        }
        closeDeleteAccount();
        signOut();
        showToast('Your account and all of its data were deleted.', 'ok');
      } catch (e) {
        if (errEl) errEl.textContent = 'Connection error. Please try again.';
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = label || 'DELETE FOREVER'; }
      }
    }

    // ===================== FORGOT PASSWORD =====================
    async function doForgot() {
      const email = document.getElementById('l-user').value.trim();
      const errEl = document.getElementById('l-err');
      const btn = document.querySelector('[data-act="forgot"]');

      if (!email.includes('@')) {
        errEl.style.color = '';
        errEl.textContent = 'Önce yukarıya e-posta adresini yaz, sonra "Forgot password?" düğmesine bas.';
        return;
      }

      // NOT: GoTrue'nun /recover ucu kırık SMTP'ye ve captcha'ya bağlıydı.
      // Artık kendi RPC'miz tek kullanımlık token üretir ve maili Brevo
      // hattından yollar; captcha bu adımda gerekmez.
      errEl.style.color = '';
      errEl.textContent = '';
      if (btn) { btn.disabled = true; btn.style.opacity = '0.6'; }

      try {
        await fetch(`${SB_URL}/rest/v1/rpc/password_reset_request`, {
          method: 'POST',
          headers: { 'apikey': SB_KEY, 'Content-Type': 'application/json' },
          body: JSON.stringify({ p_email: email, p_send_mail: true })
        });
      } catch (e) { /* yine aynı mesajı göster: hesap var mı sızdırmıyoruz */ }

      if (btn) { btn.disabled = false; btn.style.opacity = ''; }
      errEl.style.color = '#4ade80';
      errEl.textContent = 'Bu adrese ait bir hesap varsa şifre sıfırlama bağlantısı gönderildi. Gelen kutunu ve SPAM klasörünü kontrol et (45 dakika geçerli).';
    }

    // ===================== PASSWORD RESET (e-posta linki) =====================
    let feResetToken = '';

    function feResetShow(mode, msg) {
      const ov = document.getElementById('reset-overlay');
      if (!ov) return;
      ov.classList.remove('hidden');
      ov.classList.add('flex');
      document.body.style.overflow = 'hidden';
      const sub = document.getElementById('rs-sub');
      const form = document.getElementById('rs-form');
      const btn = document.getElementById('rs-btn');
      const err = document.getElementById('rs-err');
      const ok = document.getElementById('rs-ok');
      if (err) err.textContent = '';
      if (ok) ok.textContent = '';

      if (mode === 'invalid') {
        if (sub) sub.textContent = msg || 'Bu bağlantı geçersiz veya süresi dolmuş.';
        if (form) form.style.display = 'none';
        if (btn) btn.style.display = 'none';
        if (err) err.textContent = 'Yeni bir sıfırlama talebi oluştur: giriş ekranında "Forgot password?" düğmesini kullan.';
      } else if (mode === 'done') {
        if (form) form.style.display = 'none';
        if (btn) btn.style.display = 'none';
        if (ok) ok.textContent = msg || 'Şifren değişti. Şimdi giriş yapabilirsin.';
      }
    }

    function feResetClose() {
      const ov = document.getElementById('reset-overlay');
      if (!ov) return;
      ov.classList.add('hidden');
      ov.classList.remove('flex');
      document.body.style.overflow = '';
      try {
        const u = new URL(window.location.href);
        if (u.searchParams.has('reset')) {
          u.searchParams.delete('reset');
          window.history.replaceState(null, '', u.pathname + (u.search || '') + (u.hash || ''));
        }
      } catch (e) { /* ignore */ }
      try { openModal('login'); } catch (e) { /* ignore */ }
    }

    async function feResetInit() {
      let token = '';
      try {
        const u = new URL(window.location.href);
        token = (u.searchParams.get('reset') || '').trim();
      } catch (e) { return; }
      if (!token || token.length < 32) return;
      feResetToken = token;

      try {
        const r = await fetch(`${SB_URL}/rest/v1/rpc/password_reset_check`, {
          method: 'POST',
          headers: { 'apikey': SB_KEY, 'Content-Type': 'application/json' },
          body: JSON.stringify({ p_token: token })
        });
        const d = await r.json();
        if (!d || d.valid !== true) { feResetShow('invalid'); return; }
        feResetShow('form');
        const sub = document.getElementById('rs-sub');
        if (sub) {
          sub.textContent = 'Merhaba ' + (d.username || 'oyuncu') + ' — ' + (d.email || '') +
                            ' için yeni şifreni belirle. Bağlantı ' + (d.expires_in || 45) + ' dakika geçerli.';
        }
      } catch (e) {
        feResetShow('invalid');
      }
    }

    async function doResetSave() {
      const p1 = (document.getElementById('rs-pass') || {}).value || '';
      const p2 = (document.getElementById('rs-pass2') || {}).value || '';
      const err = document.getElementById('rs-err');
      const btn = document.getElementById('rs-btn');

      if (err) err.textContent = '';
      if (!feResetToken) { if (err) err.textContent = 'Bağlantı bulunamadı. Sayfayı yenile.'; return; }
      if (p1.length < 10) { if (err) err.textContent = 'Şifre en az 10 karakter olmalı.'; return; }
      if (!/[A-Za-z]/.test(p1) || !/[0-9]/.test(p1)) { if (err) err.textContent = 'Şifre en az bir harf ve bir rakam içermeli.'; return; }
      if (p1 !== p2) { if (err) err.textContent = 'İki şifre aynı değil.'; return; }

      if (btn) { btn.disabled = true; btn.textContent = 'KAYDEDİLİYOR…'; }
      try {
        const r = await fetch(`${SB_URL}/rest/v1/rpc/password_reset_confirm`, {
          method: 'POST',
          headers: { 'apikey': SB_KEY, 'Content-Type': 'application/json' },
          body: JSON.stringify({ p_token: feResetToken, p_new_password: p1 })
        });
        const d = await r.json().catch(function () { return {}; });
        if (d && d.ok) {
          feResetShow('done', 'Şifren değişti. Eski oturumlar kapatıldı — şimdi giriş yapabilirsin.');
        } else {
          if (err) err.textContent = (d && d.message) || 'Şifre kaydedilemedi. Yeni bir bağlantı iste.';
        }
      } catch (e) {
        if (err) err.textContent = 'Bağlantı hatası. Tekrar dene.';
      }
      if (btn) { btn.disabled = false; btn.textContent = 'ŞİFREYİ KAYDET'; }
    }

    // ===================== REGISTER =====================
    async function doRegister() {
      const user = document.getElementById('r-user').value.trim();
      const email = document.getElementById('r-email').value.trim();
      const pass = document.getElementById('r-pass').value;
      const country = document.getElementById('r-country').value;
      const errEl = document.getElementById('r-err');
      const okEl = document.getElementById('r-ok');
      const btn = document.getElementById('r-btn');
      
      errEl.textContent = '';
      okEl.textContent = '';
      
      if (user.length < 4) { errEl.textContent = 'Username must be at least 4 characters.'; return; }
      if (!/^[a-zA-Z0-9_]+$/.test(user) || user.includes('@')) { errEl.textContent = 'Only letters, numbers, and underscores allowed (no @).'; return; }
      if (!email.includes('@')) { errEl.textContent = 'Please enter a valid email.'; return; }
      if (pass.length < 6) { errEl.textContent = 'Password must be at least 6 characters.'; return; }
      if (BADWORDS.some(w => user.toLowerCase().includes(w))) { errEl.textContent = 'Username contains inappropriate words.'; return; }
      
      // robot doğrulaması (sunucuda captcha açıksa zorunlu)
      const capToken = await feCaptchaGuard('register', errEl);
      if (capToken === null) return;

      btn.disabled = true;
      btn.innerHTML = 'CHECKING...';

      try {
        // Multi-account guard: is this connection allowed one more account?
        const gate = await checkRegistrationAllowed();
        if (gate && gate.allowed === false) {
          errEl.textContent = gate.message || 'Too many accounts have been created from this connection.';
          btn.disabled = false;
          btn.innerHTML = 'CREATE ACCOUNT';
          return;
        }

        // Referral code (optional): validated here, redeemed server-side once the
        // address is verified, so an unverified account can never farm UP.
        const refEl = document.getElementById('r-ref');
        const refCode = refEl ? refEl.value.trim().toUpperCase() : '';
        if (refCode) {
          const refOk = await feCheckRefCode(refCode);
          if (refOk === false) {
            errEl.textContent = 'That referral code could not be found.';
            btn.disabled = false;
            btn.innerHTML = 'CREATE ACCOUNT';
            return;
          }
          feSaveRefCode(refCode);
        }

        // One account per device. The backend repeats this check inside the
        // signup trigger, so bypassing the client changes nothing.
        const devGate = await checkDeviceAllowed();
        if (devGate && devGate.allowed === false) {
          errEl.textContent = devGate.message || 'This device already has an account.';
          btn.disabled = false;
          btn.innerHTML = 'CREATE ACCOUNT';
          return;
        }

        // Check username availability
        const cr = await fetch(`${SB_URL}/rest/v1/rpc/check_username_available`, {
          method: 'POST',
          headers: { 'apikey': SB_KEY, 'Content-Type': 'application/json' },
          body: JSON.stringify({ username_input: user })
        });
        
        const available = await cr.json();
        
        if (!available) {
          errEl.textContent = 'Username is already taken.';
          btn.disabled = false;
          btn.innerHTML = 'CREATE ACCOUNT';
          return;
        }
        
        btn.innerHTML = 'CREATING...';
        
        const r = await fetch(`${SB_URL}/auth/v1/signup`, {
          method: 'POST',
          headers: { 'apikey': SB_KEY, 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            email, 
            password: pass, 
            data: {
              username: user,
              country,
              device_id: feDeviceId(),
              fingerprint: feFingerprint()
            },
            gotrue_meta_security: capToken ? { captcha_token: capToken } : {},
            email_redirect_to: window.location.origin + window.location.pathname + '#/home'
          })
        });
        
        const d = await r.json();
        
        // With confirmations off Supabase returns a session straight away; with
        // them on it returns the user object only, and the account stays locked
        // until the code from the e-mail is entered.
        const signupError = d.msg || d.error_description || d.error || '';
        if (/captcha/i.test(signupError) || d.error_code === 'captcha_failed') {
          btn.disabled = false;
          btn.innerHTML = 'CREATE ACCOUNT';
          feCaptchaReset('register');
          errEl.textContent = /invalid-input-response/i.test(signupError)
            ? 'Doğrulama reddedildi — site key ile secret eşleşmiyor olabilir.'
            : 'Robot doğrulamasını tamamlayıp tekrar dene.';
          console.warn('[FE] captcha:', signupError);
          return;
        }

        if (signupError) {
          errEl.textContent = /already (been )?registered|already exists/i.test(signupError)
            ? 'This e-mail is already registered — sign in instead.'
            : (/sending|smtp|mail/i.test(signupError)
                ? 'We could not send the confirmation e-mail. Please try again shortly.'
                : signupError);
        } else if (d.access_token) {
          await establishSession(d.access_token, d.refresh_token || '', d.user || { email, user_metadata: { username: user, country } });
          showToast(`Welcome to Further Engine, ${user}!`, 'ok');
          setTimeout(() => { closeModal(); }, 1100);
        } else if (Array.isArray(d.identities) && d.identities.length === 0) {
          // Obfuscated duplicate: the address exists, so no mail is sent.
          errEl.textContent = 'This e-mail is already registered — sign in instead.';
          setTimeout(() => switchTab('login'), 1800);
        } else if (d.id || d.user) {
          openVerifyStep(email, 'Account created. Enter the code we just e-mailed you to finish.');
        } else {
          errEl.textContent = 'Registration failed. Please try again.';
        }
        
      } catch(e) {
        errEl.textContent = 'Connection error. Please try again.';
      } finally {
        btn.disabled = false;
        btn.innerHTML = 'CREATE ACCOUNT';
      }
    }
    
    // ===================== PROFILE =====================
    function openProfileSettings() {
      if (!currentUser) {
        openModal('login');
        return;
      }
      
      closeUserMenu();
      
      // Reset states
      pendingAvatarFile = null;
      pendingAvatarDataURL = null;
      avatarToRemove = null;
      
      document.getElementById('ps-msg').textContent = '';
      document.getElementById('av-upload-msg').textContent = '';
      document.getElementById('av-progress-wrap').style.display = 'none';
      document.getElementById('av-progress-bar').style.width = '0%';
      
      // Username
      document.getElementById('ps-username').value = currentUser.username || '';
      document.getElementById('ps-username-hint').textContent = 'Min. 4 characters — letters, numbers, underscores only';
      document.getElementById('ps-username-hint').className = 'text-xs text-slate-400 mt-1.5';
      
      // Avatar preview
      const initials = (currentUser.username || '?').substring(0, 2).toUpperCase();
      const prevEl = document.getElementById('ps-av-preview');
      
      if (currentUser.avatarUrl) {
        prevEl.innerHTML = `
          <img src="${escapeHtml(currentUser.avatarUrl)}" alt="" data-fb="${initials}" data-fb-class="text-3xl font-extrabold text-violet-300" style="width:100%;height:100%;object-fit:cover">
          <div class="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 hover:opacity-100 transition-all">
            <i class="fa-solid fa-camera text-white text-xl"></i>
          </div>
        `;
        document.getElementById('ps-remove-av-btn').classList.remove('hidden');
      } else {
        prevEl.innerHTML = `
          <span id="ps-av-initials" class="text-3xl font-extrabold text-violet-300">${initials}</span>
          <div class="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 hover:opacity-100 transition-all">
            <i class="fa-solid fa-camera text-white text-xl"></i>
          </div>
        `;
        document.getElementById('ps-remove-av-btn').classList.add('hidden');
      }
      
      // Country
      fetchCurrentCountry();

      // Load current banner
      loadCurrentBannerPreview();

      document.getElementById('profile-modal-overlay').classList.remove('hidden');
      document.getElementById('profile-modal-overlay').classList.add('flex');
      document.body.style.overflow = 'hidden';
    }
    
    async function fetchCurrentCountry() {
      const uid = safeGet('peu_uid');
      if (!uid) return;

      try {
        const r = await sbFetch(`/rest/v1/profiles?select=country,banner_url&id=eq.${uid}`, {
          headers: { 'Accept': 'application/json' }
        });
        const d = await r.json();

        if (d.length) {
          const sel = document.getElementById('ps-country');
          if (sel && d[0].country) sel.value = d[0].country;

          // store current banner for preview
          if (d[0].banner_url) {
            window.currentProfileBanner = d[0].banner_url;
          }
        }
      } catch(e) {}
    }

    function loadCurrentBannerPreview() {
      const preview = document.getElementById('ps-banner-preview');
      const removeBtn = document.getElementById('ps-remove-banner-btn');

      const bannerUrl = currentUser?.bannerUrl || window.currentProfileBanner || null;

      if (bannerUrl) {
        preview.innerHTML = `
          <img src="${bannerUrl}" style="width:100%;height:100%;object-fit:cover" 
               data-fb="Banner failed to load" data-fb-class="text-xs text-slate-500">
          <div class="absolute inset-0 bg-gradient-to-b from-black/10 to-black/30"></div>
          <div class="absolute bottom-1 right-1 text-[9px] px-1.5 py-px bg-black/60 rounded text-white">Current</div>
        `;
        if (removeBtn) removeBtn.classList.remove('hidden');
      } else {
        preview.innerHTML = `
          <div class="absolute inset-0 bg-gradient-to-b from-black/10 to-black/30"></div>
          <div class="relative z-10 text-center">
            <i class="fa-solid fa-image text-slate-400 text-xl mb-1"></i>
            <div class="text-[10px] text-slate-400">Click to upload banner (recommended 1200×300)</div>
          </div>
          <div class="absolute inset-0 bg-black/60 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all">
            <div class="text-xs font-semibold px-3 py-1 bg-white/90 text-black rounded-xl">Change Banner</div>
          </div>
        `;
        if (removeBtn) removeBtn.classList.add('hidden');
      }

      // Update the live profile preview card
      updateProfileBannerPreview(bannerUrl);
    }

    // Live preview for the profile card inside settings
    function updateProfileBannerPreview(bannerUrl) {
      const bannerEl = document.getElementById('preview-banner');
      const avEl = document.getElementById('preview-avatar');
      const nameEl = document.getElementById('preview-username');
      const countryEl = document.getElementById('preview-country');

      if (!bannerEl || !avEl || !nameEl) return;

      if (bannerUrl) {
        bannerEl.style.backgroundImage = `url('${bannerUrl}')`;
        bannerEl.style.backgroundSize = 'cover';
        bannerEl.style.backgroundPosition = 'center';
      } else {
        bannerEl.style.backgroundImage = 'linear-gradient(135deg, #433c6e, #27253a)';
      }

      const initials = (currentUser?.username || '??').substring(0, 2).toUpperCase();
      if (currentUser?.avatarUrl) {
        avEl.innerHTML = `<img src="${escapeHtml(currentUser.avatarUrl)}" alt="" style="width:100%;height:100%;object-fit:cover">`;
      } else {
        avEl.innerHTML = `<span class="font-extrabold text-white">${initials}</span>`;
      }

      nameEl.textContent = currentUser?.username || 'YourName';
      if (countryEl) {
        countryEl.textContent = currentUser?.country ? (FLAGS[currentUser.country] || '') : '';
      }
    }
    
    function closeProfileSettings() {
      const overlay = document.getElementById('profile-modal-overlay');
      overlay.classList.remove('flex');
      overlay.classList.add('hidden');
      document.body.style.overflow = '';

      pendingAvatarFile = null;
      pendingAvatarDataURL = null;
      avatarToRemove = null;
      pendingBannerFile = null;
      pendingBannerDataURL = null;
      bannerToRemove = null;
      document.getElementById('avatar-file-input').value = '';
      document.getElementById('banner-file-input').value = '';
    }
    
    function closeProfileOutside(e) {
      if (e.target.id === 'profile-modal-overlay') closeProfileSettings();
    }
    
    function handleAvatarFile(e) {
      const file = e.target.files[0];
      if (!file) return;

      if (!['image/png','image/jpeg','image/gif','image/webp'].includes(file.type)) {
        setAvMsg('Only PNG, JPG, GIF or WEBP files are allowed.', true);
        return;
      }

      if (file.size > 2 * 1024 * 1024) {
        setAvMsg('File is too large. Maximum 2MB.', true);
        return;
      }

      pendingAvatarFile = file;
      avatarToRemove = null;

      const reader = new FileReader();
      reader.onload = function(ev) {
        pendingAvatarDataURL = ev.target.result;

        const prevEl = document.getElementById('ps-av-preview');
        prevEl.innerHTML = `
          <img src="${pendingAvatarDataURL}" style="width:100%;height:100%;object-fit:cover">
          <div class="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 hover:opacity-100 transition-all">
            <i class="fa-solid fa-camera text-white text-xl"></i>
          </div>
        `;

        document.getElementById('ps-remove-av-btn').classList.remove('hidden');
        setAvMsg('Ready to upload. Click Save Changes.', false);
      };
      reader.readAsDataURL(file);
    }

    // ===================== BANNER HANDLING =====================
    function handleBannerFile(e) {
      const file = e.target.files[0];
      if (!file) return;

      // Banner yuklemek 300+ UP bakiyesi ister (UP harcanmaz). Dosya yuklenmeden
      // once bakiyeyi kontrol et; aksi halde sahipsiz dosya depoda kalir.
      const hasBanner = !!document.querySelector('#ps-banner-preview img');
      if (!hasBanner) {
        const inputEl = e.target;
        feFetch(`${SB_URL}/rest/v1/rpc/fe_up_balance`, {
          method: 'POST',
          headers: { 'apikey': SB_KEY, 'Content-Type': 'application/json' },
          body: '{}'
        }).then(r => r.json()).then(j => {
          if (j && j.ok && j.banner_ok === false) {
            setBannerMsg('Custom banner requires a ' + (j.banner_min_up || 300) + ' UP balance (it is not spent). You have ' +
              (j.bakiye || 0) + ' UP — ' + Math.max(0, (j.banner_min_up || 300) - (j.bakiye || 0)) + ' UP short.', true);
            if (inputEl) inputEl.value = '';
            return;
          }
          acceptBannerFile(file);
        }).catch(() => acceptBannerFile(file));
        return;
      }
      acceptBannerFile(file);
    }

    function acceptBannerFile(file) {
      if (!['image/png','image/jpeg','image/webp'].includes(file.type)) {
        setBannerMsg('Only PNG, JPG or WEBP files are allowed for banner.', true);
        return;
      }

      if (file.size > 5 * 1024 * 1024) {
        setBannerMsg('Banner is too large. Maximum 5MB.', true);
        return;
      }

      pendingBannerFile = file;
      bannerToRemove = null;

      const reader = new FileReader();
      reader.onload = function(ev) {
        pendingBannerDataURL = ev.target.result;

        const preview = document.getElementById('ps-banner-preview');
        preview.innerHTML = `
          <img src="${pendingBannerDataURL}" style="width:100%;height:100%;object-fit:cover" />
          <div class="absolute inset-0 bg-gradient-to-b from-black/10 to-black/30"></div>
          <div class="absolute bottom-1 right-1 text-[9px] px-1.5 py-px bg-black/60 rounded text-white">New Banner</div>
        `;

        const removeBtn = document.getElementById('ps-remove-banner-btn');
        if (removeBtn) removeBtn.classList.remove('hidden');

        setBannerMsg('Banner ready. Click Save Changes.', false);
        updateProfileBannerPreview(pendingBannerDataURL); // live preview
      };
      reader.readAsDataURL(file);
    }

    function removeBanner() {
      const preview = document.getElementById('ps-banner-preview');
      const removeBtn = document.getElementById('ps-remove-banner-btn');

      if (currentUser && currentUser.bannerUrl) {
        bannerToRemove = currentUser.bannerUrl;
      }

      pendingBannerFile = null;
      pendingBannerDataURL = null;

      preview.innerHTML = `
        <div class="absolute inset-0 bg-gradient-to-b from-black/10 to-black/30"></div>
        <div class="relative z-10 text-center">
          <i class="fa-solid fa-image text-slate-400 text-xl mb-1"></i>
          <div class="text-[10px] text-slate-400">Click to upload banner (recommended 1200×300)</div>
        </div>
        <div class="absolute inset-0 bg-black/60 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all">
          <div class="text-xs font-semibold px-3 py-1 bg-white/90 text-black rounded-xl">Change Banner</div>
        </div>
      `;

      if (removeBtn) removeBtn.classList.add('hidden');
      setBannerMsg('Banner will be removed when you save.', false);

      // Update live preview
      updateProfileBannerPreview(null);
    }

    function setBannerMsg(msg, isErr) {
      const el = document.getElementById('banner-upload-msg');
      if (!el) return;
      el.textContent = msg;
      el.style.color = isErr ? '#f87171' : '#4ade80';
    }

    async function uploadBannerToStorage(uid, file) {
      const ext = file.name.split('.').pop().toLowerCase();
      const filename = `banner_${Date.now()}.${ext}`;
      const path = `${uid}/${filename}`;

      const token = await getValidToken();
      if (!token) throw new Error('Session expired. Please sign in again.');

      const uploadUrl = `${SB_URL}/storage/v1/object/${BANNER_BUCKET}/${path}`;
      
      let r = await fetch(uploadUrl, {
        method: 'POST',
        headers: {
          'apikey': SB_KEY,
          'Content-Type': file.type,
          'Authorization': 'Bearer ' + token,
          'x-upsert': 'true'
        },
        body: file
      });

      if (!r.ok && r.status === 409) {
        r = await fetch(uploadUrl, {
          method: 'PUT',
          headers: {
            'apikey': SB_KEY,
            'Content-Type': file.type,
            'Authorization': 'Bearer ' + token
          },
          body: file
        });
      }

      if (!r.ok) {
        const err = await r.json().catch(() => ({}));
        const msg = err.message || '';
        
        if (r.status === 404 || msg.toLowerCase().includes('bucket') || msg.includes('not found')) {
          throw new Error('Banner upload failed (storage issue).');
        }
        
        throw new Error(msg || `Banner upload failed (${r.status}).`);
      }

      return filename;
    }

    async function deleteOldBanner(uid, oldBannerUrl) {
      if (!oldBannerUrl) return;

      const parts = oldBannerUrl.split(`/${BANNER_BUCKET}/${uid}/`);
      if (parts.length < 2) return;

      const filename = parts[1].split('?')[0];
      const path = `${uid}/${filename}`;

      const token = await getValidToken();
      const headers = { 'apikey': SB_KEY };
      if (token) headers['Authorization'] = 'Bearer ' + token;

      try {
        await fetch(`${SB_URL}/storage/v1/object/${BANNER_BUCKET}/${path}`, {
          method: 'DELETE',
          headers
        });
      } catch(e) {
        console.warn('Old banner deletion failed:', e);
      }
    }
    
    function removeAvatar() {
      const initials = (currentUser.username || '?').substring(0, 2).toUpperCase();
      if (currentUser.avatarUrl) avatarToRemove = currentUser.avatarUrl;
      
      pendingAvatarFile = null;
      pendingAvatarDataURL = null;
      
      const prevEl = document.getElementById('ps-av-preview');
      prevEl.innerHTML = `
        <span class="text-3xl font-extrabold text-violet-300">${initials}</span>
        <div class="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 hover:opacity-100 transition-all">
          <i class="fa-solid fa-camera text-white text-xl"></i>
        </div>
      `;
      
      document.getElementById('ps-remove-av-btn').classList.add('hidden');
      setAvMsg('Avatar will be removed when you save.', false);
    }
    
    function setAvMsg(msg, isErr) {
      const el = document.getElementById('av-upload-msg');
      el.textContent = msg;
      el.style.color = isErr ? '#f87171' : '#4ade80';
    }
    
    function onUsernameInput() {
      const hint = document.getElementById('ps-username-hint');
      hint.textContent = 'Min. 4 characters — letters, numbers, underscores only';
      hint.className = 'text-xs text-slate-400 mt-1.5';
    }
    
    async function checkUsernameAvail() {
      const val = document.getElementById('ps-username').value.trim();
      const hint = document.getElementById('ps-username-hint');
      
      if (val.length < 4) {
        hint.textContent = 'Too short. Must be at least 4 characters.';
        hint.className = 'text-xs text-red-300 mt-1.5';
        return;
      }
      
      if (!/^[a-zA-Z0-9_]+$/.test(val)) {
        hint.textContent = 'Only letters, numbers and underscores.';
        hint.className = 'text-xs text-red-300 mt-1.5';
        return;
      }
      
      if (val.toLowerCase() === (currentUser.username || '').toLowerCase()) {
        hint.textContent = 'This is your current username.';
        hint.className = 'text-xs text-slate-300 mt-1.5';
        return;
      }
      
      hint.textContent = 'Checking availability...';
      hint.className = 'text-xs text-slate-300 mt-1.5';
      
      try {
        const r = await fetch(`${SB_URL}/rest/v1/rpc/check_username_available`, {
          method: 'POST',
          headers: { 'apikey': SB_KEY, 'Content-Type': 'application/json' },
          body: JSON.stringify({ username_input: val })
        });
        
        const available = await r.json();
        
        if (available) {
          hint.textContent = '✓ Username is available!';
          hint.className = 'text-xs text-emerald-300 mt-1.5';
        } else {
          hint.textContent = '✗ Username already taken.';
          hint.className = 'text-xs text-red-300 mt-1.5';
        }
      } catch(e) {
        hint.textContent = 'Could not check availability.';
        hint.className = 'text-xs text-red-300 mt-1.5';
      }
    }
    
    async function uploadAvatarToStorage(uid, file) {
      const ext = file.name.split('.').pop().toLowerCase();
      const filename = `avatar_${Date.now()}.${ext}`;
      const path = `${uid}/${filename}`;
      
      document.getElementById('av-progress-wrap').style.display = 'block';
      document.getElementById('av-progress-bar').style.width = '30%';
      
      const token = await getValidToken();
      if (!token) throw new Error('Session expired. Please sign in again.');
      
      let r = await fetch(`${SB_URL}/storage/v1/object/${AVATAR_BUCKET}/${path}`, {
        method: 'POST',
        headers: {
          'apikey': SB_KEY,
          'Content-Type': file.type,
          'Authorization': 'Bearer ' + token,
          'x-upsert': 'true'
        },
        body: file
      });
      
      if (!r.ok && r.status === 409) {
        r = await fetch(`${SB_URL}/storage/v1/object/${AVATAR_BUCKET}/${path}`, {
          method: 'PUT',
          headers: {
            'apikey': SB_KEY,
            'Content-Type': file.type,
            'Authorization': 'Bearer ' + token
          },
          body: file
        });
      }
      
      document.getElementById('av-progress-bar').style.width = '100%';
      
      setTimeout(() => {
        document.getElementById('av-progress-wrap').style.display = 'none';
      }, 550);
      
      if (!r.ok) {
        const err = await r.json().catch(() => ({}));
        throw new Error(err.message || 'Avatar upload failed.');
      }
      
      return filename;
    }
    
    async function deleteOldAvatar(uid, oldAvatarUrl) {
      if (!oldAvatarUrl) return;
      
      const parts = oldAvatarUrl.split(`/${AVATAR_BUCKET}/${uid}/`);
      if (parts.length < 2) return;
      
      const filename = parts[1].split('?')[0];
      const path = `${uid}/${filename}`;
      
      const token = await getValidToken();
      const headers = { 'apikey': SB_KEY };
      if (token) headers['Authorization'] = 'Bearer ' + token;
      
      try {
        await fetch(`${SB_URL}/storage/v1/object/${AVATAR_BUCKET}/${path}`, {
          method: 'DELETE',
          headers
        });
      } catch(e) {
        console.warn('Old avatar deletion failed:', e);
      }
    }
    
    async function saveProfile() {
      const uid = safeGet('peu_uid');
      const newUsername = document.getElementById('ps-username').value.trim();
      const newCountry = document.getElementById('ps-country').value;
      const hint = document.getElementById('ps-username-hint');
      const saveBtn = document.getElementById('ps-save-btn');
      
      if (!uid) {
        setProfileMsg('Session error. Please sign in again.', true);
        return;
      }
      
      if (newUsername.length < 4) {
        hint.textContent = 'Username must be at least 4 characters.';
        hint.className = 'text-xs text-red-300 mt-1.5';
        return;
      }
      
      if (!/^[a-zA-Z0-9_]+$/.test(newUsername)) {
        hint.textContent = 'Only letters, numbers and underscores.';
        hint.className = 'text-xs text-red-300 mt-1.5';
        return;
      }
      
      if (BADWORDS.some(w => newUsername.toLowerCase().includes(w))) {
        hint.textContent = 'Inappropriate username.';
        hint.className = 'text-xs text-red-300 mt-1.5';
        return;
      }
      
      saveBtn.disabled = true;
      saveBtn.innerHTML = 'SAVING...';
      setProfileMsg('', false);
      
      try {
        let newAvatarFilename = null;
        const oldAvatarUrl = currentUser.avatarUrl || null;
        
        if (pendingAvatarFile) {
          setAvMsg('Uploading avatar...', false);
          newAvatarFilename = await uploadAvatarToStorage(uid, pendingAvatarFile);
          setAvMsg('Avatar uploaded successfully!', false);
          
          if (oldAvatarUrl) await deleteOldAvatar(uid, oldAvatarUrl);
        } else if (avatarToRemove) {
          await deleteOldAvatar(uid, avatarToRemove);
          newAvatarFilename = '';
        }
        
        const updates = { country: newCountry };
        
        // Kullanıcı adı artık ücretli ve sunucu tarafında: 250 UP (app_config)
        let usernameChanged = false;
        if (newUsername && newUsername !== currentUser.username) {
          const chkR = await fetch(`${SB_URL}/rest/v1/rpc/check_username_available`, {
            method: 'POST',
            headers: { 'apikey': SB_KEY, 'Content-Type': 'application/json' },
            body: JSON.stringify({ username_input: newUsername })
          });
          const available = await chkR.json();
          if (!available) {
            hint.textContent = 'Username is already taken.';
            hint.className = 'text-xs text-red-300 mt-1.5';
            saveBtn.disabled = false;
            saveBtn.innerHTML = 'SAVE CHANGES';
            return;
          }

          const tokU = await getValidToken();
          const ur = await feFetch(`${SB_URL}/rest/v1/rpc/fe_change_username`, {
            method: 'POST',
            headers: { 'apikey': SB_KEY, 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + tokU },
            body: JSON.stringify({ p_new: newUsername })
          });
          const uj = await ur.json().catch(() => ({}));
          if (!uj || !uj.ok) {
            const map = {
              kisa: 'Kullanıcı adı en az 3 karakter olmalı.',
              uzun: 'Kullanıcı adı en fazla 20 karakter olabilir.',
              gecersiz_karakter: 'Sadece harf, rakam ve alt çizgi kullan.',
              ayni: 'Bu zaten mevcut kullanıcı adın.',
              alinmis: 'Bu kullanıcı adı alınmış.',
              ayrilmis_isim: 'Bu isim ayrılmış.',
              bekle: 'İsim değişikliği için ' + (uj.kalan_dk || 1) + ' dakika bekle (24 saatte bir).',
              yetersiz_up: 'Yetersiz UP — isim değişikliği 250 UP. Eksik: ' + (uj.eksik || 0) + ' UP.',
              no_auth: 'Oturum bulunamadı, tekrar giriş yap.'
            };
            const m = map[uj.reason] || 'Kullanıcı adı değiştirilemedi.';
            hint.textContent = m;
            hint.className = 'text-xs text-red-300 mt-1.5';
            setProfileMsg(m, true);
            saveBtn.disabled = false;
            saveBtn.innerHTML = 'SAVE CHANGES';
            return;
          }
          usernameChanged = true;
          currentUser.username = uj.username;
          safeSet('peu_user', uj.username);
          showToast('Kullanıcı adı değişti — ' + (uj.ucret || 250) + ' UP harcandı. Kalan: ' + uj.bakiye + ' UP', 'ok');
        }
        
      if (pendingAvatarFile && newAvatarFilename) {
        updates.avatar_url = newAvatarFilename;
      } else if (avatarToRemove) {
        updates.avatar_url = null;
      }

      // Banner handling
      let newBannerFilename = null;
      const oldBannerUrl = currentUser.bannerUrl || null;

      if (pendingBannerFile) {
        setBannerMsg('Uploading banner...', false);
        newBannerFilename = await uploadBannerToStorage(uid, pendingBannerFile);
        setBannerMsg('Banner uploaded!', false);

        if (oldBannerUrl) await deleteOldBanner(uid, oldBannerUrl);
      } else if (bannerToRemove) {
        await deleteOldBanner(uid, bannerToRemove);
        newBannerFilename = '';
      }

      if (pendingBannerFile && newBannerFilename) {
        updates.banner_url = newBannerFilename;
      } else if (bannerToRemove) {
        updates.banner_url = null;
      }

      const token = await getValidToken();
      if (!token) {
        setProfileMsg('Session expired. Please sign in again.', true);
        return;
      }

      // profiles tablosunda UPDATE yetkisi yok — kaydetme RPC üzerinden yapılır.
      const r = await feFetch(`${SB_URL}/rest/v1/rpc/fe_profile_save`, {
        method: 'POST',
        headers: {
          'apikey': SB_KEY,
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + token
        },
        body: JSON.stringify({
          p_country: updates.country || null,
          p_avatar: (pendingAvatarFile && newAvatarFilename) ? newAvatarFilename : null,
          p_banner: (pendingBannerFile && newBannerFilename) ? newBannerFilename : null,
          p_clear_avatar: !!avatarToRemove,
          p_clear_banner: !!bannerToRemove
        })
      });

        const saved = await r.json().catch(() => ({ ok: r.ok }));
        if (!r.ok || (saved && saved.ok === false)) {
          const reason = (saved && saved.reason) || '';
          const map = {
            banner_up_gerekli: 'Custom banner requires a balance of ' + ((saved && saved.gerekli) || 300) +
              ' UP (not spent). You have ' + ((saved && saved.bakiye) || 0) + ' UP — ' +
              ((saved && saved.eksik) || 0) + ' UP short.',
            ulke_uzun: 'Country name is too long.',
            no_auth: 'Session expired — sign in again.'
          };
          const msg = map[reason] || ('Profile update failed' + (reason ? ' (' + reason + ')' : '') + '.');
          setProfileMsg(msg, true);
          saveBtn.disabled = false;
          saveBtn.innerHTML = 'SAVE CHANGES';
          return;
        }
        
        if (pendingAvatarFile && newAvatarFilename) {
          const newUrl = getAvatarUrl(uid, newAvatarFilename);
          currentUser.avatarUrl = newUrl;
          safeSet('peu_avatar', newUrl);
        } else if (avatarToRemove) {
          currentUser.avatarUrl = null;
          safeRemove('peu_avatar');
        }

        // Banner state update
        if (pendingBannerFile && newBannerFilename) {
          const newBannerUrl = getBannerUrl(uid, newBannerFilename);
          currentUser.bannerUrl = newBannerUrl;
          safeSet('peu_banner', newBannerUrl);
        } else if (bannerToRemove) {
          currentUser.bannerUrl = null;
          safeRemove('peu_banner');
        }

        setLoggedIn(currentUser.username, currentUser.email, currentUser.avatarUrl, currentUser.bannerUrl);
        setProfileMsg('Profile updated successfully!', false);
        showToast('Profile updated!', 'ok');
        
        pendingAvatarFile = null;
        pendingAvatarDataURL = null;
        avatarToRemove = null;
        
        document.getElementById('avatar-file-input').value = '';
        
        setTimeout(() => {
          closeProfileSettings();
        }, 1400);
        
      } catch(e) {
        let msg = e.message || 'Unknown error';
        if (msg.toLowerCase().includes('row-level security') || msg.includes('violates row-level')) {
          msg = 'Permission denied. Make sure you only edit your own profile.';
        }
        setProfileMsg('Error: ' + msg, true);
        console.error('saveProfile error:', e);
      } finally {
        saveBtn.disabled = false;
        saveBtn.innerHTML = 'SAVE CHANGES';
      }
    }
    
    function setProfileMsg(msg, isErr) {
      const el = document.getElementById('ps-msg');
      el.textContent = msg;
      el.style.color = isErr ? '#f87171' : '#4ade80';
    }
    
    // ===================== LEADERBOARD =====================
    // Rewritten: country filter, sorting, pagination, mobile layout, escaping.
    //
    // State lives in one object so filters, sorting and paging can be combined,
    // restored from the URL and re-applied after every background refresh.
    const LB_PER_PAGE = 25;

    let lbState = {
      time: 'all',        // all | week | today
      country: 'all',     // country name from the profile data
      q: '',              // search query
      sort: 'rank',       // rank | level | acc | songs
      page: 1
    };

    // --- helpers -----------------------------------------------------------

    // Usernames, badges and countries are user-controlled: never inject raw.
    function escapeHtml(value) {
      return String(value == null ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function lbRows() {
      return currentLBTab === 'score' ? (allData || []) : (achData || []);
    }

    function lbPlayerId(p) {
      return p.id || p.player_id || '';
    }

    function lbScore(p) {
      return currentLBTab === 'score' ? parseFloat(p.ultra_points || 0) : (p.achievement_count || 0);
    }

    // Global rank is assigned once, on the full data set, so a filtered or
    // searched row still shows the player's real position in the world.
    function lbAssignRanks(rows) {
      rows.forEach(function (p, i) { p._rank = i + 1; });
      return rows;
    }

    function lbFiltersActive() {
      return lbState.time !== 'all' || lbState.country !== 'all' || !!lbState.q || lbState.sort !== 'rank';
    }

    function lbFiltered() {
      let data = lbRows().slice();

      if (lbState.time !== 'all') {
        const since = lbState.time === 'today'
          ? (function () { const d = new Date(); d.setHours(0, 0, 0, 0); return d; })()
          : new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
        data = data.filter(function (p) {
          const stamp = p.updated_at || p.last_unlock_at;
          return stamp && new Date(stamp) >= since;
        });
      }

      // Country only exists on the score board; on achievements the filter is
      // hidden, and applying it there would empty the table.
      if (lbState.country !== 'all' && currentLBTab === 'score') {
        data = data.filter(function (p) { return (p.country || 'Other') === lbState.country; });
      }

      if (lbState.q) {
        const q = lbState.q.toLowerCase();
        data = data.filter(function (p) { return (p.username || '').toLowerCase().includes(q); });
      }

      if (lbState.sort === 'level')      data.sort(function (a, b) { return (b.level || 0) - (a.level || 0); });
      else if (lbState.sort === 'acc')   data.sort(function (a, b) { return parseFloat(b.best_accuracy || 0) - parseFloat(a.best_accuracy || 0); });
      else if (lbState.sort === 'songs') data.sort(function (a, b) { return (b.songs_played || 0) - (a.songs_played || 0); });

      return data;
    }

    // --- URL sync (deep-linkable filters) ----------------------------------

    function lbSyncUrl() {
      // Only ever rewrite the URL while the leaderboard route is showing.
      if ((window.location.hash || '').indexOf('#/leaderboard') !== 0) return;
      const params = [];
      if (currentLBTab !== 'score') params.push('tab=' + currentLBTab);
      if (lbState.country !== 'all') params.push('country=' + encodeURIComponent(lbState.country));
      if (lbState.time !== 'all') params.push('time=' + lbState.time);
      if (lbState.sort !== 'rank') params.push('sort=' + lbState.sort);
      if (lbState.q) params.push('q=' + encodeURIComponent(lbState.q));
      if (lbState.page > 1) params.push('page=' + lbState.page);

      const hash = '#/leaderboard' + (params.length ? '?' + params.join('&') : '');
      // replaceState avoids a hashchange (which would scroll the page to top).
      try { history.replaceState(null, '', hash); } catch (e) {}
    }

    let lbUrlRead = false;

    // Idempotent: the first render (whichever it is) restores state from the URL.
    function lbEnsureUrlState() {
      if (lbUrlRead) return;
      lbUrlRead = true;
      lbReadUrl();
      lbApplyUrlToControls();
    }

    function lbReadUrl() {
      // The URL is the source of truth: anything it does not mention goes back
      // to its default, so navigating to a bare #/leaderboard really is unfiltered.
      lbState.country = 'all';
      lbState.time = 'all';
      lbState.sort = 'rank';
      lbState.q = '';
      lbState.page = 1;
      currentFilter = 'all';
      currentLBTab = 'score';

      const raw = (window.location.hash || '').split('?')[1];
      if (!raw) return;
      const params = new URLSearchParams(raw);
      if (params.get('tab') === 'achievements') currentLBTab = 'achievements';
      if (params.get('country')) lbState.country = params.get('country');
      if (params.get('time')) lbState.time = params.get('time');
      if (params.get('sort')) lbState.sort = params.get('sort');
      if (params.get('q')) lbState.q = params.get('q');
      if (params.get('page')) lbState.page = Math.max(1, parseInt(params.get('page'), 10) || 1);
    }

    // --- loading / error / empty states ------------------------------------

    function lbSkeleton(rows) {
      let html = '';
      for (let i = 0; i < rows; i++) {
        html += '<div class="flex items-center gap-3 px-3 py-2.5"><div class="skeleton w-5 h-3 rounded"></div>' +
                '<div class="skeleton w-9 h-9 rounded-2xl"></div><div class="skeleton h-3 rounded flex-1 max-w-[160px]"></div>' +
                '<div class="skeleton h-3 w-12 rounded ml-auto"></div></div>';
      }
      return html;
    }

    function showLBLoading() {
      const loading = document.getElementById('lb-loading');
      const table = document.getElementById('lb-table');
      const empty = document.getElementById('lb-empty');
      const pager = document.getElementById('lb-pager');
      if (table) table.style.display = 'none';
      if (empty) empty.style.display = 'none';
      if (pager) pager.style.display = 'none';
      if (loading) {
        loading.style.display = 'block';
        loading.innerHTML = '<div class="space-y-1" role="status" aria-live="polite">' +
          '<span class="sr-only">Loading leaderboard…</span>' + lbSkeleton(8) + '</div>';
      }
    }

    function showLBError(message, retryFn, detail) {
      const loading = document.getElementById('lb-loading');
      const table = document.getElementById('lb-table');
      const empty = document.getElementById('lb-empty');
      const pager = document.getElementById('lb-pager');
      if (table) table.style.display = 'none';
      if (empty) empty.style.display = 'none';
      if (pager) pager.style.display = 'none';
      if (!loading) return;

      loading.style.display = 'block';
      loading.innerHTML = `
        <div class="text-center py-8">
          <div class="mx-auto w-11 h-11 rounded-2xl bg-red-500/10 text-red-300 flex items-center justify-center mb-3">
            <i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>
          </div>
          <div class="text-sm font-semibold text-slate-200">${escapeHtml(message)}</div>
          <div class="text-xs text-slate-400 mt-1 max-w-sm mx-auto">${escapeHtml(detail || 'The ranking service is unreachable right now. Your scores are safe — nothing was lost.')}</div>
          <button class="retry-lb-btn mt-4 px-4 py-2 text-xs font-semibold border border-white/10 hover:bg-white/10 transition-colors rounded-2xl bg-white/5 text-white">
            <i class="fa-solid fa-redo mr-1 text-[10px]" aria-hidden="true"></i> Try again
          </button>
        </div>
      `;
      const btn = loading.querySelector('.retry-lb-btn');
      if (btn && typeof retryFn === 'function') {
        btn.onclick = function () { showLBLoading(); retryFn(); };
      }
    }

    function lbEmptyState() {
      const empty = document.getElementById('lb-empty');
      if (!empty) return;
      const filtered = lbFiltersActive();
      empty.style.display = 'flex';
      empty.innerHTML = filtered
        ? `<div class="text-center">
             <div class="text-sm font-semibold text-slate-200">No players match these filters</div>
             <div class="text-xs text-slate-400 mt-1">Try a different country, time range or search term.</div>
             <button type="button" data-act="lb-reset-filters" class="mt-4 px-4 py-2 text-xs font-semibold border border-white/10 hover:bg-white/10 transition-colors rounded-2xl bg-white/5 text-white">Clear filters</button>
           </div>`
        : `<div class="text-center">
             <div class="text-sm font-semibold text-slate-200">No players yet</div>
             <div class="text-xs text-slate-400 mt-1">Be the first to submit a score — play a song with your account signed in.</div>
           </div>`;
    }

    // --- tabs ---------------------------------------------------------------

    // The tabs are .TabButton elements: the visible "selected" state is the
    // .active class (violet). The old Tailwind toggles below are kept so any
    // older markup/CSS still behaves, but .active is what people actually see.
    function lbSetTabVisual(tab) {
      const score = document.getElementById('lb-tab-score');
      const ach = document.getElementById('lb-tab-achievements');
      [[score, tab === 'score'], [ach, tab === 'achievements']].forEach(function (pair) {
        const el = pair[0], on = pair[1];
        if (!el) return;
        el.classList.toggle('active', on);
        el.classList.toggle('bg-white/10', on);
        el.classList.toggle('text-white', on);
        el.classList.toggle('text-slate-400', !on);
        el.setAttribute('aria-selected', on ? 'true' : 'false');
      });
    }

    function switchLBTab(tab) {
      currentLBTab = tab;
      lbState.page = 1;
      lbSetTabVisual(tab);

      // Accuracy/songs only exist on the score board (hidden *and* disabled,
      // because Safari ignores display:none on <option>).
      document.querySelectorAll('[data-score-only]').forEach(function (el) {
        el.style.display = tab === 'score' ? (el.getAttribute('data-score-display') || '') : 'none';
        if ('disabled' in el) el.disabled = tab !== 'score';
      });
      if (tab !== 'score' && (lbState.sort === 'acc' || lbState.sort === 'songs')) {
        lbState.sort = 'rank';
        const sortEl = document.getElementById('lb-sort');
        if (sortEl) sortEl.value = 'rank';
      }

      if (document.getElementById('lb-country')) lbBuildCountryFilter();
      if (tab === 'score') {
        if (allData.length) { lbRenderAll(); } else { fetchLB(); }
      } else {
        if (achData.length) { lbRenderAll(); } else { fetchAchievementLB(); }
      }
      lbSyncUrl();
    }

    // --- filter controls (called from markup) -------------------------------

    function setFilter(f, btn) {
      lbState.time = f;
      currentFilter = f;
      lbState.page = 1;
      document.querySelectorAll('.filter-btn').forEach(function (b) {
        const on = b === btn;
        b.classList.toggle('active', on);
        b.classList.toggle('bg-white/5', on);
        b.classList.toggle('text-white', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      lbRenderAll();
    }

    function setLBCountry(country) {
      lbState.country = country || 'all';
      lbState.page = 1;
      const select = document.getElementById('lb-country');
      if (select && select.value !== lbState.country) select.value = lbState.country;
      lbRenderAll();
    }

    function setLBSort(sort) {
      if (sort === 'accuracy') sort = 'acc';        // old value kept working
      lbState.sort = sort || 'rank';
      lbState.page = 1;
      lbRenderAll();
    }

    function lbSearch(value) {
      lbState.q = (value || '').trim();
      lbState.page = 1;
      lbRenderAll();
    }

    // Kept for backwards compatibility with the old inline handler.
    function filterTable() {
      const el = document.getElementById('lb-search');
      lbSearch(el ? el.value : '');
    }

    // The "Clear" button next to the search box. These two used to be inline
    // onclick handlers pointing at functions that were never defined, so the
    // buttons threw ReferenceError on click.
    function clearLBSearch() {
      const el = document.getElementById('lb-search');
      if (el) el.value = '';
      lbSearch('');
    }

    // "Clear filters" in the active-filter strip (keeps the tab, drops chips).
    function clearLBFilters() {
      lbResetFilters();
    }

    function lbResetFilters() {
      lbState.time = 'all';
      lbState.country = 'all';
      lbState.q = '';
      lbState.sort = 'rank';
      lbState.page = 1;
      currentFilter = 'all';

      const search = document.getElementById('lb-search');
      if (search) search.value = '';
      const select = document.getElementById('lb-country');
      if (select) select.value = 'all';
      const sort = document.getElementById('lb-sort');
      if (sort) sort.value = 'rank';
      document.querySelectorAll('.filter-btn').forEach(function (b, i) {
        b.classList.toggle('active', i === 0);
        b.classList.toggle('bg-white/5', i === 0);
        b.classList.toggle('text-white', i === 0);
      });
      lbRenderAll();
    }

    function lbGoToPage(page) {
      lbState.page = Math.max(1, page);
      lbRenderAll();
      const anchor = document.getElementById('lb-table-top');
      if (anchor) anchor.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    // Mirrors state restored from the URL back into the filter controls.
    function lbApplyUrlToControls() {
      const search = document.getElementById('lb-search');
      if (search) search.value = lbState.q;

      const sort = document.getElementById('lb-sort');
      if (sort) sort.value = lbState.sort;

      currentFilter = lbState.time;
      document.querySelectorAll('.filter-btn').forEach(function (b, i) {
        const on = ['all', 'week', 'today'][i] === lbState.time;
        b.classList.toggle('active', on);
        b.classList.toggle('bg-white/5', on);
        b.classList.toggle('text-white', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });

      lbSetTabVisual(currentLBTab);
    }

    // --- country UI ---------------------------------------------------------

    function lbBuildCountryFilter() {
      lbEnsureUrlState();
      const select = document.getElementById('lb-country');
      if (!select) return;

      // achievement_leaderboard has no country column, so building the list
      // from the active tab wiped it down to "Other" whenever that tab loaded.
      const source = (allData && allData.length) ? allData : lbRows();
      const counts = {};
      source.forEach(function (p) {
        const c = p.country || 'Other';
        counts[c] = (counts[c] || 0) + 1;
      });

      // "Unknown"/"Other" are placeholders, not countries: keep them selectable
      // but always at the bottom of the list.
      const PLACEHOLDER = { 'Unknown': 1, 'Other': 1, '': 1 };
      const names = Object.keys(counts).sort(function (a, b) {
        const pa = PLACEHOLDER[a] ? 1 : 0, pb = PLACEHOLDER[b] ? 1 : 0;
        if (pa !== pb) return pa - pb;
        return counts[b] - counts[a] || a.localeCompare(b);
      });

      const total = source.length;
      let html = `<option value="all">🌍 All countries (${total})</option>`;
      names.forEach(function (c) {
        html += `<option value="${escapeHtml(c)}">${FLAGS[c] || '🌍'} ${escapeHtml(c)} (${counts[c]})</option>`;
      });
      select.innerHTML = html;

      // A country from the URL that nobody plays from any more: fall back.
      if (lbState.country !== 'all' && !counts[lbState.country]) lbState.country = 'all';
      if (lbState.country !== 'all') lbState.page = Math.max(1, lbState.page);
      select.value = lbState.country;

      lbRenderCountryChips(counts);
    }

    // Compact "top countries" strip — doubles as a one-tap filter.
    function lbRenderCountryChips(counts) {
      const wrap = document.getElementById('lb-country-chips');
      if (!wrap) return;

      const PLACEHOLDER = { 'Unknown': 1, 'Other': 1, '': 1 };
      const names = Object.keys(counts)
        .filter(function (c) { return !PLACEHOLDER[c]; })     // no "Unknown 189" chip
        .sort(function (a, b) { return counts[b] - counts[a]; })
        .slice(0, 6);
      if (names.length < 2) { wrap.innerHTML = ''; return; }

      const myCountry = currentUser && currentUser.country;
      if (myCountry && counts[myCountry] && names.indexOf(myCountry) === -1) {
        names.pop();
        names.push(myCountry);
      }

      wrap.innerHTML = names.map(function (c) {
        const on = lbState.country === c;
        return `<button type="button" data-act="lb-country-chip" data-arg="${escapeHtml(c)}"
          class="px-3 py-1.5 text-xs font-semibold rounded-3xl border transition-colors ${on ? 'border-violet-400/50 bg-violet-500/15 text-violet-200' : 'border-white/10 text-slate-300 hover:bg-white/5'}"
          aria-pressed="${on}">
          <span class="mr-1">${FLAGS[c] || '🌍'}</span>${escapeHtml(c)}
          <span class="text-slate-500 ml-1">${counts[c]}</span>
        </button>`;
      }).join('');
    }

    // --- stats row ----------------------------------------------------------

    function updateStatsRow(data) {
      const players = document.getElementById('lb-p');
      const songs = document.getElementById('lb-s');
      const top = document.getElementById('lb-t');
      if (!players) return;

      players.textContent = data.length.toLocaleString();
      songs.textContent = data.reduce(function (a, p) { return a + (p.songs_played || 0); }, 0).toLocaleString();
      top.textContent = data.length ? formatUP(data[0].ultra_points) : '—';

      document.getElementById('lb-s-label').textContent = 'SONGS PLAYED';
      document.getElementById('lb-t-label').textContent = 'TOP ULTRA PTS';
    }

    function updateAchStats(data) {
      document.getElementById('lb-p').textContent = data.length.toLocaleString();
      document.getElementById('lb-s').textContent = data.reduce(function (a, p) { return a + (p.achievement_count || 0); }, 0).toLocaleString();
      document.getElementById('lb-t').textContent = data.length ? (data[0].achievement_count || 0) : '—';
      document.getElementById('lb-s-label').textContent = 'TOTAL UNLOCKED';
      document.getElementById('lb-t-label').textContent = 'TOP PLAYER';
    }

    function getAchTier(count) {
      if (count >= 50) return { label: 'MASTER', cls: 'bg-amber-800/30 text-amber-300' };
      if (count >= 25) return { label: 'VETERAN', cls: 'bg-violet-700/30 text-violet-300' };
      if (count >= 10) return { label: 'SKILLED', cls: 'bg-emerald-700/30 text-emerald-300' };
      return { label: '', cls: 'bg-white/5 text-slate-300' };
    }

    // --- podium -------------------------------------------------------------

    function lbAvatarHtml(p, size) {
      const init = escapeHtml((p.username || '?').substring(0, 2).toUpperCase());
      const id = lbPlayerId(p);
      let inner;
      if (p.avatar_url && id) {
        inner = `<img src="${escapeHtml(getAvatarUrl(id, p.avatar_url))}" alt="" loading="lazy"
                      style="width:100%;height:100%;object-fit:cover"
                      data-fb="${init}">`;
      } else {
        inner = init;
      }
      // mağazadan kuşanılan çerçeve
      if (p && p.equipped_frame) {
        return `<span class="fe-av-ring fe-ring-${escapeHtml(p.equipped_frame)}" style="width:100%;height:100%">${inner}</span>`;
      }
      return inner;
    }

    function profileHref(username){
      if(!username) return '#/leaderboard';
      return '#/u/' + encodeURIComponent(username);
    }
    function usernameLinkHtml(username, cls, colorSlug){
      var safe = escapeHtml(username || 'Unknown');
      var href = profileHref(username);
      var nc = (window.FE_COS && colorSlug) ? window.FE_COS.nameColor(colorSlug) : '';
      var c = cls || 'font-medium truncate hover:text-violet-300 hover:underline underline-offset-2 transition-colors';
      var st = nc ? ' style="color:' + nc + '"' : '';
      return '<a href="' + href + '" class="' + c + '"' + st + ' title="View profile: ' + safe + '">' + safe + '</a>';
    }

    function renderPodium(data) {
      // support both old IDs (podium/pod1) and new IDs (lb-podium/lb-pod-1) used in sniro light theme
      const podium = document.getElementById('podium') || document.getElementById('lb-podium');
      if (!podium) return;
      if (!data || !data.length) { podium.style.display = 'none'; return; }
      podium.style.display = 'grid';

      const isScore = currentLBTab === 'score';

      [1, 2, 3].forEach(function (n) {
        const card = document.getElementById('pod' + n) || document.getElementById('lb-pod-' + n);
        const p = data[n - 1];
        if (!card) return;
        if (!p) { card.style.display = 'none'; return; }
        card.style.display = '';

        var avEl = document.getElementById('pod' + n + '-av');
        if (avEl) {
          avEl.innerHTML = lbAvatarHtml(p, 56);
          avEl.style.cursor = 'pointer';
          avEl.onclick = (function(u){ return function(){ window.location.hash = profileHref(u); }; })(p.username);
          // also make sure avatar is visible: wrap with link style
          avEl.title = 'View ' + (p.username||'') + '\'s profile';
        }

        var nameEl = document.getElementById('pod' + n + '-name');
        if (nameEl) {
          nameEl.innerHTML = usernameLinkHtml(p.username, 'font-extrabold text-sm hover:text-violet-300 transition-colors');
        }

        var flagEl = document.getElementById('pod' + n + '-flag');
        var scoreEl = document.getElementById('pod' + n + '-score');
        var metaEl = document.getElementById('pod' + n + '-meta');

        // New theme only has pod1-flag/score, pod2/3 just have meta. Be tolerant.
        if (isScore) {
          var flag = FLAGS[p.country] || '🌍';
          var score = formatUP(p.ultra_points);
          var meta = 'Lv.'+(p.level||1)+' \u2022 '+parseFloat(p.best_accuracy||0).toFixed(1)+'%';
          if (flagEl) { flagEl.textContent = flag; flagEl.title = p.country||''; }
          if (scoreEl) scoreEl.textContent = score;
          if (metaEl) {
            // if flag/score missing (pod2/3 in new theme), merge them into meta
            if (!flagEl || !scoreEl) metaEl.textContent = flag+' '+score+' \u2022 '+meta;
            else metaEl.textContent = meta;
          }
        } else {
          var tier = getAchTier(p.achievement_count);
          var achScore = (p.achievement_count||0)+' Ach';
          var achMeta = tier.label ? 'Lv.'+(p.level||1)+' \u2022 '+tier.label : 'Lv.'+(p.level||1);
          if (flagEl) flagEl.textContent = '\u2B50';
          if (scoreEl) scoreEl.textContent = achScore;
          if (metaEl) {
            if (!flagEl || !scoreEl) metaEl.textContent = '\u2B50 '+achScore+' \u2022 '+achMeta;
            else metaEl.textContent = achMeta;
          }
        }
      });
    }

    function renderAchPodium(data) { renderPodium(data); }

    // --- table --------------------------------------------------------------

    function lbRankCell(rank) {
      if (rank === 1) return '<span class="text-base" title="1st">🥇</span>';
      if (rank === 2) return '<span class="text-base" title="2nd">🥈</span>';
      if (rank === 3) return '<span class="text-base" title="3rd">🥉</span>';
      const cls = rank <= 10 ? 'text-violet-300' : 'text-slate-400';
      return `<span class="font-extrabold text-xs ${cls}">${rank}</span>`;
    }

    function lbScoreRow(p, me) {
      const flag = FLAGS[p.country] || '🌍';
      const acc = parseFloat(p.best_accuracy || 0).toFixed(1);
      const accCls = acc >= 99 ? 'text-amber-300' : acc >= 95 ? 'text-emerald-300' : acc >= 85 ? 'text-violet-300' : 'text-slate-300';
      const roleCls = getRoleCls(p.role);
      const badge = (p.badge && p.role !== 'player')
        ? `<span class="px-1.5 py-px text-[10px] font-extrabold rounded-xl ${roleCls}">${escapeHtml(p.badge)}</span>` : '';
      const isMe = me && lbPlayerId(p) === me;

      return `
        <tr class="${isMe ? 'bg-[#1e1b4b]' : ''}">
          <td class="px-2 sm:px-3 py-[9px] align-middle">${lbRankCell(p._rank)}</td>
          <td class="px-2 sm:px-3 py-[9px]">
            <div class="flex items-center gap-x-3 min-w-0">
              <a href="${profileHref(p.username)}" class="w-9 h-9 flex-shrink-0 rounded-2xl overflow-hidden bg-[#27253a] flex items-center justify-center text-sm font-extrabold border border-white/10 hover:border-violet-500/40 transition-colors">${lbAvatarHtml(p)}</a>
              <div class="min-w-0">
                <div class="flex items-center gap-1.5 min-w-0">
                  ${usernameLinkHtml(p.username, null, p.name_color)}
                  ${isMe ? '<span class="text-[10px] font-bold text-violet-300 flex-shrink-0">YOU</span>' : ''}
                  ${badge}
                </div>
                <div class="sm:hidden lb-mobile-meta text-[11px] text-slate-400 mt-0.5">
                  <span title="${escapeHtml(p.country || '')}">${flag}</span> · Lv.${p.level || 1} · ${acc}%
                </div>
              </div>
            </div>
          </td>
          <td class="hidden sm:table-cell px-3 py-[9px]"><span class="text-lg" title="${escapeHtml(p.country || '')}">${flag}</span></td>
          <td class="hidden sm:table-cell px-3 py-[9px]"><span class="px-2.5 py-px text-xs font-bold bg-white/5 rounded-[2rem]">Lv.${p.level || 1}</span></td>
          <td class="px-2 sm:px-3 py-[9px] text-right sm:text-left"><span class="font-semibold text-sm text-violet-200">${formatUP(p.ultra_points)}</span></td>
          <td class="hidden md:table-cell px-3 py-[9px]"><span class="${accCls} font-bold text-xs">${acc}%</span></td>
          <td class="hidden md:table-cell px-3 py-[9px]"><span class="text-xs font-medium">${p.songs_played || 0}</span></td>
        </tr>`;
    }

    function lbAchRow(p, me) {
      const tier = getAchTier(p.achievement_count);
      const isMe = me && lbPlayerId(p) === me;
      const lastDate = p.last_unlock_at
        ? new Date(p.last_unlock_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '—';

      return `
        <tr class="${isMe ? 'bg-[#1e1b4b]' : ''}">
          <td class="px-2 sm:px-3 py-[9px] align-middle">${lbRankCell(p._rank)}</td>
          <td class="px-2 sm:px-3 py-[9px]">
            <div class="flex items-center gap-x-3 min-w-0">
              <a href="${profileHref(p.username)}" class="w-9 h-9 flex-shrink-0 rounded-2xl overflow-hidden bg-[#27253a] flex items-center justify-center text-sm font-extrabold border border-white/10 hover:border-violet-500/40 transition-colors">${lbAvatarHtml(p)}</a>
              <div class="min-w-0">
                <div class="flex items-center gap-1.5">
                  ${usernameLinkHtml(p.username, null, p.name_color)}
                  ${isMe ? '<span class="text-[10px] font-bold text-violet-300">YOU</span>' : ''}
                </div>
                <div class="sm:hidden lb-mobile-meta text-[11px] text-slate-400 mt-0.5">Lv.${p.level || 1}${tier.label ? ' · ' + tier.label : ''}</div>
              </div>
            </div>
          </td>
          <td class="hidden sm:table-cell px-3 py-[9px]"><span class="px-2.5 py-px text-xs font-bold bg-white/5 rounded-[2rem]">Lv.${p.level || 1}</span></td>
          <td class="px-2 sm:px-3 py-[9px] text-right sm:text-left"><span class="font-semibold text-sm">⭐ ${p.achievement_count || 0}</span></td>
          <td class="hidden sm:table-cell px-3 py-[9px]">${tier.label ? `<span class="px-2 py-px text-[11px] rounded-xl ${tier.cls}">${tier.label}</span>` : ''}</td>
          <td class="hidden md:table-cell px-3 py-[9px]"><span class="text-xs text-slate-400">${lastDate}</span></td>
        </tr>`;
    }

    function lbRenderHead() {
      const thead = document.getElementById('lb-thead');
      if (!thead) return;
      const th = 'px-2 sm:px-3 py-[7px] font-semibold text-[10px] tracking-[.5px] uppercase text-slate-400';
      thead.innerHTML = currentLBTab === 'score'
        ? `<th class="${th} w-10">#</th>
           <th class="${th}">Player</th>
           <th class="${th} hidden sm:table-cell w-12">Country</th>
           <th class="${th} hidden sm:table-cell">Level</th>
           <th class="${th} text-right sm:text-left">Ultra Pts</th>
           <th class="${th} hidden md:table-cell">Acc</th>
           <th class="${th} hidden md:table-cell">Songs</th>`
        : `<th class="${th} w-10">#</th>
           <th class="${th}">Player</th>
           <th class="${th} hidden sm:table-cell">Level</th>
           <th class="${th} text-right sm:text-left">Achievements</th>
           <th class="${th} hidden sm:table-cell">Tier</th>
           <th class="${th} hidden md:table-cell">Last unlock</th>`;
    }

    function lbRenderPager(totalRows, from, to) {
      const pager = document.getElementById('lb-pager');
      if (!pager) return;

      const pages = Math.ceil(totalRows / LB_PER_PAGE);
      if (totalRows === 0) { pager.style.display = 'none'; return; }
      pager.style.display = 'flex';

      const counter = document.getElementById('lb-count');
      if (counter) {
        counter.textContent = `Showing ${from}–${to} of ${totalRows.toLocaleString()} player${totalRows === 1 ? '' : 's'}`;
      }

      const nav = document.getElementById('lb-pages');
      if (!nav) return;
      if (pages <= 1) { nav.innerHTML = ''; return; }

      const page = lbState.page;
      const btn = function (label, target, opts) {
        opts = opts || {};
        if (opts.disabled) {
          return `<span class="px-3 py-1.5 text-xs text-slate-600 select-none">${label}</span>`;
        }
        const active = opts.active;
        return `<button type="button" data-act="lb-page" data-arg="${target}" ${active ? 'aria-current="page"' : ''}
          class="px-3 py-1.5 text-xs font-semibold rounded-2xl border transition-colors ${active
            ? 'border-violet-400/50 bg-violet-500/15 text-violet-200'
            : 'border-white/10 text-slate-300 hover:bg-white/5'}">${label}</button>`;
      };

      // Window of page numbers around the current page.
      const nums = [];
      const first = Math.max(1, Math.min(page - 2, pages - 4));
      const last = Math.min(pages, Math.max(page + 2, 5));
      for (let i = first; i <= last; i++) nums.push(i);

      let html = btn('‹ Prev', page - 1, { disabled: page === 1 });
      if (first > 1) html += btn('1', 1) + '<span class="px-1 text-slate-600">…</span>';
      nums.forEach(function (n) { html += btn(String(n), n, { active: n === page }); });
      if (last < pages) html += '<span class="px-1 text-slate-600">…</span>' + btn(String(pages), pages);
      html += btn('Next ›', page + 1, { disabled: page === pages });

      nav.innerHTML = html;
    }

    // Master render: filters -> stats -> podium -> rows -> pager.
    function lbRenderAll() {
      lbEnsureUrlState();
      const loading = document.getElementById('lb-loading');
      const table = document.getElementById('lb-table');
      const empty = document.getElementById('lb-empty');
      const tbody = document.getElementById('lb-body');
      if (!table || !tbody) return;

      if (loading) loading.style.display = 'none';

      const isScore = currentLBTab === 'score';
      if (isScore) updateStatsRow(allData); else updateAchStats(achData);

      const data = lbFiltered();
      const filtersOn = lbFiltersActive();

      // Podium only makes sense for the unfiltered top 3.
      const podium = document.getElementById('podium') || document.getElementById('lb-podium');
      const showPodium = !filtersOn && data.length > 0;
      if (podium) podium.style.display = showPodium ? 'grid' : 'none';
      if (showPodium) renderPodium(data);

      const active = document.getElementById('lb-active-filters');
      if (active) {
        active.style.display = filtersOn ? 'flex' : 'none';
        const label = document.getElementById('lb-active-label');
        if (label) {
          const bits = [];
          if (lbState.country !== 'all') bits.push(`${FLAGS[lbState.country] || '🌍'} ${lbState.country}`);
          if (lbState.time !== 'all') bits.push(lbState.time === 'week' ? 'this week' : 'today');
          if (lbState.q) bits.push(`“${lbState.q}”`);
          if (lbState.sort !== 'rank') bits.push('sorted by ' + ({ level: 'level', acc: 'accuracy', songs: 'songs' }[lbState.sort] || lbState.sort));
          label.textContent = bits.join(' · ');
        }
      }

      if (!data.length) {
        table.style.display = 'none';
        lbEmptyState();
        lbRenderPager(0, 0, 0);
        lbSyncUrl();
        return;
      }
      if (empty) empty.style.display = 'none';

      // The podium already shows ranks 1-3, so skip them in the table then.
      const rows = showPodium ? data.slice(3) : data;
      const pages = Math.max(1, Math.ceil(rows.length / LB_PER_PAGE));
      if (lbState.page > pages) lbState.page = pages;

      const start = (lbState.page - 1) * LB_PER_PAGE;
      const slice = rows.slice(start, start + LB_PER_PAGE);

      const me = safeGet('peu_uid');
      lbRenderHead();
      tbody.innerHTML = slice.map(function (p) {
        return isScore ? lbScoreRow(p, me) : lbAchRow(p, me);
      }).join('');

      table.style.display = 'table';
      lbRenderPager(rows.length, start + 1, start + slice.length);
      lbSyncUrl();
    }

    // Legacy names kept so older call sites keep working.
    function renderTable() { lbRenderAll(); }
    function renderAchTable() { lbRenderAll(); }

    // --- fetching -----------------------------------------------------------

    function lbHeaders() {
      return { 'apikey': SB_KEY, 'Authorization': `Bearer ${SB_KEY}`, 'Accept': 'application/json' };
    }

    // "15:16" means nothing without a clock in the user's head; a self-refreshing
    // relative label tells them whether what they see is stale.
    let lbStampAt = 0;
    let lbStampTimer = null;
    function lbStampText() {
      const el = document.getElementById('lb-upd');
      if (!el || !lbStampAt) return;
      const secs = Math.max(0, Math.round((Date.now() - lbStampAt) / 1000));
      el.textContent = secs < 10 ? 'just now'
        : secs < 60 ? secs + 's ago'
        : secs < 3600 ? Math.floor(secs / 60) + 'm ago'
        : Math.floor(secs / 3600) + 'h ago';
    }
    function lbStamp() {
      const el = document.getElementById('lb-upd');
      if (!el) return;
      lbStampAt = Date.now();
      el.title = 'Updated at ' + new Date().toLocaleTimeString();
      lbStampText();
      if (!lbStampTimer) lbStampTimer = setInterval(lbStampText, 10000);
    }

    function updateHomePreview(){
      var host = document.getElementById('home-lb-preview');
      if(!host || !allData || !allData.length) return;
      var top5 = allData.slice(0,5);
      host.innerHTML = top5.map(function(p, i){
        var rank = i+1;
        var flag = (typeof FLAGS!=='undefined' && FLAGS[p.country]) ? FLAGS[p.country] : '🌍';
        var av = '';
        try{ av = lbAvatarHtml(p, 32); }catch(e){ var init=(p.username||'?').slice(0,2).toUpperCase(); av='<span style="font-family:\'VCR OSD Mono\',monospace">'+init+'</span>'; }
        var bg = rank===1 ? 'linear-gradient(135deg,#fbbf24,#b45309)' : (rank===2? 'linear-gradient(135deg,#e2e8f0,#64748b)' : (rank===3? 'linear-gradient(135deg,#fb923c,#9a3412)' : '#1a1d24'));
        var rankBadge = '<span style="width:26px;height:26px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-family:\'VCR OSD Mono\',monospace;font-weight:800;font-size:11px;background:'+bg+';color:'+(rank<=3?'#0e0d0e':'#d8d6e2')+';border:1px solid rgba(255,255,255,.08)">'+rank+'</span>';
        return '<div style="display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:12px;background:#1a1d24;border:1px solid rgba(255,255,255,.06)">'+rankBadge+'<a href="#/u/'+encodeURIComponent(p.username||'')+'" style="width:32px;height:32px;border-radius:8px;overflow:hidden;background:#0e0d0e;display:flex;align-items:center;justify-content:center;flex-shrink:0;border:1px solid rgba(255,255,255,.08);text-decoration:none">'+av+'</a><div style="flex:1;min-width:0"><div style="font-family:\'VCR OSD Mono\',monospace;font-size:12px;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">'+'<a href="#/u/'+encodeURIComponent(p.username||'')+'" style="color:#fff;text-decoration:none" class=\"fe-link\">'+escapeHtml(p.username||'Unknown')+'</a>'+' <span style="color:#9aa0b6;font-size:10px">Lv.'+(p.level||1)+'</span></div><div style="font-size:11px;color:#9aa0b6;font-family:Inter,sans-serif">'+flag+' '+(p.country||'Other')+' • '+parseFloat(p.best_accuracy||0).toFixed(1)+'%</div></div><div style="text-align:right;flex-shrink:0"><div style="font-family:\'VCR OSD Mono\',monospace;font-size:12px;color:#c4b5fd">'+formatUP(p.ultra_points||0)+'</div><div style="font-size:10px;color:#6b7280">'+(p.songs_played||0)+' songs</div></div></div>';
      }).join('');
    }

    // Only the newest leaderboard request may render. Switching tabs or pressing
    // "retry" twice used to leave two requests in flight and the slower one won.
    let lbSeq = 0;
    let lbAbort = null;
    async function fetchLB() {
      const seq = ++lbSeq;
      if (lbAbort) { try { lbAbort.abort(); } catch (e) {} }
      lbAbort = new AbortController();
      try {
        if (!allData.length) showLBLoading();

        // Explicit columns on purpose: `select=*` would silently publish any
        // column someone adds to the view later (the view is readable by anon).
        const LB_COLUMNS = 'id,username,country,avatar_url,total_score,ultra_points,best_accuracy,songs_played,role,badge,level,created_at,equipped_frame,equipped_title,name_color';
        const r = await feFetch(`${SB_URL}/rest/v1/global_leaderboard?select=${LB_COLUMNS}`, { headers: lbHeaders(), signal: lbAbort.signal });

        if (!r.ok) {
          const errorText = await r.text().catch(function () { return ''; });
          console.error('Leaderboard fetch failed:', r.status, errorText);
          const err = new Error(`Supabase error ${r.status}`);
          err.status = r.status;
          err.body = errorText;
          throw err;
        }

        const data = await r.json();
        window.__feLbLastFetch = Date.now();
        if (seq !== lbSeq) return;             // superseded — drop this result
        allData = lbAssignRanks(
          (Array.isArray(data) ? data : []).sort(function (a, b) {
            return parseFloat(b.ultra_points || 0) - parseFloat(a.ultra_points || 0);
          })
        );

        lbBuildCountryFilter();
        if (currentLBTab === 'score') lbRenderAll();
        lbStamp();
        loadMyRank();
        try{ if(typeof updateHomePreview==='function') updateHomePreview(); }catch(e){}
      } catch (e) {
        if (seq !== lbSeq || (e && e.name === 'AbortError')) return;
        console.error('fetchLB error:', e);
        const permission = e.status === 401 || e.status === 403 || /permission denied/i.test(e.body || '');
        showLBError(
          permission ? 'Leaderboard is temporarily unavailable' : 'Could not load the leaderboard',
          fetchLB,
          permission
            ? 'The ranking service is not accepting public requests right now — this is a server-side setting, not a problem with your account.'
            : undefined
        );
      }
    }

    let achSeq = 0;
    let achAbort = null;
    async function fetchAchievementLB() {
      const seq = ++achSeq;
      if (achAbort) { try { achAbort.abort(); } catch (e) {} }
      achAbort = new AbortController();
      try {
        if (!achData.length) showLBLoading();

        const ACH_COLUMNS = 'player_id,username,avatar_url,role,badge,level,achievement_count,last_unlock_at';
        const r = await feFetch(`${SB_URL}/rest/v1/achievement_leaderboard?select=${ACH_COLUMNS}&order=achievement_count.desc&limit=200`, { headers: lbHeaders(), signal: achAbort.signal });

        if (!r.ok) {
          const errorText = await r.text().catch(function () { return ''; });
          console.error('Achievement LB fetch failed:', r.status, errorText);
          const err = new Error(`Supabase error ${r.status}`);
          err.status = r.status;
          err.body = errorText;
          throw err;
        }

        const data = await r.json();
        if (seq !== achSeq) return;
        achData = lbAssignRanks((Array.isArray(data) ? data : []).filter(function (p) { return p.achievement_count > 0; }));

        lbBuildCountryFilter();
        if (currentLBTab === 'achievements') lbRenderAll();
        lbStamp();
      } catch (e) {
        if (seq !== achSeq || (e && e.name === 'AbortError')) return;
        console.error('fetchAchievementLB error:', e);
        const permission = e.status === 401 || e.status === 403 || /permission denied/i.test(e.body || '');
        showLBError(
          permission ? 'Achievements are temporarily unavailable' : 'Could not load achievements',
          fetchAchievementLB,
          permission
            ? 'The ranking service is not accepting public requests right now — this is a server-side setting, not a problem with your account.'
            : undefined
        );
      }
    }

    // --- "my rank" ----------------------------------------------------------

    async function loadMyRank() {
      const uid = safeGet('peu_uid');
      const card = document.getElementById('lb-my-rank');
      if (!uid || !currentUser) { if (card) card.style.display = 'none'; return; }

      const me = allData.find(function (p) { return lbPlayerId(p) === uid; });
      if (!me) {
        if (card) {
          card.style.display = 'flex';
          card.innerHTML = `
            <div class="flex items-center gap-3">
              <div class="w-9 h-9 rounded-2xl bg-[#27253a] flex items-center justify-center text-violet-300"><i class="fa-solid fa-trophy" aria-hidden="true"></i></div>
              <div>
                <div class="text-sm font-semibold">You are not ranked yet</div>
                <div class="text-xs text-slate-400">Finish a song while signed in to appear on the board.</div>
              </div>
            </div>`;
        }
        return;
      }

      renderMyRankRow(me, me._rank);
    }

    // Pinned summary card above the table — always visible, whatever the filters.
    function renderMyRankRow(me, rank) {
      const card = document.getElementById('lb-my-rank');
      if (!card) return;

      const total = allData.length || 1;
      const pct = Math.max(0.1, Math.round((rank / total) * 1000) / 10);
      const flag = FLAGS[me.country] || '🌍';

      card.style.display = 'flex';
      card.innerHTML = `
        <div class="flex items-center gap-3 min-w-0">
          <div class="w-10 h-10 flex-shrink-0 rounded-2xl overflow-hidden bg-[#27253a] flex items-center justify-center text-sm font-extrabold border border-violet-500/40">${lbAvatarHtml(me)}</div>
          <div class="min-w-0">
            <div class="text-sm font-semibold truncate">${usernameLinkHtml(me.username, 'hover:text-violet-300 hover:underline underline-offset-2 transition-colors')} <span class="text-violet-300 text-xs">(YOU)</span></div>
            <div class="text-xs text-slate-400">${flag} ${escapeHtml(me.country || 'Unknown')} · Lv.${me.level || 1} · ${formatUP(me.ultra_points)} UP</div>
          </div>
        </div>
        <div class="text-right flex-shrink-0">
          <div class="font-display text-xl font-bold text-violet-200">#${rank}</div>
          <div class="text-[11px] text-slate-400">top ${pct}%</div>
        </div>`;
    }

    // ===================== HERO STATS =====================
    // sayiyi 0'dan hedefe saydir (motion.js yoksa duz yazar)
    function setStatNumber(id, value) {
      var el = document.getElementById(id);
      if (!el) return;
      if (window.FE_COUNT) window.FE_COUNT(el, value);
      else el.textContent = Number(value).toLocaleString();
    }

    // ---- depolama temizligi (sahipsiz avatar/banner dosyalari) ----
    async function mediaScan(dry) {
      const out = document.getElementById('admin-media-out');
      const btnDry = document.querySelector('[data-act="media-dry"]');
      const btnDel = document.querySelector('[data-act="media-cleanup"]');
      if (btnDry) btnDry.disabled = true;
      if (btnDel) btnDel.disabled = true;
      if (out) out.textContent = dry ? 'Taranıyor…' : 'Siliniyor…';
      try {
        const token = await getValidToken();
        if (!token) { if (out) out.textContent = 'Oturum yok.'; return; }
        const r = await fetch(`${SB_URL}/functions/v1/media-cleanup?dry=${dry ? 1 : 0}`, {
          method: 'POST',
          headers: { 'apikey': SB_KEY, 'Authorization': 'Bearer ' + token }
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || j.error) {
          if (out) out.textContent = 'Hata: ' + (j.error || ('HTTP ' + r.status));
          return;
        }
        const parts = [];
        parts.push('Kullanımdaki dosya: ' + j.used_files);
        parts.push('Sahipsiz dosya: ' + j.orphans + '  (' +
          Object.keys(j.orphan_by_bucket || {}).map(k => k + ': ' + j.orphan_by_bucket[k]).join(', ') + ')');
        if (!dry) parts.push('Silinen: ' + j.removed + (j.errors && j.errors.length ? '  HATA: ' + JSON.stringify(j.errors) : ''));
        else parts.push('Silme için "Sahipsizleri sil" düğmesine bas.');
        if (out) out.textContent = parts.join('\n');
      } catch (e) {
        if (out) out.textContent = 'Bağlantı hatası: ' + (e.message || e);
      } finally {
        if (btnDry) btnDry.disabled = false;
        if (btnDel) btnDel.disabled = false;
      }
    }
    function mediaDryScan() { return mediaScan(true); }
    function mediaCleanup() {
      if (!window.confirm('Sahipsiz TÜM avatar/banner dosyaları kalıcı olarak silinecek. Emin misin?')) return;
      return mediaScan(false);
    }

    async function loadHeroStats() {
      try {
        const r = await feFetch(`${SB_URL}/rest/v1/rpc/get_site_stats`, {
          method: 'POST',
          headers: { 'apikey': SB_KEY, 'Content-Type': 'application/json' },
          body: JSON.stringify({})
        });
        
        if (r.ok) {
          const d = await r.json();
          if (d && d.total_players !== undefined) {
            setStatNumber('activePlayers', parseInt(d.total_players));
            // total_downloads intentionally ignored here — the download stat is
            // owned by loadReleaseInfo() and comes from the GitHub API.
            return;
          }
        }
      } catch(e) {}
      
      // Fallback: use public_profiles view (RLS-safe, no email)
      try {
        const r = await feFetch(`${SB_URL}/rest/v1/public_profiles?select=id`, {
          headers: { 'apikey': SB_KEY, 'Accept': 'application/json', 'Prefer': 'count=exact', 'Range': '0-0' }
        });

        const count = r.headers.get('content-range')?.split('/')[1];
        // Never invent a number: if the count is unavailable we simply keep the dash.
        if (count) setStatNumber('activePlayers', parseInt(count));
        else document.getElementById('activePlayers').textContent = '—';
      } catch(e) {
        document.getElementById('activePlayers').textContent = '—';
      }
    }
    
    // ===================== TOKEN HELPERS =====================
    // ===================== NETWORK =====================
    // Every request leaves the page through feFetch, so every request has a
    // deadline and a couple of retries. Before this, one stalled connection
    // (or a 502 from the edge) left the leaderboard on "Loading…" forever and
    // the only way out was a full reload.
    const NET_TIMEOUT_MS = 12000;
    const NET_RETRIES = 2;
    function netSleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

    function feFetch(url, opts) {
      const o = opts || {};
      const timeout = o.timeout || NET_TIMEOUT_MS;
      const retries = o.retries === undefined ? NET_RETRIES : o.retries;
      const external = o.signal || null;
      const base = Object.assign({}, o);
      delete base.timeout; delete base.retries;

      function attempt(n) {
        if (external && external.aborted) {
          return Promise.reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
        }
        const ctrl = new AbortController();
        const timer = setTimeout(function () { ctrl.abort(); }, timeout);
        if (external) external.addEventListener('abort', function () { ctrl.abort(); }, { once: true });
        return fetch(url, Object.assign({}, base, { signal: ctrl.signal }))
          .then(function (res) {
            clearTimeout(timer);
            const transient = res.status === 429 || res.status >= 500;
            if (!transient || n >= retries) return res;
            const ra = parseInt(res.headers.get('retry-after') || '0', 10);
            const wait = ra ? Math.min(ra * 1000, 4000) : 350 * Math.pow(2, n);
            return netSleep(wait).then(function () { return attempt(n + 1); });
          })
          .catch(function (err) {
            clearTimeout(timer);
            // A caller-side cancel is final: never retry it.
            if (external && external.aborted) throw err;
            if (n >= retries) throw err;
            return netSleep(350 * Math.pow(2, n)).then(function () { return attempt(n + 1); });
          });
      }
      return attempt(0);
    }

    // Same contract as fetch + res.json(), but non-2xx becomes a thrown Error
    // carrying .status and .body (the leaderboard error UI reads both).
    function feJSON(url, opts) {
      return feFetch(url, opts).then(function (res) {
        if (res.ok) return res.json();
        return res.text().catch(function () { return ''; }).then(function (body) {
          console.error('Request failed:', res.status, body);
          const err = new Error('Request error ' + res.status);
          err.status = res.status;
          err.body = body;
          throw err;
        });
      });
    }

    function isTokenExpired(token) {
      try {
        const payload = JSON.parse(atob(token.split('.')[1]));
        return payload.exp * 1000 < Date.now() + 60000;
      } catch(e) { 
        return true; 
      }
    }
    
    async function refreshToken() {
      const refresh = secGet('peu_refresh');
      if (!refresh) return null;
      
      try {
        const r = await feFetch(`${SB_URL}/auth/v1/token?grant_type=refresh_token`, {
          method: 'POST',
          headers: { 'apikey': SB_KEY, 'Content-Type': 'application/json' },
          body: JSON.stringify({ refresh_token: refresh }),
          timeout: 10000, retries: 1
        });
        
        const d = await r.json();
        
        if (d.access_token) {
          secSet('peu_token', d.access_token);
          secSet('peu_refresh', d.refresh_token || refresh);
          return d.access_token;
        }
      } catch(e) {}
      return null;
    }
    
    async function getValidToken() {
      const token = getToken();
      if (!token) return null;
      
      if (isTokenExpired(token)) {
        const newToken = await refreshToken();
        if (!newToken) {
          signOut();
          return null;
        }
        return newToken;
      }
      return token;
    }
    
    // ===================== AUTO LOGIN =====================
    function autoLogin() {
      if (!storageAvailable) {
        console.log('[Further] Storage disabled (sandbox) — skipping auto-login.');
        return;
      }
      try {
        const token = getToken();
        const user = safeGet('peu_user');
        const email = safeGet('peu_email');
        const avatar = safeGet('peu_avatar');
        const banner = safeGet('peu_banner');
        
        if (token && user) {
          if (isTokenExpired(token)) {
            refreshToken().then(newToken => {
              if (newToken) {
                setLoggedIn(user, email || '', avatar || null, banner || null);
              } else {
                signOut();
              }
            }).catch(() => {});
          } else {
            setLoggedIn(user, email || '', avatar || null, banner || null);
          }
        }
      } catch (e) {
        console.warn('autoLogin guard:', e);
      }
    }
    
    // ===================== R2 COUNTDOWN (demo) =====================
    // Saat hücresi "??" kalır; mm:ss gece yarısına kadar iner, 00:00'da
    // 23:59'dan yeniden başlar. Tamamen yerel saat — ağ isteği yok.
    function feStartR2Countdown() {
      const root = document.getElementById('fe-r2');
      if (!root) return;
      const mmEl = root.querySelector('[data-cd="mm"]');
      const ssEl = root.querySelector('[data-cd="ss"]');
      if (!mmEl || !ssEl) return;

      const pad = n => (n < 10 ? '0' : '') + n;

      function paint() {
        const now = new Date();
        const secOfDay = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
        let rem = 86400 - secOfDay;        // gün sonuna kalan saniye
        if (rem > 86399) rem = 86399;      // tam 00:00 → 23:59'dan başla
        mmEl.textContent = pad(Math.floor(rem / 60) % 60);
        ssEl.textContent = pad(rem % 60);
      }

      paint();
      (function loop() {
        const wait = 1000 - (Date.now() % 1000);   // saniye sınırına hizala
        setTimeout(() => { paint(); loop(); }, wait);
      })();
    }

    // ===================== INITIALIZATION =====================
    // Credits icon bump animation (FNF heartbeat style) - now continuous loop
    function bumpIcon(el) {
      if (!el) return;
      el.classList.remove('fnf-bump');
      void el.offsetWidth; // force reflow
      el.classList.add('fnf-bump');
      // continuous via CSS infinite
    }

    // Auto-start continuous bump on credits icon
    function startCreditsBump() {
      const el = document.getElementById('credits-icon');
      if (el) {
        el.classList.remove('fnf-bump');
        void el.offsetWidth;
        el.classList.add('fnf-bump');
      }
    }

    // View any player's public profile (from leaderboard click)
    function viewPlayerProfile(playerId, username, avatarUrl, country, level, up, acc) {
      if (!playerId) return;

      const initials = (username || '?').substring(0, 2).toUpperCase();
      const flag = FLAGS[country] || '🌍';
      const lv = level || 1;
      const upVal = formatUP(up);
      const accVal = parseFloat(acc || 0).toFixed(1);

      // Create a nice floating profile viewer modal
      let viewer = document.getElementById('player-viewer');
      if (viewer) viewer.remove();

      viewer = document.createElement('div');
      viewer.id = 'player-viewer';
      viewer.className = 'fixed inset-0 bg-black/70 z-[95] flex items-center justify-center';
      viewer.innerHTML = `
        <div data-modal-box class="w-full max-w-[320px] mx-4 glass border border-white/10 rounded-3xl overflow-hidden">
          <div class="px-5 py-4 flex justify-between items-center border-b border-white/10">
            <div class="font-display text-lg font-semibold">Player Profile</div>
            <button type="button" data-act="close-player-viewer" aria-label="Close" class="text-xl leading-none text-slate-400 hover:text-white">×</button>
          </div>
          
          <div class="p-5">
            <!-- Banner-like header (gradient fallback) -->
            <div class="h-20 w-full rounded-2xl mb-4 flex items-end p-3 bg-gradient-to-r from-violet-700/70 to-indigo-800/60" style="background-size:cover;background-position:center;">
              <div class="flex items-center gap-3 w-full">
                <div class="w-11 h-11 rounded-2xl overflow-hidden border border-white/20 flex-shrink-0 bg-violet-700 flex items-center justify-center">
                  ${avatarUrl ? `<img src="${escapeHtml(avatarUrl)}" alt="" data-fb="${escapeHtml(initials)}" data-fb-class="font-bold text-lg" style="width:100%;height:100%;object-fit:cover">` : `<span class="font-bold text-lg">${escapeHtml(initials)}</span>`}
                </div>
                <div class="min-w-0 flex-1">
                  <div class="font-bold text-lg leading-tight">${escapeHtml(username)}</div>
                  <div class="text-xs text-violet-200 flex items-center gap-1">
                    <span>${flag}</span> 
                    <span class="opacity-70">Lv.${lv}</span>
                  </div>
                </div>
              </div>
            </div>

            <div class="grid grid-cols-2 gap-3 text-sm">
              <div class="bg-[#161622] rounded-2xl p-3">
                <div class="text-[10px] text-slate-400">ULTRA POINTS</div>
                <div class="font-display text-xl font-bold text-violet-200">${upVal}</div>
              </div>
              <div class="bg-[#161622] rounded-2xl p-3">
                <div class="text-[10px] text-slate-400">ACCURACY</div>
                <div class="font-display text-xl font-bold">${accVal}%</div>
              </div>
            </div>

            <div class="mt-4 text-[10px] text-center text-slate-500">Rank data is live from the leaderboard</div>
          </div>
        </div>
      `;
      document.body.appendChild(viewer);
      viewer.onclick = () => viewer.remove();
    }

    // Increment total downloads counter (local + UI)
    // Download clicks are no longer faked into the counter.
    // The "GitHub downloads" stat comes straight from the GitHub Releases API
    // (see loadReleaseInfo), so it is always a real, verifiable number.
    function incrementDownloadCount() {
      showToast('Your download is starting…', 'ok');
    }

    function init() {
      try {
        initTailwindStyles();
        buildCountryOptions();
      
      // Attach event listeners for enter keys
      const lPass = document.getElementById('l-pass');
      if (lPass) {
        lPass.addEventListener('keydown', e => {
          if (e.key === 'Enter') doLogin();
        });
      }
      
      const lUser = document.getElementById('l-user');
      if (lUser) {
        lUser.addEventListener('keydown', e => {
          if (e.key === 'Enter') doLogin();
        });
      }
      
      // Close user menu on outside click
      document.addEventListener('click', function(e) {
        const menu = document.getElementById('user-menu');
        const pill = document.querySelector('#nav-auth-area .flex');
        
        if (!menu || menu.classList.contains('hidden')) return;
        
        if (pill && !pill.contains(e.target) && !menu.contains(e.target)) {
          menu.classList.add('hidden');
        }
      });
      
      // Load hero stats
      loadHeroStats();
      
      // Davet linki (?ref=CODE) -> kayit formuna tasi
      feCaptureRefFromUrl();

      // Sifre sifirlama linki (?reset=TOKEN)
      feResetInit();

      // Auto login
      autoLogin();

      // R2 geri sayımı (bağımsız, oturum gerektirmez)
      feStartR2Countdown();
      
      // Initial page visible — but never fight the router: if it already opened
      // a deep-linked page (#/leaderboard, #/faq …), leave that one alone.
      if (!document.querySelector('.page.active')) {
        const homePage = document.getElementById('page-home');
        if (homePage) homePage.classList.add('active');

        const firstNav = document.querySelector('nav a[data-nav="home"]');
        if (firstNav) firstNav.classList.add('nav-active');
      }

      // Start continuous credits bump animation (looping)
      setTimeout(startCreditsBump, 800);
      
      // Periodic leaderboard refresh.
      // 42 sn -> 5 dk: her ziyaretci dakikada bir leaderboard cekiyordu, bu da
      // sunucuda dakikada binlerce sorgu demekti (disk IO tuketimi). Sayfa
      // gorunurken 5 dakikada bir tazelemek yeterli; sekmeye donuste de tazelenir.
      setInterval(() => {
        const page = document.getElementById('page-online');
        if (!lbLoaded || !page || !page.classList.contains('active')) return;
        if (document.hidden) return;                  // don't poll a background tab
        if (currentLBTab === 'score') fetchLB(); else fetchAchievementLB();
      }, 300000);

      // Sekmeye geri donunce (en az 60 sn gecmisse) tek seferlik tazele
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) return;
        const page = document.getElementById('page-online');
        if (!lbLoaded || !page || !page.classList.contains('active')) return;
        const last = window.__feLbLastFetch || 0;
        if (Date.now() - last < 60000) return;
        if (currentLBTab === 'score') fetchLB(); else fetchAchievementLB();
      });
      
      // Real release data (version badge, per-platform links, download totals)
      loadReleaseInfo();

      // Restore leaderboard filters from the URL (#/leaderboard?country=Turkey&sort=level)
      lbEnsureUrlState();
      
      // A pasted/back-navigated leaderboard URL re-applies its filters.
      window.addEventListener('hashchange', function () {
        if ((window.location.hash || '').indexOf('#/leaderboard') !== 0) return;
        const previousTab = currentLBTab;
        lbReadUrl();
        const nextTab = currentLBTab;
        lbApplyUrlToControls();
        const select = document.getElementById('lb-country');
        if (select) select.value = lbState.country;

        if (nextTab !== previousTab) {
          currentLBTab = previousTab;   // let switchLBTab do the transition properly
          switchLBTab(nextTab);
        } else if (allData.length || achData.length) {
          lbRenderAll();
        }
      });

      // Escape closes whatever overlay is open (modal, profile, menus, mobile nav)
      document.addEventListener('keydown', function(e) {
        if (e.key !== 'Escape') return;
        const modal = document.getElementById('modal-overlay');
        const profile = document.getElementById('profile-modal-overlay');
        const nav = document.getElementById('mobile-nav');
        if (modal && !modal.classList.contains('hidden')) { closeModal(); return; }
        if (profile && !profile.classList.contains('hidden')) { closeProfileSettings(); return; }
        if (nav && !nav.classList.contains('hidden')) { closeMobileNav(); return; }
        closeUserMenu();
      });

      // Keyboard shortcut for leaderboard
      document.addEventListener('keydown', function(e) {
        if (e.key === '/' && document.activeElement.tagName === 'BODY') {
          e.preventDefault();
          showPage('online');
          setTimeout(() => {
            const search = document.getElementById('lb-search');
            if (search) search.focus();
          }, 500);
        }
      });

      // Attach download counter increment to ALL platform download cards pointing at GitHub Releases
      setTimeout(() => {
        // Primary Android card (inline onclick)
        const androidBtn = document.querySelector('a[onclick*="incrementDownloadCount"]');
        if (androidBtn) {
          androidBtn.addEventListener('click', () => {
            incrementDownloadCount();
          }, { once: true });
        }
        // Any other link that points to GitHub Releases = a download card click
        document.querySelectorAll('a[href*="github.com/"][href*="/releases/"]').forEach(a => {
          if (a.closest('#downloads')) {
            a.addEventListener('click', () => {
              incrementDownloadCount();
            }, { once: true });
          }
        });
      }, 800);
      
      console.log('%c[Further Engine] Modern website initialized.', 'color:#64748b');
      if (!storageAvailable) {
        const note = document.createElement('div');
        note.style.cssText = 'position:fixed;bottom:8px;left:50%;transform:translateX(-50%);font-size:10px;background:#1e1b4b;color:#64748b;padding:2px 10px;border-radius:9999px;opacity:0.85;z-index:9999';
        note.textContent = 'Preview mode — storage limited';
        document.body.appendChild(note);
        setTimeout(() => note && note.remove(), 4200);
      }
      } catch(e) {
        console.warn('[Further Engine] Init error (sandboxed environment?)', e);
        // Still try to show home page
        const home = document.getElementById('page-home');
        if (home) home.classList.add('active');
      }
    }
    
    // Boot with extra safety
    // `load` can already have fired by the time this file runs (cached page,
    // bfcache restore, or a slow sibling script). Assigning window.onload then
    // meant init() never ran and the site sat on the splash screen forever.
    function boot() {
      if (boot.done) return;
      boot.done = true;
      // Confirmation links land on SITE_URL with the session in the hash; clear
      // it before the router reads location.hash as a page name.
      try { consumeAuthRedirect(); } catch (e) {}
      // A signup that was interrupted by a reload keeps its gate.
      const pending = verifyPendingEmail();
      if (pending && !getToken()) {
        try { openModal('login'); openVerifyStep(pending, 'Finish verifying your e-mail to use your account.'); } catch (e) {}
      }
      try { init(); } catch (e) { console.error('Boot failed:', e); }
    }
    if (document.readyState === 'complete') boot();
    else window.addEventListener('load', boot, { once: true });
    // bfcache restores keep the DOM but drop timers and in-flight requests.
    window.addEventListener('pageshow', function (e) { if (e.persisted) boot(); });
    
    // ------------------------------------------------------------ safety net
    // Errors that escaped a handler used to disappear into the console. Log them
    // always, and surface at most one neutral toast per 20 s. No stack traces and
    // no URLs in the toast: a Supabase URL can carry a token.
    let lastNoticeAt = 0;
    function globalNotice(msg) {
      const now = Date.now();
      if (now - lastNoticeAt < 20000) return;
      lastNoticeAt = now;
      try { if (typeof showToast === 'function') showToast(msg, 'error'); } catch (e) {}
    }
    window.addEventListener('error', function (ev) {
      // Failed <img>/<script> loads are handled by the data-fb fallbacks.
      if (ev && ev.target && ev.target !== window && ev.target.tagName) return;
      console.error('[Further Engine] Uncaught error:', ev && ev.message);
    }, true);
    window.addEventListener('unhandledrejection', function (ev) {
      const reason = ev && ev.reason;
      if (reason && reason.name === 'AbortError') { ev.preventDefault(); return; }
      if (reason && reason.status === 401) { ev.preventDefault(); signOut(); return; }
      console.error('[Further Engine] Unhandled rejection:', (reason && reason.message) || reason);
      globalNotice('Something went wrong — please try again.');
    });

    // Esc closes whatever is on top, top-down. Only the login modal used to
    // respond, and only to a click on its own backdrop.
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' && e.key !== 'Esc') return;
      const isOpen = function (id) {
        const el = document.getElementById(id);
        return !!(el && !el.classList.contains('hidden'));
      };
      const viewer = document.getElementById('player-viewer');
      if (viewer) { viewer.remove(); document.body.style.overflow = ''; return; }
      if (isOpen('profile-modal-overlay')) { closeProfileSettings(); return; }
      if (isOpen('modal-overlay')) { closeModal(); return; }
      if (isOpen('mobile-nav')) { closeMobileNav(); return; }
    });

    // ---------------------------------------------------------------- exports
    // The single global surface of the site. Feature files (modpacks.js,
    // admin.js, profile.js) extend this same object.
    window.FE = Object.assign(window.FE || {}, {
      // config + helpers
      SB_URL: SB_URL,
      SB_KEY: SB_KEY,
      FLAGS: FLAGS,
      escapeHtml: escapeHtml,
      // one network path for the whole site (also mirrored on window.feFetch)
      feFetch: feFetch,
      feJSON: feJSON,
      formatUP: formatUP,
      getAvatarUrl: getAvatarUrl,
      getBannerUrl: getBannerUrl,
      profileHref: profileHref,
      getToken: getToken,
      getValidToken: getValidToken,
      safeGet: safeGet,
      // shared state
      profileRequested: '',
      // navigation + chrome
      showPage: showPage,
      showToast: showToast,
      mediaDryScan: mediaDryScan,
      mediaCleanup: mediaCleanup,
      toggleMobileNav: toggleMobileNav,
      closeMobileNav: closeMobileNav,
      toggleUserMenu: toggleUserMenu,
      closeUserMenu: closeUserMenu,
      scrollToDownloads: scrollToDownloads,
      // auth
      openModal: openModal,
      closeModal: closeModal,
      closeModalOutside: closeModalOutside,
      switchTab: switchTab,
      feResetClose: feResetClose,
      doResetSave: doResetSave,
      doLogin: doLogin,
      doRegister: doRegister,
      doForgot: doForgot,
      doVerifyEmail: doVerifyEmail,
      doResendVerification: doResendVerification,
      openDeleteAccount: openDeleteAccount,
      closeDeleteAccount: closeDeleteAccount,
      deleteMyAccount: deleteMyAccount,
      openVerifyStep: openVerifyStep,
      signOut: signOut,
      // settings / security
      settingsLoad: settingsLoad,
      settingsTab: settingsTab,
      stSetTheme: stSetTheme,
      twofaToggle: twofaToggle,
      twofaConfirm: twofaConfirm,
      twofaCancel: twofaCancel,
      twofaLoginVerify: twofaLoginVerify,
      twofaLoginResend: twofaLoginResend,
      twofaLoginCancel: twofaLoginCancel,
      changePassword: changePassword,
      emailChangeStart: emailChangeStart,
      emailChangeConfirm: emailChangeConfirm,
      emailChangeCancel: emailChangeCancel,
      signoutOthers: signoutOthers,
      notifyToggle: notifyToggle,
      privacyToggle: privacyToggle,
      settingsSendReset: settingsSendReset,
      // profile editing
      openProfileSettings: openProfileSettings,
      closeProfileSettings: closeProfileSettings,
      closeProfileOutside: closeProfileOutside,
      saveProfile: saveProfile,
      handleAvatarFile: handleAvatarFile,
      handleBannerFile: handleBannerFile,
      removeAvatar: removeAvatar,
      removeBanner: removeBanner,
      checkUsernameAvail: checkUsernameAvail,
      onUsernameInput: onUsernameInput,
      // leaderboard
      fetchLB: fetchLB,
      updateHomePreview: updateHomePreview,
      switchLBTab: switchLBTab,
      setLBCountry: setLBCountry,
      setLBSort: setLBSort,
      lbSearch: lbSearch,
      clearLBSearch: clearLBSearch,
      clearLBFilters: clearLBFilters,
      lbResetFilters: lbResetFilters,
      lbGoToPage: lbGoToPage
    });
    // Kept so anything older (bookmarks, console snippets, the in-game client's
    // docs) that pokes at FurtherEngine.* still resolves.
    window.feFetch = window.feFetch || feFetch;
    window.FurtherEngine = window.FE;
  })();
  