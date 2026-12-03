/* Further Engine — public profile page
   ---------------------------------------------------------------------------
   Rewritten for two reasons:

   1. PRIVACY. The old version queried `select=*` on public views and computed a
      player's rank by downloading up to 1.000 rows and calling indexOf() in the
      browser. A single `email` column added to one of those views would have
      published every address in the database, and the ranking got slower with
      every new player. Now:
        • every query names the columns it needs (no `*` anywhere);
        • the rank comes from get_player_rank() / get_achievement_rank() RPCs,
          one round-trip, computed in Postgres.
      If the RPCs are not deployed yet the page still works — it falls back to
      the old row-scan, but with an explicit column list.

   2. NO DUPLICATED STATE. FLAGS used to be copy-pasted in here with a wrong
      entry (Albania mapped to the Algerian flag). Everything shared now comes
      from window.FE, which app.js defines.
   --------------------------------------------------------------------------- */
(function () {
  'use strict';

  const FALLBACK_SB_URL = 'https://ubhglndbbzidunjgnpqi.supabase.co';
  const FALLBACK_SB_KEY = 'sb_publishable_xShtsNZot0C3cIDqj3s2Ew_V3zJs_1k';

  // Column whitelists — the contract with the database. If a view gains a
  // column, it is NOT published until someone adds it here on purpose.
  const COLUMNS = {
    public_profiles:
      'id,username,country,avatar_url,banner_url,bio,role,badge,level,total_score,ultra_points,songs_played,best_accuracy,created_at,equipped_frame,equipped_banner,equipped_title,name_color',
    global_leaderboard:
      'id,username,country,avatar_url,total_score,ultra_points,best_accuracy,songs_played,role,badge,level,created_at,equipped_frame,equipped_title,name_color',
    achievement_leaderboard:
      'player_id,username,avatar_url,role,badge,level,achievement_count,last_unlock_at'
  };

  function FE() { return window.FE || {}; }
  function sbUrl() { return FE().SB_URL || FALLBACK_SB_URL; }
  function sbKey() { return FE().SB_KEY || FALLBACK_SB_KEY; }

  function escapeHtml(s) {
    if (FE().escapeHtml) return FE().escapeHtml(s);
    if (s == null) return '';
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function formatUP(v) {
    if (FE().formatUP) return FE().formatUP(v);
    return parseFloat(v || 0).toFixed(1) + ' UP';
  }
  function getAvatarUrl(id, fn) {
    if (FE().getAvatarUrl) return FE().getAvatarUrl(id, fn);
    if (!fn || !id) return null;
    return sbUrl() + '/storage/v1/object/public/avatars/' + id + '/' + fn;
  }
  function getBannerUrl(id, fn) {
    if (FE().getBannerUrl) return FE().getBannerUrl(id, fn);
    if (!fn || !id) return null;
    return sbUrl() + '/storage/v1/object/public/banners/' + id + '/' + fn;
  }
  function flags() { return FE().FLAGS || {}; }
  function getRoleCls(role) {
    if (role === 'founder') return 'bg-amber-900/30 text-amber-300 border-amber-700/30';
    if (role === 'admin') return 'bg-violet-800/30 text-violet-300 border-violet-700/30';
    if (role === 'moderator') return 'bg-emerald-800/30 text-emerald-300 border-emerald-700/30';
    return 'bg-white/5 text-slate-300 border-white/10';
  }
  function getAchTier(c) {
    c = parseInt(c || 0, 10);
    if (c >= 50) return { label: 'MASTER', cls: 'bg-amber-800/30 text-amber-300 border-amber-700/30' };
    if (c >= 25) return { label: 'VETERAN', cls: 'bg-violet-700/30 text-violet-300 border-violet-700/30' };
    if (c >= 10) return { label: 'SKILLED', cls: 'bg-emerald-700/30 text-emerald-300 border-emerald-700/30' };
    return { label: '', cls: 'bg-white/5 text-slate-400 border-white/5' };
  }
  function lbId(p) { return (p && (p.id || p.player_id || p.user_id)) || ''; }

  function showToast(msg, type) {
    if (typeof FE().showToast === 'function') return FE().showToast(msg, type || 'ok');
  }

  // ---------------------------------------------------------------- queries
  function restGet(path) {
    return (window.feFetch || fetch)(sbUrl() + '/rest/v1/' + path, {
      headers: { 'apikey': sbKey(), 'Accept': 'application/json' }
    });
  }

  async function fetchOne(table, username) {
    const cols = COLUMNS[table];
    if (!cols) return null;                       // never query an unknown table
    const filters = ['username=eq.', 'username=ilike.'];
    for (const f of filters) {
      try {
        const r = await restGet(table + '?select=' + cols + '&' + f + encodeURIComponent(username) + '&limit=1');
        if (!r.ok) continue;
        const rows = await r.json();
        if (Array.isArray(rows) && rows.length) return rows[0];
      } catch (e) { /* try the next filter */ }
    }
    return null;
  }

  // Rank in one round-trip. `rpc` is the preferred path; the row-scan below is
  // only a fallback for deployments where the SQL has not been applied yet.
  async function fetchRank(table, orderCol, username, rpcName, userKey) {
    try {
      const r = await (window.feFetch || fetch)(sbUrl() + '/rest/v1/rpc/' + rpcName, {
        method: 'POST',
        headers: { 'apikey': sbKey(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_username: username })
      });
      if (r.ok) {
        const rows = await r.json();
        const row = Array.isArray(rows) ? rows[0] : rows;
        if (row && row.rank != null) return { rank: Number(row.rank), total: Number(row.total || 0) };
      }
    } catch (e) { /* fall through */ }

    try {
      // Fallback: still no `select=*` — only the two columns needed.
      const col = userKey || 'username';
      const r = await restGet(table + '?select=' + col + ',' + orderCol + '&order=' + orderCol + '.desc&limit=1000');
      if (!r.ok) return { rank: null, total: null };
      const arr = await r.json();
      if (!Array.isArray(arr) || !arr.length) return { rank: null, total: 0 };
      const low = String(username || '').toLowerCase();
      for (let i = 0; i < arr.length; i++) {
        const v = col === 'username' ? arr[i].username : arr[i][col];
        if (String(v || '').toLowerCase() === low) return { rank: i + 1, total: arr.length };
      }
      return { rank: null, total: arr.length };
    } catch (e) { return { rank: null, total: null }; }
  }

  // ------------------------------------------------------------------ render
  function setAvatar(el, id, filename, initials) {
    if (!el) return;
    if (filename && id) {
      const url = getAvatarUrl(id, filename);
      if (url) {
        el.innerHTML = '<img src="' + escapeHtml(url) + '" alt="" loading="lazy" data-fb="' +
          escapeHtml(initials) + '" style="width:100%;height:100%;object-fit:cover">';
        el.style.background = '#0f0f0f';
        return;
      }
    }
    el.textContent = initials;
  }

  function copyLink() {
    const url = window.location.href;
    const fallback = function (text) {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); showToast('Profile link copied!'); }
      catch (e) { showToast('Copy failed', 'err'); }
      ta.remove();
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () { showToast('Profile link copied!'); }, function () { fallback(url); });
    } else { fallback(url); }
  }

  async function loadProfilePage(rawUsername) {
    let username = (rawUsername || '').trim();
    if (!username) username = (FE().profileRequested || '').trim();
    if (!username) {
      const hash = (window.location.hash || '').replace(/^#\/?/, '');
      const parts = hash.split('/');
      if (parts[0].toLowerCase() === 'u' && parts[1]) username = decodeURIComponent(parts.slice(1).join('/').trim());
    }
    if (!username) return;

    const loading = document.getElementById('profile-loading');
    const notfound = document.getElementById('profile-notfound');
    const content = document.getElementById('profile-content');
    const nfNameEl = document.getElementById('profile-notfound-name');
    if (nfNameEl) nfNameEl.textContent = username;   // textContent: it is a URL parameter

    const page = document.getElementById('page-profile');
    if (page && !page.classList.contains('active')) {
      document.querySelectorAll('.page').forEach(function (p) { p.classList.remove('active'); });
      page.classList.add('active');
    }

    if (loading) loading.style.display = 'block';
    if (notfound) notfound.style.display = 'none';
    if (content) content.style.display = 'none';

    try { document.title = username + ' — Player Profile — Further Engine'; } catch (e) {}

    try {
      const results = await Promise.all([
        fetchOne('global_leaderboard', username),
        fetchOne('public_profiles', username),
        fetchOne('achievement_leaderboard', username)
      ]);
      const glob = results[0], pub = results[1], ach = results[2];

      if (!glob && !pub && !ach) {
        if (loading) loading.style.display = 'none';
        if (notfound) notfound.style.display = 'block';
        if (content) content.style.display = 'none';
        const ogTitle = document.querySelector('meta[property="og:title"]');
        if (ogTitle) ogTitle.setAttribute('content', username + ' — Player not found — Further Engine');
        return;
      }

      const userId = (pub && lbId(pub)) || (glob && lbId(glob)) || (ach && lbId(ach)) || '';
      const displayName = (glob && glob.username) || (pub && pub.username) || (ach && ach.username) || username;
      try { if (displayName !== username) FE().profileRequested = displayName; } catch (e) {}

      const ultra = (glob && glob.ultra_points != null) ? glob.ultra_points : 0;
      const acc = (glob && glob.best_accuracy != null) ? parseFloat(glob.best_accuracy) : 0;
      const songs = (glob && glob.songs_played != null) ? glob.songs_played : 0;
      const level = (glob && glob.level != null) ? glob.level : (pub && pub.level) || 1;
      const country = (glob && glob.country) || (pub && pub.country) || 'Other';
      const role = (glob && glob.role) || (pub && pub.role) || 'player';
      const badge = (glob && glob.badge) || (pub && pub.badge) || '';
      const avatarFile = (pub && pub.avatar_url) || (glob && glob.avatar_url) || (ach && ach.avatar_url) || null;
      const bannerFile = (pub && pub.banner_url) || null;
      const achCount = (ach && ach.achievement_count != null) ? ach.achievement_count : (glob && glob.achievement_count) || 0;

      const rankRes = await Promise.all([
        glob ? fetchRank('global_leaderboard', 'ultra_points', displayName, 'get_player_rank') : Promise.resolve({ rank: null, total: null }),
        ach ? fetchRank('achievement_leaderboard', 'achievement_count', displayName, 'get_achievement_rank') : Promise.resolve({ rank: null, total: null })
      ]);
      const rankScore = rankRes[0], rankAch = rankRes[1];
      const totalPlayers = rankScore.total || rankAch.total || 0;

      if (loading) loading.style.display = 'none';
      if (content) content.style.display = 'block';

      // banner — only ever a URL we built ourselves from bucket + id + filename
      const bannerEl = document.getElementById('profile-banner');
      if (bannerEl) {
        const bUrl = bannerFile && userId ? getBannerUrl(userId, bannerFile) : null;
        if (bUrl) {
          bannerEl.style.backgroundImage = "url('" + bUrl.replace(/'/g, '%27') + "')";
          bannerEl.style.backgroundSize = 'cover';
          bannerEl.style.backgroundPosition = 'center';
          bannerEl.classList.remove('is-empty');
        } else {
          bannerEl.style.backgroundImage = '';
          bannerEl.style.background = '';
          bannerEl.classList.add('is-empty');   // CSS paints the placeholder header
        }
      }

      const avEl = document.getElementById('profile-avatar');
      const initials = (displayName || '?').substring(0, 2).toUpperCase();
      setAvatar(avEl, userId, avatarFile, initials);

      const nameEl = document.getElementById('profile-username');
      if (nameEl) nameEl.textContent = displayName;

      // ---- kuşanılan kozmetikler (mağaza) ----
      try {
        const cos = (pub && (pub.equipped_frame || pub.equipped_title || pub.name_color || pub.equipped_banner))
          ? pub : (glob || {});
        if (window.FE_COS && cos) {
          window.FE_COS.ready().then(function () {
            if (cos.equipped_frame) window.FE_COS.wrapAvatar(avEl, cos.equipped_frame, true);
            const c = window.FE_COS.nameColor(cos.name_color);
            if (c && nameEl) nameEl.style.color = c;
            const t = window.FE_COS.titleText(cos.equipped_title);
            const oldChip = document.getElementById('profile-title-chip');
            if (oldChip) oldChip.remove();
            if (t && nameEl && nameEl.parentNode) {
              const chip = document.createElement('span');
              chip.id = 'profile-title-chip';
              chip.className = 'fe-title-chip';
              chip.textContent = t;
              nameEl.parentNode.insertBefore(chip, nameEl.nextSibling);
            }
            const bg = window.FE_COS.bannerBg(cos.equipped_banner);
            if (bg && !bannerFile && bannerEl) {
              bannerEl.style.background = bg;
              bannerEl.style.backgroundSize = 'auto';
              bannerEl.classList.remove('is-empty');
            }
          });
        }
      } catch (e) {}

      const badgeEl = document.getElementById('profile-badge');
      if (badgeEl) {
        if (badge && role !== 'player') {
          badgeEl.textContent = badge;
          badgeEl.className = 'px-2 py-0.5 text-[10px] font-extrabold rounded-full border ' + getRoleCls(role);
          badgeEl.style.display = 'inline-block';
        } else { badgeEl.style.display = 'none'; }
      }

      const flagEl = document.getElementById('profile-country-flag');
      const cNameEl = document.getElementById('profile-country-name');
      if (flagEl) { flagEl.textContent = flags()[country] || '🌍'; flagEl.title = country; }
      if (cNameEl) cNameEl.textContent = country;

      const lvlPill = document.getElementById('profile-level-pill');
      if (lvlPill) lvlPill.innerHTML = '<i class="fa-solid fa-star" style="font-size:10px"></i> Lv.' + escapeHtml(level || 1);

      const rankPill = document.getElementById('profile-rank-pill');
      if (rankPill) {
        if (rankScore.rank) { rankPill.textContent = '#' + rankScore.rank + ' global'; rankPill.style.display = 'inline-block'; }
        else if (rankAch.rank) { rankPill.textContent = '#' + rankAch.rank + ' achievements'; rankPill.style.display = 'inline-block'; }
        else { rankPill.style.display = 'none'; }
      }

      const lbLink = document.getElementById('profile-lb-link');
      if (lbLink) lbLink.href = '#/leaderboard?q=' + encodeURIComponent(displayName);

      const upEl = document.getElementById('profile-up');
      if (upEl) upEl.textContent = formatUP(ultra);

      const accEl = document.getElementById('profile-acc');
      if (accEl) {
        accEl.textContent = (acc || 0).toFixed(1) + '%';
        if (acc >= 99) accEl.style.color = '#fde68a';
        else if (acc >= 95) accEl.style.color = '#86efac';
        else if (acc >= 85) accEl.style.color = '#c4b5fd';
        else accEl.style.color = '#fff';
      }

      const songsEl = document.getElementById('profile-songs');
      if (songsEl) songsEl.textContent = String(songs || 0);
      const lvlEl = document.getElementById('profile-level');
      if (lvlEl) lvlEl.textContent = String(level || 1);

      const achEl = document.getElementById('profile-ach');
      if (achEl) achEl.textContent = String(achCount || 0) + ' ★';

      const achTierEl = document.getElementById('profile-ach-tier');
      if (achTierEl) {
        const tier = getAchTier(achCount);
        achTierEl.innerHTML = tier.label
          ? '<span class="px-2 py-0.5 text-[10px] font-bold rounded-full border ' + tier.cls + '">' + tier.label + '</span>'
          : '<span class="text-[11px] text-slate-400" style="font-family:Inter,sans-serif">No tier yet</span>';
      }

      const rankBigEl = document.getElementById('profile-rank-big');
      const rankPctEl = document.getElementById('profile-rank-pct');
      if (rankBigEl) {
        if (rankScore.rank) { rankBigEl.textContent = '#' + rankScore.rank; rankBigEl.style.color = '#c4b5fd'; }
        else if (rankAch.rank) { rankBigEl.textContent = '#' + rankAch.rank; rankBigEl.style.color = '#fbbf24'; }
        else rankBigEl.textContent = '—';
      }
      if (rankPctEl) {
        if (rankScore.rank && rankScore.total) {
          rankPctEl.textContent = 'Top ' + Math.max(0.1, Math.round((rankScore.rank / rankScore.total) * 1000) / 10) + '% of ' + rankScore.total + ' players';
        } else if (rankAch.rank && rankAch.total) {
          rankPctEl.textContent = 'Top ' + Math.max(0.1, Math.round((rankAch.rank / rankAch.total) * 1000) / 10) + '% for achievements';
        } else {
          rankPctEl.textContent = totalPlayers ? totalPlayers + ' players total' : '';
        }
      }

      const extra = document.getElementById('profile-extra');
      if (extra) {
        const chips = [];
        const chip = function (text, style) {
          return '<span style="padding:4px 10px;border-radius:999px;background:#0f0f0f;border:1px solid rgba(255,255,255,.08);font-size:11px;' + style + '">' + escapeHtml(text) + '</span>';
        };
        if (country) chips.push(chip((flags()[country] || '🌍') + ' ' + country, 'color:#d8d6e2;font-family:Inter,sans-serif'));
        if (role && role !== 'player') chips.push(chip(role.toUpperCase() + (badge ? ' • ' + badge : ''), 'color:#c4b5fd;font-family:\'VCR OSD Mono\',monospace'));
        const joined = (pub && pub.created_at) || (glob && glob.created_at) || null;
        if (joined) {
          try {
            const ds = new Date(joined).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
            chips.push(chip('Joined ' + ds, 'color:#9aa0b6;font-family:Inter,sans-serif'));
          } catch (e) {}
        }
        if (rankAch.rank && rankScore.rank) chips.push(chip('Ach #' + rankAch.rank, 'color:#fbbf24;font-family:\'VCR OSD Mono\',monospace'));
        extra.innerHTML = chips.join('');
      }

      try {
        const ogT2 = document.querySelector('meta[property="og:title"]');
        if (ogT2) ogT2.setAttribute('content', displayName + ' — Further Engine Profile');
        const ogD = document.querySelector('meta[property="og:description"]');
        if (ogD) ogD.setAttribute('content', displayName + ' — Lv.' + (level || 1) + ' • ' + formatUP(ultra) + ' • ' + songs + ' songs • ' + parseFloat(acc || 0).toFixed(1) + '%');
      } catch (e) {}

      window.scrollTo(0, 0);
    } catch (err) {
      console.error('profile load failed', err);
      if (loading) loading.style.display = 'none';
      if (notfound) notfound.style.display = 'block';
      if (content) content.style.display = 'none';
      showToast('Failed to load profile', 'err');
    }
  }

  // Auto-load when the URL already points at a profile
  function autoLoadIfProfile() {
    const rawFull = (window.location.hash || '').replace(/^#\/?/, '').replace(/\/$/, '');
    const low = rawFull.toLowerCase();
    if (low.indexOf('u/') === 0 || low.indexOf('user/') === 0 || low.indexOf('profile/') === 0) {
      const name = decodeURIComponent(rawFull.split('/').slice(1).join('/').trim());
      if (name) {
        FE().profileRequested = name;
        if (document.readyState === 'loading') {
          document.addEventListener('DOMContentLoaded', function () { loadProfilePage(name); });
        } else {
          setTimeout(function () { loadProfilePage(name); }, 40);
        }
      }
    }
  }
  autoLoadIfProfile();

  Object.assign(window.FE = window.FE || {}, {
    loadProfilePage: loadProfilePage,
    profileCopyLink: copyLink
  });
})();
