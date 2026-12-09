'use strict';
// Shark Launcher çekirdeği: indirme, Java, yükleyiciler (Fabric/Quilt/Forge/NeoForge/OptiFine),
// profiller, Modrinth, CurseForge, skin ve oyunu başlatma.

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
const MR = 'https://api.modrinth.com/v2';
const CF = 'https://api.curseforge.com/v1';
const FORGE_PROMOS = 'https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json';
const NEO_API = 'https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/neoforge';
const META = {
  fabric: { base: 'https://meta.fabricmc.net/v2', prefix: 'fabric-loader' },
  quilt: { base: 'https://meta.quiltmc.org/v3', prefix: 'quilt-loader' },
};

const OS_NAME = process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'osx' : 'linux';
const ARCH = process.arch;

const TYPE_DIR = { mod: 'mods', resourcepack: 'resourcepacks', shader: 'shaderpacks' };
const LOADERS = ['vanilla', 'fabric', 'quilt', 'forge', 'neoforge', 'optifine'];
const MR_LOADERS = { fabric: ['fabric'], quilt: ['quilt', 'fabric'], forge: ['forge'], neoforge: ['neoforge'] };
const CF_LOADER = { forge: 1, fabric: 4, quilt: 5, neoforge: 6 };
const CF_SORT = { relevance: 2, downloads: 6, updated: 3, newest: 11, name: 4 };

const DEFAULT_SETTINGS = {
  theme: 'dark', // dark | light | system
  username: 'Oyuncu',
  accountMode: 'offline', // offline | microsoft
  ram: 2048,
  showSnapshots: false,
  minimizeOnLaunch: true,
  skinPath: '',
  curseforgeKey: '',
  msClientId: '',
};

let UA = 'SharkLauncher';
const P = {};

function init(base, version) {
  UA = `SharkLauncher/${version} (arkadas-launcher)`;
  P.base = base;
  P.versions = path.join(base, 'versions');
  P.libs = path.join(base, 'libraries');
  P.assets = path.join(base, 'assets');
  P.java = path.join(base, 'java');
  P.cache = path.join(base, 'cache');
  P.profiles = path.join(base, 'profiles');
  P.settings = path.join(base, 'settings.json');
  P.skin = path.join(base, 'skin.png');
  for (const k of ['base', 'versions', 'libs', 'assets', 'java', 'cache', 'profiles']) {
    fs.mkdirSync(P[k], { recursive: true });
  }
}

// ---------------------------------------------------------------------------
// Ayarlar ve anahtarlar
// ---------------------------------------------------------------------------
function loadSettings() {
  let s = {};
  try { s = JSON.parse(fs.readFileSync(P.settings, 'utf8')); } catch (e) { /* ilk açılış */ }
  return Object.assign({}, DEFAULT_SETTINGS, s);
}

function saveSettings(patch) {
  const s = Object.assign(loadSettings(), patch || {});
  if (!['dark', 'light', 'system'].includes(s.theme)) s.theme = 'dark';
  if (!['offline', 'microsoft'].includes(s.accountMode)) s.accountMode = 'offline';
  s.ram = Math.min(65536, Math.max(1024, Number(s.ram) || 2048));
  s.showSnapshots = !!s.showSnapshots;
  s.minimizeOnLaunch = !!s.minimizeOnLaunch;
  s.curseforgeKey = String(s.curseforgeKey || '').trim();
  s.msClientId = String(s.msClientId || '').trim();
  fs.writeFileSync(P.settings, JSON.stringify(s, null, 2));
  return s;
}

// Derleme sırasında (GitHub secrets) eklenen anahtarlar: build-config.json
function loadBuildConfig() {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'build-config.json'), 'utf8')); } catch (e) { return {}; }
}
function getKeys() {
  const b = loadBuildConfig();
  const s = loadSettings();
  return {
    cf: String(s.curseforgeKey || b.curseforgeKey || '').trim(),
    ms: String(s.msClientId || b.msClientId || '').trim(),
    cfFromBuild: !!b.curseforgeKey,
    msFromBuild: !!b.msClientId,
  };
}

// ---------------------------------------------------------------------------
// Ağ / dosya yardımcıları
// ---------------------------------------------------------------------------
async function fetchJson(url, headers) {
  const res = await fetch(url, {
    headers: Object.assign({ 'User-Agent': UA, Accept: 'application/json' }, headers || {}),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status}: ${url}`);
    err.status = res.status;
    throw err;
  }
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

// Java ile bir komut çalıştırır (yükleyiciler için); çıktıyı log'a akıtır.
function runJava(java, args, cwd, hooks) {
  return new Promise((resolve, reject) => {
    const tail = [];
    const c = spawn(java, args, { cwd, windowsHide: true });
    const on = (d) => String(d).split(/\r?\n/).filter(Boolean).forEach((l) => {
      tail.push(l);
      if (tail.length > 15) tail.shift();
      hooks.log(l);
    });
    c.stdout.on('data', on);
    c.stderr.on('data', on);
    c.on('error', reject);
    c.on('exit', (code) => (code === 0 ? resolve()
      : reject(new Error(`Yükleyici başarısız oldu (kod ${code}).\n` + tail.slice(-6).join('\n')))));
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

function cmpVer(a, b) {
  const pa = String(a).split(/[.\-+]/);
  const pb = String(b).split(/[.\-+]/);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] === undefined ? '' : pa[i];
    const y = pb[i] === undefined ? '' : pb[i];
    const nx = /^\d+$/.test(x);
    const ny = /^\d+$/.test(y);
    if (nx && ny) { if (+x !== +y) return +x - +y; } else if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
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

// NeoForge sürüm numarası, Minecraft sürümünden türer (1.21.1 -> 21.1.x)
function neoPrefix(mc) {
  const m = /^1\.(\d+)(?:\.(\d+))?$/.exec(mc);
  return m ? `${m[1]}.${m[2] || 0}.` : mc + '.';
}

let loaderListsCache = null;
async function loadLoaderLists(manifest) {
  if (loaderListsCache) return loaderListsCache;
  const rs = await Promise.allSettled([
    fetchJson(META.fabric.base + '/versions/game'),
    fetchJson(META.quilt.base + '/versions/game'),
    fetchJson(FORGE_PROMOS),
    fetchJson(NEO_API),
  ]);
  const out = { fabric: [], quilt: [], forge: [], neoforge: [] };
  if (rs[0].status === 'fulfilled') out.fabric = rs[0].value.map((g) => g.version);
  if (rs[1].status === 'fulfilled') out.quilt = rs[1].value.map((g) => g.version);
  if (rs[2].status === 'fulfilled') {
    out.forge = [...new Set(Object.keys(rs[2].value.promos || {}).map((k) => k.replace(/-(latest|recommended)$/, '')))];
  }
  if (rs[3].status === 'fulfilled') {
    const vs = rs[3].value.versions || [];
    out.neoforge = manifest.versions.map((v) => v.id).filter((id) => vs.some((v) => v.startsWith(neoPrefix(id))));
  }
  if (rs.every((r) => r.status === 'fulfilled')) loaderListsCache = out;
  return out;
}

async function listVersions() {
  const m = await getManifest();
  const loaders = await loadLoaderLists(m);
  return { versions: m.versions.map((v) => ({ id: v.id, type: v.type })), loaders };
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
// Yükleyiciler: Fabric / Quilt / Forge / NeoForge / OptiFine
// ---------------------------------------------------------------------------
async function ensureFabricLike(kind, game) {
  const m = META[kind];
  try {
    const loaders = await fetchJson(`${m.base}/versions/loader/${game}`);
    const pick = loaders.find((l) => l.loader && l.loader.stable)
      || loaders.find((l) => l.loader && !String(l.loader.version).includes('-'))
      || loaders[0];
    const lv = pick.loader.version;
    const fid = `${m.prefix}-${lv}-${game}`;
    const p = path.join(P.versions, fid, fid + '.json');
    if (!fs.existsSync(p)) {
      const prof = await fetchJson(`${m.base}/versions/loader/${game}/${lv}/profile/json`);
      await fsp.mkdir(path.dirname(p), { recursive: true });
      await fsp.writeFile(p, JSON.stringify(prof));
    }
    return fid;
  } catch (e) {
    const local = fs.existsSync(P.versions)
      ? fs.readdirSync(P.versions).filter((n) => n.startsWith(m.prefix + '-') && n.endsWith('-' + game)).sort()
      : [];
    if (local.length) return local[local.length - 1];
    throw new Error(`${kind === 'quilt' ? 'Quilt' : 'Fabric'} bilgisi alınamadı. Bu sürümü desteklemiyor olabilir ya da internet yok.`);
  }
}

async function resolveForge(mc) {
  const promos = (await fetchJson(FORGE_PROMOS)).promos || {};
  const v = promos[`${mc}-recommended`] || promos[`${mc}-latest`];
  if (!v) throw new Error(`Forge, Minecraft ${mc} için bulunamadı.`);
  const full = `${mc}-${v}`;
  return {
    ver: v,
    id: `${mc}-forge-${v}`,
    url: `https://maven.minecraftforge.net/net/minecraftforge/forge/${full}/forge-${full}-installer.jar`,
  };
}

async function resolveNeoForge(mc) {
  const data = await fetchJson(NEO_API);
  const prefix = neoPrefix(mc);
  const list = (data.versions || []).filter((v) => v.startsWith(prefix)).sort(cmpVer);
  if (!list.length) throw new Error(`NeoForge, Minecraft ${mc} için bulunamadı.`);
  const stable = list.filter((v) => !/-(alpha|beta|rc|snapshot)/i.test(v));
  const pick = (stable.length ? stable : list)[(stable.length ? stable : list).length - 1];
  return {
    ver: pick,
    id: `neoforge-${pick}`,
    url: `https://maven.neoforged.net/releases/net/neoforged/neoforge/${pick}/neoforge-${pick}-installer.jar`,
  };
}

async function prefetchVanilla(mc, hooks) {
  const meta = await loadMeta(mc);
  const c = meta.downloads.client;
  hooks.task('Minecraft dosyası indiriliyor...');
  await download(c.url, path.join(P.versions, mc, mc + '.jar'), { sha1: c.sha1 });
  return meta;
}

const versionJsonExists = (id) => fs.existsSync(path.join(P.versions, id, id + '.json'));

async function ensureForgeLike(profile, hooks) {
  const kind = profile.loader;
  const nice = kind === 'forge' ? 'Forge' : 'NeoForge';
  const info = kind === 'forge' ? await resolveForge(profile.version) : await resolveNeoForge(profile.version);
  if (versionJsonExists(info.id)) return info.id;

  const meta = await prefetchVanilla(profile.version, hooks);
  const java = await ensureJava((meta.javaVersion && meta.javaVersion.majorVersion) || 8, hooks);
  const inst = path.join(P.cache, `${kind}-${info.ver}-installer.jar`);
  await download(info.url, inst, { onProgress: (a, b) => hooks.task(`${nice} yükleyicisi indiriliyor`, a, b, 'bytes') });

  const lp = path.join(P.base, 'launcher_profiles.json');
  if (!fs.existsSync(lp)) fs.writeFileSync(lp, JSON.stringify({ profiles: {}, settings: {}, version: 3 }));
  hooks.task(`${nice} kuruluyor (birkaç dakika sürebilir)...`);
  hooks.log(`${nice} ${info.ver} yükleyicisi çalıştırılıyor...`);
  await runJava(java, ['-jar', inst, '--installClient', P.base], P.base, hooks);

  if (versionJsonExists(info.id)) return info.id;
  const found = fs.readdirSync(P.versions).filter((n) => n.includes(kind) && n.includes(info.ver) && versionJsonExists(n));
  if (found.length) return found[0];
  throw new Error(`${nice} kurulumu bitti ama sürüm dosyası bulunamadı.`);
}

function parseOptifineName(file) {
  const m = /OptiFine_(\d+(?:\.\d+){1,2})_(HD_[A-Za-z0-9_]+)\.jar$/i.exec(path.basename(file));
  return m ? { mc: m[1], edition: m[2] } : null;
}

async function ensureOptiFine(profile, hooks) {
  const edition = profile.optifine && profile.optifine.edition;
  const ofJar = path.join(profileDir(profile.id), 'optifine', 'OptiFine.jar');
  if (!edition || !fs.existsSync(ofJar)) throw new Error('OptiFine dosyası bulunamadı. Profili silip OptiFine .jar dosyasıyla yeniden oluştur.');
  const mc = profile.version;
  const id = `${mc}-OptiFine_${edition}`;
  if (versionJsonExists(id)) return id;

  const meta = await prefetchVanilla(mc, hooks);
  const java = await ensureJava((meta.javaVersion && meta.javaVersion.majorVersion) || 8, hooks);
  const tag = `${mc}_${edition}`;
  const outJar = path.join(P.libs, 'optifine', 'OptiFine', tag, `OptiFine-${tag}.jar`);
  fs.mkdirSync(path.dirname(outJar), { recursive: true });
  hooks.task('OptiFine kuruluyor...');
  hooks.log('OptiFine, Minecraft dosyasına uyarlanıyor...');
  await runJava(java, ['-cp', ofJar, 'optifine.Patcher', path.join(P.versions, mc, mc + '.jar'), ofJar, outJar], P.base, hooks);
  if (!fs.existsSync(outJar)) throw new Error('OptiFine dosyası oluşturulamadı. Bu OptiFine sürümü otomatik kurulumu desteklemiyor olabilir.');

  // launchwrapper-of kütüphanesini OptiFine jar'ının içinden çıkar
  const z = new AdmZip(ofJar);
  let lwVer = null;
  for (const e of z.getEntries()) {
    const m = /^launchwrapper-of-([\d.]+)\.jar$/.exec(e.entryName);
    if (m) {
      lwVer = m[1];
      const dir = path.join(P.libs, 'optifine', 'launchwrapper-of', lwVer);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, e.entryName), e.getData());
    }
  }
  const libs = [{ name: `optifine:OptiFine:${tag}` }];
  if (lwVer) libs.push({ name: `optifine:launchwrapper-of:${lwVer}` });
  const child = {
    id, inheritsFrom: mc, type: meta.type || 'release',
    mainClass: 'net.minecraft.launchwrapper.Launch', libraries: libs,
  };
  if (meta.arguments) child.arguments = { game: ['--tweakClass', 'optifine.OptiFineTweaker'] };
  else child.minecraftArguments = (meta.minecraftArguments || '') + ' --tweakClass optifine.OptiFineTweaker';
  fs.mkdirSync(path.join(P.versions, id), { recursive: true });
  fs.writeFileSync(path.join(P.versions, id, id + '.json'), JSON.stringify(child, null, 2));
  return id;
}

async function ensureLoader(profile, hooks) {
  switch (profile.loader) {
    case 'fabric': return ensureFabricLike('fabric', profile.version);
    case 'quilt': return ensureFabricLike('quilt', profile.version);
    case 'forge':
    case 'neoforge': return ensureForgeLike(profile, hooks);
    case 'optifine': return ensureOptiFine(profile, hooks);
    default: return profile.version;
  }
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

function createProfile({ name, version, loader, optifineJar }) {
  name = String(name || '').trim();
  if (!name) throw new Error('Profil adı boş olamaz.');
  loader = LOADERS.includes(loader) ? loader : 'vanilla';
  let extra = {};
  let optifineInfo = null;
  if (loader === 'optifine') {
    if (!optifineJar) throw new Error('OptiFine .jar dosyasını seç.');
    optifineInfo = parseOptifineName(optifineJar);
    if (!optifineInfo) throw new Error('Dosya adı tanınmadı. OptiFine_1.20.1_HD_U_I6.jar gibi bir ad bekleniyor.');
    version = optifineInfo.mc;
    extra = { optifine: { edition: optifineInfo.edition } };
  }
  if (!version) throw new Error('Bir Minecraft sürümü seç.');
  const id = slug(name).slice(0, 30) + '-' + crypto.randomBytes(3).toString('hex');
  const prof = Object.assign({
    id, name, version, loader, ram: null, created: Date.now(), lastPlayed: null, content: {},
  }, extra);
  fs.mkdirSync(path.join(profileDir(id), 'mods'), { recursive: true });
  if (optifineInfo) {
    fs.mkdirSync(path.join(profileDir(id), 'optifine'), { recursive: true });
    fs.copyFileSync(optifineJar, path.join(profileDir(id), 'optifine', 'OptiFine.jar'));
  }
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
        source: info.source || '',
      });
    }
  }
  return out;
}

function contentPath(id, type, file) {
  if (!TYPE_DIR[type]) throw new Error('Geçersiz içerik türü.');
  return path.join(profileDir(id), TYPE_DIR[type], path.basename(file));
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

function recordContent(profileId, key, entry, dir) {
  const cur = getProfile(profileId);
  const prev = cur.content[key];
  if (prev && prev.file !== entry.file) {
    try { fs.unlinkSync(path.join(dir, prev.file)); } catch (e) { /* yok */ }
    try { fs.unlinkSync(path.join(dir, prev.file + '.disabled')); } catch (e) { /* yok */ }
  }
  entry.auto = prev && !prev.auto ? false : entry.auto;
  cur.content[key] = entry;
  writeProfile(cur);
}

// ---------------------------------------------------------------------------
// Modrinth
// ---------------------------------------------------------------------------
async function mrSearch(o) {
  const type = TYPE_DIR[o.type] ? o.type : 'mod';
  const facets = [[`project_type:${type}`]];
  const ml = MR_LOADERS[o.loader];
  if (type === 'mod' && ml) facets.push(ml.map((l) => `categories:${l}`));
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
      source: 'modrinth',
      project_id: h.project_id, slug: h.slug, title: h.title, author: h.author,
      description: h.description, icon_url: h.icon_url, downloads: h.downloads, follows: h.follows,
      date_modified: h.date_modified, categories: h.display_categories || h.categories || [],
      client_side: h.client_side, server_side: h.server_side, project_type: h.project_type,
      website: `https://modrinth.com/${h.project_type || type}/${h.slug}`,
    })),
  };
}

async function installProject(profileId, projectId, type, hooks) {
  hooks = hooks || { task() {}, log() {} };
  if (!TYPE_DIR[type]) throw new Error('Geçersiz içerik türü.');
  const profile = getProfile(profileId);
  const loaders = MR_LOADERS[profile.loader];
  if (type === 'mod' && !loaders) {
    throw new Error('Bu profilin yükleyicisi mod desteklemiyor. Fabric, Quilt, Forge veya NeoForge profili oluştur.');
  }
  const gv = JSON.stringify([profile.version]);
  const done = new Set();
  const installed = [];

  async function pickVersion(pid, t) {
    const qp = new URLSearchParams({ game_versions: gv });
    if (t === 'mod') qp.set('loaders', JSON.stringify(loaders));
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
      recordContent(profileId, v.project_id, {
        title: info.title || fname, icon: info.icon || null, file: fname, type: t,
        version: v.version_number, auto: !top, source: 'modrinth',
      }, dir);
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
// CurseForge (sadece modlar)
// ---------------------------------------------------------------------------
function cfHeaders() {
  const key = getKeys().cf;
  if (!key) throw new Error('CurseForge API anahtarı yok. Ayarlar > API anahtarları bölümüne ekle.');
  return { 'x-api-key': key };
}
async function cfFetch(pathAndQuery) {
  try {
    return await fetchJson(CF + pathAndQuery, cfHeaders());
  } catch (e) {
    if (e.status === 403 || e.status === 401) throw new Error('CurseForge API anahtarı geçersiz ya da reddedildi.');
    throw e;
  }
}

let cfCatsCache = null;
async function cfCategories() {
  if (cfCatsCache) return cfCatsCache;
  const r = await cfFetch('/categories?gameId=432&classId=6');
  cfCatsCache = (r.data || []).filter((c) => !c.isClass).map((c) => ({ id: c.id, name: c.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return cfCatsCache;
}

async function cfSearch(o) {
  const limit = Math.min(50, Math.max(5, Number(o.limit) || 20));
  const index = Math.max(0, (Number(o.page) || 0) * limit);
  const query = String(o.query || '').trim();
  if (index + limit > 10000) return { total: 10000, hits: [] };
  let sortKey = ['relevance', 'downloads', 'updated', 'newest', 'name'].includes(o.sort) ? o.sort : 'relevance';
  let sortField = CF_SORT[sortKey];
  if (sortKey === 'relevance' && !query) sortField = CF_SORT.downloads; // arama yoksa en çok indirilenler
  const qp = new URLSearchParams({
    gameId: '432', classId: '6', searchFilter: query, sortField: String(sortField),
    sortOrder: sortKey === 'name' ? 'asc' : 'desc', pageSize: String(limit), index: String(index),
  });
  if (o.gameVersion) qp.set('gameVersion', o.gameVersion);
  if (CF_LOADER[o.loader]) qp.set('modLoaderType', String(CF_LOADER[o.loader]));
  if (o.category) qp.set('categoryId', String(o.category));
  const r = await cfFetch('/mods/search?' + qp);
  return {
    total: Math.min(10000, (r.pagination && r.pagination.totalCount) || 0),
    hits: (r.data || []).map((m) => ({
      source: 'curseforge',
      project_id: 'cf:' + m.id, cf_id: m.id, slug: m.slug, title: m.name,
      author: m.authors && m.authors[0] ? m.authors[0].name : '',
      description: m.summary, icon_url: m.logo ? (m.logo.thumbnailUrl || m.logo.url) : null,
      downloads: m.downloadCount, follows: m.thumbsUpCount || 0, date_modified: m.dateModified,
      categories: (m.categories || []).map((c) => c.name),
      client_side: 'optional', server_side: 'optional', project_type: 'mod',
      website: m.links && m.links.websiteUrl ? m.links.websiteUrl : `https://www.curseforge.com/minecraft/mc-mods/${m.slug}`,
    })),
  };
}

async function cfInstall(profileId, modId, hooks) {
  hooks = hooks || { task() {}, log() {} };
  const profile = getProfile(profileId);
  const lt = CF_LOADER[profile.loader];
  if (!lt) throw new Error('Bu profilin yükleyicisi mod desteklemiyor. Fabric, Quilt, Forge veya NeoForge profili oluştur.');
  const dir = path.join(profileDir(profileId), 'mods');
  const done = new Set();
  const installed = [];

  async function pickFile(mid) {
    const qp = new URLSearchParams({ gameVersion: profile.version, modLoaderType: String(lt), pageSize: '50' });
    const r = await cfFetch(`/mods/${mid}/files?${qp}`);
    const files = (r.data || []).filter((f) => f.isAvailable !== false);
    files.sort((a, b) => new Date(b.fileDate) - new Date(a.fileDate));
    return files.find((f) => f.releaseType === 1 && f.downloadUrl) || files.find((f) => f.downloadUrl) || files[0] || null;
  }

  async function inst(mid, top) {
    try {
      if (done.has(mid)) return;
      done.add(mid);
      const f = await pickFile(mid);
      if (!f) throw new Error(`Bu sürüm (${profile.version}) ve yükleyici için dosya bulunamadı.`);
      for (const d of f.dependencies || []) {
        if (d.relationType === 3) await inst(d.modId, false); // gerekli bağımlılık
      }
      if (!f.downloadUrl) {
        throw new Error('Bu modun yapımcısı CurseForge dışından indirmeyi kapatmış. Modu CurseForge sayfasından elle indirip profilin mods klasörüne koyabilirsin.');
      }
      const fname = path.basename(f.fileName);
      await fsp.mkdir(dir, { recursive: true });
      hooks.task('İndiriliyor: ' + fname);
      const h = (f.hashes || []).find((x) => x.algo === 1);
      await download(f.downloadUrl, path.join(dir, fname), { sha1: h ? h.value : null });
      let info = {};
      try {
        const m = (await cfFetch('/mods/' + mid)).data;
        info = { title: m.name, icon: m.logo ? (m.logo.thumbnailUrl || m.logo.url) : null };
      } catch (e) { /* başlıksız da olur */ }
      recordContent(profileId, 'cf:' + mid, {
        title: info.title || fname, icon: info.icon || null, file: fname, type: 'mod',
        version: f.displayName || fname, auto: !top, source: 'curseforge',
      }, dir);
      installed.push({ projectId: 'cf:' + mid, title: info.title || fname, auto: !top });
    } catch (e) {
      if (top) throw e;
      hooks.log('Bağımlılık yüklenemedi: ' + e.message);
    }
  }

  await inst(Number(modId), true);
  return installed;
}

// ---------------------------------------------------------------------------
// Skin (offline modda CustomSkinLoader ile)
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
  if (!MR_LOADERS[profile.loader]) {
    hooks.log('Skin kaydedildi ama görünmesi için profilin Fabric, Quilt, Forge veya NeoForge olması gerekir.');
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

  // Hesap: offline ya da Microsoft
  let username;
  let uuid;
  let token = '0';
  let userType = 'legacy';
  let xuid = '0';
  const microsoft = settings.accountMode === 'microsoft';
  if (microsoft) {
    const a = hooks.getAuth ? await hooks.getAuth() : null;
    if (!a) throw new Error('Microsoft hesabıyla giriş yapmamışsın. Ayarlar > Hesap bölümünden giriş yap.');
    username = a.name; uuid = a.uuid; token = a.token; userType = 'msa'; xuid = a.xuid || '0';
  } else {
    username = String(settings.username || '').trim();
    if (!/^[A-Za-z0-9_]{3,16}$/.test(username)) {
      throw new Error('Ayarlar sayfasından geçerli bir kullanıcı adı gir (3-16 karakter; harf, rakam, _).');
    }
    uuid = offlineUuid(username);
  }

  const gameDir = profileDir(profileId);
  fs.mkdirSync(path.join(gameDir, 'mods'), { recursive: true });
  const ram = Math.max(512, Number(profile.ram || settings.ram) || 2048);

  hooks.task('Sürüm bilgisi alınıyor...');
  const versionId = await ensureLoader(profile, hooks);
  const meta = await loadMeta(versionId);
  const java = await ensureJava((meta.javaVersion && meta.javaVersion.majorVersion) || 8, hooks);

  const jarId = meta._jarId;
  let clientJar = path.join(P.versions, jarId, jarId + '.jar');
  const tasks = new Map();
  const cp = [];
  const natives = [];
  const add = (url, dest, sha1, check = true) => tasks.set(dest, { url, dest, sha1, check });

  add(meta.downloads.client.url, clientJar, meta.downloads.client.sha1);

  for (const lib of meta.libraries) {
    if (!rulesOk(lib.rules)) continue;
    const dl = lib.downloads || {};
    const art = dl.artifact;
    if (art && art.path) {
      const p = path.join(P.libs, art.path);
      if (art.url) add(art.url, p, art.sha1); // url boşsa dosya yükleyici tarafından zaten konmuştur
      if (!cp.includes(p)) cp.push(p);
    } else if (!lib.downloads && lib.name) { // Fabric/Forge tarzı maven kütüphanesi
      const rel = mavenPath(lib.name);
      const p = path.join(P.libs, rel);
      let baseUrl = lib.url || 'https://libraries.minecraft.net/';
      if (!baseUrl.endsWith('/')) baseUrl += '/';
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

  // Forge / NeoForge, sınıf yolunda "<sürüm_adı>.jar" bekler: oyun jar'ını o adla kopyala
  if (profile.loader === 'forge' || profile.loader === 'neoforge') {
    const copy = path.join(P.versions, versionId, versionId + '.jar');
    if (!fs.existsSync(copy)) {
      fs.mkdirSync(path.dirname(copy), { recursive: true });
      fs.copyFileSync(clientJar, copy);
    }
    clientJar = copy;
  }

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

  // Microsoft hesabında skin hesaptan gelir; sadece offline modda CustomSkinLoader kullanılır
  if (!microsoft) {
    try {
      await applySkin(profile, username, hooks);
    } catch (e) {
      hooks.log('Skin uygulanamadı (oyun yine de açılacak): ' + e.message);
    }
  }

  const classpath = cp.concat([clientJar]).join(path.delimiter);
  const vars = {
    auth_player_name: username, version_name: versionId, game_directory: gameDir,
    assets_root: P.assets, assets_index_name: ai.id, game_assets: assetsGame,
    auth_uuid: uuid, auth_access_token: token, auth_session: token,
    clientid: '0', auth_xuid: xuid, user_type: userType, user_properties: '{}',
    version_type: meta.type || 'release', natives_directory: nativesDir,
    launcher_name: 'SharkLauncher', launcher_version: '1', classpath,
    library_directory: P.libs, classpath_separator: path.delimiter,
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
  loadSettings, saveSettings, getKeys,
  listVersions,
  listProfiles, getProfile, createProfile, updateProfile, deleteProfile, profileDir,
  listContent, toggleContent, deleteContent,
  mrSearch, installProject,
  cfSearch, cfCategories, cfInstall,
  setSkin, getSkinDataUrl, clearSkin,
  launchProfile,
  MOD_LOADERS: Object.keys(MR_LOADERS),
  // test için
  _t: { rulesOk, collectArgs, mavenPath, offlineUuid, pngSize, loadMeta, slug, neoPrefix, cmpVer, resolveForge, resolveNeoForge, parseOptifineName, ensureFabricLike },
};
