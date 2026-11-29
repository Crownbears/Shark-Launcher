# Korsan Launcher – Kurulum ve Güncelleme Rehberi

Bilgisayarına Python, Node vb. HİÇBİR ŞEY kurman gerekmiyor. Exe'yi GitHub'ın bulutu derliyor (ücretsiz).

## Bir kereye mahsus kurulum (≈10 dakika)

1. https://github.com adresinden ücretsiz hesap aç.
2. Sağ üstte **+ → New repository**: ad `korsan-launcher`, **Public** seç, Create.
3. Açılan sayfada **"uploading an existing file"** linkine tıkla.
4. Bu zip'i bilgisayarında klasöre çıkar. Klasörün İÇİNDEKİ her şeyi (core.js, main.js, package.json, renderer, build, scripts, .github ...) tarayıcıdaki kutuya sürükle-bırak. **Commit changes**'e bas.
   - `.github` klasörü yüklenmediyse: **Add file → Create new file**, adına `.github/workflows/build.yml` yaz, bu zip'teki `.github/workflows/build.yml` içeriğini yapıştır, Commit.
5. **Releases → Create a new release** (ya da "Draft a new release"):
   - **Choose a tag** kutusuna `v1.0.0` yaz → "Create new tag" de.
   - Başlık: `1.0.0` → **Publish release**.
6. **Actions** sekmesine bak: "Windows kurulum dosyasini derle" çalışıyor olacak. Yeşil tik olunca (5-8 dk) Releases sayfasında `KorsanLauncher-Setup.exe` belirir.
7. Arkadaşlarına bu **KorsanLauncher-Setup.exe**'yi at. Çift tıklayınca kurulur, masaüstüne **Korsan Launcher** kısayolu gelir. Bu kadar.

> Windows "Bilinmeyen yayıncı" uyarısı verirse: **Ek bilgi → Yine de çalıştır**. (Exe imzasız olduğu için normal.)

## Güncelleme atmak

1. GitHub'da dosyayı düzenle (ya da yeni dosyaları tekrar yükle) ve commit et.
2. **Releases → Create a new release**, etiket olarak bir üst sürüm yaz (`v1.0.1`, `v1.1.0` ...) → Publish.
3. 5-8 dk sonra yeni sürüm hazır. Arkadaşların launcher'ı açtığında yeni sürümü kendiliğinden indirir; "Yeniden başlat ve güncelle" demeleri yeter.

(Sürüm numarasını dosyada elle değiştirmen gerekmiyor, etiketten otomatik alınıyor.)

## Birlikte oynamak

Herkes offline modda olduğu için sunucunun `server.properties` dosyasında `online-mode=false` olmalı. Aynı ağdaysanız "LAN'a aç" da çalışır. Aynı Minecraft sürümü ve aynı modlar şart.

## Kendi bilgisayarında denemek istersen (isteğe bağlı)

Node.js kur, klasörde `npm install` sonra `npm start`.
