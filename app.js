(() => {
  'use strict';
  const api = window.api;
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------------------------------------------------------------- ikonlar
  const ICONS = {
    home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    settings: '<path d="M4 6h8M18 6h2M4 12h2M12 12h8M4 18h10M20 18h0"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
    play: '<path fill="currentColor" stroke="none" d="M7 4.5v15l13-7.5z"/>',
    stop: '<rect fill="currentColor" stroke="none" x="6" y="6" width="12" height="12" rx="2"/>',
    download: '<path d="M12 3v12m0 0-4-4m4 4 4-4M4 20h16"/>',
    heart: '<path d="M12 20s-7-4.6-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.4-7 10-7 10z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    back: '<path d="m15 5-7 7 7 7"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  };
  const icon = (n, s = 18) => `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[n] || ''}</svg>`;

  // ---------------------------------------------------------------- sabitler
  const CATS = {
    mod: { adventure: 'Macera', decoration: 'Dekorasyon', economy: 'Ekonomi', equipment: 'Ekipman', food: 'Yiyecek', 'game-mechanics': 'Oyun mekaniği', library: 'Kütüphane', magic: 'Büyü', management: 'Yönetim', minigame: 'Mini oyun', mobs: 'Yaratıklar', optimization: 'Optimizasyon', social: 'Sosyal', storage: 'Depolama', technology: 'Teknoloji', transportation: 'Ulaşım', utility: 'Araçlar', worldgen: 'Dünya üretimi' },
    resourcepack: { blocks: 'Bloklar', combat: 'Savaş', decoration: 'Dekorasyon', entities: 'Varlıklar', environment: 'Çevre', equipment: 'Ekipman', fonts: 'Yazı tipleri', gui: 'Arayüz', items: 'Eşyalar', locale: 'Dil', models: 'Modeller', realistic: 'Gerçekçi', simplistic: 'Sade', themed: 'Temalı', tweaks: 'İnce ayar', utility: 'Araçlar', 'vanilla-like': 'Vanilla benzeri', audio: 'Ses', cartoon: 'Çizgi film' },
    shader: { cartoon: 'Çizgi film', cursed: 'Tuhaf', fantasy: 'Fantastik', realistic: 'Gerçekçi', 'semi-realistic': 'Yarı gerçekçi', 'vanilla-like': 'Vanilla benzeri', atmosphere: 'Atmosfer', bloom: 'Parlama', 'colored-lighting': 'Renkli ışık', foliage: 'Bitki örtüsü', pbr: 'PBR', reflections: 'Yansımalar', shadows: 'Gölgeler' },
  };
  const TYPES = [['mod', 'Modlar'], ['resourcepack', 'Kaynak paketleri'], ['shader', 'Shader\'lar']];
  const TYPE_LABEL = { mod: 'Mod', resourcepack: 'Kaynak paketi', shader: 'Shader' };
  const LOADER_LABEL = { vanilla: 'Vanilla', fabric: 'Fabric', quilt: 'Quilt', forge: 'Forge', neoforge: 'NeoForge', optifine: 'OptiFine' };
  const MOD_LOADERS = ['fabric', 'quilt', 'forge', 'neoforge'];
  const loaderName = (p) => LOADER_LABEL[p.loader] || 'Vanilla';
  const CF_SORTS = [['relevance', 'Popüler'], ['downloads', 'En çok indirilen'], ['updated', 'Son güncellenen'], ['newest', 'En yeni'], ['name', 'Ada göre']];
  const SRC_ICONS = {
    modrinth: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#1bd96a" stroke-width="2.4" stroke-linecap="round"><circle cx="12" cy="12" r="9.5"/><path d="M12 6.5a5.5 5.5 0 1 0 5.5 5.5"/><circle cx="12" cy="12" r="1.6" fill="#1bd96a" stroke="none"/></svg>',
    curseforge: '<svg width="26" height="26" viewBox="0 0 24 24"><path fill="#f16436" d="M3 6h18l-1.6 3H15c-.9.7-1.6 1.7-1.6 3 0 1.4 1.1 2.5 2.6 2.5H18L17 18H9l.6-2.6C9 14.5 8 13.3 8 12c0-1.3.7-2.3 1.6-3H3z"/></svg>',
  };
  const SORTS = [['relevance', 'İlgili'], ['downloads', 'En çok indirilen'], ['follows', 'En çok takip edilen'], ['newest', 'En yeni'], ['updated', 'Son güncellenen']];

  // ---------------------------------------------------------------- durum
  const state = {
    page: 'home', info: { version: '', totalMemMB: 8192, hasCf: false, hasMs: false }, settings: { theme: 'dark', username: 'Oyuncu', ram: 2048, showSnapshots: false, minimizeOnLaunch: true },
    profiles: [], profileId: null, profileTab: 'content', content: null, versions: null,
    running: {}, logs: {}, task: null, update: null, skin: null, browseBuilt: false, account: null, cfCats: null, npOptifine: null,
    browse: { profileId: null, source: 'modrinth', cfCategory: '', type: 'mod', query: '', sort: 'relevance', cats: [], env: '', page: 0, limit: 20, filterVersion: true, hits: [], total: 0, loading: false, error: '', installing: {}, installedIds: new Set(), req: 0 },
  };

  const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : { matches: true, addEventListener() {} };
  function applyTheme() {
    const t = state.settings.theme;
    document.documentElement.dataset.theme = t === 'system' ? (mq.matches ? 'dark' : 'light') : t;
  }
  mq.addEventListener('change', () => { if (state.settings.theme === 'system') applyTheme(); });

  // ---------------------------------------------------------------- yardımcılar
  const profileById = (id) => state.profiles.find((p) => p.id === id);
  const fmtNum = (n) => new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 2 }).format(n || 0);
  function hue(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }
  const gradient = (name) => { const h = hue(name); return `background:linear-gradient(135deg,hsl(${h} 65% 48%),hsl(${(h + 45) % 360} 65% 34%))`; };
  function timeAgo(iso) {
    const s = Math.max(1, (Date.now() - new Date(iso).getTime()) / 1000);
    const u = [[31536000, 'yıl'], [2592000, 'ay'], [604800, 'hafta'], [86400, 'gün'], [3600, 'saat'], [60, 'dakika']];
    for (const [sec, name] of u) if (s >= sec) return `${Math.floor(s / sec)} ${name} önce`;
    return 'az önce';
  }
  const ramMax = () => Math.max(4096, Math.min(32768, Math.floor((state.info.totalMemMB * 0.75) / 256) * 256));

  function toast(msg, kind = 'ok') {
    const el = document.createElement('div');
    el.className = 'toast ' + (kind === 'ok' ? '' : kind);
    el.textContent = msg;
    $('#toasts').appendChild(el);
    setTimeout(() => el.remove(), kind === 'err' ? 9000 : 4500);
  }

  function openModal(html) {
    const m = $('#modal');
    m.innerHTML = html;
    m.classList.remove('hidden');
    const first = m.querySelector('input');
    if (first) first.focus();
  }
  function closeModal() { $('#modal').classList.add('hidden'); $('#modal').innerHTML = ''; }
  let confirmResolve = null;
  function confirmBox(title, text, okLabel = 'Evet') {
    return new Promise((resolve) => {
      confirmResolve = resolve;
      openModal(`<div class="dialog"><h2>${esc(title)}</h2><p class="muted">${esc(text)}</p><div class="foot"><button class="btn" data-act="confirm-no">İptal</button><button class="btn danger" data-act="confirm-yes">${esc(okLabel)}</button></div></div>`);
    });
  }

  function drawFace(canvas, src) {
    if (!canvas) return;
    const img = new Image();
    img.onload = () => {
      const k = img.width / 64;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 8 * k, 8 * k, 8 * k, 8 * k, 0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 40 * k, 8 * k, 8 * k, 8 * k, 0, 0, canvas.width, canvas.height);
    };
    img.src = src;
  }

  // ---------------------------------------------------------------- kenar çubuğu
  const isMs = () => state.settings.accountMode === 'microsoft';
  const avatarSrc = () => (isMs() ? (state.account && state.account.skinUrl) : state.skin);
  const displayName = () => (isMs() ? (state.account ? state.account.name : 'Giriş yok') : state.settings.username);

  function renderSidebar() {
    const nav = [['home', 'Profiller', 'home'], ['browse', 'Gözat', 'compass'], ['skin', 'Skin', 'user'], ['settings', 'Ayarlar', 'settings']];
    const active = (id) => state.page === id || (id === 'home' && state.page === 'profile');
    $('#sidebar').innerHTML =
      '<img class="nav-logo-img" src="logo.png" alt="Shark Launcher">' +
      nav.map(([id, label, ic]) => `<button class="nav-btn ${active(id) ? 'active' : ''}" data-act="nav" data-page="${id}">${icon(ic, 22)}<span>${label}</span></button>`).join('') +
      '<div class="nav-spacer"></div>' +
      `<div class="avatar" data-act="nav" data-page="skin" title="${esc(displayName())}">${avatarSrc() ? '<canvas id="avatar" width="40" height="40"></canvas>' : esc((displayName() || '?')[0].toUpperCase())}</div>`;
    if (avatarSrc()) drawFace($('#avatar'), avatarSrc());
  }

  // ---------------------------------------------------------------- ana akış
  function go(page, o = {}) {
    state.page = page;
    if (page === 'profile') { state.profileId = o.id; state.profileTab = o.tab || 'content'; state.content = null; }
    if (page === 'browse') {
      state.browseBuilt = false;
      if (o.profileId) state.browse.profileId = o.profileId;
    }
    $('#main').scrollTop = 0;
    render();
  }

  function render() {
    renderSidebar();
    const v = $('#view');
    switch (state.page) {
      case 'home': v.innerHTML = viewHome(); break;
      case 'profile': v.innerHTML = viewProfile(); afterProfile(); break;
      case 'browse': if (!state.browseBuilt) buildBrowse(); break;
      case 'skin': v.innerHTML = viewSkin(); drawFace($('#skin-face'), state.skin); break;
      case 'settings': v.innerHTML = viewSettings(); break;
      default: break;
    }
  }

  async function refreshProfiles() { state.profiles = await api.profiles(); }

  // ---------------------------------------------------------------- Profiller (ana sayfa)
  function playButtonSmall(p) {
    const st = state.running[p.id];
    if (st === 'running') return `<button class="btn round danger" title="Durdur" data-act="stop" data-id="${p.id}">${icon('stop', 16)}</button>`;
    if (st === 'preparing') return '<button class="btn round" disabled><span class="spin"></span></button>';
    return `<button class="btn round primary" title="Oyna" data-act="play" data-id="${p.id}">${icon('play', 18)}</button>`;
  }
  function profileCard(p) {
    const count = Object.keys(p.content || {}).length;
    const st = state.running[p.id];
    return `<div class="pcard" data-act="open-profile" data-id="${p.id}">
      <div class="picon" style="${gradient(p.name)}">${esc(p.name[0].toUpperCase())}</div>
      <div class="pinfo">
        <div class="pname">${st === 'running' ? '<span class="running-dot"></span>' : ''}${esc(p.name)}</div>
        <div class="pmeta">${loaderName(p)} · ${esc(p.version)}</div>
        <div class="pmeta">${count} içerik${p.lastPlayed ? ' · ' + timeAgo(p.lastPlayed) : ''}</div>
      </div>${playButtonSmall(p)}</div>`;
  }
  function viewHome() {
    const head = `<div class="page-head"><div><h1>Profillerim</h1><p class="sub">Her profilin kendi modları, dünyaları ve ayarları var.</p></div>
      <button class="btn primary" data-act="new-profile">${icon('plus', 16)} Yeni profil</button></div>`;
    if (!state.profiles.length) {
      return head + `<div class="empty"><h2>Henüz profilin yok</h2><p>Başlamak için bir profil oluştur. Mod kullanmak istiyorsan Fabric, Quilt, Forge veya NeoForge seç.</p>
        <button class="btn primary" data-act="new-profile">${icon('plus', 16)} İlk profilini oluştur</button></div>`;
    }
    return head + `<div class="grid">${state.profiles.map(profileCard).join('')}</div>`;
  }

  // ---------------------------------------------------------------- Profil sayfası
  function viewProfile() {
    const p = profileById(state.profileId);
    if (!p) { state.page = 'home'; return viewHome(); }
    const st = state.running[p.id];
    let play;
    if (st === 'running') play = `<button class="btn danger" data-act="stop" data-id="${p.id}">${icon('stop', 16)} Durdur</button>`;
    else if (st === 'preparing') play = '<button class="btn primary" disabled><span class="spin"></span> Hazırlanıyor...</button>';
    else play = `<button class="btn primary" data-act="play" data-id="${p.id}">${icon('play', 16)} Oyna</button>`;
    const tab = (id, label) => `<button class="tab ${state.profileTab === id ? 'active' : ''}" data-act="tab" data-tab="${id}">${label}</button>`;
    let body = '';
    if (state.profileTab === 'content') {
      body = `<div class="page-head" style="margin-bottom:12px"><div class="muted">Yüklü mod, kaynak paketi ve shader'lar</div>
        <div class="actions"><button class="btn" data-act="open-folder" data-id="${p.id}">${icon('folder', 16)} Klasörü aç</button>
        <button class="btn primary" data-act="add-content">${icon('plus', 16)} İçerik ekle</button></div></div>
        <div id="content-list"><div class="muted">Yükleniyor...</div></div>`;
    } else if (state.profileTab === 'console') {
      body = `<pre class="console" id="console">${esc((state.logs[p.id] || []).join('\n'))}</pre>`;
    } else {
      const useGlobal = !p.ram;
      body = `<div class="panel"><h2>Genel</h2>
        <label class="field"><span>Profil adı</span><input type="text" id="ps-name" value="${esc(p.name)}" maxlength="30"></label>
        <div class="row"><div><div class="t">Bu profil için özel RAM</div><div class="d">Kapalıysa genel ayardaki RAM kullanılır (${state.settings.ram} MB).</div></div>
        <label class="switch"><input type="checkbox" id="ps-ram-on" ${useGlobal ? '' : 'checked'}><span class="track"></span></label></div>
        <div class="row"><div class="slider-row"><input type="range" id="ps-ram" min="1024" max="${ramMax()}" step="256" value="${p.ram || state.settings.ram}"><b id="ps-ram-v">${p.ram || state.settings.ram} MB</b></div></div>
        <div class="foot" style="display:flex;justify-content:flex-end"><button class="btn primary" data-act="save-profile" data-id="${p.id}">Kaydet</button></div></div>
        <div class="panel"><h2>Tehlikeli bölge</h2><div class="row"><div><div class="t">Profili sil</div><div class="d">Dünyalar ve modlar dahil tüm profil klasörü silinir.</div></div>
        <button class="btn danger" data-act="delete-profile" data-id="${p.id}">${icon('trash', 16)} Sil</button></div></div>`;
    }
    return `<button class="btn ghost back" data-act="nav" data-page="home">${icon('back', 16)} Profiller</button>
      <div class="phead"><div class="picon" style="${gradient(p.name)}">${esc(p.name[0].toUpperCase())}</div>
      <div class="grow"><h1>${esc(p.name)}</h1><p class="sub">${loaderName(p)} · Minecraft ${esc(p.version)}</p></div>
      <div class="actions">${play}</div></div>
      <div class="tabs">${tab('content', 'İçerik')}${tab('console', 'Konsol')}${tab('settings', 'Ayarlar')}</div>${body}`;
  }

  function afterProfile() {
    if (state.profileTab === 'content') loadContent();
    if (state.profileTab === 'console') { const c = $('#console'); if (c) c.scrollTop = c.scrollHeight; }
  }

  async function loadContent() {
    if (!state.profileId) return;
    try { state.content = await api.content(state.profileId); } catch (e) { toast(e.message, 'err'); state.content = []; }
    paintContent();
  }
  function paintContent() {
    const el = $('#content-list');
    if (!el) return;
    const items = state.content || [];
    if (!items.length) {
      el.innerHTML = `<div class="empty"><h2>Bu profil boş</h2><p>Gözat sayfasından mod, kaynak paketi veya shader ekleyebilirsin.</p></div>`;
      return;
    }
    el.innerHTML = items.map((c) => `<div class="citem ${c.enabled ? '' : 'off'}">
      ${c.icon ? `<img class="cicon" src="${esc(c.icon)}" alt="">` : `<div class="cicon">${esc((c.title || '?')[0].toUpperCase())}</div>`}
      <div class="cinfo"><div class="cname">${esc(c.title)}<span class="badge">${TYPE_LABEL[c.type] || c.type}</span>${c.auto ? '<span class="badge">Otomatik (gerekli)</span>' : ''}</div>
      <div class="muted" style="font-size:12.5px">${esc(c.version || c.file)}</div></div>
      <label class="switch" title="Aç / kapat"><input type="checkbox" data-change="toggle-content" data-type="${c.type}" data-file="${esc(c.file)}" ${c.enabled ? 'checked' : ''}><span class="track"></span></label>
      <button class="btn small ghost" title="Sil" data-act="delete-content" data-type="${c.type}" data-file="${esc(c.file)}">${icon('trash', 16)}</button></div>`).join('');
  }

  // ---------------------------------------------------------------- Gözat (Modrinth)
  function buildBrowse() {
    state.browseBuilt = true;
    const b = state.browse;
    if (!b.profileId || !profileById(b.profileId)) b.profileId = state.profiles[0] ? state.profiles[0].id : null;
    b.page = 0;
    updateInstalledIds();
    const v = $('#view');
    if (!state.profiles.length) {
      v.innerHTML = `<div class="page-head"><h1>Gözat</h1></div><div class="empty"><h2>Önce bir profil oluştur</h2><p>İçerik, bir profile yüklenir.</p>
        <button class="btn primary" data-act="new-profile">${icon('plus', 16)} Profil oluştur</button></div>`;
      return;
    }
    const cf = b.source === 'curseforge';
    v.innerHTML = `<div class="srctabs">
        <button class="srctab modrinth ${cf ? '' : 'active'}" data-act="b-source" data-source="modrinth">${SRC_ICONS.modrinth}<span>Modrinth</span></button>
        <button class="srctab curseforge ${cf ? 'active' : ''}" data-act="b-source" data-source="curseforge">${SRC_ICONS.curseforge}<span>CurseForge</span></button>
      </div>
      <div class="browse-top">
        <select id="b-profile">${state.profiles.map((p) => `<option value="${p.id}" ${p.id === b.profileId ? 'selected' : ''}>${esc(p.name)} · ${loaderName(p)} ${esc(p.version)}</option>`).join('')}</select>
        <input class="search" type="search" id="b-search" placeholder="Ara... (boş bırakırsan en çok indirilenler)" value="${esc(b.query)}">
        <select id="b-sort">${(cf ? CF_SORTS : SORTS).map(([k, l]) => `<option value="${k}" ${b.sort === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      </div>
      ${cf ? '' : `<div class="typetabs">${TYPES.map(([k, l]) => `<button class="pill ${b.type === k ? 'active' : ''}" data-act="b-type" data-type="${k}">${l}</button>`).join('')}</div>`}
      <div class="browse-body">
        <aside class="filters" id="b-filters"></aside>
        <section><div id="b-notice"></div><div class="muted" id="b-count" style="margin-bottom:10px"></div><div class="results" id="results"></div><div class="pager" id="pager"></div></section>
      </div>`;
    paintFilters();
    if (cf && state.info.hasCf && !state.cfCats) {
      api.cfCategories().then((c) => { state.cfCats = c; paintFilters(); }).catch(() => {});
    }
    loadBrowse();
  }

  function paintCfNotice() {
    const el = $('#b-notice');
    if (!el) return;
    el.innerHTML = `<div class="panel"><h2>CurseForge API anahtarı gerekli</h2>
      <p class="muted">CurseForge'dan mod aramak için ücretsiz bir API anahtarı lazım: console.curseforge.com adresinde hesap açıp anahtar oluştur ve buraya yapıştır. (Yapımcı anahtarı uygulamaya eklediyse bu ekranı görmezsin.)</p>
      <div class="actions"><input type="text" id="cf-key" placeholder="API anahtarı" style="flex:1"><button class="btn primary" data-act="save-cf-key">Kaydet</button>
      <button class="btn" data-act="ext" data-url="https://console.curseforge.com/">Siteyi aç</button></div></div>`;
    const r = $('#results'); if (r) r.innerHTML = '';
    const pg = $('#pager'); if (pg) pg.innerHTML = '';
    const c = $('#b-count'); if (c) c.textContent = '';
  }

  function updateInstalledIds() {
    const p = profileById(state.browse.profileId);
    state.browse.installedIds = new Set(p ? Object.keys(p.content || {}) : []);
  }

  function paintFilters() {
    const el = $('#b-filters');
    if (!el) return;
    const b = state.browse;
    if (b.source === 'curseforge') {
      el.innerHTML = `<h3>Kategori</h3><select id="cf-cat" style="width:100%"><option value="">Hepsi</option>${(state.cfCats || []).map((c) => `<option value="${c.id}" ${String(b.cfCategory) === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
        <h3>Uyumluluk</h3>
        <label class="chk"><input type="checkbox" id="b-filterver" ${b.filterVersion ? 'checked' : ''}>Profil sürümüne uygun olanlar</label>
        <div style="margin-top:12px"><button class="btn small" data-act="b-reset">Filtreleri temizle</button></div>`;
      return;
    }
    const cats = CATS[b.type] || {};
    el.innerHTML = `<h3>Kategoriler</h3>${Object.entries(cats).map(([k, l]) => `<label class="chk"><input type="checkbox" class="cat-chk" value="${k}" ${b.cats.includes(k) ? 'checked' : ''}>${l}</label>`).join('')}
      <h3>Ortam</h3>
      <label class="chk"><input type="radio" name="env" value="" ${b.env === '' ? 'checked' : ''}>Hepsi</label>
      <label class="chk"><input type="radio" name="env" value="client" ${b.env === 'client' ? 'checked' : ''}>İstemci</label>
      <label class="chk"><input type="radio" name="env" value="server" ${b.env === 'server' ? 'checked' : ''}>Sunucu</label>
      <h3>Uyumluluk</h3>
      <label class="chk"><input type="checkbox" id="b-filterver" ${b.filterVersion ? 'checked' : ''}>Profil sürümüne uygun olanlar</label>
      <div style="margin-top:12px"><button class="btn small" data-act="b-reset">Filtreleri temizle</button></div>`;
  }

  async function loadBrowse() {
    const b = state.browse;
    const prof = profileById(b.profileId);
    if (b.source === 'curseforge' && !state.info.hasCf) { paintCfNotice(); return; }
    const noticeEl = $('#b-notice'); if (noticeEl) noticeEl.innerHTML = '';
    const my = ++b.req;
    b.loading = true; b.error = '';
    paintResults();
    try {
      const common = { query: b.query, sort: b.sort, page: b.page, limit: b.limit, gameVersion: b.filterVersion && prof ? prof.version : '', loader: prof ? prof.loader : '' };
      const r = b.source === 'curseforge'
        ? await api.cfSearch(Object.assign({ category: b.cfCategory }, common))
        : await api.search(Object.assign({ type: b.type, categories: b.cats, env: b.env }, common));
      if (my !== b.req) return;
      b.hits = r.hits; b.total = r.total;
    } catch (e) {
      if (my !== b.req) return;
      b.hits = []; b.total = 0; b.error = e.message;
    }
    b.loading = false;
    paintResults();
  }

  function hitCard(h) {
    const b = state.browse;
    const inst = b.installedIds.has(h.project_id);
    const busy = b.installing[h.project_id];
    const sideTags = [];
    if (h.client_side !== 'unsupported' && h.server_side === 'unsupported') sideTags.push('İstemci');
    else if (h.server_side !== 'unsupported' && h.client_side === 'unsupported') sideTags.push('Sunucu');
    const catLabels = CATS[b.type] || {};
    const tags = sideTags.concat((h.categories || []).slice(0, 4).map((c) => catLabels[c] || c.charAt(0).toUpperCase() + c.slice(1)));
    if (b.type === 'mod') { const pr = profileById(b.profileId); if (pr && pr.loader !== 'vanilla') tags.push(loaderName(pr)); }
    let btn;
    if (busy) btn = '<button class="btn install" disabled><span class="spin"></span> Yükleniyor</button>';
    else if (inst) btn = `<button class="btn installed" disabled>${icon('check', 16)} Yüklü</button>`;
    else btn = `<button class="btn install" data-act="install-hit" data-id="${h.project_id}">${icon('plus', 16)} Yükle</button>`;
    return `<article class="hit" data-id="${h.project_id}">
      ${h.icon_url ? `<img class="hit-icon" loading="lazy" src="${esc(h.icon_url)}" alt="">` : `<div class="hit-icon">${esc((h.title || '?')[0].toUpperCase())}</div>`}
      <div class="hit-body">
        <div class="hit-title">${esc(h.title)}<span class="by">${esc(h.author || '')}</span><a title="Sitede aç" data-act="ext" data-url="${esc(h.website)}">${icon('external', 14)}</a></div>
        <div class="hit-desc">${esc(h.description)}</div>
        <div class="tags">${tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>
      </div>
      <div class="hit-side">${btn}
        <div class="stats"><span>${icon('download', 15)} ${fmtNum(h.downloads)}</span><span>${icon('heart', 15)} ${fmtNum(h.follows)}</span><span>${icon('clock', 15)} ${timeAgo(h.date_modified)}</span></div>
      </div></article>`;
  }

  function pagerHtml() {
    const b = state.browse;
    const pages = Math.ceil(b.total / b.limit);
    if (pages <= 1) return '';
    const cur = b.page;
    const nums = new Set([0, pages - 1]);
    for (let i = cur - 2; i <= cur + 2; i++) if (i >= 0 && i < pages) nums.add(i);
    const sorted = [...nums].sort((a, c) => a - c);
    let out = `<button data-act="page" data-p="${cur - 1}" ${cur === 0 ? 'disabled' : ''}>‹</button>`;
    let prev = -1;
    for (const n of sorted) {
      if (prev !== -1 && n - prev > 1) out += '<span class="gap">…</span>';
      out += `<button class="${n === cur ? 'cur' : ''}" data-act="page" data-p="${n}">${n + 1}</button>`;
      prev = n;
    }
    out += `<button data-act="page" data-p="${cur + 1}" ${cur >= pages - 1 ? 'disabled' : ''}>›</button>`;
    return out;
  }

  function paintResults() {
    const el = $('#results');
    if (!el) return;
    const b = state.browse;
    el.classList.toggle('loading', b.loading && b.hits.length > 0);
    if (b.loading && !b.hits.length) el.innerHTML = '<div class="skeleton"></div>'.repeat(5);
    else if (b.error) el.innerHTML = `<div class="empty"><h2>Sonuçlar alınamadı</h2><p>${esc(b.error)}</p><button class="btn" data-act="b-retry">Tekrar dene</button></div>`;
    else if (!b.hits.length) el.innerHTML = '<div class="empty"><h2>Sonuç bulunamadı</h2><p>Aramayı ya da filtreleri değiştirmeyi dene.</p></div>';
    else el.innerHTML = b.hits.map(hitCard).join('');
    const c = $('#b-count');
    if (c) c.textContent = b.total ? `${new Intl.NumberFormat('tr').format(b.total)} sonuç` : '';
    const pg = $('#pager');
    if (pg) pg.innerHTML = pagerHtml();
  }

  async function installHit(id) {
    const b = state.browse;
    const prof = profileById(b.profileId);
    if (!prof) { toast('Önce bir profil seç.', 'warn'); return; }
    if (b.type === 'mod' && !MOD_LOADERS.includes(prof.loader)) { toast(`Bu profilin yükleyicisi (${loaderName(prof)}) mod desteklemiyor. Fabric, Quilt, Forge veya NeoForge profili oluştur.`, 'warn'); return; }
    if (b.installedIds.has(id) || b.installing[id]) return;
    b.installing[id] = true;
    paintResults();
    try {
      let res;
      if (b.source === 'curseforge') {
        const hit = b.hits.find((x) => x.project_id === id);
        res = await api.cfInstall(prof.id, hit.cf_id);
      } else {
        res = await api.install(prof.id, id, b.type);
      }
      await refreshProfiles();
      updateInstalledIds();
      const main = res[res.length - 1];
      const deps = res.filter((r) => r.auto);
      toast(`${main.title} yüklendi` + (deps.length ? `\nGerekli yardımcılar da yüklendi: ${deps.map((d) => d.title).join(', ')}` : ''));
    } catch (e) {
      toast(e.message, 'err');
    } finally {
      delete b.installing[id];
      paintResults();
    }
  }

  // ---------------------------------------------------------------- Skin
  function viewSkin() {
    if (isMs()) {
      return `<div class="page-head"><h1>Skin</h1></div><div class="panel"><p>Microsoft hesabıyla giriş yaptığın için skinin hesabından otomatik gelir (minecraft.net üzerinden değiştirebilirsin). Buradaki skin ayarı yalnızca offline modda kullanılır.</p></div>`;
    }
    return `<div class="page-head"><div><h1>Skin</h1><p class="sub">Offline modda skin için CustomSkinLoader modu kullanılır; launcher kendisi kurar.</p></div></div>
      <div class="panel"><div class="skin-wrap">
        <div>${state.skin ? '<canvas id="skin-face" class="skin-face" width="160" height="160"></canvas>' : `<div class="skin-face" style="display:grid;place-items:center" class="muted">Skin yok</div>`}</div>
        ${state.skin ? `<div><img class="skin-tex" src="${state.skin}" alt="skin"></div>` : ''}
        <div style="flex:1;min-width:260px">
          <p>Bir PNG skin dosyası seç (64x64 veya 64x32). Oyuna her girişinde kullanıcı adına uygulanır.</p>
          <div class="actions"><button class="btn primary" data-act="pick-skin">${icon('plus', 16)} Skin seç</button>${state.skin ? `<button class="btn danger" data-act="clear-skin">${icon('trash', 16)} Kaldır</button>` : ''}</div>
          <p class="muted" style="margin-top:14px">Not: Skin yalnızca Fabric, Quilt, Forge veya NeoForge profillerinde görünür ve sunucuda diğer oyuncular görmez; onlarda da skin modu ya da sunucuda SkinsRestorer gibi bir eklenti gerekir.</p>
        </div></div></div>`;
  }

  // ---------------------------------------------------------------- Ayarlar
  function viewSettings() {
    const s = state.settings;
    const themeCard = (id, label, a, b2) => `<button class="theme-card ${s.theme === id ? 'active' : ''}" data-act="theme" data-v="${id}">
      <div class="theme-prev" style="background:${b2}"><i style="background:${a}"></i><i></i></div><b>${label}</b></button>`;
    const acc = state.account;
    const offlineBlock = `<div class="row"><div><div class="t">Kullanıcı adı</div><div class="d">3-16 karakter; harf, rakam, alt çizgi.</div></div>
      <input type="text" data-setting="username" value="${esc(s.username)}" maxlength="16" style="width:220px"></div>`;
    const msBlock = acc
      ? `<div class="row"><div><div class="t">Giriş yapıldı: ${esc(acc.name)}</div><div class="d">Oyuncu adı ve skin hesabından gelir.</div></div><button class="btn danger" data-act="ms-logout">Çıkış yap</button></div>`
      : `<div class="row"><div><div class="t">Henüz giriş yapmadın</div><div class="d">${state.info.hasMs ? 'Tarayıcıda bir kod girerek giriş yaparsın.' : 'Önce aşağıdaki API anahtarları bölümüne Microsoft Client ID ekle.'}</div></div>
        <button class="btn primary" data-act="ms-login" ${state.info.hasMs ? '' : 'disabled'}>Microsoft ile giriş yap</button></div>`;
    const accountBlock = `<div class="themes" style="grid-template-columns:1fr 1fr;margin-bottom:10px">
      <button class="theme-card ${s.accountMode === 'microsoft' ? '' : 'active'}" data-act="acc-mode" data-v="offline"><b>Offline</b><div class="d">İstediğin adla oyna; orijinal hesap gerekmez.</div></button>
      <button class="theme-card ${s.accountMode === 'microsoft' ? 'active' : ''}" data-act="acc-mode" data-v="microsoft"><b>Microsoft (orijinal hesap)</b><div class="d">Skin ve online sunucular çalışır.</div></button></div>
      ${s.accountMode === 'microsoft' ? msBlock : offlineBlock}`;
    const keysPanel = `<div class="panel"><h2>API anahtarları</h2>
      <div class="row"><div><div class="t">CurseForge API anahtarı</div><div class="d">${state.info.cfFromBuild ? 'Uygulamada tanımlı; boş bırakabilirsin.' : 'console.curseforge.com adresinden ücretsiz alınır.'}</div></div>
        <input type="text" data-setting="curseforgeKey" value="${esc(s.curseforgeKey || '')}" placeholder="${state.info.cfFromBuild ? '(uygulamada tanımlı)' : 'API anahtarı'}" style="width:260px"></div>
      <div class="row"><div><div class="t">Microsoft Client ID</div><div class="d">${state.info.msFromBuild ? 'Uygulamada tanımlı; boş bırakabilirsin.' : 'Azure portalında kaydettiğin uygulamanın kimliği (KURULUM.md).'}</div></div>
        <input type="text" data-setting="msClientId" value="${esc(s.msClientId || '')}" placeholder="${state.info.msFromBuild ? '(uygulamada tanımlı)' : 'Uygulama (client) kimliği'}" style="width:260px"></div></div>`;
    const sw = (key, checked) => `<label class="switch"><input type="checkbox" data-setting="${key}" ${checked ? 'checked' : ''}><span class="track"></span></label>`;
    let upd = '';
    if (state.update && state.update.state === 'downloading') upd = `<span class="muted">Güncelleme indiriliyor %${state.update.percent || 0}</span>`;
    else if (state.update && state.update.state === 'ready') upd = `<button class="btn primary" data-act="install-update">Yeniden başlat ve güncelle</button>`;
    else upd = '<button class="btn" data-act="check-update">Güncellemeyi kontrol et</button>';
    return `<div class="page-head"><h1>Ayarlar</h1></div>
      <div class="panel"><h2>Görünüm</h2><div class="themes">
        ${themeCard('dark', 'Koyu', '#1d1f24', '#16181c')}
        ${themeCard('light', 'Açık', '#ffffff', '#f1f3f6')}
        ${themeCard('system', 'Windows teması', 'linear-gradient(#1d1f24 50%,#fff 50%)', 'linear-gradient(90deg,#16181c 50%,#f1f3f6 50%)')}
      </div></div>
      <div class="panel"><h2>Hesap</h2>${accountBlock}</div>
      ${keysPanel}
      <div class="panel"><h2>Oyun</h2>
        <div class="row"><div><div class="t">Varsayılan RAM</div><div class="d">Profil kendi ayarını kullanmıyorsa bu geçerli olur.</div></div>
        <div class="slider-row"><input type="range" min="1024" max="${ramMax()}" step="256" value="${s.ram}" data-setting="ram" id="ram-slider"><b id="ram-v">${s.ram} MB</b></div></div>
        <div class="row"><div><div class="t">Snapshot ve eski sürümleri göster</div><div class="d">Profil oluştururken sürüm listesine eklenir.</div></div>${sw('showSnapshots', s.showSnapshots)}</div>
        <div class="row"><div><div class="t">Oyun açılınca launcher'ı küçült</div><div class="d">Oyun kapanınca geri gelir.</div></div>${sw('minimizeOnLaunch', s.minimizeOnLaunch)}</div>
        <div class="row"><div><div class="t">Java</div><div class="d">Gerekli Java sürümü otomatik indirilir (adoptium.net).</div></div><span class="muted">Otomatik</span></div></div>
      <div class="panel"><h2>Hakkında</h2>
        <div class="row"><div><div class="t">Shark Launcher v${esc(state.info.version)}</div><div class="d">Yeni sürümler açılışta otomatik indirilir.</div></div>${upd}</div>
        <div class="row"><div><div class="t">Launcher klasörü</div><div class="d">Oyun dosyaları, profiller ve Java burada.</div></div><button class="btn" data-act="open-base">${icon('folder', 16)} Aç</button></div></div>`;
  }

  async function saveSetting(el) {
    const key = el.dataset.setting;
    let val;
    if (el.type === 'checkbox') val = el.checked;
    else if (el.type === 'range') val = Number(el.value);
    else val = el.value.trim();
    if (key === 'username' && !/^[A-Za-z0-9_]{3,16}$/.test(val)) {
      toast('Kullanıcı adı 3-16 karakter olmalı; sadece harf, rakam ve _ kullanılabilir.', 'warn');
      el.value = state.settings.username;
      return;
    }
    state.settings = await api.setSettings({ [key]: val });
    applyTheme();
    if (key === 'username') renderSidebar();
    if (key === 'curseforgeKey' || key === 'msClientId') {
      state.info = await api.info();
      state.cfCats = null;
      render();
    }
  }

  // ---------------------------------------------------------------- Yeni profil penceresi
  function fillVersions() {
    const sel = $('#np-version');
    if (!sel) return;
    const loader = $('#np-loader').value;
    $('#np-ver-wrap').classList.toggle('hidden', loader === 'optifine');
    $('#np-of-wrap').classList.toggle('hidden', loader !== 'optifine');
    const v = state.versions;
    if (!v) { sel.innerHTML = '<option value="">Sürümler yükleniyor...</option>'; return; }
    let list = v.versions.filter((x) => state.settings.showSnapshots || x.type === 'release');
    const sup = v.loaders && v.loaders[loader];
    if (sup && sup.length) list = list.filter((x) => sup.includes(x.id));
    sel.innerHTML = list.map((x) => `<option value="${esc(x.id)}">${esc(x.id)}${x.type !== 'release' ? ' (' + x.type + ')' : ''}</option>`).join('');
  }
  function openCreateProfile() {
    state.npOptifine = null;
    openModal(`<div class="dialog"><h2>Yeni profil</h2>
      <label class="field"><span>Profil adı</span><input type="text" id="np-name" maxlength="30" placeholder="Örn: Arkadaşlarla Survival"></label>
      <label class="field"><span>Yükleyici</span><select id="np-loader">
        <option value="fabric">Fabric (mod destekli)</option><option value="quilt">Quilt (mod destekli)</option>
        <option value="forge">Forge (mod destekli)</option><option value="neoforge">NeoForge (mod destekli)</option>
        <option value="optifine">OptiFine (grafik, modsuz)</option><option value="vanilla">Vanilla (modsuz)</option></select></label>
      <label class="field" id="np-ver-wrap"><span>Minecraft sürümü</span><select id="np-version"></select></label>
      <div class="field hidden" id="np-of-wrap"><span>OptiFine dosyası</span>
        <div class="actions"><button class="btn" data-act="pick-optifine">Dosya seç...</button><span class="muted" id="np-of-name">Seçilmedi</span></div>
        <p class="muted" style="font-size:12.5px;margin:8px 0 0">OptiFine'ı optifine.net/downloads adresinden elle indirip burada seç. <a data-act="ext" data-url="https://optifine.net/downloads" style="color:var(--accent);cursor:pointer">Sayfayı aç</a></p></div>
      <div class="foot"><button class="btn" data-act="close-modal">İptal</button><button class="btn primary" data-act="create-profile">Oluştur</button></div></div>`);
    fillVersions();
    if (!state.versions) {
      api.versions().then((v) => { state.versions = v; fillVersions(); }).catch((e) => toast('Sürüm listesi alınamadı: ' + e.message, 'err'));
    }
  }

  // ---------------------------------------------------------------- Görev çubuğu / güncelleme çubuğu
  function paintTask() {
    const el = $('#taskbar');
    const t = state.task;
    if (!t) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    let txt = '';
    let pct = null;
    if (t.total) {
      pct = Math.min(100, Math.round((t.cur / t.total) * 100));
      txt = t.unit === 'bytes' ? `${(t.cur / 1e6).toFixed(1)} / ${(t.total / 1e6).toFixed(1)} MB` : `${t.cur} / ${t.total}`;
    }
    el.innerHTML = `<div class="lbl">${esc(t.label)}</div><div class="bar ${pct === null ? 'indet' : ''}"><i ${pct === null ? '' : `style="width:${pct}%"`}></i></div><div class="muted" style="min-width:120px;text-align:right">${txt}</div>`;
  }
  function paintUpdate() {
    const el = $('#updatebar');
    const u = state.update;
    if (!u || u.state === 'none' || u.state === 'error') {
      el.classList.add('hidden');
      if (u && u.state === 'none' && !u.dev) toast('En güncel sürümdesin.');
      else if (u && u.state === 'none') toast('Geliştirme modunda güncelleme kontrol edilmez.', 'warn');
      else if (u && u.state === 'error') toast('Güncelleme kontrol edilemedi: ' + u.message, 'warn');
      state.update = null;
      return;
    }
    el.classList.remove('hidden');
    if (u.state === 'downloading') el.innerHTML = `<span>Yeni sürüm${u.version ? ' (v' + esc(u.version) + ')' : ''} indiriliyor... %${u.percent || 0}</span>`;
    else el.innerHTML = `<span>Yeni sürüm hazır${u.version ? ' (v' + esc(u.version) + ')' : ''}.</span><button class="btn primary small" data-act="install-update">Yeniden başlat ve güncelle</button>`;
  }

  // ---------------------------------------------------------------- Olaylar (ana süreçten)
  function onEvent(ev) {
    if (ev.type === 'task') {
      state.task = ev.done ? null : ev;
      paintTask();
    } else if (ev.type === 'log') {
      const arr = (state.logs[ev.profileId] = state.logs[ev.profileId] || []);
      arr.push(ev.line);
      if (arr.length > 800) arr.splice(0, arr.length - 800);
      if (state.page === 'profile' && state.profileId === ev.profileId && state.profileTab === 'console') {
        const c = $('#console');
        if (c) { c.textContent += ev.line + '\n'; c.scrollTop = c.scrollHeight; }
      }
    } else if (ev.type === 'game') {
      if (ev.state === 'stopped') {
        delete state.running[ev.profileId];
        if (ev.error) toast(ev.error, 'err');
        else if (ev.code) toast(`Oyun beklenmedik şekilde kapandı (kod ${ev.code}). Profilin Konsol sekmesine bak.`, 'err');
        refreshProfiles().then(() => { if (state.page !== 'browse') render(); });
      } else {
        state.running[ev.profileId] = ev.state;
        if (state.page !== 'browse') render();
      }
    } else if (ev.type === 'auth') {
      if (ev.state === 'done') { state.account = ev.account; closeModal(); toast('Giriş yapıldı: ' + ev.account.name); render(); }
      else { closeModal(); toast(ev.message || 'Giriş başarısız.', 'err'); }
    } else if (ev.type === 'update') {
      state.update = ev;
      paintUpdate();
      if (state.page === 'settings') render();
    }
  }

  // ---------------------------------------------------------------- Tıklamalar
  document.addEventListener('click', async (e) => {
    if (e.target.id === 'modal') { closeModal(); if (confirmResolve) { confirmResolve(false); confirmResolve = null; } return; }
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    const b = state.browse;
    try {
      switch (act) {
        case 'nav': go(el.dataset.page); break;
        case 'open-profile': go('profile', { id: el.dataset.id }); break;
        case 'tab': state.profileTab = el.dataset.tab; render(); break;
        case 'new-profile': openCreateProfile(); break;
        case 'close-modal': closeModal(); break;
        case 'confirm-yes': closeModal(); if (confirmResolve) { confirmResolve(true); confirmResolve = null; } break;
        case 'confirm-no': closeModal(); if (confirmResolve) { confirmResolve(false); confirmResolve = null; } break;
        case 'create-profile': {
          const name = $('#np-name').value.trim();
          const version = $('#np-version').value;
          const loader = $('#np-loader').value;
          if (!name) { toast('Profil adı yaz.', 'warn'); return; }
          if (loader !== 'optifine' && !version) { toast('Bir sürüm seç.', 'warn'); return; }
          if (loader === 'optifine' && !state.npOptifine) { toast('OptiFine .jar dosyasını seç.', 'warn'); return; }
          const p = await api.createProfile({ name, version, loader, optifineJar: state.npOptifine });
          closeModal();
          await refreshProfiles();
          go('profile', { id: p.id });
          break;
        }
        case 'play': {
          if (isMs()) {
            if (!state.account) { toast('Önce Ayarlar > Hesap bölümünden Microsoft ile giriş yap.', 'warn'); return; }
          } else if (!state.settings.username) { toast('Önce Ayarlar\'dan kullanıcı adı gir.', 'warn'); return; }
          await api.play(el.dataset.id);
          break;
        }
        case 'stop': await api.stop(el.dataset.id); break;
        case 'open-folder': await api.openProfileFolder(el.dataset.id); break;
        case 'add-content': go('browse', { profileId: state.profileId }); break;
        case 'delete-content': {
          if (await confirmBox('İçeriği sil', 'Bu dosya profilden silinsin mi?', 'Sil')) {
            await api.deleteContent(state.profileId, el.dataset.type, el.dataset.file);
            await refreshProfiles();
            loadContent();
          }
          break;
        }
        case 'save-profile': {
          const useRam = $('#ps-ram-on').checked;
          await api.updateProfile(el.dataset.id, { name: $('#ps-name').value, ram: useRam ? Number($('#ps-ram').value) : null });
          await refreshProfiles();
          toast('Profil kaydedildi.');
          render();
          break;
        }
        case 'delete-profile': {
          if (await confirmBox('Profili sil', 'Bu profil, dünyaları ve modları dahil tamamen silinecek. Emin misin?', 'Sil')) {
            await api.deleteProfile(el.dataset.id);
            await refreshProfiles();
            go('home');
          }
          break;
        }
        case 'theme': state.settings = await api.setSettings({ theme: el.dataset.v }); applyTheme(); render(); break;
        case 'pick-skin': {
          const s = await api.pickSkin();
          if (s) { state.skin = s; toast('Skin kaydedildi. Mod destekli bir profilde OYNA\'ya basınca uygulanır.'); render(); }
          break;
        }
        case 'clear-skin': await api.clearSkin(); state.skin = null; render(); break;
        case 'open-base': await api.openBase(); break;
        case 'check-update': await api.checkUpdate(); break;
        case 'install-update': await api.installUpdate(); break;
        case 'ext': await api.openExternal(el.dataset.url); break;
        case 'install-hit': installHit(el.dataset.id); break;
        case 'b-source':
          b.source = el.dataset.source; b.type = 'mod'; b.cats = []; b.env = ''; b.page = 0; b.hits = []; b.sort = 'relevance';
          state.browseBuilt = false; render(); break;
        case 'save-cf-key': {
          const val = ($('#cf-key').value || '').trim();
          if (!val) { toast('Anahtarı yapıştır.', 'warn'); return; }
          state.settings = await api.setSettings({ curseforgeKey: val });
          state.info = await api.info();
          state.browseBuilt = false; render();
          break;
        }
        case 'acc-mode': state.settings = await api.setSettings({ accountMode: el.dataset.v }); render(); break;
        case 'ms-login': {
          const r = await api.authLogin();
          openModal(`<div class="dialog"><h2>Microsoft ile giriş</h2><p>Tarayıcıda açılan sayfaya şu kodu gir:</p>
            <div class="codebox">${esc(r.userCode)}</div><p class="muted">Sayfa açılmadıysa: ${esc(r.url)}<br>Giriş tamamlanınca bu pencere kendiliğinden kapanır.</p>
            <div class="foot"><button class="btn" data-act="ms-open" data-url="${esc(r.url)}">Sayfayı aç</button><button class="btn" data-act="ms-cancel">İptal</button></div></div>`);
          api.openExternal(r.url).catch(() => {});
          break;
        }
        case 'ms-open': await api.openExternal(el.dataset.url); break;
        case 'ms-cancel': await api.authCancel(); closeModal(); break;
        case 'ms-logout': await api.authLogout(); state.account = null; render(); break;
        case 'pick-optifine': {
          const f = await api.pickOptifine();
          if (f) { state.npOptifine = f; $('#np-of-name').textContent = f.split(/[\\/]/).pop(); }
          break;
        }
        case 'b-type': b.type = el.dataset.type; b.cats = []; b.page = 0; state.browseBuilt = false; render(); break;
        case 'b-reset': b.cats = []; b.env = ''; b.cfCategory = ''; b.page = 0; paintFilters(); loadBrowse(); break;
        case 'b-retry': loadBrowse(); break;
        case 'page': b.page = Number(el.dataset.p); $('#main').scrollTop = 0; loadBrowse(); break;
        default: break;
      }
    } catch (err) {
      toast(err.message || String(err), 'err');
    }
  });

  document.addEventListener('dblclick', (e) => {
    if (state.page !== 'browse') return;
    const hit = e.target.closest('.hit');
    if (hit && !e.target.closest('button, a')) installHit(hit.dataset.id);
  });

  // ---------------------------------------------------------------- Değişiklikler / yazma
  let searchTimer = null;
  document.addEventListener('input', (e) => {
    const el = e.target;
    const b = state.browse;
    if (el.id === 'b-search') {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => { b.query = el.value; b.page = 0; loadBrowse(); }, 350);
    } else if (el.id === 'ram-slider') {
      $('#ram-v').textContent = el.value + ' MB';
    } else if (el.id === 'ps-ram') {
      $('#ps-ram-v').textContent = el.value + ' MB';
      const on = $('#ps-ram-on'); if (on) on.checked = true;
    }
  });

  document.addEventListener('change', async (e) => {
    const el = e.target;
    const b = state.browse;
    try {
      if (el.dataset.setting) await saveSetting(el);
      else if (el.dataset.change === 'toggle-content') {
        await api.toggleContent(state.profileId, el.dataset.type, el.dataset.file);
        loadContent();
      } else if (el.id === 'np-loader') fillVersions();
      else if (el.id === 'cf-cat') { b.cfCategory = el.value; b.page = 0; loadBrowse(); }
      else if (el.id === 'b-profile') { b.profileId = el.value; b.page = 0; updateInstalledIds(); loadBrowse(); }
      else if (el.id === 'b-sort') { b.sort = el.value; b.page = 0; loadBrowse(); }
      else if (el.id === 'b-filterver') { b.filterVersion = el.checked; b.page = 0; loadBrowse(); }
      else if (el.classList.contains('cat-chk')) {
        b.cats = el.checked ? b.cats.concat(el.value) : b.cats.filter((c) => c !== el.value);
        b.page = 0; loadBrowse();
      } else if (el.name === 'env') { b.env = el.value; b.page = 0; loadBrowse(); }
    } catch (err) {
      toast(err.message || String(err), 'err');
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && $('#np-name') && document.activeElement === $('#np-name')) {
      const btn = document.querySelector('[data-act="create-profile"]');
      if (btn) btn.click();
    }
    if (e.key === 'Escape' && !$('#modal').classList.contains('hidden')) { closeModal(); if (confirmResolve) { confirmResolve(false); confirmResolve = null; } }
  });

  // Bozuk ikonları harfle değiştir
  document.addEventListener('error', (e) => {
    const t = e.target;
    if (t && t.tagName === 'IMG' && (t.classList.contains('hit-icon') || t.classList.contains('cicon'))) {
      const d = document.createElement('div');
      d.className = t.className;
      d.textContent = '?';
      t.replaceWith(d);
    }
  }, true);

  // ---------------------------------------------------------------- Başlat
  async function init() {
    api.onEvent(onEvent);
    try { state.info = await api.info(); } catch (e) { /* varsayılan */ }
    try { state.settings = await api.getSettings(); } catch (e) { /* varsayılan */ }
    applyTheme();
    try { state.skin = await api.getSkin(); } catch (e) { state.skin = null; }
    try { state.account = await api.authStatus(); } catch (e) { state.account = null; }
    try { await refreshProfiles(); } catch (e) { toast(e.message, 'err'); }
    render();
    api.versions().then((v) => { state.versions = v; }).catch((e) => toast('Sürüm listesi alınamadı: ' + e.message, 'warn'));
  }
  init();
})();
