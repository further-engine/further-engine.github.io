/* =========================================================================
   Further Engine — cosmetics shop (UP sink)
   -------------------------------------------------------------------------
   Jobs:
     1. Katalog önbelleği (fe_shop_catalog) → kozmetik CSS'i her yerde
        (profil, liderlik, mağaza önizlemesi) tek yerden üretilir.
     2. Mağaza sayfası: bakiye, kategori sekmeleri, satın alma, kuşanma.
     3. Çerçeve/başlık/isim rengi yardımcıları (window.FE_COS).

   Her şey RPC üzerinden çalışır; profiles tablosunda UPDATE yetkisi yok.
   Bu dosya çökse site çalışmaya devam eder, sadece mağaza görünmez.
   ========================================================================= */
(function () {
  'use strict';

  var CATALOG = null;          // slug -> {category, payload, rarity}
  var catalogPromise = null;
  var state = { items: [], balance: null, cat: 'frame', equipped: {}, note: '', busy: '' };

  var CAT_LABEL = { frame: 'Frames', name_color: 'Name colors' };
  var LIVE_CATS = ['frame', 'name_color'];
  var RARITY_TR = { common: 'COMMON', uncommon: 'UNCOMMON', rare: 'RARE', epic: 'EPIC', legendary: 'LEGENDARY' };

  function fe() { return window.FE || window.FurtherEngine || {}; }
  function esc(v) { var f = fe(); return f.escapeHtml ? f.escapeHtml(v == null ? '' : String(v)) : String(v == null ? '' : v); }
  function toast(msg, type) { var f = fe(); if (f.showToast) f.showToast(msg, type || 'ok'); }
  function sbUrl() { return fe().SB_URL; }
  function sbKey() { return fe().SB_KEY; }

  function token() {
    var f = fe();
    if (f.getValidToken) return f.getValidToken();
    if (f.getToken) return Promise.resolve(f.getToken());
    return Promise.resolve('');
  }

  function rpc(name, args) {
    return token().then(function (t) {
      if (!t) throw new Error('no_auth');
      return fetch(sbUrl() + '/rest/v1/rpc/' + name, {
        method: 'POST',
        headers: {
          'apikey': sbKey(),
          'Authorization': 'Bearer ' + t,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(args || {})
      }).then(function (r) {
        if (!r.ok) throw new Error('http_' + r.status);
        return r.json();
      });
    });
  }

  // ---------------------------------------------------------------- katalog
  function loadCatalog() {
    if (catalogPromise) return catalogPromise;
    catalogPromise = fetch(sbUrl() + '/rest/v1/rpc/fe_shop_catalog', {
      method: 'POST',
      headers: { 'apikey': sbKey(), 'Content-Type': 'application/json' },
      body: '{}'
    })
      .then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (data) { CATALOG = data || {}; injectFrameCss(); return CATALOG; })
      .catch(function () { CATALOG = {}; return CATALOG; });
    return catalogPromise;
  }

  function payload(slug) {
    if (!CATALOG || !slug) return null;
    var it = CATALOG[slug];
    return it ? it.payload : null;
  }

  // Çerçeveler için tek bir stil sayfası: .fe-ring-<slug>
  function injectFrameCss() {
    if (document.getElementById('fe-frame-css')) return;
    var css = [];
    Object.keys(CATALOG).forEach(function (slug) {
      var it = CATALOG[slug];
      if (!it || it.category !== 'frame' || !it.payload) return;
      var ring = it.payload.ring || 'linear-gradient(135deg,#9ca3af,#3f3f46)';
      var glow = it.payload.glow || 'rgba(0,0,0,.35)';
      var anim = it.payload.anim === 'spin' ? 'fe-ring-spin 6s linear infinite'
               : it.payload.anim === 'pulse' ? 'fe-ring-pulse 2.4s ease-in-out infinite' : 'none';
      css.push('.fe-ring-' + slug + '{--ring:' + ring + ';--glow:' + glow + ';--ring-anim:' + anim + '}');
    });
    css.push(
      '.fe-av-ring{position:relative;display:inline-flex;align-items:center;justify-content:center;' +
      'padding:2px;border-radius:inherit;background:var(--ring,transparent);' +
      'box-shadow:0 0 0 1px rgba(255,255,255,.06),0 0 14px var(--glow,transparent);' +
      'animation:var(--ring-anim,none)}' +
      '.fe-av-ring>*{border-radius:inherit;overflow:hidden;width:100%;height:100%;display:flex;align-items:center;justify-content:center}' +
      '.fe-ring-lg{padding:4px;border-radius:28px}' +
      '@keyframes fe-ring-spin{to{filter:hue-rotate(360deg)}}' +
      '@keyframes fe-ring-pulse{0%,100%{box-shadow:0 0 0 1px rgba(255,255,255,.06),0 0 10px var(--glow,transparent)}' +
      '50%{box-shadow:0 0 0 1px rgba(255,255,255,.12),0 0 22px var(--glow,transparent)}}' +
      '@media (prefers-reduced-motion:reduce){.fe-av-ring{animation:none!important}}'
    );
    var st = document.createElement('style');
    st.id = 'fe-frame-css';
    st.textContent = css.join('\n');
    document.head.appendChild(st);
  }

  // --------------------------------------------------------- dışa açık API
  window.FE_COS = {
    ready: loadCatalog,
    catalog: function () { return CATALOG; },
    frameSlug: function (slug) { return slug ? 'fe-av-ring fe-ring-' + slug : ''; },
    ringStyle: function (slug) {
      var it = CATALOG && CATALOG[slug];
      if (!it || it.category !== 'frame') return '';
      return 'background:' + (it.payload.ring || 'transparent') +
             ';box-shadow:0 0 0 1px rgba(255,255,255,.06),0 0 14px ' + (it.payload.glow || 'transparent');
    },
    nameColor: function (slug) {
      var p = payload(slug);
      return (p && p.color) ? p.color : '';
    },
    titleText: function (slug) {
      var p = payload(slug);
      return (p && p.text) ? p.text : '';
    },
    bannerBg: function (slug) {
      var p = payload(slug);
      return (p && p.bg) ? p.bg : '';
    },
    // Bir avatar elementini (img/kutu) çerçeveyle sarar — tekrar sarmaz.
    wrapAvatar: function (el, frameSlug, large) {
      if (!el || !frameSlug) return;
      var parent = el.parentNode;
      if (!parent) return;
      if (parent.classList && parent.classList.contains('fe-av-ring')) {
        parent.className = 'fe-av-ring fe-ring-' + frameSlug + (large ? ' fe-ring-lg' : '');
        return;
      }
      var w = document.createElement('span');
      w.className = 'fe-av-ring fe-ring-' + frameSlug + (large ? ' fe-ring-lg' : '');
      w.style.display = 'inline-flex';
      parent.insertBefore(w, el);
      w.appendChild(el);
    }
  };

  // ------------------------------------------------------------ mağaza UI
  function money(n) {
    var v = Number(n || 0);
    return (Math.round(v * 10) / 10).toLocaleString('en-US');
  }

  function grid() { return document.getElementById('shop-grid'); }

  function setNote(msg, isErr) {
    var el = document.getElementById('shop-note');
    if (!el) return;
    el.textContent = msg || '';
    el.className = 'fe-shop-note' + (isErr ? ' is-err' : '');
  }

  function paintBalance() {
    var el = document.getElementById('shop-balance');
    if (!el) return;
    if (state.balance == null) { el.textContent = '—'; return; }
    if (window.FE_COUNT) window.FE_COUNT(el, Number(state.balance), { decimals: state.balance % 1 ? 1 : 0 });
    else el.textContent = money(state.balance);
  }

  function ownedCount() {
    return state.items.filter(function (i) { return i.owned; }).length;
  }

  function cardHtml(it) {
    var p = it.payload || {};
    var av = myAvatarHtml();
    var preview = '';

    if (it.category === 'frame') {
      preview = '<span class="fe-av-ring fe-ring-' + esc(it.slug) + ' fe-ring-lg" style="width:64px;height:64px">' + av + '</span>';
    } else if (it.category === 'banner') {
      preview = '<span class="fe-shop-banner" style="background:' + esc(p.bg || '#222') + '"></span>';
    } else if (it.category === 'title') {
      preview = '<span class="fe-shop-title">' + esc(p.text || it.name) + '</span>';
    } else {
      preview = '<span class="fe-shop-name" style="color:' + esc(p.color || '#c084fc') + '">sametgkte</span>';
    }

    var price = Number(it.price || 0);
    var btn;
    if (it.equipped) {
      btn = '<button type="button" class="FunkinButton fe-shop-btn is-on" data-act="unequip" data-slug="' + esc(it.slug) + '" data-cat="' + esc(it.category) + '">EQUIPPED ✓</button>';
    } else if (it.owned) {
      btn = '<button type="button" class="FunkinButton fe-shop-btn" data-act="equip" data-slug="' + esc(it.slug) + '">EQUIP</button>';
    } else {
      btn = '<button type="button" class="FunkinButton fe-shop-btn fe-solid" data-act="buy" data-slug="' + esc(it.slug) + '">' +
            (price > 0 ? 'BUY · ' + money(price) + ' UP' : 'CLAIM · FREE') + '</button>';
    }

    return '<article class="fe-shop-card r-' + esc(it.rarity) + (it.equipped ? ' is-equipped' : '') + '">' +
             '<div class="fe-shop-prev">' + preview + '</div>' +
             '<div class="fe-shop-body">' +
               '<div class="fe-shop-name-row"><h3>' + esc(it.name) + '</h3>' +
                 '<span class="fe-rar r-' + esc(it.rarity) + '">' + esc(RARITY_TR[it.rarity] || it.rarity) + '</span>' +
               '</div>' +
               '<p class="fe-shop-desc">' + esc(it.description || '') + '</p>' +
               '<div class="fe-shop-foot">' +
                 '<span class="fe-shop-price">' + (price > 0 ? money(price) + ' UP' : 'FREE') + '</span>' +
                 btn +
               '</div>' +
             '</div>' +
           '</article>';
  }

  function myAvatarHtml() {
    var f = fe();
    var uid = f.safeGet ? f.safeGet('peu_uid') : '';
    var av = f.safeGet ? f.safeGet('peu_avatar') : '';
    var name = (f.safeGet ? f.safeGet('peu_user') : '') || '?';
    var init = esc(String(name).slice(0, 2).toUpperCase());
    if (av) {
      var url = /^https?:/i.test(av) ? av : (f.getAvatarUrl ? f.getAvatarUrl(uid, av) : '');
      if (url) return '<span class="fe-shop-av"><img src="' + esc(url) + '" alt="" loading="lazy"></span>';
    }
    return '<span class="fe-shop-av">' + init + '</span>';
  }

  function render() {
    var host = grid();
    if (!host) return;
    if (!state.items.length) {
      host.innerHTML = '<div class="fe-shop-empty">' + (state.note || 'Mağaza yükleniyor…') + '</div>';
      return;
    }
    var list = state.items.filter(function (i) { return i.category === state.cat; });
    host.innerHTML = list.map(cardHtml).join('');
    paintBalance();
    var tabs = document.querySelectorAll('.fe-shop-tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].classList.toggle('is-on', tabs[i].getAttribute('data-cat') === state.cat);
    }
    var cnt = document.getElementById('shop-owned');
    if (cnt) cnt.textContent = ownedCount() + '/' + state.items.length;
  }

  function load(force) {
    var host = grid();
    if (!host) return;
    if (state.items.length && !force) { render(); return; }
    host.innerHTML = '<div class="fe-shop-empty">Mağaza yükleniyor…</div>';
    rpc('fe_shop_items').then(function (r) {
      if (!r || !r.ok) {
        state.items = [];
        state.note = (r && r.reason === 'no_auth') ? 'Mağazayı görmek için giriş yap.' : 'Mağaza yüklenemedi.';
        render();
        return;
      }
      state.items = (r.items || []).filter(function (it) { return LIVE_CATS.indexOf(it.category) >= 0; });
      state.balance = r.bakiye;
      state.equipped = r.equipped || {};
      setNote('');
      render();
      loadCatalog();
    }).catch(function (e) {
      state.items = [];
      state.note = e && e.message === 'no_auth' ? 'Mağazayı görmek için giriş yap.' : 'Mağaza yüklenemedi, tekrar dene.';
      render();
    });
  }

  function refreshEquippedEverywhere() {
    if (window.FE_COS_REFRESH) window.FE_COS_REFRESH();
  }

  function buy(slug) {
    if (state.busy) return;
    state.busy = slug;
    setNote('Satın alınıyor…');
    rpc('fe_shop_buy', { p_slug: slug }).then(function (r) {
      state.busy = '';
      if (!r || !r.ok) {
        var m = {
          yetersiz_up: 'Yetersiz UP — ' + money(r && r.eksik) + ' UP daha gerekiyor.',
          zaten_var: 'Bu ürün zaten envanterinde.',
          urun_yok: 'Ürün bulunamadı.',
          no_auth: 'Önce giriş yap.'
        }[r && r.reason] || 'Satın alma başarısız.';
        setNote(m, true); toast(m, 'err');
        return;
      }
      state.balance = r.bakiye;
      // satın alınca hemen kuşan
      return rpc('fe_shop_equip', { p_slug: slug }).then(function (e) {
        toast('Satın alındı ve kuşanıldı.', 'ok');
        setNote('');
        load(true);
        refreshEquippedEverywhere();
        if (window.feRevealScan) window.feRevealScan();
        return e;
      });
    }).catch(function () {
      state.busy = '';
      setNote('Bağlantı hatası, tekrar dene.', true);
    });
  }

  function equip(slug) {
    rpc('fe_shop_equip', { p_slug: slug }).then(function (r) {
      if (!r || !r.ok) {
        var m = { sahip_degil: 'Bu ürün envanterinde yok.', no_auth: 'Önce giriş yap.' }[r && r.reason] || 'Kuşanılamadı.';
        setNote(m, true); toast(m, 'err'); return;
      }
      toast('Kuşanıldı.', 'ok');
      load(true);
      refreshEquippedEverywhere();
    }).catch(function () { setNote('Bağlantı hatası.', true); });
  }

  function unequip(cat) {
    rpc('fe_shop_unequip', { p_category: cat }).then(function (r) {
      if (!r || !r.ok) { setNote('Çıkarılamadı.', true); return; }
      toast('Çıkarıldı.', 'ok');
      load(true);
      refreshEquippedEverywhere();
    }).catch(function () { setNote('Bağlantı hatası.', true); });
  }

  document.addEventListener('click', function (e) {
    var tab = e.target.closest && e.target.closest('.fe-shop-tab');
    if (tab) {
      state.cat = tab.getAttribute('data-cat') || 'frame';
      render();
      return;
    }
    var btn = e.target.closest && e.target.closest('[data-act][data-slug], [data-act="unequip"]');
    if (!btn) return;
    var act = btn.getAttribute('data-act');
    var slug = btn.getAttribute('data-slug');
    if (act === 'buy') {
      var item = state.items.filter(function (i) { return i.slug === slug; })[0];
      if (item && item.price >= 1000 && !window.confirm(item.name + ' — ' + money(item.price) + ' UP harcanacak. Onaylıyor musun?')) return;
      btn.disabled = true;
      buy(slug);
    }
    else if (act === 'equip') equip(slug);
    else if (act === 'unequip') unequip(btn.getAttribute('data-cat') || 'frame');
  });

  // sayfa açıldığında yükle
  function hookRouter() {
    var f = fe();
    if (f.showPage && !f.showPage._shopHooked) {
      var orig = f.showPage;
      f.showPage = function (id) {
        var out = orig.apply(this, arguments);
        if (id === 'shop') setTimeout(function () { loadCatalog().then(function () { load(true); }); }, 20);
        return out;
      };
      f.showPage._shopHooked = true;
    }
    window.addEventListener('hashchange', function () {
      if ((location.hash || '').indexOf('#/shop') === 0) load(true);
    });
    loadCatalog();
    if ((location.hash || '').indexOf('#/shop') === 0) load(true);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hookRouter);
  else hookRouter();

  // app.js kuşanılan kozmetikleri çizebilsin diye katalog erken yüklensin
  window.addEventListener('load', function () { loadCatalog(); });
})();
