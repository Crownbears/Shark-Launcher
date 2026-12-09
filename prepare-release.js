// GitHub Actions içinde çalışır:
//  - sürümü etiketten alır
//  - güncelleme deposunu otomatik ayarlar
//  - GitHub "secrets" ile verilen anahtarları build-config.json'a yazar (depoda görünmez)
const fs = require('fs');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const m = /^v?(\d+\.\d+\.\d+)/.exec(process.env.GITHUB_REF_NAME || '');
if (m) pkg.version = m[1];
const [owner, repo] = (process.env.GITHUB_REPOSITORY || '').split('/');
if (owner && repo) pkg.build.publish = [{ provider: 'github', owner, repo, releaseType: 'release' }];
fs.writeFileSync('package.json', JSON.stringify(pkg, null, 2));

const cfg = {
  curseforgeKey: (process.env.CURSEFORGE_API_KEY || '').trim(),
  msClientId: (process.env.MS_CLIENT_ID || '').trim(),
};
fs.writeFileSync('build-config.json', JSON.stringify(cfg));
console.log('Sürüm:', pkg.version, '| Depo:', owner + '/' + repo,
  '| CurseForge anahtarı:', cfg.curseforgeKey ? 'var' : 'yok',
  '| Microsoft Client ID:', cfg.msClientId ? 'var' : 'yok');
