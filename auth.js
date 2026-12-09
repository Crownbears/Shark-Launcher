'use strict';
// Microsoft hesabı ile giriş (device code akışı): Microsoft -> Xbox Live -> XSTS -> Minecraft Services.
// Yenileme anahtarı (refresh token) mümkünse Windows'un kendi şifrelemesiyle (safeStorage) saklanır.

const fs = require('fs');
const path = require('path');

let safeStorage = null;
try { safeStorage = require('electron').safeStorage; } catch (e) { /* electron dışı (test) */ }

const TENANT = 'consumers';
const SCOPE = 'XboxLive.signin offline_access';
const UA = 'SharkLauncher (arkadas-launcher)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let file = null;
let cancelFlag = false;
let pollId = 0;

function init(base) { file = path.join(base, 'account.json'); }

function enc(s) {
  try {
    if (safeStorage && safeStorage.isEncryptionAvailable()) return 'e:' + safeStorage.encryptString(s).toString('base64');
  } catch (e) { /* düz saklamaya düş */ }
  return 'p:' + Buffer.from(s, 'utf8').toString('base64');
}
function dec(s) {
  if (!s) return null;
  try {
    if (s.startsWith('e:')) return safeStorage.decryptString(Buffer.from(s.slice(2), 'base64'));
    if (s.startsWith('p:')) return Buffer.from(s.slice(2), 'base64').toString('utf8');
  } catch (e) { /* çözülemedi */ }
  return null;
}
function load() { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return null; } }
function save(a) { fs.writeFileSync(file, JSON.stringify(a, null, 2)); }
const pub = (a) => (a ? { name: a.name, uuid: a.uuid, skinUrl: a.skinUrl || null } : null);

async function postForm(url, data) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA },
    body: new URLSearchParams(data),
  });
  const json = await r.json().catch(() => ({}));
  return { status: r.status, json };
}
async function postJson(url, body) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': UA },
    body: JSON.stringify(body),
  });
  const json = await r.json().catch(() => ({}));
  return { status: r.status, ok: r.ok, json };
}

const XERR = {
  2148916233: 'Bu Microsoft hesabının bir Xbox profili yok. xbox.com üzerinden bir kez giriş yapıp profil oluştur.',
  2148916235: 'Xbox Live, bulunduğun ülkede kullanılamıyor.',
  2148916236: 'Bu hesap için yaş doğrulaması gerekiyor.',
  2148916237: 'Bu hesap için yaş doğrulaması gerekiyor.',
  2148916238: 'Bu çocuk hesabı bir aile grubuna eklenmeden Minecraft\'a giremez.',
};

async function minecraftLogin(msAccess) {
  const x = await postJson('https://user.auth.xboxlive.com/user/authenticate', {
    Properties: { AuthMethod: 'RPS', SiteName: 'user.auth.xboxlive.com', RpsTicket: 'd=' + msAccess },
    RelyingParty: 'http://auth.xboxlive.com', TokenType: 'JWT',
  });
  if (!x.ok) throw new Error(`Xbox Live girişi başarısız (${x.status}).`);
  const uhs = x.json.DisplayClaims.xui[0].uhs;

  const s = await postJson('https://xsts.auth.xboxlive.com/xsts/authorize', {
    Properties: { SandboxId: 'RETAIL', UserTokens: [x.json.Token] },
    RelyingParty: 'rp://api.minecraftservices.com/', TokenType: 'JWT',
  });
  if (!s.ok) throw new Error(XERR[s.json.XErr] || `Xbox yetkilendirmesi başarısız (${s.status}).`);
  const claim = (s.json.DisplayClaims && s.json.DisplayClaims.xui && s.json.DisplayClaims.xui[0]) || {};

  const m = await postJson('https://api.minecraftservices.com/authentication/login_with_xbox', {
    identityToken: `XBL3.0 x=${uhs};${s.json.Token}`,
  });
  if (!m.ok) {
    throw new Error(`Minecraft girişi başarısız (${m.status}). Azure uygulaman Mojang tarafından onaylanmamış olabilir (aka.ms/AppRegistration).`);
  }
  return { token: m.json.access_token, expiresIn: m.json.expires_in || 86400, xuid: claim.xid || '0' };
}

async function fetchProfile(mcToken) {
  const r = await fetch('https://api.minecraftservices.com/minecraft/profile', {
    headers: { Authorization: 'Bearer ' + mcToken, 'User-Agent': UA },
  });
  if (r.status === 404) throw new Error('Bu Microsoft hesabında Minecraft: Java Edition yok.');
  if (!r.ok) throw new Error(`Minecraft profili alınamadı (${r.status}).`);
  const j = await r.json();
  const skin = (j.skins || []).find((x) => x.state === 'ACTIVE') || (j.skins || [])[0];
  return { name: j.name, uuid: j.id, skinUrl: skin ? skin.url : null };
}

async function finish(tok, clientId) {
  const mc = await minecraftLogin(tok.access_token);
  const prof = await fetchProfile(mc.token);
  const acc = {
    name: prof.name, uuid: prof.uuid, skinUrl: prof.skinUrl, clientId,
    refresh: enc(tok.refresh_token),
    mc: { token: mc.token, exp: Date.now() + Math.max(60, mc.expiresIn - 120) * 1000 },
    xuid: mc.xuid,
  };
  save(acc);
  return acc;
}

// Cihaz kodu akışını başlatır; kullanıcı kodu hemen döner, onay beklenirken arka planda yoklar.
async function startLogin(clientId, send) {
  if (!clientId) throw new Error('Microsoft Client ID tanımlı değil. Ayarlar > API anahtarları bölümüne ekle.');
  cancelFlag = false;
  const myPoll = ++pollId;
  const d = await postForm(`https://login.microsoftonline.com/${TENANT}/oauth2/v2.0/devicecode`, {
    client_id: clientId, scope: SCOPE,
  });
  if (d.status !== 200) {
    throw new Error('Giriş başlatılamadı: ' + (d.json.error_description || d.json.error || d.status));
  }
  const { device_code: deviceCode, user_code: userCode, verification_uri: url, expires_in: expiresIn, interval } = d.json;

  (async () => {
    try {
      const t0 = Date.now();
      let wait = (interval || 5) * 1000;
      while (Date.now() - t0 < (expiresIn || 900) * 1000) {
        await sleep(wait);
        if (cancelFlag || myPoll !== pollId) return;
        const t = await postForm(`https://login.microsoftonline.com/${TENANT}/oauth2/v2.0/token`, {
          grant_type: 'urn:ietf:params:oauth:grant-type:device_code', client_id: clientId, device_code: deviceCode,
        });
        if (t.status === 200) {
          const acc = await finish(t.json, clientId);
          send('auth', { state: 'done', account: pub(acc) });
          return;
        }
        const e = t.json.error;
        if (e === 'authorization_pending') continue;
        if (e === 'slow_down') { wait += 5000; continue; }
        throw new Error(e === 'authorization_declined' ? 'Giriş reddedildi.' : (t.json.error_description || e || 'Bilinmeyen hata'));
      }
      throw new Error('Süre doldu, tekrar dene.');
    } catch (err) {
      if (!cancelFlag && myPoll === pollId) send('auth', { state: 'error', message: String(err.message || err) });
    }
  })();

  return { userCode, url: url || 'https://microsoft.com/link' };
}

function cancel() { cancelFlag = true; pollId++; }
function status() { return pub(load()); }
function logout() { cancel(); try { fs.unlinkSync(file); } catch (e) { /* yok */ } }

// Oyunu başlatırken: geçerli Minecraft jetonu döndürür (gerekirse yeniler)
async function getLaunchAuth() {
  const a = load();
  if (!a) return null;
  if (a.mc && a.mc.exp > Date.now()) return { name: a.name, uuid: a.uuid, token: a.mc.token, xuid: a.xuid };
  const refresh = dec(a.refresh);
  if (!refresh) return null;
  const t = await postForm(`https://login.microsoftonline.com/${TENANT}/oauth2/v2.0/token`, {
    grant_type: 'refresh_token', client_id: a.clientId, refresh_token: refresh, scope: SCOPE,
  });
  if (t.status !== 200) throw new Error('Microsoft oturumunun süresi dolmuş. Ayarlar > Hesap bölümünden tekrar giriş yap.');
  const acc = await finish(t.json, a.clientId);
  return { name: acc.name, uuid: acc.uuid, token: acc.mc.token, xuid: acc.xuid };
}

module.exports = { init, startLogin, cancel, status, logout, getLaunchAuth };
