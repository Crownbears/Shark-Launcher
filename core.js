'use strict';
// Crownbears Launcher çekirdeği: indirme, Java, Fabric, profiller, Modrinth, skin, oyunu başlatma.

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const AdmZip = require('adm-zip');

const MANIFEST_URL = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';
const ASSET_URL = 'https://resources.download.minecraft.net';
const FABRIC_META = 'https://meta.fabricmc.net/v2';
const MR = 'https://api.modrinth.com/v2';

const OS_NAME = process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'osx' : 'linux';
const ARCH = process.arch;

const TYPE_DIR = { mod: 'mods', resourcepack: 'resourcepacks', shader: 'shaderpacks' };
const DEFAULT_SETTINGS = {
  theme: 'dark', // dark | light | system
  username: 'Oyuncu',
  ram: 2048,
  showSnapshots: false,
  minimizeOnLaunch: true,
  skinPath: '',
};

let UA = 'CrownbearsLauncher';
const P = {};

function init(base, version) {
  UA = `CrownbearsLauncher/${version} (arkadas-launcher)`;
  P.base = base;
  P.versions = path.join(base, 'versions');
  P.libs = path.join(base, 'libraries');
  P.assets = path.join(base, 'assets');
  P.java = path.join(base, 'java');
  P.profiles = path.join(base, 'profiles');
  P.settings = path.join(base, 'settings.json');
  P.skin = path.join(base, 'skin.png');
  for (const k of ['base', 'versions', 'libs', 'assets', 'java', 'profiles']) {
    fs.mkdirSync(P[k], { recursive: true });
  }
}

// ---------------------------------------------------------------------------
// Ayarlar
// ---------------------------------------------------------------------------
function loadSettings() {
  let s = {};
  try { s = JSON.parse(fs.readFileSync(P.settings, 'utf8')); } catch (e) { /* ilk açılış */ }
  return Object.assign({}, DEFAULT_SETTINGS, s);
}

function saveSettings(patch) {
  const s = Object.assign(loadSettings(), patch || {});
  if (!['dark', 'light', 'system'].includes(s.theme)) s.theme = 'dark';
  s.ram = Math.min(65536, Math.max(1024, Number(s.ram) || 2048));
  s.showSnapshots = !!s.showSnapshots;
  s.minimizeOnLaunch = !!s.minimizeOnLaunch;
  fs.writeFileSync(P.settings, JSON.stringify(s, null, 2));
  return s;
}

// ---------------------------------------------------------------------------
// Ağ / dosya yardımcıları
// ---------------------------------------------------------------------------
async function fetchJson(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'application/json' },
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${url}`);
  return res.json();
}

function sha1File(p) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha1');
    fs.createReadStream(p).on('data', (d) => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
  });
}

async function download(url, dest, opts = {}) {
  const { sha1 = null, checkExisting = true, onProgress = null } = opts;
  if (fs.existsSync(dest)) {
    if (!checkExisting || !sha1 || (await sha1File(dest)) === sha1) return;
  }
  await fsp.mkdir(path.dirname(dest), { recursive: true });
  const tmp = dest + '.part';
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA },
        signal: AbortSignal.timeout(10 * 60 * 1000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${url}`);
      const total = Number(res.headers.get('content-length') || 0);
      let read = 0;
      const body = Readable.fromWeb(res.body);
      if (onProgress) {
        body.on('data', (c) => { read += c.length; onProgress(read, total); });
      }
      await pipeline(body, fs.createWriteStream(tmp));
      if (sha1 && (await sha1File(tmp)) !== sha1) throw new Error('SHA1 uyuşmuyor: ' + path.basename(dest));
      await fsp.rename(tmp, dest);
      return;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr;
}

async function runPool(items, limit, worker) {
  let i = 0;
  let failed = false;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (!failed) {
      const idx = i++;
      if (idx >= items.length) return;
      try {
        await worker(items[idx], idx);
      } catch (e) {
        failed = true;
        throw e;
      }
    }
  });
  await Promise.all(runners);
}

function execFileP(file, args) {
  return new Promise((resolve, reject) => {
    execFile(file, args, (err, stdout) => (err ? reject(err) : resolve(stdout)));
  });
}

// ---------------------------------------------------------------------------
// Mojang sürüm JSON yardımcıları
// ---------------------------------------------------------------------------
function offlineUuid(name) {
  const b = crypto.createHash('md5').update('OfflinePlayer:' + name, 'utf8').digest();
  b[6] = (b[6] & 0x0f) | 0x30;
  b[8] = (b[8] & 0x3f) | 0x80;
  return b.toString('hex');
}

function osMatch(o) {
  if (o.name && o.name !== OS_NAME) return false;
  if (o.arch) {
    if (o.arch === 'x86' && ARCH !== 'ia32') return false;
    if ((o.arch === 'arm64' || o.arch === 'aarch64') && ARCH !== 'arm64') return false;
  }
  return true;
}

function rulesOk(rules) {
  if (!rules || !rules.length) return true;
  let allowed = false;
  for (const r of rules) {
    if (r.features) continue; // demo, özel çözünürlük vb. kullanılmıyor
    if (r.os && !osMatch(r.os)) continue;
    allowed = r.action === 'allow';
  }
  return allowed;
}

function expand(s, vars) {
  return String(s).replace(/\$\{(\w+)\}/g, (_m, k) => (k in vars ? String(vars[k]) : ''));
}

function collectArgs(items, vars) {
  const out = [];
  for (const a of items || []) {
    if (typeof a === 'string') {
      out.push(expand(a, vars));
    } else {
      if (!rulesOk(a.rules)) continue;
      const vals = Array.isArray(a.value) ? a.value : [a.value];
      for (const v of vals) out.push(expand(v, vars));
    }
  }
  return out;
}

function mavenPath(name) {
  const [g, a, v, c] = name.split(':');
  const cl = c ? '-' + c : '';
  return `${g.replace(/\./g, '/')}/${a}/${v}/${a}-${v}${cl}.jar`;
}

let manifestCache = null;
async function getManifest() {
  if (manifestCache) return manifestCache;
  const file = path.join(P.versions, 'manifest.json');
  try {
    manifestCache = await fetchJson(MANIFEST_URL);
    await fsp.writeFile(file, JSON.stringify(manifestCache));
    return manifestCache;
  } catch (e) {
    try {
      manifestCache = JSON.parse(await fsp.readFile(file, 'utf8'));
      return manifestCache;
    } catch (e2) {
      throw new Error('Sürüm listesi alınamadı. İnternet bağlantını kontrol et.');
    }
  }
}

let fabricGamesCache = null;
async function listVersions() {
  const m = await getManifest();
  if (!fabricGamesCache) {
    try {
      fabricGamesCache = (await fetchJson(FABRIC_META + '/versions/game')).map((g) => g.version);
    } catch (e) {
      fabricGamesCache = [];
    }
  }
  return { versions: m.versions.map((v) => ({ id: v.id, type: v.type })), fabric: fabricGamesCache };
}

async function loadMeta(vid) {
  const vjson = path.join(P.versions, vid, vid + '.json');
  const man = await getManifest().catch(() => null);
  const entry = man && man.versions.find((v) => v.id === vid);
  if (entry) await download(entry.url, vjson, { sha1: entry.sha1 });
  if (!fs.existsSync(vjson)) throw new Error(`Sürüm bilgisi bulunamadı (${vid}). İnternet bağlantını kontrol et.`);
  const meta = JSON.parse(await fsp.readFile(vjson, 'utf8'));
  if (meta.inheritsFrom) {
    const parent = await loadMeta(meta.inheritsFrom);
    const merged = Object.assign({}, parent);
    for (const [k, v] of Object.entries(meta)) {
      if (['libraries', 'arguments', 'inheritsFrom'].includes(k)) continue;
      merged[k] = v;
    }
    merged.libraries = (meta.libraries || []).concat(parent.libraries || []);
    if (parent.arguments || meta.arguments) {
      const pa = parent.arguments || {};
      const ca = meta.arguments || {};
      merged.arguments = {
        game: (pa.game || []).concat(ca.game || []),
        jvm: (pa.jvm || []).concat(ca.jvm || []),
      };
    }
    merged._jarId = parent._jarId;
    return merged;
  }
  meta._jarId = vid;
  return meta;
}

async function ensureFabric(game) {
  try {
    const loaders = await fetchJson(`${FABRIC_META}/versions/loader/${game}`);
    const pick = loaders.find((l) => l.loader && l.loader.stable) || loaders[0];
    const lv = pick.loader.version;
    const fid = `fabric-loader-${lv}-${game}`;
    const p = path.join(P.versions, fid, fid + '.json');
    if (!fs.existsSync(p)) {
      const prof = await fetchJson(`${FABRIC_META}/versions/loader/${game}/${lv}/profile/json`);
      await fsp.mkdir(path.dirname(p), { recursive: true });
      await fsp.writeFile(p, JSON.stringify(prof));
    }
    return fid;
  } catch (e) {
    const local = fs.existsSync(P.versions)
      ? fs.readdirSync(P.versions).filter((n) => n.startsWith('fabric-loader-') && n.endsWith('-' + game)).sort()
      : [];
    if (local.length) return local[local.length - 1];
    throw new Error('Fabric bilgisi alınamadı. Bu sürüm Fabric\'i desteklemiyor olabilir ya da internet yok.');
  }
}

// ---------------------------------------------------------------------------
// Java
// ---------------------------------------------------------------------------
function findJava(root) {
  if (!fs.existsSync(root)) return null;
  const exe = OS_NAME === 'windows' ? 'java.exe' : 'java';
  const stack = [root];
  while (stack.length) {
    const d = stack.pop();
    let ents;
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { continue; }
    for (const e of ents) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) stack.push(p);
      else if (e.name === exe && path.basename(d) === 'bin') return p;
    }
  }
  return null;
}

async function ensureJava(major, hooks) {
  const root = path.join(P.java, String(major));
  let exe = findJava(root);
  if (exe) return exe;
  hooks.log(`Java ${major} bulunamadı, adoptium.net (Eclipse Temurin) üzerinden indiriliyor. Bu işlem bir kereye mahsus.`);
  const osMap = { windows: 'windows', osx: 'mac', linux: 'linux' };
  const arch = ARCH === 'arm64' ? 'aarch64' : ARCH === 'ia32' ? 'x32' : 'x64';
  const url = `https://api.adoptium.net/v3/binary/latest/${major}/ga/${osMap[OS_NAME]}/${arch}/jre/hotspot/normal/eclipse`;
  const isZip = OS_NAME === 'windows';
  const archive = path.join(P.java, `jre${major}.${isZip ? 'zip' : 'tar.gz'}`);
  if (fs.existsSync(archive)) fs.unlinkSync(archive);
  await download(url, archive, { onProgress: (a, b) => hooks.task(`Java ${major} indiriliyor`, a, b, 'bytes') });
  hooks.task(`Java ${major} kuruluyor...`);
  fs.rmSync(root, { recursive: true, force: true });
  fs.mkdirSync(root, { recursive: true });
  if (isZip) new AdmZip(archive).extractAllTo(root, true);
  else await execFileP('tar', ['-xzf', archive, '-C', root]);
  try { fs.unlinkSync(archive); } catch (e) { /* önemli değil */ }
  exe = findJava(root);
  if (!exe) throw new Error('Java indirildi ama java dosyası bulunamadı.');
  return exe;
}

// ---------------------------------------------------------------------------
// Profiller
// ---------------------------------------------------------------------------
function validId(id) {
  if (!/^[a-z0-9-]+$/.test(String(id))) throw new Error('Geçersiz profil.');
  return id;
}
function profileDir(id) { return path.join(P.profiles, validId(id)); }

function readProfile(id) {
  const f = path.join(profileDir(id), 'profile.json');
  const p = JSON.parse(fs.readFileSync(f, 'utf8'));
  p.content = p.content || {};
  return p;
}
function writeProfile(p) {
  fs.mkdirSync(profileDir(p.id), { recursive: true });
  fs.writeFileSync(path.join(profileDir(p.id), 'profile.json'), JSON.stringify(p, null, 2));
}
function getProfile(id) {
  try { return readProfile(id); } catch (e) { throw new Error('Profil bulunamadı.'); }
}

function listProfiles() {
  const out = [];
  for (const name of fs.existsSync(P.profiles) ? fs.readdirSync(P.profiles) : []) {
    try { out.push(readProfile(name)); } catch (e) { /* bozuk klasör */ }
  }
  out.sort((a, b) => (b.lastPlayed || b.created || 0) - (a.lastPlayed || a.created || 0));
  return out;
}

function slug(s) {
  return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'profil';
}

function createProfile({ name, version, loader }) {
  name = String(name || '').trim();
  if (!name) throw new Error('Profil adı boş olamaz.');
  if (!version) throw new Error('Bir Minecraft sürümü seç.');
  const id = slug(name).slice(0, 30) + '-' + crypto.randomBytes(3).toString('hex');
  const prof = {
    id, name, version,
    loader: loader === 'fabric' ? 'fabric' : 'vanilla',
    ram: null, created: Date.now(), lastPlayed: null, content: {},
  };
  fs.mkdirSync(path.join(profileDir(id), 'mods'), { recursive: true });
  writeProfile(prof);
  return prof;
}

function updateProfile(id, patch) {
  const p = getProfile(id);
  if (patch.name !== undefined) {
    const n = String(patch.name).trim();
    if (!n) throw new Error('Profil adı boş olamaz.');
    p.name = n;
  }
  if (patch.ram !== undefined) p.ram = patch.ram ? Math.min(65536, Math.max(1024, Number(patch.ram))) : null;
  writeProfile(p);
  return p;
}

function deleteProfile(id) {
  fs.rmSync(profileDir(id), { recursive: true, force: true });
}

// ---------------------------------------------------------------------------
// Profil içeriği (mod / kaynak paketi / shader)
// ---------------------------------------------------------------------------
function listContent(id) {
  const p = getProfile(id);
  const byFile = {};
  for (const [pid, c] of Object.entries(p.content)) byFile[c.file] = Object.assign({ projectId: pid }, c);
  const out = [];
  for (const [type, dir] of Object.entries(TYPE_DIR)) {
    const d = path.join(profileDir(id), dir);
    if (!fs.existsSync(d)) continue;
    for (const name of fs.readdirSync(d)) {
      const enabled = !name.endsWith('.disabled');
      const base = enabled ? name : name.slice(0, -'.disabled'.length);
      if (!/\.(jar|zip)$/i.test(base)) continue;
      const info = byFile[base] || {};
      out.push({
        type, file: base, enabled,
        title: info.title || base, icon: info.icon || null,
        projectId: info.projectId || null, auto: !!info.auto, version: info.version || '',
      });
    }
  }
  return out;
}

function contentPath(id, type, file) {
  if (!TYPE_DIR[type]) throw new Error('Geçersiz içerik türü.');
  const base = path.basename(file);
  return path.join(profileDir(id), TYPE_DIR[type], base);
}

function toggleContent(id, type, file) {
  const on = contentPath(id, type, file);
  const off = on + '.disabled';
  if (fs.existsSync(on)) fs.renameSync(on, off);
  else if (fs.existsSync(off)) fs.renameSync(off, on);
}

function deleteContent(id, type, file) {
  const on = contentPath(id, type, file);
  for (const f of [on, on + '.disabled']) { try { fs.unlinkSync(f); } catch (e) { /* yok */ } }
  const p = getProfile(id);
  for (const [pid, c] of Object.entries(p.content)) {
    if (c.file === path.basename(file) && c.type === type) delete p.content[pid];
  }
  writeProfile(p);
}

// ---------------------------------------------------------------------------
// Modrinth
// ---------------------------------------------------------------------------
async function mrSearch(o) {
  const type = TYPE_DIR[o.type] ? o.type : 'mod';
  const facets = [[`project_type:${type}`]];
  if (type === 'mod') facets.push(['categories:fabric']);
  if (o.gameVersion) facets.push([`versions:${o.gameVersion}`]);
  for (const c of o.categories || []) facets.push([`categories:${c}`]);
  if (o.env === 'client') facets.push(['client_side:required', 'client_side:optional']);
  if (o.env === 'server') facets.push(['server_side:required', 'server_side:optional']);
  const query = String(o.query || '').trim();
  let index = ['relevance', 'downloads', 'follows', 'newest', 'updated'].includes(o.sort) ? o.sort : 'relevance';
  if (!query && index === 'relevance') index = 'downloads'; // arama yoksa en çok indirilenler
  const limit = Math.min(50, Math.max(5, Number(o.limit) || 20));
  const params = new URLSearchParams({
    query, facets: JSON.stringify(facets), index,
    limit: String(limit), offset: String(Math.max(0, (Number(o.page) || 0) * limit)),
  });
  const data = await fetchJson(`${MR}/search?${params}`);
  return {
    total: data.total_hits || 0,
    hits: (data.hits || []).map((h) => ({
      project_id: h.project_id, slug: h.slug, title: h.title, author: h.author,
      description: h.description, icon_url: h.icon_url, downloads: h.downloads, follows: h.follows,
      date_modified: h.date_modified, categories: h.display_categories || h.categories || [],
      client_side: h.client_side, server_side: h.server_side, project_type: h.project_type,
    })),
  };
}

async function installProject(profileId, projectId, type, hooks) {
  hooks = hooks || { task() {}, log() {} };
  if (!TYPE_DIR[type]) throw new Error('Geçersiz içerik türü.');
  const profile = getProfile(profileId);
  if (type === 'mod' && profile.loader !== 'fabric') {
    throw new Error('Mod yüklemek için Fabric yükleyicili bir profil gerekli.');
  }
  const gv = JSON.stringify([profile.version]);
  const done = new Set();
  const installed = [];

  async function pickVersion(pid, t) {
    const qp = new URLSearchParams({ game_versions: gv });
    if (t === 'mod') qp.set('loaders', JSON.stringify(['fabric']));
    const vs = await fetchJson(`${MR}/project/${pid}/version?${qp}`);
    if (!vs.length) return null;
    return vs.find((v) => v.version_type === 'release') || vs[0];
  }

  async function inst(pid, vid, t, top) {
    try {
      const v = vid ? await fetchJson(`${MR}/version/${vid}`) : await pickVersion(pid, t);
      if (!v) throw new Error(`Bu sürüm (${profile.version}) için uygun dosya bulunamadı.`);
      if (done.has(v.project_id)) return;
      done.add(v.project_id);
      if (t === 'mod') {
        for (const d of v.dependencies || []) {
          if (d.dependency_type === 'required' && (d.project_id || d.version_id) && !done.has(d.project_id)) {
            await inst(d.project_id, d.version_id, 'mod', false);
          }
        }
      }
      const f = v.files.find((x) => x.primary) || v.files[0];
      const fname = path.basename(f.filename);
      const dir = path.join(profileDir(profileId), TYPE_DIR[t]);
      await fsp.mkdir(dir, { recursive: true });
      hooks.task('İndiriliyor: ' + fname);
      await download(f.url, path.join(dir, fname), { sha1: f.hashes && f.hashes.sha1 });
      let info = {};
      try {
        const pr = await fetchJson(`${MR}/project/${v.project_id}`);
        info = { title: pr.title, icon: pr.icon_url };
      } catch (e) { /* başlıksız da olur */ }
      const cur = getProfile(profileId);
      const prev = cur.content[v.project_id];
      if (prev && prev.file !== fname) {
        try { fs.unlinkSync(path.join(dir, prev.file)); } catch (e) { /* yok */ }
        try { fs.unlinkSync(path.join(dir, prev.file + '.disabled')); } catch (e) { /* yok */ }
      }
      cur.content[v.project_id] = {
        title: info.title || fname, icon: info.icon || null, file: fname, type: t,
        version: v.version_number, auto: prev && !prev.auto ? false : !top,
      };
      writeProfile(cur);
      installed.push({ projectId: v.project_id, title: info.title || fname, auto: !top });
    } catch (e) {
      if (top) throw e;
      hooks.log('Bağımlılık yüklenemedi: ' + e.message);
    }
  }

  await inst(projectId, null, type, true);
  return installed;
}

// ---------------------------------------------------------------------------
// Skin (CustomSkinLoader ile)
// ---------------------------------------------------------------------------
function pngSize(buf) {
  if (buf.length < 24 || buf.slice(0, 8).toString('hex') !== '89504e470d0a1a0a') {
    throw new Error('Bu bir PNG dosyası değil.');
  }
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
}

function setSkin(file) {
  const buf = fs.readFileSync(file);
  const [w, h] = pngSize(buf);
  const ok = [[64, 64], [64, 32], [128, 128], [128, 64]].some(([a, b]) => a === w && b === h);
  if (!ok) throw new Error(`Skin boyutu 64x64 veya 64x32 olmalı (seçilen: ${w}x${h}).`);
  fs.copyFileSync(file, P.skin);
  saveSettings({ skinPath: P.skin });
}

function getSkinDataUrl() {
  if (!fs.existsSync(P.skin)) return null;
  return 'data:image/png;base64,' + fs.readFileSync(P.skin).toString('base64');
}

function clearSkin() {
  try { fs.unlinkSync(P.skin); } catch (e) { /* yok */ }
  saveSettings({ skinPath: '' });
}

async function applySkin(profile, username, hooks) {
  if (!fs.existsSync(P.skin)) return;
  const dir = path.join(profileDir(profile.id), 'CustomSkinLoader', 'LocalSkin', 'skins');
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(P.skin, path.join(dir, username + '.png'));
  if (profile.loader !== 'fabric') {
    hooks.log('Skin kaydedildi ama görünmesi için profilin Fabric olması gerekir.');
    return;
  }
  const modsDir = path.join(profileDir(profile.id), 'mods');
  const has = fs.existsSync(modsDir) && fs.readdirSync(modsDir).some(
    (f) => f.toLowerCase().includes('customskinloader') && !f.endsWith('.disabled'));
  if (!has) {
    hooks.log('Skin modu (CustomSkinLoader) Modrinth\'ten yükleniyor...');
    await installProject(profile.id, 'customskinloader', 'mod', hooks);
  }
}

// ---------------------------------------------------------------------------
// Oyunu başlat
// ---------------------------------------------------------------------------
async function launchProfile(profileId, hooks) {
  const profile = getProfile(profileId);
  const settings = loadSettings();
  const username = String(settings.username || '').trim();
  if (!/^[A-Za-z0-9_]{3,16}$/.test(username)) {
    throw new Error('Ayarlar sayfasından geçerli bir kullanıcı adı gir (3-16 karakter; harf, rakam, _).');
  }
  const gameDir = profileDir(profileId);
  fs.mkdirSync(path.join(gameDir, 'mods'), { recursive: true });
  const ram = Math.max(512, Number(profile.ram || settings.ram) || 2048);

  hooks.task('Sürüm bilgisi alınıyor...');
  const versionId = profile.loader === 'fabric' ? await ensureFabric(profile.version) : profile.version;
  const meta = await loadMeta(versionId);
  const java = await ensureJava((meta.javaVersion && meta.javaVersion.majorVersion) || 8, hooks);

  const jarId = meta._jarId;
  const clientJar = path.join(P.versions, jarId, jarId + '.jar');
  const tasks = new Map();
  const cp = [];
  const natives = [];
  const add = (url, dest, sha1, check = true) => tasks.set(dest, { url, dest, sha1, check });

  add(meta.downloads.client.url, clientJar, meta.downloads.client.sha1);

  for (const lib of meta.libraries) {
    if (!rulesOk(lib.rules)) continue;
    const dl = lib.downloads || {};
    const art = dl.artifact;
    if (art && art.path && art.url) {
      const p = path.join(P.libs, art.path);
      add(art.url, p, art.sha1);
      if (!cp.includes(p)) cp.push(p);
    } else if (!lib.downloads && lib.name && lib.url) { // Fabric tarzı maven kütüphanesi
      const rel = mavenPath(lib.name);
      const p = path.join(P.libs, rel);
      const baseUrl = lib.url.endsWith('/') ? lib.url : lib.url + '/';
      add(baseUrl + rel, p, lib.sha1 || null);
      if (!cp.includes(p)) cp.push(p);
    }
    if (lib.natives && lib.natives[OS_NAME]) {
      const key = lib.natives[OS_NAME].replace('${arch}', ARCH === 'ia32' ? '32' : '64');
      const c = dl.classifiers && dl.classifiers[key];
      if (c) {
        const p = path.join(P.libs, c.path);
        add(c.url, p, c.sha1);
        natives.push({ jar: p, exclude: (lib.extract && lib.extract.exclude) || [] });
      }
    }
  }

  const ai = meta.assetIndex;
  const indexPath = path.join(P.assets, 'indexes', ai.id + '.json');
  await download(ai.url, indexPath, { sha1: ai.sha1 });
  const index = JSON.parse(await fsp.readFile(indexPath, 'utf8'));
  for (const o of Object.values(index.objects)) {
    const h = o.hash;
    add(`${ASSET_URL}/${h.slice(0, 2)}/${h}`, path.join(P.assets, 'objects', h.slice(0, 2), h), h, false);
  }

  const list = [...tasks.values()];
  let finished = 0;
  hooks.task('Dosyalar indiriliyor', 0, list.length);
  hooks.log(`${list.length} dosya kontrol ediliyor / indiriliyor...`);
  await runPool(list, 16, async (t) => {
    await download(t.url, t.dest, { sha1: t.sha1, checkExisting: t.check });
    finished++;
    if (finished % 8 === 0 || finished === list.length) hooks.task('Dosyalar indiriliyor', finished, list.length);
  });

  let assetsGame = P.assets;
  if (index.map_to_resources || index.virtual) {
    const target = index.map_to_resources ? path.join(gameDir, 'resources') : path.join(P.assets, 'virtual', 'legacy');
    for (const [name, o] of Object.entries(index.objects)) {
      const src = path.join(P.assets, 'objects', o.hash.slice(0, 2), o.hash);
      const dst = path.join(target, name);
      if (!fs.existsSync(dst)) {
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        fs.copyFileSync(src, dst);
      }
    }
    assetsGame = target;
  }

  const nativesDir = path.join(gameDir, '.natives');
  fs.rmSync(nativesDir, { recursive: true, force: true });
  fs.mkdirSync(nativesDir, { recursive: true });
  for (const n of natives) {
    const z = new AdmZip(n.jar);
    for (const e of z.getEntries()) {
      if (e.isDirectory || n.exclude.some((x) => e.entryName.startsWith(x))) continue;
      z.extractEntryTo(e, nativesDir, true, true);
    }
  }

  try {
    await applySkin(profile, username, hooks);
  } catch (e) {
    hooks.log('Skin uygulanamadı (oyun yine de açılacak): ' + e.message);
  }

  const classpath = cp.concat([clientJar]).join(path.delimiter);
  const vars = {
    auth_player_name: username, version_name: versionId, game_directory: gameDir,
    assets_root: P.assets, assets_index_name: ai.id, game_assets: assetsGame,
    auth_uuid: offlineUuid(username), auth_access_token: '0', auth_session: '0',
    clientid: '0', auth_xuid: '0', user_type: 'legacy', user_properties: '{}',
    version_type: meta.type || 'release', natives_directory: nativesDir,
    launcher_name: 'CrownbearsLauncher', launcher_version: '1', classpath,
  };

  let jvmArgs;
  let gameArgs;
  if (meta.arguments) {
    jvmArgs = collectArgs(meta.arguments.jvm, vars);
    gameArgs = collectArgs(meta.arguments.game, vars);
  } else { // eski format
    jvmArgs = ['-Djava.library.path=' + nativesDir, '-cp', classpath];
    gameArgs = (meta.minecraftArguments || '').split(/\s+/).filter(Boolean).map((a) => expand(a, vars));
  }

  const args = [`-Xmx${ram}M`, '-Xms512M', '-Dlog4j2.formatMsgNoLookups=true']
    .concat(jvmArgs, [meta.mainClass], gameArgs);

  hooks.task('Oyun başlatılıyor...');
  hooks.log(`Oyun başlatılıyor: ${versionId} (${username})`);
  const child = spawn(java, args, { cwd: gameDir, windowsHide: true });
  const onData = (d) => String(d).split(/\r?\n/).filter(Boolean).forEach((l) => hooks.log(l));
  child.stdout.on('data', onData);
  child.stderr.on('data', onData);
  child.on('error', (err) => hooks.log('Başlatma hatası: ' + err.message));
  child.on('exit', (code) => hooks.exit(code));

  const cur = getProfile(profileId);
  cur.lastPlayed = Date.now();
  writeProfile(cur);
  return child;
}

module.exports = {
  init, P, OS_NAME,
  loadSettings, saveSettings,
  listVersions,
  listProfiles, getProfile, createProfile, updateProfile, deleteProfile, profileDir,
  listContent, toggleContent, deleteContent,
  mrSearch, installProject,
  setSkin, getSkinDataUrl, clearSkin,
  launchProfile,
  // test için
  _t: { rulesOk, collectArgs, mavenPath, offlineUuid, pngSize, loadMeta, slug },
};
