// GitHub Actions içinde çalışır: sürümü etiketten alır, güncelleme deposunu otomatik ayarlar.
const fs = require('fs');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const m = /^v?(\d+\.\d+\.\d+)/.exec(process.env.GITHUB_REF_NAME || '');
if (m) pkg.version = m[1];
const [owner, repo] = (process.env.GITHUB_REPOSITORY || '').split('/');
if (owner && repo) pkg.build.publish = [{ provider: 'github', owner, repo, releaseType: 'release' }];
fs.writeFileSync('package.json', JSON.stringify(pkg, null, 2));
console.log('Sürüm:', pkg.version, '| Depo:', owner + '/' + repo);
