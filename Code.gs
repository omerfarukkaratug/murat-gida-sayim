/**
 * MURAT GIDA - SAYIM TOPLAMA SERVİSİ
 * Bu dosyanın tamamını Apps Script'e yapıştırın (eski kodun üzerine, hiçbir
 * satır kalmayacak şekilde tamamen silip baştan yapıştırın).
 */

// KOD SÜRÜMÜ — dağıtımın güncel olup olmadığını kontrol etmek için. Yeni
// bir sürüm dağıttıktan sonra /exec adresini boş açtığında burada yazan
// numarayı görmelisin; index.html'in üstündeki "build" numarasıyla
// eşleşecek şekilde ben her ikisini birlikte güncelliyorum.
var GS_VERSION = 'build189';

// Sheets'te "Saat" sütunu zaman biçimli olarak algılanırsa, hücre değeri düz
// metin değil bir Date nesnesi olarak gelir ve String(...) çirkin bir çıktı
// üretir (örn. "Sat Dec 30 1899..."). Bu yardımcılar hem düz metni hem Date
// nesnesini düzgün biçimde okunabilir metne çevirir.
function formatTimeValue(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone() || 'GMT+3', 'HH:mm:ss');
  return String(v || '');
}
function formatDateValue(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone() || 'GMT+3', 'yyyy-MM-dd');
  return String(v || '');
}

function doGet(e) {
  var tasima = tasimaKapisi(e, false); if (tasima) return tasima;
  // ?action=katalog ile ürün kataloğunu döndürür.
  // ?action=ilerleme ile ekip genelinde sayım ilerlemesini (%) döndürür.
  // ?callback=xxx varsa (uygulama içinden <script> etiketiyle çağrılır),
  // JSONP formatında sarıp döner — CORS kısıtlamasına hiç takılmadan çalışır.
  var P = e.parameter || {};
  var kapi = function (ne) { return kimlikGerek(P.user, P.pass, ne); };
  var k;
  if (P.action === 'katalog') {
    k = kapi('katalog okuma'); if (!k.ok) return kimlikRed(k, P.callback);
    // Son alış fiyatı (maliyet) yalnızca yetkiliye gider; kimliksiz eski telefonlara hiç gitmez.
    return getKatalog(P.callback, alisGorur(k.auth));
  }
  if (P.action === 'iade_bekleyen') {
    k = kapi('bekleyen iade okuma'); if (!k.ok) return kimlikRed(k, P.callback);
    return iadeBekleyenGetir(P.cari, P.ad, P.callback);
  }
  if (P.action === 'cari') {
    k = kapi('cari okuma'); if (!k.ok) return kimlikRed(k, P.callback);
    // Bakiye: sadece yönetici / "fiyat" yetkisi olan görür. (Geçiş döneminde
    // kimliksiz gelen eski telefonlara eskisi gibi gönderilir.)
    return getCari(P.callback, k.kimliksiz && !k.auth ? true : fiyatGorur(k.auth));
  }
  if (P.action === 'ilerleme') {
    k = kapi('ilerleme okuma'); if (!k.ok) return kimlikRed(k, P.callback);
    return getIlerleme(P.callback);
  }
  if (P.action === 'etiket_liste') {
    k = kapi('etiket listesi okuma'); if (!k.ok) return kimlikRed(k, P.callback);
    if (!etiketYetki(k.auth)) return etiketRed(k.auth, P.callback);
    return etiketListeGetir(P.id, P.callback);
  }
  if (P.action === 'etiket_grup') {
    k = kapi('etiket grubu okuma'); if (!k.ok) return kimlikRed(k, P.callback);
    if (!etiketYetki(k.auth)) return etiketRed(k.auth, P.callback);
    return etiketGrupGetir(P.callback);
  }
  if (P.action === 'etiket_cesit_ad') {
    k = kapi('etiket çeşit adı kaydı'); if (!k.ok) return kimlikRed(k, P.callback);
    if (!etiketYetki(k.auth, 'etiket_duzenle')) return etiketRed(k.auth, P.callback);
    return etiketCesitAdKaydet(P, P.user, P.callback);
  }
  if (P.action === 'etiket_bilgi') {
    k = kapi('etiket bilgisi okuma'); if (!k.ok) return kimlikRed(k, P.callback);
    if (!etiketYetki(k.auth)) return etiketRed(k.auth, P.callback);
    return etiketBilgiGetir(P.callback);
  }
  if (P.action === 'etiket_ayar') {
    k = kapi('etiket ayarı okuma'); if (!k.ok) return kimlikRed(k, P.callback);
    if (!etiketYetki(k.auth)) return etiketRed(k.auth, P.callback);
    return etiketAyarGetir(P.callback);
  }
  if (P.action === 'etiket_indirimler') {
    k = kapi('indirimli etiket okuma'); if (!k.ok) return kimlikRed(k, P.callback);
    if (!etiketYetki(k.auth)) return etiketRed(k.auth, P.callback);
    return etiketIndirimlerGetir(P.callback);
  }
  if (P.action === 'etiket_kuyruk') {
    k = kapi('etiket kuyruğu okuma'); if (!k.ok) return kimlikRed(k, P.callback);
    if (!etiketYetki(k.auth)) return etiketRed(k.auth, P.callback);
    return etiketKuyrukGetir(P.callback);
  }
  // ---- ERP aktarım programı: hangi mal belgelerinin satırları henüz buluta ulaşmadı? (ERP anahtarıyla) ----
  if (P.action === 'mal_aktar_engel') {
    if (!erpAnahtarDogru(P.anahtar)) return outJson({ status: 'error', kimlik: true, message: 'Anahtar geçersiz' }, P.callback);
    return malAktarEngel(P.callback);
  }
  // ---- Sayım programı (sayim-aktar.ps1 7): onaylı mini sayım düzeltmeleri (ERP anahtarıyla) ----
  if (P.action === 'mini_duzeltme') {
    if (!erpAnahtarDogru(P.anahtar)) return outJson({ status: 'error', kimlik: true, message: 'Anahtar geçersiz' }, P.callback);
    return miniDuzeltmeErp(P, P.callback);
  }
  // ---- Baskı programı (yazıcının bağlı olduğu bilgisayar) : ERP anahtarıyla ----
  if (P.action === 'baski_ajan_al' || P.action === 'baski_ajan_bitti' || P.action === 'baski_ajan_veri') {
    if (!erpAnahtarDogru(P.anahtar)) return outJson({ status: 'error', kimlik: true, message: 'Anahtar geçersiz' }, P.callback);
    if (P.action === 'baski_ajan_al') return baskiAjanAl(P.bilgisayar, P.yazicilar, P.callback, P.durumlar, P.surum);
    if (P.action === 'baski_ajan_bitti') return baskiAjanBitti(P.id, P.durum, P.mesaj, P.callback);
    return baskiAjanVeri(P.id, P.callback);
  }
  // ---- Baskı işleri: giriş yapmış kullanıcı ----
  if (P.action === 'baski_durum' || P.action === 'baski_islem' || P.action === 'baski_yazici_ayar') {
    k = kapi('baskı işleri'); if (!k.ok) return kimlikRed(k, P.callback);
    if (!etiketYetki(k.auth)) return etiketRed(k.auth, P.callback);
    if (P.action === 'baski_durum') return baskiDurum(P.callback);
    if (P.action === 'baski_islem') {
      if (!etiketYetki(k.auth, 'etiket_yazici')) return outJson({ status: 'error', message: 'Baskı işlerini yönetme yetkin yok' }, P.callback);
      return baskiIslem(P.id, P.islem, P.callback);
    }
    if (!k.auth || k.auth.role !== 'yonetici') return outJson({ status: 'error', message: 'Yazıcı ayarını yalnızca yönetici değiştirir' }, P.callback);
    return baskiYaziciAyar(P, P.callback);
  }
  if (P.action === 'guvenlik_getir') return guvenlikGetir(P.user, P.pass, P.callback);
  if (P.action === 'guvenlik_kaydet') return guvenlikKaydet(P.user, P.pass, P.zorunlu, P.callback);
  if (P.action === 'bakim_durum' || P.action === 'bakim_calistir') return bakimIstek(P, P.callback);
  if (P.action === 'oturumlari_kapat') return oturumlariKapat(P.user, P.pass, P.callback);
  if (P.action === 'guvenlik_anahtar') return guvenlikAnahtarUret(P.user, P.pass, P.callback);
  // ---- Giriş / yetkilendirme ----
  if (e.parameter && e.parameter.action === 'login') {
    return handleLogin(e.parameter.user, e.parameter.pass, e.parameter.callback);
  }
  if (e.parameter && e.parameter.action === 'resetcheck') {
    return outJson({
      resetToken: PropertiesService.getScriptProperties().getProperty('RESET_TOKEN') || '',
      defaultWakeLock: PropertiesService.getScriptProperties().getProperty('DEFAULT_WAKE_LOCK') || 'true',
      idleMinutes: PropertiesService.getScriptProperties().getProperty('DEFAULT_IDLE_MINUTES') || '0',
      katalogVersion: PropertiesService.getScriptProperties().getProperty('KATALOG_VERSION') || '',
      cariVersion: PropertiesService.getScriptProperties().getProperty('CARI_VERSION') || '',
      sunucuAdresi: PropertiesService.getScriptProperties().getProperty('SUNUCU_ADRESI') || '' // kendi sunucumuz: telefon bu adrese geçer
    }, e.parameter.callback);
  }
  if (e.parameter && e.parameter.action === 'urun_hareket') {
    return urunHareket(e.parameter, e.parameter.callback);
  }
  if (e.parameter && e.parameter.action === 'cari_hareket') {
    return cariHareket(e.parameter, e.parameter.callback);
  }
  if (e.parameter && e.parameter.action === 'stok_hareket') {
    return stokHareket(e.parameter, e.parameter.callback);
  }
  if (e.parameter && e.parameter.action === 'tedarik') {
    return tedarik(e.parameter, e.parameter.callback);
  }
  if (e.parameter && e.parameter.action === 'erp_durum') {
    return erpDurum(e.parameter, e.parameter.callback);
  }
  if (e.parameter && e.parameter.action === 'mini_sayim') {
    return miniSayim(e.parameter, e.parameter.callback);
  }
  if (e.parameter && e.parameter.action === 'urun_yeri') {
    return urunYeri(e.parameter, e.parameter.callback);
  }
  if (e.parameter && e.parameter.action === 'bolum_kontrol') {
    return bolumKontrol(e.parameter, e.parameter.callback);
  }
  if (e.parameter && e.parameter.action === 'yonetici_ozet') {
    return yoneticiOzet(e.parameter, e.parameter.callback);
  }
  if (e.parameter && e.parameter.action === 'kasa_tahsilat') {
    return kasaTahsilat(e.parameter, e.parameter.callback);
  }
  if (e.parameter && e.parameter.action === 'karlilik') {
    return karlilik(e.parameter, e.parameter.callback);
  }
  if (e.parameter && e.parameter.action === 'mal_siparis') {
    return malSiparis(e.parameter, e.parameter.callback);
  }
  if (e.parameter && e.parameter.action === 'mal_cari_fiyat') {
    return malCariFiyat(e.parameter, e.parameter.callback);
  }
  if (e.parameter && e.parameter.action === 'temizle') {
    return handleTemizle(e.parameter.user, e.parameter.pass, e.parameter.callback);
  }
  if (e.parameter && e.parameter.action === 'finalize') {
    return handleFinalize(e.parameter.user, e.parameter.pass, e.parameter.force, e.parameter.haric, e.parameter.callback);
  }
  if (P.action === 'kullanicilar') {
    // Giriş ekranı bu listeyi isim önerisi için girişten ÖNCE de ister; zorunlu
    // modda reddedilir ama günlüğe hata olarak yazılmaz.
    k = kimlikGerek(P.user, P.pass, 'personel listesi okuma', null, true); if (!k.ok) return kimlikRed(k, P.callback);
    return getKullanicilar(P.callback);
  }
  if (e.parameter && e.parameter.action === 'kullanicilar_detay') {
    return getKullanicilarDetay(e.parameter.user, e.parameter.pass, e.parameter.callback);
  }
  if (e.parameter && e.parameter.action === 'kullanicilar_kaydet') {
    return handleKullanicilarKaydet(e.parameter.user, e.parameter.pass, e.parameter.data, e.parameter.callback);
  }
  if (e.parameter && e.parameter.action === 'ayar_kaydet') {
    return handleAyarKaydet(e.parameter.user, e.parameter.pass, e.parameter.wakelock, e.parameter.idleMinutes, e.parameter.backupEmail, e.parameter.malEmail, e.parameter.callback);
  }
  // ---- Mal Giriş / Mal Çıkış ----
  // mal_kontrol: telefon, kaydın sunucuya GERÇEKTEN yazıldığını doğrular.
  // mal_export / mal_export_onay: sunucudaki PowerShell script'i yeni
  // kayıtları masaüstüne CSV olarak indirir, sonra "indirildi" diye işaretler.
  if (P.action === 'mal_kontrol') {
    k = kapi('mal kaydı kontrolü'); if (!k.ok) return kimlikRed(k, P.callback);
    return malKontrol(P.batch, P.callback);
  }
  // sayim_kontrol: telefon, gönderdiği sayım kayıtlarının sunucuya hangi
  // SÜRÜMLE yazıldığını sorar. Telefon kuyruğundan sadece burada doğrulanan
  // kayıtları çıkarır (bkz. sayimKontrol).
  // Sistem Durumu ekranı: son gelen veriler, sayılar, günlük ve hatalar.
  // Şube konumları: telefonlar girişte konumlarını bunlarla karşılaştırır.
  if (P.action === 'subeler') {
    k = kapi('şube listesi okuma'); if (!k.ok) return kimlikRed(k, P.callback);
    var sbl = subeleriOku(), ip = istemciIp(e);
    var agSube = ip ? (sbl.filter(function (b) { return b.ipler.indexOf(ip) !== -1; })[0] || {}).ad || '' : '';
    return outJson({ status: 'ok', subeler: sbl, ip: ip, agSube: agSube }, P.callback);
  }
  if (P.action === 'sunucu_durum') return sunucuDurum(P);
  if (P.action === 'sureler_kaydet') return surelerKaydet(P);
  if (e.parameter && e.parameter.action === 'sube_kaydet') {
    return subeKaydet(e.parameter.user, e.parameter.pass, e.parameter.data, e.parameter.callback);
  }
  // Telefon girişte nerede olduğunu bildirir (Sistem Durumu günlüğüne yazılır).
  if (P.action === 'konum_bildir') {
    k = kapi('konum bildirimi'); if (!k.ok) return kimlikRed(k, P.callback);
    return konumBildir(P, P.callback);
  }
  if (e.parameter && e.parameter.action === 'sistem_durumu') {
    return sistemDurumu(e.parameter.user, e.parameter.pass, e.parameter.callback);
  }
  // Telefon, gönderemediği verinin hatasını bildirir (günlüğe yazılır).
  if (P.action === 'hata_bildir') {
    k = kapi('hata bildirimi'); if (!k.ok) return kimlikRed(k, P.callback);
    return hataBildir(P, P.callback);
  }
  if (P.action === 'sayim_kontrol') {
    k = kapi('sayım onayı'); if (!k.ok) return kimlikRed(k, P.callback);
    return sayimKontrol(P.session, P.nonce, P.callback);
  }
  if (e.parameter && e.parameter.action === 'mal_export') {
    return malExport(e.parameter.user, e.parameter.pass, e.parameter.callback);
  }
  if (e.parameter && e.parameter.action === 'mal_export_onay') {
    return malExportOnay(e.parameter.user, e.parameter.pass, e.parameter.ids, e.parameter.callback);
  }
  if (e.parameter && e.parameter.action === 'ayar_getir') {
    return getAyarlar(e.parameter.user, e.parameter.pass, e.parameter.callback);
  }
  if (e.parameter && e.parameter.action === 'son_stok_getir') {
    return getSonStokGetir(e.parameter.user, e.parameter.pass, e.parameter.callback);
  }
  if (e.parameter && e.parameter.action === 'telefon_nabiz') {
    return telefonNabiz(e.parameter, e.parameter.callback);
  }
  if (e.parameter && e.parameter.action === 'canli_durum') {
    return getCanliDurum(e.parameter.user, e.parameter.pass, e.parameter.callback);
  }
  if (e.parameter && e.parameter.action === 'sayim_ara') {
    return sayimAra(e.parameter.user, e.parameter.pass, e.parameter.q, e.parameter.callback);
  }
  if (e.parameter && e.parameter.action === 'sayim_guncelle') {
    return sayimGuncelle(e.parameter.user, e.parameter.pass, e.parameter.kayitId, e.parameter.adet, e.parameter.callback);
  }
  if (e.parameter && e.parameter.action === 'sayim_sil') {
    return sayimSil(e.parameter.user, e.parameter.pass, e.parameter.kayitId, e.parameter.callback);
  }
  // ---- Personel mesai takibi (deneme) — sayımdan tamamen ayrı ----
  if (e.parameter && e.parameter.action === 'mesai_kaydet') return mesaiKaydet(e.parameter, e.parameter.callback);
  if (e.parameter && e.parameter.action === 'mesai_benim') return mesaiBenim(e.parameter, e.parameter.callback);
  if (e.parameter && e.parameter.action === 'mesai_kod') return mesaiKod(e.parameter, e.parameter.callback);
  if (e.parameter && e.parameter.action === 'mesai_rapor') return mesaiRapor(e.parameter, e.parameter.callback);
  if (e.parameter && String(e.parameter.action || '').indexOf('ekip_') === 0) return ekipIstek(e.parameter, e.parameter.callback);
  // ---- Plasiyer (saha satış) — ERP'ye yazmaz; her zaman giriş + plasiyer yetkisi ----
  if (String(P.action || '').indexOf('plasiyer_') === 0) return plasiyerIstek(P, P.callback);
  // ---- Sipariş hazırlama (depo) — ERP'ye yazmaz ----
  if (String(P.action || '').indexOf('hazirla_') === 0) return hazirlaIstek(P, P.callback);
  return ContentService
    .createTextOutput('Sayım toplama servisi çalışıyor ✅ kod sürümü: ' + GS_VERSION + ' (' + new Date().toISOString() + ')')
    .setMimeType(ContentService.MimeType.TEXT);
}

// ---- Yardımcılar ----
function outJson(obj, callback) {
  var json = JSON.stringify(obj);
  if (callback) {
    return ContentService.createTextOutput(callback + '(' + json + ')').setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

// ============================================================
// GİRİŞ / YETKİLENDİRME
// 'Kullanicilar' sekmesi: Ad | Şifre | Rol | Yetkiler | Aktif
// Rol "yonetici" ise TÜM yetkiler otomatik verilir. Rol "kullanici" ise
// sadece Yetkiler sütununda yazılanlar (virgülle ayrılmış:
// rapor, temizle, kullanici_yonetimi, ayarlar) geçerlidir.
// Yedek "admin/admin" girişi KALDIRILDI: artık sadece 'Kullanicilar'
// sekmesinde tanımlı kullanıcılar giriş yapabilir. Sekmede hiç yönetici
// yoksa, tabloyu açıp elle bir satır ekleyin (örn: Ad | Şifre | yonetici |
// | evet) — elle yazılan düz metin şifre ilk girişte özete çevrilir.
// Şifreler tabloda tuzlu SHA-256 özeti olarak saklanır (bkz. ŞİFRE ÖZETİ);
// tabloyu açan biri şifreleri okuyamaz. Şifre telefonda hâlâ saklanır ve her
// istekte sunucuya gönderilir — tam oturum sistemi veri tabanı geçişinde.
// ============================================================
var ALL_PERMS = ['karlilik', 'kasa_tahsilat', 'rapor', 'temizle', 'kullanici_yonetimi', 'ayarlar', 'canli_durum', 'duzelt', 'hareket', 'cari_hareket', 'stok_hareket', 'mesai', 'mesai_yonetim', 'plasiyer', 'plasiyer_maliyet', 'plasiyer_yonetim', 'alis_fiyat', 'siparis_hazirla', 'sevkiyat', 'tedarik'];

// ---- ŞİFRE ÖZETİ ----
// Şifreler tabloda artık DÜZ METİN durmaz: "s256$<tuz>$<özet>" biçiminde,
// kullanıcıya özel rastgele tuzla SHA-256 özeti saklanır. Tabloyu açan biri
// şifreleri okuyamaz; yönetici paneline de şifre geri gönderilmez.
// GEÇİŞ: tabloda hâlâ düz metin duran şifre, o kullanıcı ilk kez doğru
// şifreyle giriş yaptığında (ya da herhangi bir yetkili işlem yaptığında)
// kendiliğinden özete çevrilir — kimsenin şifresi değişmez, kimse tekrar
// şifre belirlemek zorunda kalmaz.
var SIFRE_ON_EK = 's256$';
function sifreHex(tuz, pass) {
  var d = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, tuz + ':' + String(pass), Utilities.Charset.UTF_8);
  var out = '';
  for (var i = 0; i < d.length; i++) { var b = (d[i] + 256) % 256; out += (b < 16 ? '0' : '') + b.toString(16); }
  return out;
}
function sifreOzetle(pass) {
  var tuz = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  return SIFRE_ON_EK + tuz + '$' + sifreHex(tuz, pass);
}
function sifreOzetMi(kayitli) { return String(kayitli || '').indexOf(SIFRE_ON_EK) === 0; }
function sifreDogru(kayitli, pass) {
  kayitli = String(kayitli || '');
  if (!sifreOzetMi(kayitli)) return kayitli !== '' && kayitli === String(pass); // eski düz metin kayıt
  var p = kayitli.split('$');
  if (p.length !== 3 || !p[1] || !p[2]) return false;
  return sifreHex(p[1], pass) === p[2];
}

// ============================================================
// OTURUM ANAHTARI (build187): telefon ŞİFREYİ saklamaz.
// Girişte sunucu imzalı bir anahtar verir: "tk1.<bitiş>.<şifre izi>.<imza>".
//  • imza = HMAC-SHA256(gizli OTURUM_SIRRI, kullanıcı|bitiş|iz) — taklit edilemez,
//  • iz = kayıtlı şifre özetinin parmak izi → şifre değişince tüm eski anahtarlar geçersiz,
//  • 30 gün geçerli; telefon kullanıldıkça haftada bir sessizce yeniler,
//  • kullanıcı pasife alınınca anahtar da çalışmaz (her istekte satır okunur),
//  • yönetici "Tüm oturumları kapat" ile OTURUM_SIRRI'nı yeniler → herkes yeniden giriş yapar.
// ============================================================
var TOKEN_ON = 'tk1.';
var OTURUM_GUN = 30;
function tokenSirri() {
  var p = PropertiesService.getScriptProperties(), s = p.getProperty('OTURUM_SIRRI');
  if (s) return s;
  var kilit = LockService.getScriptLock();
  try { kilit.waitLock(10000); } catch (e) { /* kilitsiz devam */ }
  try {
    s = p.getProperty('OTURUM_SIRRI');
    if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); p.setProperty('OTURUM_SIRRI', s); }
  } finally { try { kilit.releaseLock(); } catch (e2) {} }
  return s;
}
function tokenImza(govde) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(govde, tokenSirri())).replace(/=+$/, '').slice(0, 32);
}
function tokenIz(kayitli) { return sifreHex('oturum', String(kayitli || '')).slice(0, 10); }
function tokenUret(user, iz) {
  var bitis = (Date.now() + OTURUM_GUN * 864e5).toString(36);
  return TOKEN_ON + bitis + '.' + iz + '.' + tokenImza(String(user).trim().toLowerCase() + '|' + bitis + '|' + iz);
}
function tokenDogru(user, kayitli, tk) {
  var p = String(tk || '').split('.');
  if (p.length !== 4 || p[0] + '.' !== TOKEN_ON) return false;
  var bitis = parseInt(p[1], 36);
  if (!(bitis > Date.now())) return false;
  if (p[2] !== tokenIz(kayitli)) return false;
  var bek = tokenImza(String(user).trim().toLowerCase() + '|' + p[1] + '|' + p[2]), fark = bek.length ^ p[3].length;
  for (var i = 0; i < bek.length; i++) fark |= bek.charCodeAt(i) ^ (p[3].charCodeAt(i) || 0);
  return fark === 0;
}

function authenticate(user, pass) {
  user = String(user || '').trim();
  pass = String(pass || '');
  if (!user) return { ok: false, message: 'Kullanıcı adı gir' };
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Kullanicilar');
  if (sheet && sheet.getLastRow() >= 2) {
    var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, 5).getValues();
    for (var i = 0; i < values.length; i++) {
      var name = String(values[i][0] || '').trim();
      if (name.toLowerCase() !== user.toLowerCase()) continue;
      var pw = String(values[i][1] || '');
      var role = String(values[i][2] || 'kullanici').trim().toLowerCase() === 'yonetici' ? 'yonetici' : 'kullanici';
      var yetkiler = String(values[i][3] || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
      var active = String(values[i][4] || 'evet').trim().toLowerCase() !== 'hayir';
      if (!active) return { ok: false, message: 'Bu kullanıcı pasif duruma alınmış' };
      var tokenli = pass.indexOf(TOKEN_ON) === 0;
      if (tokenli ? !tokenDogru(name, pw, pass) : !sifreDogru(pw, pass)) {
        return { ok: false, oturum: tokenli, message: tokenli ? 'Oturum süresi doldu ya da şifre değişti — tekrar giriş yap' : 'Şifre yanlış' };
      }
      // Düz metin duran şifreyi ilk doğru girişte özete çevir (başarısız
      // olursa giriş yine de geçerli; bir sonraki girişte tekrar denenir).
      if (!tokenli && !sifreOzetMi(pw)) {
        try { var oz = sifreOzetle(pass); sheet.getRange(i + 2, 2).setValue(oz); pw = oz; } catch (ozErr) { /* geçiş sonraya kalır */ }
      }
      return { ok: true, role: role, permissions: role === 'yonetici' ? ALL_PERMS : yetkiler, iz: tokenIz(pw) };
    }
  }
  return { ok: false, message: 'Kullanıcı bulunamadı' };
}

function requirePermission(user, pass, perm) {
  var auth = authenticate(user, pass);
  if (!auth.ok) {
    // Şifre ASLA günlüğe yazılmaz — sadece kullanıcı adı ve sebep.
    gunlukYaz('yetki', String(user || '(boş)'), 'Giriş reddedildi (' + perm + ' işlemi): ' + auth.message, true);
    return auth;
  }
  if (auth.permissions.indexOf(perm) === -1) {
    gunlukYaz('yetki', String(user || ''), '"' + perm + '" yetkisi yok, işlem reddedildi', true);
    return { ok: false, message: 'Bu işlem için yetkin yok' };
  }
  return auth;
}

// ============================================================
// GÜVENLİK: KİMLİKSİZ İSTEKLERİ KAPATMA (build 114)
// Eskiden katalog, cari (bakiyeler), personel listesi ve ilerleme GİRİŞ
// YAPMADAN okunabiliyor; sayım, mal hareketi ve katalog da kimlik sorulmadan
// yazılabiliyordu — adresi bilen herkes için. Artık bu isteklerin hepsi
// kullanıcı adı + şifre (ERP bilgisayarı için gizli anahtar) taşır.
//
// GEÇİŞ DÖNEMİ: Telefonlar, sunucu ve ERP bilgisayarı aynı anda güncellenemez.
// 'GUVENLIK_ZORUNLU' ayarı KAPALIYKEN (varsayılan) kimliksiz istekler eskisi
// gibi kabul edilir ama Sistem Günlüğü'ne "kimliksiz istek" diye not düşülür.
// Tüm telefonlar yeni sürüme geçip ERP anahtarı kurulunca yönetici panelden
// "Kimlik zorunlu"yu açar; o andan sonra kimliksiz istek REDDEDİLİR.
// ============================================================
var GUV_OZELLIK = 'GUVENLIK_ZORUNLU';
var ERP_ANAHTAR_OZELLIK = 'ERP_ANAHTAR';
function guvenlikZorunlu() { return PropertiesService.getScriptProperties().getProperty(GUV_OZELLIK) === 'true'; }

// Kimlik doğrulama, 2 dakikalık önbellekle: sayım günü her telefon birkaç
// saniyede bir istek atar; her seferinde Kullanicilar sekmesini okumayalım.
// (Şifre değişikliği / pasife alma en geç 2 dakikada geçerli olur.)
function kimlikOnbellek(user, pass) {
  user = String(user || '').trim(); pass = String(pass || '');
  if (!user || !pass) return { ok: false, message: 'Giriş gerekli' };
  var anahtar = 'kimlik_' + sifreHex('onbellek', user.toLowerCase() + '\n' + pass);
  var cache = null;
  try { cache = CacheService.getScriptCache(); var v = cache.get(anahtar); if (v) return JSON.parse(v); } catch (e) { /* önbelleksiz devam */ }
  var a = authenticate(user, pass);
  if (a.ok && cache) { try { cache.put(anahtar, JSON.stringify(a), 120); } catch (e2) { /* önemli değil */ } }
  return a;
}
// Aynı tür not en fazla 10 dakikada bir günlüğe düşer (günlük dolmasın).
function guvenlikNot(tur, ne, detay, hata) {
  try {
    var c = CacheService.getScriptCache(), k = 'guvnot_' + tur + '_' + ne;
    if (c.get(k)) return;
    c.put(k, '1', 600);
  } catch (e) { /* önbellek yoksa her seferinde yaz */ }
  gunlukYaz(tur, ne, detay, hata);
}
// İstek kimlikli mi? Dönüş: { ok, auth, kimliksiz } ya da { ok:false, kimlik, message }.
// yetki verilirse (örn. 'ayarlar') kullanıcının o yetkisi de olmalı.
function kimlikGerek(user, pass, ne, yetki, sessiz) {
  var a = kimlikOnbellek(user, pass);
  if (a.ok && (!yetki || a.permissions.indexOf(yetki) !== -1)) return { ok: true, auth: a };
  if (!guvenlikZorunlu()) {
    guvenlikNot('guvenlik', ne, (a.ok ? 'Yetkisiz' : 'Kimliksiz') + ' istek kabul edildi (geçiş dönemi) — "Kimlik zorunlu" açılınca reddedilecek', false);
    return { ok: true, auth: a.ok ? a : null, kimliksiz: true };
  }
  // sessiz: giriş ekranındaki telefonların olağan istekleri günlüğü doldurmasın.
  if (!sessiz) guvenlikNot('guvenlik_red', ne, (a.ok ? 'Yetkisiz' : 'Kimliksiz') + ' istek REDDEDİLDİ' + (user ? ' (' + String(user).substring(0, 60) + ')' : ''), true);
  if (a.ok) return { ok: false, message: 'Bu işlem için yetkin yok' };
  return { ok: false, kimlik: true, message: 'Giriş gerekli — çıkış yapıp tekrar giriş yap' };
}
function kimlikRed(k, callback) { return outJson({ status: 'error', kimlik: !!k.kimlik, message: k.message }, callback); }
function erpAnahtarDogru(anahtar) {
  var k = PropertiesService.getScriptProperties().getProperty(ERP_ANAHTAR_OZELLIK);
  return !!k && String(anahtar || '') === k;
}
// Fiyat/bakiye görebilir mi: yönetici ya da "fiyat" yetkisi olan.
function fiyatGorur(auth) { return !!auth && (auth.role === 'yonetici' || auth.permissions.indexOf('fiyat') !== -1); }
// Alış fiyatı / maliyet görebilir mi: yönetici, "alis_fiyat" ya da "plasiyer_maliyet" yetkisi (build176).
function alisGorur(auth) {
  if (!auth || !auth.ok) return false;
  var p = auth.permissions || [];
  return auth.role === 'yonetici' || p.indexOf('alis_fiyat') !== -1 || p.indexOf('plasiyer_maliyet') !== -1;
}

// ---- Yönetici paneli: güvenlik durumu / ayarı / ERP anahtarı ----
function guvenlikGetir(user, pass, callback) {
  var auth = requirePermission(user, pass, 'ayarlar');
  if (!auth.ok) return outJson({ status: 'error', message: auth.message }, callback);
  var props = PropertiesService.getScriptProperties();
  var son = null;
  try { var v = props.getProperty('SON_guvenlik'); if (v) son = JSON.parse(v); } catch (e) { son = null; }
  return outJson({ status: 'ok', zorunlu: guvenlikZorunlu(), erpAnahtarVar: !!props.getProperty(ERP_ANAHTAR_OZELLIK), sonKimliksiz: son, sunucuMs: Date.now() }, callback);
}
function guvenlikKaydet(user, pass, zorunlu, callback) {
  var auth = requirePermission(user, pass, 'ayarlar');
  if (!auth.ok) return outJson({ status: 'error', message: auth.message }, callback);
  var props = PropertiesService.getScriptProperties();
  var ac = String(zorunlu) === 'true';
  if (ac && !props.getProperty(ERP_ANAHTAR_OZELLIK)) {
    return outJson({ status: 'error', message: 'Önce ERP anahtarını oluşturup ERP bilgisayarına yaz — yoksa katalog ve cari aktarımı durur' }, callback);
  }
  props.setProperty(GUV_OZELLIK, ac ? 'true' : 'false');
  gunlukYaz('yonetim', String(user || ''), 'Kimlik zorunluluğu ' + (ac ? 'AÇILDI — kimliksiz istekler artık reddediliyor' : 'KAPATILDI — kimliksiz istekler kabul ediliyor'), false);
  return outJson({ status: 'ok', zorunlu: ac }, callback);
}
// Yeni ERP anahtarı üretir ve SADECE bu cevapta bir kez gösterir. Eski anahtar
// o anda geçersiz olur.
function guvenlikAnahtarUret(user, pass, callback) {
  var auth = requirePermission(user, pass, 'ayarlar');
  if (!auth.ok) return outJson({ status: 'error', message: auth.message }, callback);
  var anahtar = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').slice(0, 40);
  PropertiesService.getScriptProperties().setProperty(ERP_ANAHTAR_OZELLIK, anahtar);
  gunlukYaz('yonetim', String(user || ''), 'Yeni ERP anahtarı oluşturuldu (eskisi geçersiz)', false);
  return outJson({ status: 'ok', anahtar: anahtar }, callback);
}

function handleLogin(user, pass, callback) {
  var auth = authenticate(user, pass);
  if (!auth.ok) {
    gunlukYaz('yetki', String(user || '(boş)'), 'Uygulamaya giriş reddedildi: ' + auth.message, true);
    return outJson({ status: 'error', message: auth.message }, callback);
  }
  var tk = '';
  try { tk = tokenUret(String(user).trim(), auth.iz); } catch (tkErr) { gunlukYaz('guvenlik', 'oturum', 'Oturum anahtarı üretilemedi: ' + tkErr, true); }
  return outJson({ status: 'ok', role: auth.role, permissions: auth.permissions, token: tk, oturumGun: OTURUM_GUN }, callback);
}
// Yönetici: tüm telefonlardaki oturumları kapat (gizli anahtar yenilenir; herkes yeniden şifreyle girer).
function oturumlariKapat(user, pass, callback) {
  var a = requirePermission(user, pass, 'ayarlar');
  if (!a.ok) return outJson({ status: 'error', message: a.message }, callback);
  PropertiesService.getScriptProperties().setProperty('OTURUM_SIRRI', Utilities.getUuid() + Utilities.getUuid());
  gunlukYaz('guvenlik', String(user), 'Tüm oturumlar kapatıldı — telefonlar yeniden giriş yapacak', false);
  return outJson({ status: 'ok' }, callback);
}

// Cari (tedarikçi/müşteri) listesi — Mal Giriş/Mal Çıkış ekranlarında
// seçilebilecek cari hesapları. Katalog ile aynı mantık: "Cari" sekiminden
// okunur, telefonlar otomatik senkronize eder (CARI_VERSION ile).
// ---- BEKLEYEN ALIŞTAN İADE İRSALİYELERİ (ERP12: FIS_TURU = 7, henüz faturalanmamış satırlar) ----
// ERP programı her gönderimde listenin TAMAMINI yollar; tablo aynen onunla değişir (boş liste = bekleyen yok).
var IADE_SEKME = 'BekleyenIade';
var IADE_BASLIK = ['Cari Kodu', 'Cari', 'Belge No', 'Tarih', 'Toplam', 'Satırlar (JSON)'];
function iadeBulkKaydet(fisler) {
  if (!Array.isArray(fisler)) return jsonCikti({ status: 'error', message: 'Geçersiz iade listesi' });
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(IADE_SEKME) || ss.insertSheet(IADE_SEKME);
  var rows = fisler.slice(0, 2000).map(function (f) {
    var satirlar = (Array.isArray(f.satirlar) ? f.satirlar : []).slice(0, 200).map(function (x) {
      return { b: String(x.b || '').substring(0, 30), a: String(x.a || '').substring(0, 80), m: cleanNum(x.m), f: cleanNum(x.f) };
    });
    var j = JSON.stringify(satirlar);
    while (j.length > 45000 && satirlar.length > 1) { satirlar.pop(); j = JSON.stringify(satirlar); }
    return [String(f.cariKod || ''), String(f.cari || '').substring(0, 120), String(f.belgeNo || '').substring(0, 60), String(f.tarih || '').substring(0, 10), cleanNum(f.toplam), j];
  });
  if (sheet.getMaxRows() > 1) sheet.getRange(1, 1, sheet.getMaxRows(), 4).setNumberFormat('@');
  tabloyuDegistir(sheet, IADE_BASLIK, rows);
  return jsonCikti({ status: 'ok', saved: rows.length });
}
// ---- ERP12 indirim grupları (STOK_INSERT: "insert" kampanyaları) ----
// ERP'de bir gruba eklenen ürünlerin fiyatı başlangıçta YENI_FIYAT olur, bitişte INSERT_DONUS_FIYATI'na döner.
// ERP bilgisayarı (stok-otomatik-gonder.ps1) son 30 günde biten / devam eden grupları gönderir; etiket ekranı
// bunları "Raftaki indirimli etiketler"de toplu basar, okutulan ürünü kendiliğinden İNDİRİM etiketi yapar.
var INSERT_SEKME = 'ErpInsert';
var INSERT_BASLIK = ['Grup No', 'Grup', 'Başlangıç', 'Bitiş', 'Barkod', 'Eski Fiyat', 'İndirimli Fiyat', 'Dönüş Fiyatı', 'Açıklama'];
function insertBulkKaydet(satirlar) {
  if (!Array.isArray(satirlar)) return jsonCikti({ status: 'error', message: 'Geçersiz grup listesi' });
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(INSERT_SEKME) || ss.insertSheet(INSERT_SEKME);
  var met = function (v, n) { return String(v == null ? '' : v).substring(0, n); };
  var rows = satirlar.slice(0, 20000).filter(function (x) { return x && x.b; }).map(function (x) {
    return [met(x.no, 20), met(x.ad, 80), met(x.bas, 16), met(x.bit, 16), met(x.b, 30), cleanNum(x.f), cleanNum(x.y), cleanNum(x.d), met(x.a, 80)];
  });
  if (sheet.getMaxRows() > 1) sheet.getRange(1, 1, sheet.getMaxRows(), 5).setNumberFormat('@');
  tabloyuDegistir(sheet, INSERT_BASLIK, rows);
  return jsonCikti({ status: 'ok', saved: rows.length });
}
// Gruplar: [{ no, ad, bas, bitis, satirlar: [[barkod, eski, indirimli, dönüş]] }], en yeni başlayan önce.
function insertGruplari() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(INSERT_SEKME), g = {}, sira = [];
  if (!sheet || sheet.getLastRow() < 2) return [];
  sheet.getRange(2, 1, sheet.getLastRow() - 1, INSERT_BASLIK.length).getValues().forEach(function (r) {
    var no = String(r[0] || ''), b = String(r[4] || '').trim(); if (!no || !b) return;
    if (!g[no]) { g[no] = { no: no, ad: String(r[1] || ''), bas: String(r[2] || ''), bitis: String(r[3] || ''), satirlar: [] }; sira.push(no); }
    g[no].satirlar.push([b, Number(r[5]) || 0, Number(r[6]) || 0, Number(r[7]) || 0]);
  });
  return sira.map(function (n) { return g[n]; }).sort(function (a, b) { return a.bas < b.bas ? 1 : a.bas > b.bas ? -1 : 0; });
}

// Cari eşleştirme: önce kod (boşluk/büyük-küçük harf farkı sayılmaz), kod tutmazsa birebir cari adı.
// (Sheets bazı kodları sayıya çevirebildiği için yalnızca koda güvenilmez.)
function iadeBekleyenGetir(cariKod, cariAd, callback) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(IADE_SEKME), fisler = [], kayitli = 0;
  var sade = function (v) { return String(v == null ? '' : v).replace(/\s+/g, '').toLocaleUpperCase('tr-TR'); };
  var kod = sade(cariKod), ad = sade(cariAd);
  if (sheet && sheet.getLastRow() >= 2 && (kod || ad)) {
    var satirlarTum = sheet.getRange(2, 1, sheet.getLastRow() - 1, IADE_BASLIK.length).getValues();
    kayitli = satirlarTum.length;
    satirlarTum.forEach(function (r) {
      var rk = sade(r[0]), ra = sade(r[1]);
      if (!((kod && rk && rk === kod) || (ad && ra && ra === ad))) return;
      var satirlar = []; try { satirlar = JSON.parse(String(r[5] || '[]')); } catch (e) { satirlar = []; }
      fisler.push({ belgeNo: String(r[2] || ''), tarih: fiyatTarihiMetni(r[3]) || String(r[3] || ''), toplam: cleanNum(r[4]), satirlar: satirlar });
    });
  }
  return outJson({ status: 'ok', fisler: fisler, kayitli: kayitli }, callback);
}
function getCari(callback, bakiyeGoster) {
  if (bakiyeGoster === undefined) bakiyeGoster = true;
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Cari');
  var entries = [];
  if (sheet && sheet.getLastRow() >= 2) {
    var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, 3).getValues();
    entries = values
      .filter(function (r) { return r[0]; })
      .map(function (r) { return { name: String(r[0]), code: String(r[1] || ''), balance: bakiyeGoster ? String(r[2] || '') : '' }; });
  }
  var json = JSON.stringify({ entries: entries });
  if (callback) {
    return ContentService.createTextOutput(callback + '(' + json + ')').setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

// ============================================================
// TABLOYU GÜVENLİ DEĞİŞTİRME
// Eskiden "önce sheet.clear(), sonra yaz" yapılıyordu: yazma yarıda kalırsa
// (zaman aşımı, kota, bağlantı) tablo BOŞ kalıyordu — kullanıcı listesinde bu
// olursa kimse giriş yapamaz, katalogda olursa telefonlar boş katalog çeker.
// Artık yeni içerik eskisinin ÜZERİNE tek bir yazma işlemiyle konur; yazma
// başarısız olursa eski içerik aynen durur. Fazla kalan eski satırlar ancak
// yeni içerik yerine oturduktan SONRA silinir.
// ============================================================
function tabloyuDegistir(sheet, basliklar, rows) {
  var n = basliklar.length;
  for (var i = 0; i < rows.length; i++) {
    if (!rows[i] || rows[i].length !== n) throw new Error('Tablo satırı ' + (i + 1) + ' beklenen ' + n + ' sütunda değil');
  }
  var hepsi = [basliklar].concat(rows);
  if (sheet.getMaxColumns() < n) sheet.insertColumnsAfter(sheet.getMaxColumns(), n - sheet.getMaxColumns());
  if (sheet.getMaxRows() < hepsi.length) sheet.insertRowsAfter(sheet.getMaxRows(), hepsi.length - sheet.getMaxRows());
  var eskiSon = sheet.getLastRow();
  var eskiSutun = sheet.getLastColumn();
  sheet.getRange(1, 1, hepsi.length, n).setValues(hepsi);
  if (eskiSon > hepsi.length) sheet.getRange(hepsi.length + 1, 1, eskiSon - hepsi.length, Math.max(eskiSutun, n)).clearContent();
  if (eskiSutun > n) sheet.getRange(1, n + 1, hepsi.length, eskiSutun - n).clearContent();
}
// ---- ETİKET LİSTESİ AKTARMA ----
// Telefonda hazırlanan etiket listesi buraya kaydedilir; yazıcının bağlı olduğu
// bilgisayar aynı listeyi çekip basar. Son ETIKET_LISTE_SAKLA liste tutulur.
var ETIKET_LISTE_SEKME = 'EtiketListe';
var ETIKET_LISTE_BASLIK = ['Id', 'Zaman', 'Kullanıcı', 'Adet', 'Veri'];
var ETIKET_LISTE_SAKLA = 30;
var ETIKET_LISTE_SINIR = 45000; // bir hücreye sığan metin sınırının (50.000) altında
function etiketListeSayfa(olustur) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(ETIKET_LISTE_SEKME);
  if (!sheet && olustur) {
    sheet = ss.insertSheet(ETIKET_LISTE_SEKME);
    sheet.getRange(1, 1, 1, ETIKET_LISTE_BASLIK.length).setValues([ETIKET_LISTE_BASLIK]);
  }
  return sheet;
}
function etiketListeKaydet(data, gonderen) {
  var id = String(data.id || '').replace(/[^A-Za-z0-9_-]/g, '').substring(0, 40);
  var liste = data.liste;
  if (!id || !Array.isArray(liste) || !liste.length) return jsonCikti({ status: 'error', message: 'Boş etiket listesi' });
  var veri = JSON.stringify(liste);
  if (veri.length > ETIKET_LISTE_SINIR) return jsonCikti({ status: 'error', buyuk: true, message: 'Liste çok uzun — ikiye bölerek gönderin' });
  var sheet = etiketListeSayfa(true);
  var son = sheet.getLastRow();
  if (son >= 2) {
    // Aynı liste iki kez geldiyse (tekrar deneme) ikinci kez yazılmaz.
    var idler = sheet.getRange(2, 1, son - 1, 1).getValues();
    for (var i = 0; i < idler.length; i++) if (String(idler[i][0]) === id) return jsonCikti({ status: 'ok', id: id, zatenVar: true });
  }
  var zaman = Utilities.formatDate(new Date(), fiyatTz(), 'dd.MM.yyyy HH:mm');
  sheet.getRange(son + 1, 1, 1, 5).setNumberFormat('@').setValues([[id, zaman, String(gonderen || '').substring(0, 60), String(liste.length), veri]]);
  var fazla = sheet.getLastRow() - 1 - ETIKET_LISTE_SAKLA;
  if (fazla > 0) sheet.deleteRows(2, fazla);
  return jsonCikti({ status: 'ok', id: id });
}
// id verilmezse son listelerin özeti (yeniden eskiye), verilirse o listenin kendisi.
function etiketListeGetir(id, callback) {
  var sheet = etiketListeSayfa(false);
  var son = sheet ? sheet.getLastRow() : 0;
  var satirlar = son >= 2 ? sheet.getRange(2, 1, son - 1, 5).getValues() : [];
  var zamanMetni = function (v) { return v instanceof Date ? Utilities.formatDate(v, fiyatTz(), 'dd.MM.yyyy HH:mm') : String(v || ''); };
  if (id) {
    for (var i = satirlar.length - 1; i >= 0; i--) {
      if (String(satirlar[i][0]) !== String(id)) continue;
      var liste = [];
      try { liste = JSON.parse(String(satirlar[i][4] || '[]')); } catch (pe) { return outJson({ status: 'error', message: 'Liste okunamadı' }, callback); }
      return outJson({ status: 'ok', id: String(id), zaman: zamanMetni(satirlar[i][1]), kullanici: String(satirlar[i][2] || ''), liste: liste }, callback);
    }
    return outJson({ status: 'ok', yok: true }, callback);
  }
  var ozet = satirlar.map(function (r) { return { id: String(r[0]), zaman: zamanMetni(r[1]), kullanici: String(r[2] || ''), adet: Number(r[3]) || 0 }; }).reverse();
  return outJson({ status: 'ok', listeler: ozet }, callback);
}

// ---- ORTAK ETİKET BİLGİSİ ----
// Bir cihazda girilen üretim yeri, net miktar ve paket/koli adedi burada tutulur;
// bütün cihazlar aynı bilgiyi kullanır (ERP'de ülke yazılıysa etikette yine o esastır).
var ETIKET_BILGI_SEKME = 'EtiketBilgi';
var ETIKET_BILGI_BASLIK = ['Barkod', 'Üretim Yeri', 'Net Miktar', 'Birim', 'Koli Adedi', 'Koli Adı', 'Zaman', 'Kullanıcı'];
function etiketBilgiOku() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ETIKET_BILGI_SEKME);
  var son = sheet ? sheet.getLastRow() : 0, m = {};
  if (son >= 2) sheet.getRange(2, 1, son - 1, 8).getValues().forEach(function (r) {
    var b = String(r[0] || ''); if (b) m[b] = [String(r[1] || ''), String(r[2] === 0 ? 0 : (r[2] || '')), String(r[3] || ''), String(r[4] || ''), String(r[5] || ''), String(r[6] || ''), String(r[7] || '')];
  });
  return m;
}
function etiketBilgiGetir(callback) {
  var m = etiketBilgiOku(), bilgi = {};
  Object.keys(m).forEach(function (b) { bilgi[b] = m[b].slice(0, 5); });
  return outJson({ status: 'ok', bilgi: bilgi, cesitAd: etiketCesitAdOku() }, callback);
}
// ---- ÇEŞİT ADLARI (aynı ürün, farklı isim) ----
// Dökme ürünlerde aynı barkod farklı isimlerle satılır (ör. bulgur: pilavlık, köftelik). Yönetici / "etiket_duzenle"
// yetkilisi bir ürüne çeşit adları tanımlar; herkes o adlarla ayrı etiket basabilir (fiyat ve barkod yine katalogdan).
var ETIKET_CESIT_AD_OZELLIK = 'ETIKET_CESIT_AD';
function etiketCesitAdOku() {
  try { var v = JSON.parse(PropertiesService.getScriptProperties().getProperty(ETIKET_CESIT_AD_OZELLIK) || '{}'); return (v && typeof v === 'object') ? v : {}; } catch (e) { return {}; }
}
function etiketCesitAdKaydet(p, gonderen, callback) {
  var b = String(p.b || '').trim();
  if (!b || b.length > 40) return outJson({ status: 'error', message: 'Barkod eksik' }, callback);
  var adlar; try { adlar = JSON.parse(String(p.adlar || '[]')); } catch (e) { adlar = null; }
  if (!Array.isArray(adlar)) return outJson({ status: 'error', message: 'Liste hatalı' }, callback);
  var gorulen = {}, temiz = [];
  adlar.forEach(function (a) { a = String(a || '').replace(/\s+/g, ' ').trim().substring(0, 80); var k = a.toLocaleUpperCase('tr-TR'); if (a && !gorulen[k] && temiz.length < 20) { gorulen[k] = 1; temiz.push(a); } });
  var lock = LockService.getScriptLock(); try { lock.waitLock(10000); } catch (e) { return outJson({ status: 'error', message: 'Sunucu yoğun, tekrar dene' }, callback); }
  try {
    var m = etiketCesitAdOku();
    if (temiz.length) m[b] = temiz; else delete m[b];
    PropertiesService.getScriptProperties().setProperty(ETIKET_CESIT_AD_OZELLIK, JSON.stringify(m));
  } finally { lock.releaseLock(); }
  gunlukYaz('etiket_ad', String(gonderen || ''), 'Çeşit adları (' + b + '): ' + temiz.join(' · ').substring(0, 300), false);
  return outJson({ status: 'ok', b: b, adlar: temiz }, callback);
}
function etiketBilgiKaydet(urunler, gonderen) {
  if (!Array.isArray(urunler) || !urunler.length) return jsonCikti({ status: 'error', message: 'Boş liste' });
  var m = etiketBilgiOku(), simdi = Utilities.formatDate(new Date(), fiyatTz(), 'dd.MM.yyyy HH:mm'), kim = String(gonderen || '').substring(0, 60), n = 0;
  urunler.slice(0, 500).forEach(function (u) {
    var b = String((u && u.b) || '').trim(); if (!b || b.length > 40) return;
    var mik = cleanNum(u.mik), koli = parseInt(u.koli, 10);
    m[b] = [ulkeMetni(u.yer), (typeof mik === 'number' && mik > 0) ? String(mik) : '', String(u.birim || '').substring(0, 8),
      koli > 1 ? String(koli) : '', String(u.koliAd || '').substring(0, 20), simdi, kim];
    n++;
  });
  var rows = Object.keys(m).map(function (b) { return [b].concat(m[b]); });
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(ETIKET_BILGI_SEKME) || ss.insertSheet(ETIKET_BILGI_SEKME);
  if (sheet.getMaxRows() < rows.length + 1) sheet.insertRowsAfter(sheet.getMaxRows(), rows.length + 1 - sheet.getMaxRows());
  sheet.getRange(1, 1, rows.length + 1, 8).setNumberFormat('@');
  tabloyuDegistir(sheet, ETIKET_BILGI_BASLIK, rows);
  return jsonCikti({ status: 'ok', kaydedilen: n });
}
// ---- BASILMIŞ ÇEŞİT GRUPLARI ----
// Birden çok ürünü kapsayan etiket basılınca grup burada saklanır: hangi ürünler, hangi fiyatla.
// Böylece (1) grup bütün cihazlarda hazır gelir, (2) gruptaki bir ürünün fiyatı değişince
// uygulama "raftaki çeşit etiketi artık yanlış" diye uyarabilir.
// ============================================================
// ETİKET GÜVENLİĞİ (build 139) — etiket müşterinin gördüğü fiyattır.
//  * Etiket işlemleri "Kimlik zorunlu" ayarından BAĞIMSIZ olarak giriş ister: kimliksiz istek her zaman reddedilir.
//  * Yetkiler: etiket (ekrana giriş, basma) · etiket_duzenle (ad, üretim yeri, net miktar…) · etiket_indirim ·
//    etiket_cesit (çok ürünlü etiket) · etiket_ayar (ölçü, logo, yazı) · etiket_yazici (yazıcı seçme, işleri yönetme) ·
//    etiket_kuyruk (fiyatı değişenler listesi, "basıldı say"). Yönetici hepsine sahiptir.
//  * FİYAT, STOK KODU ve BARKOD etikete yalnızca katalogdan (ERP) gelir: baskı işi sunucuda katalogla
//    karşılaştırılır; uyuşmayan iş basılmaz. Katalogda olmayan (elle) ürünü yalnızca yönetici basabilir.
// ============================================================
var ETIKET_POST_TURLERI = { etiket_liste: 1, etiket_grup: 1, etiket_bilgi: 1, etiket_baski_kaydi: 1, baski_is: 1, etiket_basildi: 1, etiket_ayar: 1 };
function etiketYetki(auth, ek) {
  if (!auth || !auth.ok) return false;
  if (auth.role === 'yonetici') return true;
  var p = auth.permissions || [];
  return p.indexOf('etiket') !== -1 && (!ek || p.indexOf(ek) !== -1);
}
function etiketRed(auth, callback) {
  return outJson({ status: 'error', kimlik: !(auth && auth.ok), message: (auth && auth.ok) ? 'Bu etiket işlemi için yetkin yok' : 'Giriş gerekli — çıkış yapıp tekrar giriş yap' }, callback);
}
// Katalog: barkod -> { ad, kod, fiyat }
function etiketKatalogHarita() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Katalog'), m = {};
  if (!sheet || sheet.getLastRow() < 2) return m;
  sheet.getRange(2, 1, sheet.getLastRow() - 1, 5).getValues().forEach(function (r) {
    var b = String(r[1] || '').trim(); if (!b) return;
    m[b] = { ad: String(r[0] || ''), kod: String(r[2] || '').trim(), fiyat: cleanNum(r[4]) };
  });
  return m;
}
// Ortak etiket ayarları (Zebra ölçüleri, logo, yazı…): bütün cihazlar aynı ayarla basar.
var ETIKET_AYAR_OZELLIK = 'ETIKET_AYAR';
function etiketAyarGetir(callback) {
  var v = null; try { v = JSON.parse(PropertiesService.getScriptProperties().getProperty(ETIKET_AYAR_OZELLIK) || 'null'); } catch (e) { v = null; }
  return outJson({ status: 'ok', ayar: v }, callback);
}
function etiketAyarKaydet(ayar, gonderen) {
  if (!ayar || typeof ayar !== 'object') return jsonCikti({ status: 'error', message: 'Boş ayar' });
  var t = {}, z = ayar.zebra || {};
  ['kesim', 'logo', 'bosluk', 'a4diz'].forEach(function (k) { if (ayar[k] !== undefined) t[k] = !!ayar[k]; });
  if (ayar.slogan !== undefined) t.slogan = String(ayar.slogan).substring(0, 28);
  t.zebra = {};
  ['w', 'h', 'kw', 'kh', 'kx', 'ky', 'ox', 'oy'].forEach(function (k) { var n = Number(z[k]); if (isFinite(n) && n >= -30 && n <= 300) t.zebra[k] = n; });
  t.zebra.cerceve = !!z.cerceve;
  // İndirim kampanyası (build 285): {ad, bas, bitis} ya da null (bitirildi). Eski telefon alanı hiç
  // göndermezse sunucudaki kampanya korunur (yoksa eski sürümlü bir telefon kampanyayı silerdi).
  var eskiAyar = {}; try { eskiAyar = JSON.parse(PropertiesService.getScriptProperties().getProperty(ETIKET_AYAR_OZELLIK) || '{}') || {}; } catch (e) { eskiAyar = {}; }
  if (ayar.kampanya === undefined) { if ('kampanya' in eskiAyar) t.kampanya = eskiAyar.kampanya; }
  else if (ayar.kampanya && typeof ayar.kampanya === 'object') {
    var kp = ayar.kampanya, gun = /^\d{4}-\d{2}-\d{2}$/;
    t.kampanya = (gun.test(kp.bas) && gun.test(kp.bitis) && kp.bitis >= kp.bas) ? { ad: String(kp.ad || '').substring(0, 40), bas: kp.bas, bitis: kp.bitis } : (eskiAyar.kampanya || null);
  } else t.kampanya = null;
  t.zaman = Utilities.formatDate(new Date(), fiyatTz(), 'dd.MM.yyyy HH:mm'); t.kullanici = String(gonderen || '').substring(0, 60);
  PropertiesService.getScriptProperties().setProperty(ETIKET_AYAR_OZELLIK, JSON.stringify(t));
  gunlukYaz('etiket_ayar', t.kullanici, 'Etiket ayarları değişti', false);
  return jsonCikti({ status: 'ok' });
}

var ETIKET_GRUP_SEKME = 'EtiketGrup';
var ETIKET_GRUP_BASLIK = ['Id', 'Ad', 'Fiyat', 'Ürünler', 'Zaman', 'Kullanıcı', 'Kod'];   // Kod: etikete basılan 5 haneli çeşitli etiket kodu
function etiketGrupOku() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ETIKET_GRUP_SEKME);
  var son = sheet ? sheet.getLastRow() : 0, l = [];
  // Eski sayfada 'Kod' sütunu olmayabilir: var olan sütun kadar okunur.
  if (son >= 2) sheet.getRange(2, 1, son - 1, Math.min(7, sheet.getMaxColumns())).getValues().forEach(function (r) {
    var uyeler = []; try { uyeler = JSON.parse(String(r[3] || '[]')); } catch (e) { uyeler = []; }
    if (r[0] && Array.isArray(uyeler) && uyeler.length > 1) l.push({ id: String(r[0]), ad: String(r[1] || ''), fiyat: cleanNum(r[2]), uyeler: uyeler, zaman: String(r[4] || ''), kullanici: String(r[5] || ''), kod: /^\d{5}$/.test(String(r[6] || '').trim()) ? String(r[6]).trim() : '' });
  });
  return l;
}
function etiketGrupGetir(callback) {
  return outJson({ status: 'ok', gruplar: etiketGrupOku().map(function (g) { return { id: g.id, ad: g.ad, fiyat: g.fiyat, uyeler: g.uyeler, kod: g.kod }; }) }, callback);
}
// gruplar: yeni basılan gruplar. dagit: artık tek başına basılan (gruptan ayrılan) ürünlerin barkodları.
// Yeni grupla ya da "dagit" ile ortak ürünü olan eski gruplar silinir: bir ürün tek bir grupta olur.
function etiketGrupKaydet(gruplar, dagit, gonderen) {
  gruplar = Array.isArray(gruplar) ? gruplar.slice(0, 100) : [];
  dagit = Array.isArray(dagit) ? dagit.slice(0, 500).map(String) : [];
  if (!gruplar.length && !dagit.length) return jsonCikti({ status: 'error', message: 'Boş liste' });
  var eski = etiketGrupOku(), cikan = {};
  dagit.forEach(function (b) { cikan[b] = true; });
  var simdi = Utilities.formatDate(new Date(), fiyatTz(), 'dd.MM.yyyy HH:mm'), kim = String(gonderen || '').substring(0, 60), yeni = [];
  gruplar.forEach(function (g) {
    var uyeler = (Array.isArray(g && g.uyeler) ? g.uyeler : []).slice(0, 80).map(function (x) { return { barkod: String((x && x.barkod) || '').substring(0, 40), ad: String((x && x.ad) || '').substring(0, 120) }; })
      .filter(function (x) { return x.barkod; });
    var f = cleanNum(g && g.fiyat);
    if (uyeler.length < 2 || typeof f !== 'number' || !(f > 0)) return;
    uyeler.forEach(function (x) { cikan[x.barkod] = true; });
    yeni.push({ id: Utilities.getUuid().substring(0, 12), ad: String(g.ad || '').substring(0, 120), fiyat: f, uyeler: uyeler, zaman: simdi, kullanici: kim, kod: /^\d{5}$/.test(String((g && g.kod) || '')) ? String(g.kod) : '' });
  });
  // Yeni grupla ortak ürünü olan eski grup silinir (yerine yenisi basıldı). "dagit"teki ürün ise yalnızca
  // grubundan düşülür; geriye 2'den az ürün kalırsa grup silinir. (build 138: eskiden bütün grup siliniyordu.)
  var yeniUye = {}, ayrilan = {};
  yeni.forEach(function (g) { g.uyeler.forEach(function (x) { yeniUye[x.barkod] = true; }); });
  dagit.forEach(function (b) { ayrilan[b] = true; });
  var kalan = eski.filter(function (g) { return !g.uyeler.some(function (x) { return yeniUye[String(x.barkod)]; }); })
    .map(function (g) { g.uyeler = g.uyeler.filter(function (x) { return !ayrilan[String(x.barkod)]; }); return g; })
    .filter(function (g) { return g.uyeler.length > 1; });
  var rows = kalan.concat(yeni).map(function (g) { return [g.id, g.ad, String(g.fiyat), JSON.stringify(g.uyeler), g.zaman, g.kullanici, g.kod || '']; });
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(ETIKET_GRUP_SEKME) || ss.insertSheet(ETIKET_GRUP_SEKME);
  if (sheet.getMaxRows() < rows.length + 1) sheet.insertRowsAfter(sheet.getMaxRows(), rows.length + 1 - sheet.getMaxRows());
  if (sheet.getMaxColumns() < 7) sheet.insertColumnsAfter(sheet.getMaxColumns(), 7 - sheet.getMaxColumns());
  sheet.getRange(1, 1, Math.max(rows.length, 1) + 1, 7).setNumberFormat('@');
  tabloyuDegistir(sheet, ETIKET_GRUP_BASLIK, rows);
  return jsonCikti({ status: 'ok', grup: rows.length });
}

// ---- ETİKET BASKI KAYDI ----
// Hangi ürüne, hangi fiyatla, ne zaman, kim etiket bastı. İndirim etiketinde önceki
// fiyat ve bitiş tarihi de yazılır: denetimde "neye göre indirim yazdınız" sorusunun kaydı.
var ETIKET_KAYIT_SEKME = 'EtiketBaskiKaydi';
var ETIKET_KAYIT_BASLIK = ['Zaman', 'Kullanıcı', 'Barkod', 'Ürün', 'Fiyat', 'Fiyat Tarihi', 'Biçim', 'İndirim', 'Önceki Fiyat', 'Bitiş', 'Adet', 'Yol'];
var ETIKET_KAYIT_SINIR = 30000;
function etiketBaskiKaydi(satirlar, gonderen) {
  if (!Array.isArray(satirlar) || !satirlar.length) return jsonCikti({ status: 'error', message: 'Boş kayıt' });
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(ETIKET_KAYIT_SEKME);
  if (!sheet) { sheet = ss.insertSheet(ETIKET_KAYIT_SEKME); sheet.getRange(1, 1, 1, ETIKET_KAYIT_BASLIK.length).setValues([ETIKET_KAYIT_BASLIK]); }
  var simdi = Utilities.formatDate(new Date(), fiyatTz(), 'dd.MM.yyyy HH:mm:ss'), kim = String(gonderen || '').substring(0, 60);
  var met = function (v, n) { return String(v == null ? '' : v).substring(0, n); };
  var rows = satirlar.slice(0, 400).map(function (x) {
    return [simdi, kim, met(x.b, 200), met(x.ad, 120), met(x.fiyat, 16), met(x.ft, 10), met(x.bicim, 8), x.indirim ? 'EVET' : '', met(x.onceki, 16), met(x.bitis, 10), met(x.adet, 4), met(x.yol, 60)];
  });
  var son = sheet.getLastRow();
  if (sheet.getMaxRows() < son + rows.length) sheet.insertRowsAfter(sheet.getMaxRows(), son + rows.length - sheet.getMaxRows());
  sheet.getRange(son + 1, 1, rows.length, 12).setNumberFormat('@').setValues(rows);
  var fazla = sheet.getLastRow() - 1 - ETIKET_KAYIT_SINIR;
  if (fazla > 0) sheet.deleteRows(2, fazla);
  return jsonCikti({ status: 'ok', kaydedilen: rows.length });
}

// Rafta İNDİRİM etiketi duran ürünler: baskı kaydında bir ürünün (ya da çeşitli etiketin) EN SON basılan
// etiketi indirimliyse listelenir. Sonradan normal etiketi basılınca kendiliğinden listeden düşer.
// Satır: [barkod(lar), ad, fiyat, önceki fiyat, bitiş (YYYY-MM-DD), biçim, basılma zamanı, kim, fiyat tarihi]
function etiketIndirimlerGetir(callback) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ETIKET_KAYIT_SEKME);
  var son = sheet ? sheet.getLastRow() : 0, enSon = {}, sira = [];
  if (son >= 2) {
    var v = sheet.getRange(2, 1, son - 1, 12).getValues();
    for (var i = 0; i < v.length; i++) {
      var b = String(v[i][2] || '').trim(); if (!b) continue;
      if (/^deneme/i.test(String(v[i][11] || ''))) continue;
      if (!(b in enSon)) sira.push(b);
      enSon[b] = v[i];
    }
  }
  var sinir = new Date(Date.now() - 120 * 86400000), sinirT = Utilities.formatDate(sinir, fiyatTz(), 'yyyy-MM-dd');
  var liste = [];
  sira.forEach(function (b) {
    var x = enSon[b]; if (String(x[7]) !== 'EVET') return;
    var bitis = String(x[9] || '').trim();
    if (bitis && bitis < sinirT) return;   // 4 aydan eski bitişler: rafta kalmadığı varsayılır
    liste.push([b, String(x[3] || ''), String(x[4] || ''), String(x[8] || ''), bitis, String(x[6] || ''), String(x[0] || ''), String(x[1] || ''), String(x[5] || '')]);
  });
  liste.reverse();   // en son basılan önce
  var insertler = []; try { insertler = insertGruplari(); } catch (e) {}
  return outJson({ status: 'ok', liste: liste.slice(0, 800), insertler: insertler, bugun: Utilities.formatDate(new Date(), fiyatTz(), 'yyyy-MM-dd') }, callback);
}

// ---- TELEFONDAN YAZICIYA BASKI ----
// Yazıcının bağlı olduğu bilgisayarda küçük bir program (yazici/baski-ajani.ps1)
// çalışır: birkaç saniyede bir "iş var mı" diye sorar, işi alır, basar, sonucu yazar.
// Yazıcının modu "manuel" ise iş önce bilgisayardaki kişinin onayını bekler.
var BASKI_IS_SEKME = 'BaskiIsleri';
var BASKI_IS_BASLIK = ['Id', 'Zaman', 'Kullanıcı', 'Yazıcı', 'Biçim', 'Ürün', 'Durum', 'Mesaj', 'Güncelleme', 'Veri'];
var BASKI_YAZICI_SEKME = 'Yazicilar';
var BASKI_YAZICI_BASLIK = ['Kimlik', 'Ad', 'Bilgisayar', 'Windows Adı', 'Mod', 'Son Görülme', 'Konum', 'Biçimler', 'Gizli'];
var BASKI_BICIMLER = ['zebra', 'raf', 'a6', 'a5', 'a4', 'a3', 'makbuz'];   // makbuz: 80 mm termal fiş (Kasa Tahsilat)
var BASKI_IS_SAKLA = 40;
var BASKI_CEVRIMICI_SN = 180;   // program bu kadar saniyedir sormadıysa bilgisayar kapalı sayılır
function baskiSayfa(ad, baslik) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(ad);
  if (!sheet) { sheet = ss.insertSheet(ad); sheet.getRange(1, 1, 1, baslik.length).setValues([baslik]); }
  return sheet;
}
function baskiSatirlar(sheet, n) {
  var son = sheet.getLastRow();
  return son >= 2 ? sheet.getRange(2, 1, son - 1, n).getValues() : [];
}
function baskiZaman() { return Utilities.formatDate(new Date(), fiyatTz(), 'dd.MM.yyyy HH:mm:ss'); }
// Baskı programının "nabzı": her sorgusunda, kilit beklemeden önbelleğe yazılır. Böylece sunucu meşgulken
// (ör. ERP katalog gönderimi kilidi tutarken) ya da program uzun bir iş basarken bilgisayar "kapalı" görünmez.
// İçinde programın sürümü ve Windows'un yazıcılar için bildirdiği durum da durur (kapali / kagit / hata).
function baskiNabizYaz(pc, durumlarJson, surum) {
  try {
    var d = {}, ham = {};
    try { ham = JSON.parse(durumlarJson || '{}') || {}; } catch (e) { ham = {}; }
    Object.keys(ham).slice(0, 30).forEach(function (k) { var v = String(ham[k]); if (v === 'kapali' || v === 'kagit' || v === 'hata') d[String(k).substring(0, 120)] = v; });
    CacheService.getScriptCache().put('baskiNabiz_' + pc, JSON.stringify({ t: Date.now(), s: String(surum || '').substring(0, 8), d: d }), 21600);
  } catch (e2) { /* önbellek yazılamasa da iş akışı sürer */ }
}
function baskiNabizOku(pcler) {
  var c = {};
  try {
    var ham = CacheService.getScriptCache().getAll(pcler.map(function (p) { return 'baskiNabiz_' + p; }));
    pcler.forEach(function (p) { try { if (ham['baskiNabiz_' + p]) c[p] = JSON.parse(ham['baskiNabiz_' + p]); } catch (e) {} });
  } catch (e2) {}
  return c;
}
function baskiYazicilar() {
  var simdi = Date.now();
  var sheet = baskiSayfa(BASKI_YAZICI_SEKME, BASKI_YAZICI_BASLIK);
  // Eski sürümde açılmış sekmede yeni başlıklar (Konum, Biçimler, Gizli) yoksa eklenir.
  if (String(sheet.getRange(1, 7).getValue()) !== 'Konum') sheet.getRange(1, 1, 1, BASKI_YAZICI_BASLIK.length).setValues([BASKI_YAZICI_BASLIK]);
  var satirlar = baskiSatirlar(sheet, 9), pcGor = {};
  satirlar.forEach(function (r) { pcGor[String(r[2])] = true; });
  var nabiz = baskiNabizOku(Object.keys(pcGor));
  return satirlar.map(function (r) {
    var nb = nabiz[String(r[2])] || {}, gorulme = Math.max(Number(r[5]) || 0, Number(nb.t) || 0);
    // Biçimler boşsa yazıcı her biçimi basar; doluysa yalnızca yazılanları (ör. "raf" ya da "a4,a5,a6").
    var bicimler = String(r[7] || '').split(',').map(function (x) { return x.trim(); }).filter(function (x) { return BASKI_BICIMLER.indexOf(x) !== -1; });
    return { kimlik: String(r[0]), ad: String(r[1] || r[3]), bilgisayar: String(r[2]), windowsAdi: String(r[3]), mod: String(r[4]) === 'manuel' ? 'manuel' : 'otomatik',
      cevrimici: simdi - gorulme < BASKI_CEVRIMICI_SN * 1000, winDurum: (nb.d || {})[String(r[3])] || '', ajanSurum: String(nb.s || ''), konum: String(r[6] || ''), bicimler: bicimler, gizli: String(r[8]) === 'evet' };
  });
}
function baskiIsOzet(r) {
  return { id: String(r[0]), zaman: String(r[1]), kullanici: String(r[2]), yazici: String(r[3]), bicim: String(r[4]), urun: Number(r[5]) || 0, durum: String(r[6]), mesaj: String(r[7] || '') };
}
// Telefon: yeni iş. Yazıcı "manuel" ise onay bekler, değilse doğrudan sıraya girer.
// Reddedilen iş de "hata" durumuyla listeye yazılır: telefon neden basılmadığını oradan görür.
function baskiIsRed(id, gonderen, yaziciKimlik, bicim, adet, mesaj) {
  try {
    var sheet = baskiSayfa(BASKI_IS_SEKME, BASKI_IS_BASLIK), z = baskiZaman();
    sheet.getRange(sheet.getLastRow() + 1, 1, 1, 10).setNumberFormat('@').setValues([[id, z, String(gonderen || '').substring(0, 60), String(yaziciKimlik || ''), String(bicim || ''), String(adet || 0), 'hata', String(mesaj).substring(0, 300), z, '{"liste":[],"ayar":{}}']]);
  } catch (e) { /* kayıt yazılamasa da iş reddedilir */ }
  gunlukYaz('hata', String(gonderen || ''), 'Baskı işi reddedildi: ' + String(mesaj).substring(0, 200), true);
  return jsonCikti({ status: 'error', message: mesaj });
}
function baskiIsEkle(data, gonderen, auth) {
  var id = String(data.id || '').replace(/[^A-Za-z0-9_-]/g, '').substring(0, 40);
  if (!id || !Array.isArray(data.liste) || !data.liste.length) return jsonCikti({ status: 'error', message: 'Boş baskı işi' });
  var yz = baskiYazicilar().filter(function (y) { return y.kimlik === String(data.yazici); })[0];
  if (!yz) return jsonCikti({ status: 'error', message: 'Yazıcı bulunamadı' });
  var bicimAd = String((data.ayar && data.ayar.bicim) || ''), yonetici = !!auth && auth.role === 'yonetici';
  var red = function (m) { return baskiIsRed(id, gonderen, yz.kimlik, bicimAd, data.liste.length, m); };
  // Yazıcı seçme yetkisi olmayan kişi yalnızca o biçimi basan, gizlenmemiş yazıcıya gönderebilir.
  if (!etiketYetki(auth, 'etiket_yazici') && (yz.gizli || (yz.bicimler.length && yz.bicimler.indexOf(bicimAd) === -1))) return red('Bu yazıcıya gönderme yetkin yok');
  // FİYAT / STOK KODU / BARKOD yalnızca katalogdan: her ürün katalogla karşılaştırılır.
  var kat = etiketKatalogHarita(), para2 = function (n) { return (Math.round(n * 100) / 100).toFixed(2).replace('.', ','); };
  var adDegisen = [], cesitAd = etiketCesitAdOku();
  for (var u = 0; u < data.liste.length; u++) {
    var x = data.liste[u] || {}, f = cleanNum(x.fiyat), ad = String(x.ad || '').substring(0, 120);
    if (typeof f !== 'number' || !(f > 0)) return red('Fiyatı olmayan ürün basılamaz: ' + ad);
    var uyeler = (Array.isArray(x.grup) && x.grup.length > 1) ? x.grup.map(function (g) { return String((g && g.barkod) || '').trim(); }) : null;
    if (uyeler) {
      if (!etiketYetki(auth, 'etiket_cesit')) return red('Çok ürünlü etiket basma yetkin yok: ' + ad);
      for (var g2 = 0; g2 < uyeler.length; g2++) {
        var ku = kat[uyeler[g2]];
        if (!ku) return red('Katalogda olmayan ürün: ' + uyeler[g2] + ' (' + ad + ')');
        if (typeof ku.fiyat !== 'number' || Math.abs(ku.fiyat - f) > 0.005) return red('Fiyat katalogla uyuşmuyor: ' + ku.ad + ' (etikette ' + para2(f) + ', katalogda ' + (typeof ku.fiyat === 'number' ? para2(ku.fiyat) : 'yok') + ') — kataloğu yenileyip tekrar gönder');
      }
      continue;
    }
    var b = String(x.barkod || '').trim();
    if (x.elle || !b) { if (!yonetici) return red('Katalogda olmayan (elle eklenen) ürünü yalnızca yönetici basabilir: ' + ad); continue; }
    var k = kat[b];
    if (!k) return red('Katalogda olmayan ürün: ' + b + ' (' + ad + ')');
    if (typeof k.fiyat !== 'number' || Math.abs(k.fiyat - f) > 0.005) return red('Fiyat katalogla uyuşmuyor: ' + k.ad + ' (etikette ' + para2(f) + ', katalogda ' + (typeof k.fiyat === 'number' ? para2(k.fiyat) : 'yok') + ') — kataloğu yenileyip tekrar gönder');
    x.kod = k.kod;                                   // stok kodu her zaman katalogdaki
    var cesitMi = (cesitAd[b] || []).some(function (c) { return String(c).trim() === ad.trim(); });   // tanımlı çeşit adı: herkes basabilir
    if (ad.trim() !== k.ad.trim() && !cesitMi) {
      if (!etiketYetki(auth, 'etiket_duzenle')) x.ad = k.ad;          // yetkisi yoksa katalogdaki ad basılır
      else adDegisen.push('"' + k.ad + '" → "' + ad + '" (' + b + ')');
    }
  }
  if (adDegisen.length) gunlukYaz('etiket_ad', String(gonderen || ''), 'Etikette ürün adı değiştirildi: ' + adDegisen.slice(0, 5).join(' · ').substring(0, 400), false);
  var veri = JSON.stringify({ liste: data.liste, ayar: data.ayar || {} });
  if (veri.length > ETIKET_LISTE_SINIR) return jsonCikti({ status: 'error', buyuk: true, message: 'Liste çok uzun — bölerek gönderin' });
  var sheet = baskiSayfa(BASKI_IS_SEKME, BASKI_IS_BASLIK), satirlar = baskiSatirlar(sheet, 1);
  for (var i = 0; i < satirlar.length; i++) if (String(satirlar[i][0]) === id) return jsonCikti({ status: 'ok', id: id, zatenVar: true });
  var z = baskiZaman();
  sheet.getRange(sheet.getLastRow() + 1, 1, 1, 10).setNumberFormat('@').setValues([[id, z, String(gonderen || '').substring(0, 60), yz.kimlik,
    String((data.ayar && data.ayar.bicim) || ''), String(data.liste.length), yz.mod === 'manuel' ? 'onay_bekliyor' : 'bekliyor', '', z, veri]]);
  var fazla = sheet.getLastRow() - 1 - BASKI_IS_SAKLA;
  if (fazla > 0) sheet.deleteRows(2, fazla);
  return jsonCikti({ status: 'ok', id: id });
}
// Uygulama: yazıcılar + son işler (durum ekranı ve telefondaki takip).
// Takılan işler: program işi alıp ("basılıyor") 5 dakika içinde sonuç bildirmediyse (program kapandı, bilgisayar
// uyudu, internet koptu) iş "hata"ya çekilir; yoksa telefonda sonsuza dek "basılıyor" görünürdü.
var BASKI_TAKILMA_MS = 5 * 60 * 1000;
function baskiZamanMs(v) {
  if (v instanceof Date) return v.getTime();
  var m = /^(\d{2})\.(\d{2})\.(\d{4}) (\d{2}):(\d{2}):(\d{2})$/.exec(String(v || ''));
  return m ? new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), Number(m[4]), Number(m[5]), Number(m[6])).getTime() : NaN;
}
function baskiTakilanlariKapat(sheet, satirlar) {
  var simdi = baskiZamanMs(baskiZaman()), n = 0;      // aynı biçimden okunur: saat dilimi farkı karışmaz
  for (var i = 0; i < satirlar.length; i++) {
    if (String(satirlar[i][6]) !== 'basiliyor') continue;
    var z = baskiZamanMs(satirlar[i][8]);
    if (isNaN(z) || isNaN(simdi) || simdi - z < BASKI_TAKILMA_MS) continue;
    var mesaj = 'Bilgisayardan sonuç gelmedi (5 dk) — baskı programını kontrol et, yeniden gönder';
    sheet.getRange(i + 2, 7, 1, 3).setNumberFormat('@').setValues([['hata', mesaj, baskiZaman()]]);
    satirlar[i][6] = 'hata'; satirlar[i][7] = mesaj; n++;
  }
  return n;
}
function baskiDurum(callback) {
  var bdSheet = baskiSayfa(BASKI_IS_SEKME, BASKI_IS_BASLIK), bdSatir = baskiSatirlar(bdSheet, 9);
  try { baskiTakilanlariKapat(bdSheet, bdSatir); } catch (te) { /* okuma yine de sürer */ }
  var isler = bdSatir.map(baskiIsOzet).reverse().slice(0, 15);
  return outJson({ status: 'ok', yazicilar: baskiYazicilar(), isler: isler }, callback);
}
function baskiIsGuncelle(id, fn) {
  var sheet = baskiSayfa(BASKI_IS_SEKME, BASKI_IS_BASLIK), satirlar = baskiSatirlar(sheet, 9);
  for (var i = satirlar.length - 1; i >= 0; i--) {
    if (String(satirlar[i][0]) !== String(id)) continue;
    var yeni = fn(String(satirlar[i][6]));
    if (!yeni) return false;
    sheet.getRange(i + 2, 7, 1, 3).setNumberFormat('@').setValues([[yeni.durum, String(yeni.mesaj || '').substring(0, 300), baskiZaman()]]);
    return true;
  }
  return false;
}
// Uygulama: manuel işi onayla / bekleyen işi iptal et / hatalı işi yeniden dene.
function baskiIslem(id, islem, callback) {
  var lock = LockService.getScriptLock();
  try { lock.waitLock(15000); } catch (e) { return outJson({ status: 'error', message: 'Sunucu yoğun, tekrar dene' }, callback); }
  try {
    var ok = baskiIsGuncelle(id, function (durum) {
      if (islem === 'onayla' && durum === 'onay_bekliyor') return { durum: 'bekliyor' };
      // "basılıyor" da iptal edilebilir: program basmadan hemen önce sorar (kontrol), iptal görürse basmaz.
      if (islem === 'iptal' && (durum === 'onay_bekliyor' || durum === 'bekliyor' || durum === 'basiliyor')) return { durum: 'iptal', mesaj: 'Telefondan iptal edildi' };
      if (islem === 'tekrar' && (durum === 'hata' || durum === 'basildi' || durum === 'iptal')) return { durum: 'bekliyor' };
      return null;
    });
    return outJson(ok ? { status: 'ok' } : { status: 'error', message: 'İşin durumu değişmiş — listeyi yenile' }, callback);
  } finally { lock.releaseLock(); }
}
// p: { kimlik, ad, mod, konum, bicimler ("raf,a4"), gizli ("evet"/"hayir"), sil ("evet") } — verilmeyen alan değişmez.
function baskiYaziciAyar(p, callback) {
  var sheet = baskiSayfa(BASKI_YAZICI_SEKME, BASKI_YAZICI_BASLIK), satirlar = baskiSatirlar(sheet, 6);
  for (var i = 0; i < satirlar.length; i++) {
    if (String(satirlar[i][0]) !== String(p.kimlik)) continue;
    // Silinen yazıcı, bilgisayarındaki program çalışıyorsa bir sonraki sorguda yeniden kaydolur (kalıcı gizlemek için "gizli").
    if (p.sil === 'evet') { sheet.deleteRows(i + 2, 1); return outJson({ status: 'ok' }, callback); }
    if (p.ad !== undefined && String(p.ad).trim()) sheet.getRange(i + 2, 2).setNumberFormat('@').setValue(String(p.ad).trim().substring(0, 40));
    if (p.mod === 'manuel' || p.mod === 'otomatik') sheet.getRange(i + 2, 5).setValue(p.mod);
    if (p.konum !== undefined) sheet.getRange(i + 2, 7).setNumberFormat('@').setValue(String(p.konum).trim().substring(0, 40));
    if (p.bicimler !== undefined) sheet.getRange(i + 2, 8).setNumberFormat('@').setValue(String(p.bicimler).split(',').map(function (x) { return x.trim(); }).filter(function (x) { return BASKI_BICIMLER.indexOf(x) !== -1; }).join(','));
    if (p.gizli === 'evet' || p.gizli === 'hayir') sheet.getRange(i + 2, 9).setValue(p.gizli);
    return outJson({ status: 'ok' }, callback);
  }
  return outJson({ status: 'error', message: 'Yazıcı bulunamadı' }, callback);
}
// Program: "ben buradayım, yazıcılarım şunlar, iş var mı?" — sıradaki işi verir.
function baskiAjanAl(bilgisayar, yazicilarJson, callback, durumlarJson, surum) {
  var pc = String(bilgisayar || '').substring(0, 40), adlar = [];
  try { adlar = JSON.parse(yazicilarJson || '[]'); } catch (e) { adlar = []; }
  if (!pc || !Array.isArray(adlar)) return outJson({ status: 'error', message: 'Eksik bilgi' }, callback);
  baskiNabizYaz(pc, durumlarJson, surum);
  var lock = LockService.getScriptLock();
  try { lock.waitLock(15000); } catch (e2) { return outJson({ status: 'ok', is: null, mesgul: true }, callback); }
  try {
    var ysheet = baskiSayfa(BASKI_YAZICI_SEKME, BASKI_YAZICI_BASLIK), yr = baskiSatirlar(ysheet, 6), simdi = Date.now(), benim = {};
    adlar.slice(0, 30).forEach(function (wad) {
      wad = String(wad).substring(0, 120); if (!wad) return;
      var kimlik = pc + '|' + wad, sat = -1;
      for (var i = 0; i < yr.length; i++) if (String(yr[i][0]) === kimlik) { sat = i; break; }
      if (sat === -1) { yr.push([kimlik, wad, pc, wad, 'otomatik', simdi]); ysheet.getRange(yr.length + 1, 1, 1, 6).setValues([yr[yr.length - 1]]); }
      else if (simdi - (Number(yr[sat][5]) || 0) > 60000) ysheet.getRange(sat + 2, 6).setValue(simdi);   // nabız önbellekte; sayfaya dakikada bir yazmak yeter (her sorguda yazmak sorguyu yavaşlatıyordu)
      benim[kimlik] = wad;
    });
    var isheet = baskiSayfa(BASKI_IS_SEKME, BASKI_IS_BASLIK), ir = baskiSatirlar(isheet, 10);
    baskiTakilanlariKapat(isheet, ir);
    for (var j = 0; j < ir.length; j++) {
      if (String(ir[j][6]) !== 'bekliyor' || !benim[String(ir[j][3])]) continue;
      isheet.getRange(j + 2, 7, 1, 3).setNumberFormat('@').setValues([['basiliyor', '', baskiZaman()]]);
      // İşin verisi de aynı yanıtla gider (veri): baskı programı sayfaya doğrudan verir, sayfa sunucuya ikinci kez sormaz.
      var ayar = {}, veri = ''; try { var hv = JSON.parse(String(ir[j][9])) || {}; ayar = hv.ayar || {}; veri = JSON.stringify({ status: 'ok', liste: hv.liste || [], ayar: ayar, makbuz: hv.makbuz || null, raf: hv.raf || null }); } catch (pe) { ayar = {}; veri = ''; }
      return outJson({ status: 'ok', is: { id: String(ir[j][0]), windowsAdi: benim[String(ir[j][3])], bicim: String(ir[j][4]), ayar: ayar, veri: veri } }, callback);
    }
    return outJson({ status: 'ok', is: null }, callback);
  } finally { lock.releaseLock(); }
}
function baskiAjanVeri(id, callback) {
  var ir = baskiSatirlar(baskiSayfa(BASKI_IS_SEKME, BASKI_IS_BASLIK), 10);
  for (var j = ir.length - 1; j >= 0; j--) {
    if (String(ir[j][0]) !== String(id)) continue;
    try { var v = JSON.parse(String(ir[j][9])); return outJson({ status: 'ok', liste: v.liste || [], ayar: v.ayar || {}, makbuz: v.makbuz || null, raf: v.raf || null }, callback); }
    catch (e) { return outJson({ status: 'error', message: 'İş verisi okunamadı' }, callback); }
  }
  return outJson({ status: 'error', message: 'İş bulunamadı' }, callback);
}
function baskiAjanBitti(id, durum, mesaj, callback) {
  // "kontrol": program basmadan hemen önce sorar — iş hâlâ "basılıyor" mu (iptal/hata olmadı mı)?
  if (durum === 'kontrol') {
    var hala = false;
    baskiIsGuncelle(id, function (eski) { hala = eski === 'basiliyor'; return null; });
    return outJson({ status: hala ? 'ok' : 'error' }, callback);
  }
  var ok = baskiIsGuncelle(id, function (eski) { return eski === 'basiliyor' ? { durum: durum === 'basildi' ? 'basildi' : 'hata', mesaj: mesaj } : null; });
  if (durum !== 'basildi') gunlukYaz('hata', 'baskı programı', 'Baskı işi başarısız: ' + String(mesaj || '').substring(0, 200), true);
  return outJson({ status: ok ? 'ok' : 'error' }, callback);
}

// ---- BASILACAK ETİKETLER KUYRUĞU ----
// Fiyatı değişen ürün "basılacak"tır; etiketi basılınca (barkod + o fiyatın tarihi)
// buraya yazılır ve bütün telefonlarda kuyruktan düşer. Fiyat yeniden değişirse
// tarih değiştiği için ürün kuyruğa yeniden girer.
var ETIKET_BASILDI_SEKME = 'EtiketBasildi';
var ETIKET_BASILDI_BASLIK = ['Barkod', 'Fiyat Tarihi', 'Zaman', 'Kullanıcı'];
var ETIKET_BASILDI_SAKLA_GUN = 60;
function etiketBasildiOku() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ETIKET_BASILDI_SEKME);
  var son = sheet ? sheet.getLastRow() : 0, m = {};
  if (son >= 2) sheet.getRange(2, 1, son - 1, 4).getValues().forEach(function (r) {
    var b = String(r[0] || ''); if (b) m[b] = [fiyatTarihiMetni(r[1]), String(r[2] || ''), String(r[3] || '')];
  });
  return m;
}
function etiketBasildiKaydet(urunler, gonderen) {
  if (!Array.isArray(urunler) || !urunler.length) return jsonCikti({ status: 'error', message: 'Boş liste' });
  var m = etiketBasildiOku();
  var simdi = Utilities.formatDate(new Date(), fiyatTz(), 'dd.MM.yyyy HH:mm'), kim = String(gonderen || '').substring(0, 60), n = 0;
  urunler.slice(0, 2000).forEach(function (u) {
    var b = String((u && u[0]) || '').trim(), ft = erpFiyatTarihi(u && u[1]);
    if (!b || !ft) return;
    m[b] = [ft, simdi, kim]; n++;
  });
  // Eski kayıtlar atılır: o tarihli değişim artık kuyruk penceresinin dışında.
  var sinir = Utilities.formatDate(new Date(Date.now() - ETIKET_BASILDI_SAKLA_GUN * 86400000), fiyatTz(), 'yyyy-MM-dd');
  var rows = Object.keys(m).filter(function (b) { return m[b][0] >= sinir; }).map(function (b) { return [b, m[b][0], m[b][1], m[b][2]]; });
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(ETIKET_BASILDI_SEKME) || ss.insertSheet(ETIKET_BASILDI_SEKME);
  if (sheet.getMaxRows() < rows.length + 1) sheet.insertRowsAfter(sheet.getMaxRows(), rows.length + 1 - sheet.getMaxRows());
  sheet.getRange(1, 1, Math.max(rows.length, 1) + 1, 4).setNumberFormat('@');
  if (rows.length) tabloyuDegistir(sheet, ETIKET_BASILDI_BASLIK, rows);
  return jsonCikti({ status: 'ok', kaydedilen: n });
}
function etiketKuyrukGetir(callback) {
  var props = PropertiesService.getScriptProperties();
  var bas = props.getProperty('ETIKET_KUYRUK_BASLANGIC');
  if (!bas) { bas = Utilities.formatDate(new Date(), fiyatTz(), 'yyyy-MM-dd'); props.setProperty('ETIKET_KUYRUK_BASLANGIC', bas); }
  var m = etiketBasildiOku(), basilan = {};
  Object.keys(m).forEach(function (b) { basilan[b] = m[b][0]; });
  return outJson({ status: 'ok', baslangic: bas, basilan: basilan }, callback);
}

function jsonCikti(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function saveCariBulk(entries) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Cari');
  if (!sheet) sheet = ss.insertSheet('Cari');
  var props = PropertiesService.getScriptProperties();
  var ozet = listeOzeti(entries.map(function (e) { return [e.name || '', e.code || '', cleanNum(e.balance)]; }));
  if (entries.length > 0 && ozet === props.getProperty('CARI_OZET') && sheet.getLastRow() === entries.length + 1) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'ok', saved: 0, degisiklikYok: true })).setMimeType(ContentService.MimeType.JSON);
  }
  // BOŞ liste = büyük ihtimalle ERP sorgusu başarısız oldu. Mevcut cari
  // listesini silmek yerine reddet; eldeki liste aynen kalır.
  if (!Array.isArray(entries) || entries.length === 0) {
    return jsonCikti({ status: 'error', bosListe: true, message: 'Boş cari listesi geldi — mevcut liste korunuyor' });
  }
  var rows = entries.map(function (e) { return [e.name || '', e.code || '', cleanNum(e.balance)]; });
  tabloyuDegistir(sheet, ['Cari Adı', 'Cari Kodu', 'Bakiye'], rows);
  sheet.getRange(2, 3, rows.length, 1).setNumberFormat('0.00');
  props.setProperty('CARI_VERSION', new Date().toISOString());
  props.setProperty('CARI_OZET', ozet);
  return ContentService.createTextOutput(JSON.stringify({ status: 'ok', saved: entries.length })).setMimeType(ContentService.MimeType.JSON);
}

// ============================================================
// MAL GİRİŞ / MAL ÇIKIŞ
// Bir irsaliye/fiş altında okutulan ürünler "MalHareket" sekmesine yazılır
// (sayım verisiyle KARIŞMAZ). Her kayıt (batch) için:
//   1) Sekmeye satırlar eklenir — Kayıt ID ile tekrar gönderim güvenlidir
//      (telefon "emin olamadım" diye tekrar yollarsa çift satır oluşmaz).
//   2) "Mal Giriş/Çıkış E-postası" tanımlıysa CSV eki olarak mail gider.
//   3) Sunucudaki PowerShell script'i (mal-hareket-indir.ps1) kaydı
//      masaüstüne Excel olarak indirir (Mal Alış / Mal Çıkış klasörü) ve "Aktarıldı" damgası basar.
// ============================================================
var MAL_HEADERS = ['Tarih', 'Saat', 'Tip', 'Cari', 'Fatura/İrsaliye No', 'Personel', 'Barkod', 'Ürün Adı', 'Stok Kodu', 'Miktar', 'Birim', 'Kayıt ID',
  'Belge Türü', 'Cari Kodu', 'Sebep', 'KDV %', 'Fiyat', 'Batch ID', 'Aktarıldı'];
var MAL_COL = { MIKTAR: 10, KAYIT_ID: 12, BATCH: 18, AKTARILDI: 19, SURUM: 20, ACIKLAMA: 21, KONUM: 22 };
// 20. sütun "Sürüm": MAL_HEADERS'a EKLENMEDİ — masaüstü aktarımı (malExport)
// ve mail eki ilk 19 sütunla aynen çalışmaya devam etsin diye ayrı tutulur.
var MAL_SURUM_BASLIK = 'Sürüm';
// 21. sütun: fatura/irsaliye altına yazılan serbest açıklama (her satırda aynı).
var MAL_ACIKLAMA_BASLIK = 'Açıklama';
// 22. sütun: kaydın yapıldığı şube (telefonun giriş konumuna göre).
var MAL_KONUM_BASLIK = 'Konum';
// Mail ekindeki yedek CSV, ERP12'nin resmi mal aktarım şablonuyla aynı sütun sırasında.
var MAL_CSV_HEADERS = ['BARKOD', 'Stok Kodu', 'Stok İsmi', 'MIKTAR', 'FIYAT', 'Kdv', 'ISKONTO', 'Tutar', 'birim', 'grup', 'SFİYAT'];

function ensureMalSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('MalHareket');
  if (!sheet) sheet = ss.insertSheet('MalHareket');
  if (sheet.getMaxColumns() < MAL_COL.KONUM) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), MAL_COL.KONUM - sheet.getMaxColumns());
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, MAL_HEADERS.length).setValues([MAL_HEADERS]);
  } else if (sheet.getLastColumn() < MAL_HEADERS.length) {
    // Eski (12 sütunlu) sekme: yeni sütunların başlıklarını sağa ekle, eski satırlara dokunma.
    sheet.getRange(1, 13, 1, MAL_HEADERS.length - 12).setValues([MAL_HEADERS.slice(12)]);
  }
  if (String(sheet.getRange(1, MAL_COL.SURUM).getValue()) !== MAL_SURUM_BASLIK) {
    sheet.getRange(1, MAL_COL.SURUM).setValue(MAL_SURUM_BASLIK);
  }
  if (String(sheet.getRange(1, MAL_COL.ACIKLAMA).getValue()) !== MAL_ACIKLAMA_BASLIK) {
    sheet.getRange(1, MAL_COL.ACIKLAMA).setValue(MAL_ACIKLAMA_BASLIK);
  }
  if (String(sheet.getRange(1, MAL_COL.KONUM).getValue()) !== MAL_KONUM_BASLIK) {
    sheet.getRange(1, MAL_COL.KONUM).setValue(MAL_KONUM_BASLIK);
  }
  return sheet;
}

// Kayıt (batch) yazma. Telefon her kalemi kimlik (kayitId) ve sürüm (v) ile
// gönderir; sürüm, kalemin miktarı her değiştiğinde artar.
//  - Yeni kalem: eklenir.
//  - Aynı batch'te zaten var, gelen sürüm daha yeni: satır güncellenir
//    (örn. onay alınamadı, kullanıcı miktarı düzeltip tekrar kaydetti).
//  - Aynı ya da eski sürüm: atlanır (tekrar gönderim güvenli, çift satır yok).
//  - Telefondaki listede artık olmayan kalem (tekrar kaydetmeden önce
//    silinmiş): sekmeden silinir.
//  - Masaüstüne aktarılmış ("Aktarıldı" dolu) satır DEĞİŞTİRİLMEZ ve
//    SİLİNMEZ — ERP'ye girmiş veri sessizce değişmesin. Telefon onayda bunu
//    görür ve kullanıcıyı uyarır.
function saveMalHareket(data) {
  var sheet = ensureMalSheet();
  var batchId = String(data.batchId || Utilities.getUuid());
  var hareket = data.tip === 'cikis' ? 'Çıkış' : 'Giriş';
  var W = MAL_COL.KONUM; // okunan/yazılan sütun genişliği (1..22)
  var konum = String(data.konum || '').substring(0, 120);
  var aciklama = String(data.aciklama || '').substring(0, 500);

  var existing = {}; // kayıtId -> { satir, batch, v, aktarildi }
  var last = sheet.getLastRow();
  if (last >= 2) {
    sheet.getRange(2, 1, last - 1, W).getValues().forEach(function (r, i) {
      var id = r[MAL_COL.KAYIT_ID - 1];
      if (!id) return;
      existing[String(id)] = { satir: i + 2, batch: String(r[MAL_COL.BATCH - 1] || ''), v: surumOku(r[MAL_COL.SURUM - 1]), aktarildi: !!r[MAL_COL.AKTARILDI - 1] };
    });
  }

  var satirYap = function (r, id, v) {
    return [
      r.tarih || '', r.saat || '', hareket,
      data.cari || '', data.faturaNo || '', data.personel || '',
      r.barkod || '', r.ad || '', r.stokKodu || '', cleanNum(r.miktar), r.birim || 'Adet', id,
      data.belgeTuru || '', data.cariKodu || '', data.sebep || '', cleanNum(r.kdv), cleanNum(r.fiyat), batchId, '', v, aciklama, konum
    ];
  };
  var metinSutunlari = function (ilk, adet) {
    // Tarih / Saat / Barkod / Stok Kodu / Cari Kodu METİN olarak yazılsın —
    // yoksa Sheets 13 haneli barkodu 8,69E+12 gibi bilimsel sayıya çevirir,
    // baştaki sıfırlar kaybolur, saat de zaman biçimine dönüşüp kayar.
    [1, 2, 7, 9, 14].forEach(function (c) { sheet.getRange(ilk, c, adet, 1).setNumberFormat('@'); });
  };

  // Mal GİRİŞ: telefon son alış fiyatını bilmiyorsa (alış fiyatı yetkisi yok) fiyat boş gelir;
  // ERP aktarımı fiyatsız kalmasın diye sunucu katalogdaki son alıştan (KDV hariç) doldurur.
  // Satıştan iade (girişte) satış fiyatıdır, son alışla doldurulmaz; alıştan iade (çıkışta) alış fiyatıdır, doldurulur.
  var belgeAd = String(data.belgeTuru || ''), iadeMi = /ade/i.test(belgeAd);
  var alisTuru = hareket === 'Giriş' ? !iadeMi : (iadeMi && /^al/i.test(belgeAd));
  if (alisTuru && (data.rows || []).some(function (r) { return r.fiyat === '' || r.fiyat === null || r.fiyat === undefined; })) {
    var alisHarita = malSonAlisHarita();
    (data.rows || []).forEach(function (r) {
      if ((r.fiyat === '' || r.fiyat === null || r.fiyat === undefined) && alisHarita[String(r.barkod || '')]) r.fiyat = alisHarita[String(r.barkod)];
    });
  }

  var duplicate = 0, guncellenen = 0, kilitli = 0, silinen = 0;
  var gelenIdler = {};
  var rows = [];
  (data.rows || []).forEach(function (r) {
    var id = String(r.kayitId || Utilities.getUuid());
    var v = surumOku(r.v);
    gelenIdler[id] = true;
    var ex = existing[id];
    if (!ex) {
      existing[id] = { satir: -1, batch: batchId, v: v, aktarildi: false };
      rows.push(satirYap(r, id, v));
      return;
    }
    if (ex.satir !== -1 && ex.batch === batchId && v <= ex.v && !ex.aktarildi) {
      sheet.getRange(ex.satir, MAL_COL.ACIKLAMA).setValue(aciklama); // açıklama sonradan düzeltilmiş olabilir
    }
    if (ex.satir === -1 || ex.batch !== batchId || v <= ex.v) { duplicate++; return; }
    if (ex.aktarildi) { kilitli++; return; }
    metinSutunlari(ex.satir, 1);
    sheet.getRange(ex.satir, 1, 1, W).setValues([satirYap(r, id, v)]);
    ex.v = v;
    guncellenen++;
  });

  // Telefonda silinmiş kalemler: bu batch'te olup gönderilen listede olmayanlar.
  var silinecek = [];
  Object.keys(existing).forEach(function (id) {
    var ex = existing[id];
    if (ex.batch !== batchId || ex.satir === -1 || gelenIdler[id]) return;
    if (ex.aktarildi) { kilitli++; return; }
    silinecek.push(ex.satir);
  });
  silinecek.sort(function (a, b) { return b - a; }).forEach(function (n) { sheet.deleteRow(n); silinen++; });

  if (rows.length > 0) {
    var ilk = sheet.getLastRow() + 1;
    metinSutunlari(ilk, rows.length);
    sheet.getRange(ilk, 1, rows.length, W).setValues(rows);
  }

  // Mail: sadece bu çağrıda YENİ satır yazıldıysa gider — tekrar gönderimde ikinci mail çıkmaz.
  // Siparişle karşılaştırma (telefonda "Siparişle karşılaştır"): fark satırları TeslimatFark sekmesine, mail metnine.
  var teslimFark = null;
  if (hareket === 'Giriş' && data.siparisFark) {
    try { teslimFark = teslimatFarkYaz(data, batchId); } catch (tfErr) { gunlukYaz('mal', String(data.personel || ''), 'Teslimat farkı yazılamadı: ' + tfErr, true); }
  }
  var mailGitti = false;
  if (rows.length > 0) {
    try { mailGitti = sendMalMail(malBatchFromRows(rows), teslimFark); } catch (mailErr) { /* mail gitmese de kayıt güvende */ }
  }

  return ContentService
    .createTextOutput(JSON.stringify({ status: 'ok', saved: rows.length, duplicate: duplicate, guncellenen: guncellenen, silinen: silinen, kilitli: kilitli, batchId: batchId, mail: mailGitti }))
    .setMimeType(ContentService.MimeType.JSON);
}

// Katalog: barkod -> son alış (KDV hariç, > 0).
function malSonAlisHarita() {
  // Önce son NET alış (iskontolu, KDV dahil → KDV hariçe çevrilir), yoksa son alış (KDV hariç).
  var m = {}, sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Katalog');
  if (!sheet || sheet.getLastRow() < 2 || sheet.getLastColumn() < 13) return m;
  var gen = Math.min(13, sheet.getLastColumn() - 1);
  sheet.getRange(2, 2, sheet.getLastRow() - 1, gen).getValues().forEach(function (r) {
    if (!r[0]) return;
    var kdv = Number(r[4]) || 0, net = gen >= 13 ? r[12] : null;
    if (typeof net === 'number' && net > 0) m[String(r[0])] = Math.round(net / (1 + kdv / 100) * 10000) / 10000;
    else if (typeof r[11] === 'number' && r[11] > 0) m[String(r[0])] = r[11];
  });
  return m;
}

// Telefon: "bu batch sunucuda nasıl yazıldı?" — kaydın gerçekten ve DOĞRU
// yazıldığının doğrulaması. Satır sayısının yanında her kalemin sürümünü,
// miktarını ve aktarılıp aktarılmadığını döndürür:
// rows: { kayıtId: [sürüm, miktar, aktarıldı(1/0)] }
function malKontrol(batch, callback) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('MalHareket');
  var count = 0;
  var rows = {};
  var hedef = String(batch || '');
  if (hedef && sheet && sheet.getLastRow() >= 2 && sheet.getLastColumn() >= MAL_COL.BATCH) {
    var genislik = Math.min(sheet.getMaxColumns(), MAL_COL.SURUM);
    sheet.getRange(2, 1, sheet.getLastRow() - 1, genislik).getValues().forEach(function (r) {
      if (String(r[MAL_COL.BATCH - 1]) !== hedef) return;
      count++;
      var id = r[MAL_COL.KAYIT_ID - 1];
      if (!id) return;
      var v = genislik >= MAL_COL.SURUM ? surumOku(r[MAL_COL.SURUM - 1]) : 1;
      rows[String(id)] = [v, r[MAL_COL.MIKTAR - 1], r[MAL_COL.AKTARILDI - 1] ? 1 : 0];
    });
  }
  return outJson({ status: 'ok', count: count, rows: rows }, callback);
}

// ---- CSV yardımcıları (mail ve masaüstü dosyası AYNI çıktıyı kullanır) ----
function csvAlan(v) {
  var s = (v === null || v === undefined) ? '' : String(v);
  if (s.indexOf(';') !== -1 || s.indexOf('"') !== -1 || s.indexOf('\n') !== -1) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}
function trSayi(v, ondalik) {
  if (v === '' || v === null || v === undefined || isNaN(Number(v))) return '';
  var n = Number(v);
  var t = (ondalik === undefined) ? String(Math.round(n * 1000) / 1000) : n.toFixed(ondalik);
  return t.replace('.', ',');
}
function asciiSlug(s, max) {
  var map = { 'ç': 'c', 'Ç': 'c', 'ğ': 'g', 'Ğ': 'g', 'ı': 'i', 'İ': 'i', 'ö': 'o', 'Ö': 'o', 'ş': 's', 'Ş': 's', 'ü': 'u', 'Ü': 'u' };
  var t = String(s || '').replace(/[çÇğĞıİöÖşŞüÜ]/g, function (ch) { return map[ch]; }).toLowerCase();
  t = t.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return t.substring(0, max || 24);
}
// Barkod / stok kodu gibi rakamdan oluşan değerler için: Excel'e "bu bir metin,
// sayı değil" demenin yolu ="değer" formül biçimidir. Böylece mail ekindeki CSV
// çift tıklanıp açılınca 8.69E+12 gibi bilimsel gösterime dönmez.
function csvMetinZorla(v) {
  var s = (v === null || v === undefined) ? '' : String(v).replace(/"/g, '""');
  return '"=""' + s + '"""';
}
// KDV oranına göre ERP12'nin "grup" sütunu: %20 -> GENEL 20, %10 -> GENEL 10, %1 -> GENEL 1.
function kdvGrup(kdv) {
  if (kdv === '' || kdv === null || kdv === undefined) return '';
  return 'GENEL ' + Number(kdv);
}

// Sekmedeki satırlardan (MAL_HEADERS sırasında) bir batch nesnesi kurar.
// batch.items -> ERP12'nin resmi mal aktarım şablonuyla (BARKOD, Stok Kodu, Stok İsmi,
// MIKTAR, FIYAT, Kdv, ISKONTO, Tutar, birim, grup, SFİYAT) birebir eşleşecek şekilde;
// masaüstündeki PowerShell script'i bu listeden gerçek bir .xlsx üretir.
// batch.csv -> sadece mail ekinde okunabilir bir yedek kopya, aynı sütun sırasıyla.
function malBatchFromRows(rows) {
  var f = rows[0];
  var batch = {
    batchId: String(f[17]), hareket: String(f[2]), belgeTuru: String(f[12]), belgeNo: String(f[4]),
    cari: String(f[3]), cariKodu: String(f[13]), sebep: String(f[14]), personel: String(f[5]),
    tarih: formatDateValue(f[0]), saat: formatTimeValue(f[1]), kalemSayisi: rows.length, toplamMiktar: 0,
    aciklama: String(f[MAL_COL.ACIKLAMA - 1] || ''),
    items: []
  };
  var lines = [MAL_CSV_HEADERS.join(';')];
  // Excel / CSV'de fiyat HER ZAMAN KDV HARİÇ: ERP12 bu şablondaki fiyatı KDV hariç sayıp KDV'yi kendisi ekler.
  // Telefonda alış türleri (alış irsaliyesi/fişi, alıştan iade) zaten KDV hariç saklanır; satış türleri
  // (satış irsaliyesi/fişi, satıştan iade) raf / son satış fiyatıyla KDV DAHİL saklanır → burada KDV'den arındırılır.
  var bAd = String(f[12] || ''), bIade = /ade/i.test(bAd);
  var kdvDahilSakli = String(f[2]) === 'Giriş' ? bIade : !(bIade && /^al/i.test(bAd));
  rows.forEach(function (r) {
    var miktar = Number(r[9]) || 0;
    var fiyat = (r[16] === '' || r[16] === null || r[16] === undefined) ? '' : Number(r[16]);
    var kdv = (r[15] === '' || r[15] === null || r[15] === undefined) ? '' : Number(r[15]);
    if (fiyat !== '' && !isNaN(fiyat) && kdvDahilSakli) fiyat = Math.round(fiyat / (1 + (Number(kdv) || 0) / 100) * 10000) / 10000;
    var grup = kdvGrup(kdv);
    // Yeni (katalogda olmayan) ürünlerde fiyat bilinmediği için SFİYAT da boş kalır —
    // sadece barkod ve miktar zorunlu, geri kalanı ERP12'de elle tamamlanır.
    var sfiyat = (fiyat === '') ? '' : Math.round(fiyat * 1.45 * 100) / 100;
    batch.toplamMiktar += miktar;
    batch.items.push({
      barkod: String(r[6] || ''), stokKodu: String(r[8] || ''), urunAdi: String(r[7] || ''),
      miktar: miktar, birim: r[10] || 'Adet', fiyat: fiyat, kdv: kdv, grup: grup, sfiyat: sfiyat
    });
    lines.push([
      csvMetinZorla(r[6]), csvMetinZorla(r[8]), csvAlan(r[7]), csvAlan(trSayi(miktar)),
      csvAlan(fiyat === '' ? '' : trSayi(fiyat, 2)), csvAlan(kdv === '' ? '' : trSayi(kdv)), csvAlan('0'), csvAlan(''),
      csvAlan(r[10]), csvAlan(grup), csvAlan(sfiyat === '' ? '' : trSayi(sfiyat, 2))
    ].join(';'));
  });
  batch.csv = lines.join('\r\n');
  // Dosya adı: önce cari ismi, sonra belge no (belge no yoksa "belgesiz"),
  // sonrasında ayırt edici olsun diye tarih/saat ve kısa bir kod.
  batch.temelAd = asciiSlug(batch.cari, 30) + '_' + (batch.belgeNo ? asciiSlug(batch.belgeNo, 20) : 'belgesiz') + '_' +
    batch.tarih + '_' + String(batch.saat).substring(0, 5).replace(':', '') + '_' + batch.batchId.substring(0, 8);
  batch.dosyaAdi = batch.temelAd + '.csv';
  // Okunur dosya adı (mail eki ve masaüstü dosyası): "Belge türü Cari adı Belge no"
  // örn. "Satış Fişi ABC KİMYA 20260002". Masaüstünde Mal Alış / Mal Çıkış klasörüne ayrılır.
  batch.ad = malDosyaAdi(batch);
  batch.klasor = batch.hareket === 'Çıkış' ? 'Mal Çıkış' : 'Mal Alış';
  return batch;
}

function malDosyaAdi(batch) {
  var ad = [batch.belgeTuru, batch.cari, batch.belgeNo].filter(function (x) { return x && String(x).trim(); }).join(' ');
  ad = ad.replace(/[\\\/:*?"<>|\r\n\t]+/g, ' ').replace(/\s+/g, ' ').replace(/^[\s.]+|[\s.]+$/g, '');
  return (ad || 'Mal kaydı').substring(0, 120);
}

// ---- Mal kaydının Excel (.xlsx) dosyası ----
// ERP12'nin mal aktarım şablonuyla aynı sütunlar. Sayılar GERÇEK SAYI olarak yazılır:
// eski CSV'de fiyat "12,50" diye metin gidiyordu; ERP bilgisayarı ondalık ayırıcı olarak
// NOKTA kullandığı için virgülü yok sayıp 1250 okuyordu. Excel hücresindeki sayı bölgeden
// bağımsızdır, bu sorun olmaz. Barkod / stok kodu metin olarak yazılır (baştaki 0'lar korunur).
function xmlKac(v) {
  return String(v === null || v === undefined ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
}
function malXlsxParcalari(batch) {
  var metinler = [], metinNo = {};
  function sIdx(t) { t = String(t); if (!(t in metinNo)) { metinNo[t] = metinler.length; metinler.push(t); } return metinNo[t]; }
  function sutun(i) { return String.fromCharCode(65 + i); }
  function hucre(ref, v, tur) {
    if (v === '' || v === null || v === undefined) return '';
    if (tur === 'n' && !isNaN(Number(v))) return '<c r="' + ref + '"><v>' + Number(v) + '</v></c>';
    return '<c r="' + ref + '" t="s"><v>' + sIdx(v) + '</v></c>';
  }
  var turler = ['s', 's', 's', 'n', 'n', 'n', 'n', 'n', 's', 's', 'n'];
  var satirlar = [MAL_CSV_HEADERS].concat(batch.items.map(function (it) {
    var yuv = function (v, b) { return (v === '' || v === null || v === undefined || isNaN(Number(v))) ? v : Math.round(Number(v) * Math.pow(10, b)) / Math.pow(10, b); };
    return [it.barkod, it.stokKodu, it.urunAdi, yuv(it.miktar, 3), yuv(it.fiyat, 4), it.kdv, 0, '', it.birim, it.grup, yuv(it.sfiyat, 2)];
  }));
  var veri = satirlar.map(function (r, ri) {
    return '<row r="' + (ri + 1) + '">' + r.map(function (v, ci) { return hucre(sutun(ci) + (ri + 1), v, ri === 0 ? 's' : turler[ci]); }).join('') + '</row>';
  }).join('');
  var X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  var M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  var PR = 'http://schemas.openxmlformats.org/package/2006/relationships';
  return [
    ['[Content_Types].xml', X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>' +
      '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
      '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>'],
    ['_rels/.rels', X + '<Relationships xmlns="' + PR + '"><Relationship Id="rId1" Type="' + R + '/officeDocument" Target="xl/workbook.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
      '<Relationship Id="rId3" Type="' + R + '/extended-properties" Target="docProps/app.xml"/></Relationships>'],
    ['docProps/core.xml', X + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>' + xmlKac(batch.ad) + '</dc:title><dc:creator>MK ERP</dc:creator></cp:coreProperties>'],
    ['docProps/app.xml', X + '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Microsoft Excel</Application></Properties>'],
    ['xl/workbook.xml', X + '<workbook xmlns="' + M + '" xmlns:r="' + R + '"><sheets><sheet name="Sayfa1" sheetId="1" r:id="rId1"/></sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', X + '<Relationships xmlns="' + PR + '"><Relationship Id="rId1" Type="' + R + '/worksheet" Target="worksheets/sheet1.xml"/>' +
      '<Relationship Id="rId2" Type="' + R + '/styles" Target="styles.xml"/><Relationship Id="rId3" Type="' + R + '/sharedStrings" Target="sharedStrings.xml"/></Relationships>'],
    ['xl/styles.xml', X + '<styleSheet xmlns="' + M + '"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'],
    ['xl/worksheets/sheet1.xml', X + '<worksheet xmlns="' + M + '" xmlns:r="' + R + '"><cols><col min="1" max="2" width="16" customWidth="1"/><col min="3" max="3" width="40" customWidth="1"/></cols><sheetData>' + veri + '</sheetData></worksheet>'],
    ['xl/sharedStrings.xml', X + '<sst xmlns="' + M + '" count="' + metinler.length + '" uniqueCount="' + metinler.length + '">' +
      metinler.map(function (t) { return '<si><t xml:space="preserve">' + xmlKac(t) + '</t></si>'; }).join('') + '</sst>']
  ];
}
function malXlsxBlob(batch) {
  var parcalar = malXlsxParcalari(batch).map(function (p) { return Utilities.newBlob(p[1], 'application/xml', p[0]); });
  var blob = Utilities.zip(parcalar, batch.ad + '.xlsx');
  blob.setContentType('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  return blob;
}

// Yönetici Paneli'nde ayrıca bir şey yapılmasa bile mail hep bu adrese gitsin diye
// sabit bir varsayılan e-posta tanımlı. Panelden farklı bir adres girilip
// kaydedilirse (MAL_EMAIL script property'si) o adres bunun yerine geçer.
var VARSAYILAN_MAL_EMAIL = 'muratgida_avm@hotmail.com';

// ============================================================
// 📦 TESLİMAT FARKI: tedarikçiye verilen sipariş ile gelen mal (bu belge + önceden gelen) arasındaki fark.
// Telefon kaydederken gönderir; burada temizlenip 'TeslimatFark' sekmesine yazılır (aynı belge ikinci kez yazılmaz).
// data.siparisFark = { id, gonderim, satirlar: [[barkod, stok kodu, ad, sipariş, önceden gelen, bu belge]] }
// Dönüş: { siparisId, eksik: [[ad, fark]], fazla: [[ad, fark]], yok: [[ad, miktar]] } (fark yoksa listeler boş)
// ============================================================
var TESLIM_BASLIK = ['Tarih', 'Saat', 'Personel', 'Cari', 'Cari Kodu', 'Belge No', 'Sipariş No', 'Sipariş Tarihi', 'Barkod', 'Stok Kodu', 'Ürün', 'Sipariş', 'Önceden Gelen', 'Bu Belge', 'Fark', 'Durum', 'Kayıt'];
function teslimatFarkYaz(data, batchId) {
  var sf = data.siparisFark || {}, sat = Array.isArray(sf.satirlar) ? sf.satirlar.slice(0, 400) : [];
  var sonuc = { siparisId: String(sf.id || '').substring(0, 60), eksik: [], fazla: [], yok: [] };
  var tarih = Utilities.formatDate(new Date(), 'Europe/Istanbul', 'dd.MM.yyyy'), saat = Utilities.formatDate(new Date(), 'Europe/Istanbul', 'HH:mm');
  var yaz = [];
  sat.forEach(function (h) {
    h = h || [];
    var sip = Number(h[3]) || 0, once = Number(h[4]) || 0, bu = Number(h[5]) || 0;
    if (!(sip >= 0 && sip < 1e7 && once >= 0 && once < 1e7 && bu >= 0 && bu < 1e7)) return;
    var fark = Math.round((once + bu - sip) * 1000) / 1000, ad = String(h[2] || h[0] || '').substring(0, 100);
    if (Math.abs(fark) < 1e-9) return;
    var durum = sip <= 0 ? 'Siparişte yok' : fark < 0 ? 'Eksik' : 'Fazla';
    if (sip <= 0) sonuc.yok.push([ad, bu]); else if (fark < 0) sonuc.eksik.push([ad, fark]); else sonuc.fazla.push([ad, fark]);
    yaz.push([tarih, saat, String(data.personel || '').substring(0, 60), String(data.cari || '').substring(0, 150), String(data.cariKodu || '').substring(0, 80),
      String(data.faturaNo || '').substring(0, 60), sonuc.siparisId, String(sf.gonderim || '').substring(0, 20), String(h[0] || '').substring(0, 40), String(h[1] || '').substring(0, 40),
      ad, sip, once, bu, fark, durum, batchId]);
  });
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName('TeslimatFark');
  if (!sh) { sh = ss.insertSheet('TeslimatFark'); sh.getRange(1, 1, 1, TESLIM_BASLIK.length).setValues([TESLIM_BASLIK]); sh.setFrozenRows(1); }
  if (sh.getLastRow() >= 2) {
    var zaten = sh.getRange(2, TESLIM_BASLIK.length, sh.getLastRow() - 1, 1).getValues().some(function (r) { return String(r[0]) === batchId; });
    if (zaten) return sonuc;   // bu belge zaten yazılmış (tekrar gönderim)
  }
  if (yaz.length) {
    var ilk = sh.getLastRow() + 1;
    [9, 10].forEach(function (c) { sh.getRange(ilk, c, yaz.length, 1).setNumberFormat('@'); });
    sh.getRange(ilk, 1, yaz.length, TESLIM_BASLIK.length).setValues(yaz);
    gunlukYaz('mal', String(data.personel || ''), 'Teslimat farkı: ' + String(data.cari || '') + ' — ' + sonuc.eksik.length + ' eksik, ' + sonuc.fazla.length + ' fazla, ' + sonuc.yok.length + ' siparişte yok', false);
  }
  return sonuc;
}
// Son N günün teslimat farkları (yönetici özeti için): [[tarih, cari, ürün, fark, durum], …]
function teslimatFarklari(gun) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('TeslimatFark');
  if (!sh || sh.getLastRow() < 2) return [];
  var sinir = Date.now() - (gun || 2) * 86400000, l = [];
  sh.getRange(2, 1, sh.getLastRow() - 1, TESLIM_BASLIK.length).getValues().forEach(function (r) {
    var t = String(r[0] instanceof Date ? Utilities.formatDate(r[0], 'Europe/Istanbul', 'dd.MM.yyyy') : r[0]).split('.');
    var d = t.length === 3 ? new Date(Number(t[2]), Number(t[1]) - 1, Number(t[0]), 23, 59).getTime() : 0;
    if (d >= sinir) l.push([String(r[0]), String(r[3]), String(r[10]), Number(r[14]) || 0, String(r[15])]);
  });
  return l;
}
function teslimFarkMetni(tf) {
  if (!tf || !(tf.eksik.length + tf.fazla.length + tf.yok.length)) return tf ? '✅ Siparişle karşılaştırıldı: gelen mal sipariş ile AYNI.\n\n' : '';
  var m = '📦 SİPARİŞLE KARŞILAŞTIRMA (sipariş ' + tf.siparisId + '):\n';
  if (tf.eksik.length) m += '  🔻 EKSİK GELEN (' + tf.eksik.length + '):\n' + tf.eksik.slice(0, 40).map(function (x) { return '     ' + x[0] + ': ' + trSayi(-x[1]) + ' eksik'; }).join('\n') + '\n';
  if (tf.fazla.length) m += '  🔺 FAZLA GELEN (' + tf.fazla.length + '):\n' + tf.fazla.slice(0, 40).map(function (x) { return '     ' + x[0] + ': ' + trSayi(x[1]) + ' fazla'; }).join('\n') + '\n';
  if (tf.yok.length) m += '  ➕ SİPARİŞTE OLMAYAN (' + tf.yok.length + '):\n' + tf.yok.slice(0, 40).map(function (x) { return '     ' + x[0] + ': ' + trSayi(x[1]); }).join('\n') + '\n';
  return m + '\n';
}

// Satış irsaliyesinde bu sebepler ERP'ye irsaliye olarak GİTMEZ (033 SQL ile aynı liste); Satış / Diğer gider.
var MAL_ERP_GITMEZ_SEBEP = ['Tedarikçiye iade', 'Fire / zayi', 'Şubeler arası transfer', 'Sayım farkı / düzeltme'];
function sendMalMail(batch, teslimFark) {
  // Property hiç ayarlanmamışsa (null) sabit varsayılan adrese gider. Panelden
  // bilerek boş bırakılıp kaydedilmişse (boş metin, null değil) mail kapatılmış
  // demektir — o zaman gitmez.
  var raw = PropertiesService.getScriptProperties().getProperty('MAL_EMAIL');
  var to = (raw === null) ? VARSAYILAN_MAL_EMAIL : raw;
  if (!to) return false;
  var blob = malXlsxBlob(batch);
  MailApp.sendEmail({
    to: to,
    subject: batch.ad + ' (Mal ' + batch.hareket + ')' + (teslimFark && (teslimFark.eksik.length || teslimFark.fazla.length) ? ' ⚠️ siparişten farklı' : ''),
    body: 'Mal ' + batch.hareket.toLowerCase() + ' kaydı tamamlandı.\n\n' +
      'Belge: ' + batch.belgeTuru + (batch.belgeNo ? (' · No ' + batch.belgeNo) : '') + '\n' +
      'Cari: ' + batch.cari + (batch.cariKodu ? (' (' + batch.cariKodu + ')') : '') + '\n' +
      (batch.sebep ? ('Sebep: ' + batch.sebep + '\n') : '') +
      (batch.aciklama ? ('Açıklama: ' + batch.aciklama + '\n') : '') +
      'Kalem sayısı: ' + batch.kalemSayisi + ' · Toplam miktar: ' + trSayi(batch.toplamMiktar) + '\n' +
      'Kaydeden: ' + batch.personel + ' · ' + batch.tarih + ' ' + batch.saat + '\n\n' +
      teslimFarkMetni(teslimFark) +
      (/rsaliye/i.test(String(batch.belgeTuru || '')) && !(/^sat/i.test(String(batch.belgeTuru || '')) && !/ade/i.test(String(batch.belgeTuru || '')) && MAL_ERP_GITMEZ_SEBEP.indexOf(String(batch.sebep || '')) !== -1)
        ? '⚠️ BU BELGE ERP\'YE OTOMATİK İRSALİYE OLARAK AKTARILIYOR. Ekteki Excel\'i ERP\'ye İÇE AKTARMAYIN — mal iki kez girer.\n' +
          'Excel yalnız kontrol içindir. Aktarım durumu: uygulamada Mal Giriş → 🧾 İrsaliyeler.'
        : (/rsaliye/i.test(String(batch.belgeTuru || '')) ? 'ℹ️ Sebep "' + batch.sebep + '" olduğu için bu belge ERP\'ye OTOMATİK GİTMEDİ. Ürün listesi ekte Excel dosyası olarak bulunuyor (ERP12 mal aktarım şablonu).'
          : 'Ürün listesi ekte Excel dosyası olarak bulunuyor (ERP12 mal aktarım şablonu).')),
    attachments: [blob]
  });
  return true;
}

// Sunucudaki PowerShell script'i: henüz masaüstüne indirilmemiş kayıtlar.
// Yetki: 'rapor'. En fazla 25 kayıt (batch) döner; indirilen kayıtlar
// mal_export_onay ile işaretlenince bir sonraki çağrıda gelmez.
function malExport(user, pass, callback) {
  var auth = requirePermission(user, pass, 'rapor');
  if (!auth.ok) return outJson({ status: 'error', message: auth.message }, callback);
  var lock = LockService.getScriptLock();
  try { lock.waitLock(20000); } catch (e) { return outJson({ status: 'error', message: 'Sunucu yoğun, tekrar denenecek' }, callback); }
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('MalHareket');
    if (!sheet || sheet.getLastRow() < 2 || sheet.getLastColumn() < MAL_HEADERS.length) return outJson({ status: 'ok', batches: [] }, callback);
    // Açıklama (21. sütun) da masaüstü programına gitsin; eski sekmede yoksa 19 sütun okunur.
    var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, Math.min(sheet.getMaxColumns(), MAL_COL.ACIKLAMA)).getValues();
    var order = [];
    var groups = {};
    values.forEach(function (r) {
      var b = String(r[MAL_COL.BATCH - 1] || '');
      if (!b || r[MAL_COL.AKTARILDI - 1]) return; // batch kimliği yok (eski kayıt) ya da zaten indirilmiş
      if (!groups[b]) { groups[b] = []; order.push(b); }
      groups[b].push(r);
    });
    var batches = order.slice(0, 25).map(function (b) {
      var bt = malBatchFromRows(groups[b]);
      // Yeni masaüstü programı (mal-hareket-indir.ps1, build 174+) Excel dosyasını doğrudan kaydeder.
      try { bt.xlsx = Utilities.base64Encode(malXlsxBlob(bt).getBytes()); } catch (xe) { bt.xlsx = ''; }
      return bt;
    });
    // PowerShell'in son bağlanma zamanı her seferinde, indirilecek kayıt
    // varsa ayrıca günlüğe yazılır (boş kontroller günlüğü doldurmasın).
    sonKaydet('masaustu_kontrol', String(user || ''), order.length + ' bekleyen kayıt', false);
    if (batches.length > 0) gunlukYaz('masaustu', String(user || ''), batches.length + ' mal kaydı masaüstüne gönderildi', false);
    return outJson({ status: 'ok', batches: batches, kalan: Math.max(order.length - batches.length, 0) }, callback);
  } catch (err) {
    return outJson({ status: 'error', message: err.toString() }, callback);
  } finally {
    lock.releaseLock();
  }
}

function malExportOnay(user, pass, ids, callback) {
  var auth = requirePermission(user, pass, 'rapor');
  if (!auth.ok) return outJson({ status: 'error', message: auth.message }, callback);
  var set = {};
  String(ids || '').split(',').forEach(function (x) { x = x.trim(); if (x) set[x] = true; });
  var lock = LockService.getScriptLock();
  try { lock.waitLock(20000); } catch (e) { return outJson({ status: 'error', message: 'Sunucu yoğun, tekrar denenecek' }, callback); }
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('MalHareket');
    var isaretlenen = 0;
    if (sheet && sheet.getLastRow() >= 2 && sheet.getLastColumn() >= MAL_COL.AKTARILDI) {
      var n = sheet.getLastRow() - 1;
      var vals = sheet.getRange(2, MAL_COL.BATCH, n, 2).getValues();
      var damga = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'GMT+3', 'yyyy-MM-dd HH:mm:ss');
      var yaz = vals.map(function (v) {
        if (set[String(v[0])] && !v[1]) { isaretlenen++; return [damga]; }
        return [v[1]];
      });
      if (isaretlenen > 0) sheet.getRange(2, MAL_COL.AKTARILDI, n, 1).setValues(yaz);
    }
    if (isaretlenen > 0) gunlukYaz('masaustu', String(user || ''), isaretlenen + ' satır "Aktarıldı" olarak işaretlendi', false);
    return outJson({ status: 'ok', isaretlenen: isaretlenen }, callback);
  } catch (err) {
    return outJson({ status: 'error', message: err.toString() }, callback);
  } finally {
    lock.releaseLock();
  }
}

function numOrEmpty(v) {
  return (v === '' || v === null || v === undefined) ? '' : String(v);
}

function getKatalog(callback, alisGoster) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Katalog');
  var entries = [];
  if (sheet && sheet.getLastRow() >= 2) {
    var genislik = Math.min(Math.max(sheet.getLastColumn(), 8), KATALOG_BASLIK.length);
    var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, genislik).getValues();
    entries = values
      .filter(function (r) { return r[0] && r[1]; })
      .map(function (r) {
        // ⚠️ "r[3] || ''" yazınca sayısal 0 değeri (stok 0, KDV %0) boş sayılıyordu:
        // sıfır stoklu ürün "stok bilgisi yok" gibi görünüyordu. Sadece gerçekten
        // boş hücreler boş kalır, 0 olduğu gibi gelir.
        var e = { name: String(r[0]), barcode: String(r[1]), stockCode: String(r[2] || ''), oldStock: numOrEmpty(r[3]), price: numOrEmpty(r[4]), kdv: numOrEmpty(r[5]) };
        // Koli barkodu (çarpan > 1): telefon girilen koli sayısını adede çevirir.
        if (Number(r[6]) > 1) e.carpan = String(r[6]);
        if (r[7]) e.birim = String(r[7]); // ERP12 birim adı: ADET, KOLİ, KG…
        // Fiyat izleme (etiket için): fiyatın son değiştiği gün ve o günden
        // önceki 10 gün içindeki en düşük fiyat. Hiç değişmediyse alan gelmez.
        var ft = fiyatTarihiMetni(r[8]);
        if (ft) { e.ft = ft; if (r[9] !== '' && r[9] !== null && r[9] !== undefined) e.of = String(r[9]); }
        if (r[10]) e.yer = String(r[10]); // üretim yeri (ERP stok kartındaki ülke)
        if (r[11]) { var pr = promosyonMetni(r[11]); if (pr) e.pr = pr; } // kasanın miktar indirimi
        if (alisGoster && typeof r[12] === 'number' && r[12] > 0) e.af = String(r[12]); // son alış fiyatı (KDV hariç) — yalnız yetkiliye
        if (alisGoster && typeof r[13] === 'number' && r[13] > 0) e.an = String(r[13]); // son NET alış (iskontolu, KDV dahil) — yalnız yetkiliye
        return e;
      });
  }
  // fiyatIzleme: fiyat geçmişinin tutulmaya başlandığı gün (öncesi bilinmez).
  var json = JSON.stringify({ entries: entries, alis: !!alisGoster, fiyatIzleme: PropertiesService.getScriptProperties().getProperty('FIYAT_IZLEME_BASLANGIC') || '' });
  if (callback) {
    return ContentService
      .createTextOutput(callback + '(' + json + ')')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

// Ekip genelinde sayım ilerlemesi: 'Sayim' tablosundaki TÜM telefonlardan
// gelmiş farklı barkod sayısı ÷ 'Katalog' tablosundaki toplam farklı barkod
// sayısı. Tek bir telefonun kendi verisiyle değil, sunucudaki ortak veriyle
// hesaplanır — bu yüzden gerçek ekip ilerlemesini yansıtır.
function getIlerleme(callback) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  var katalogSheet = ss.getSheetByName('Katalog');
  var totalCatalog = 0;
  if (katalogSheet && katalogSheet.getLastRow() >= 2) {
    var katalogBarcodes = katalogSheet.getRange(2, 2, katalogSheet.getLastRow() - 1, 1).getValues();
    var catalogSeen = {};
    katalogBarcodes.forEach(function (r) {
      var b = String(r[0] || '').trim();
      if (b) catalogSeen[b] = true;
    });
    totalCatalog = Object.keys(catalogSeen).length;
  }

  var sayimSheet = ss.getSheetByName('Sayim');
  var countedSeen = {};
  var byReyon = {}; // reyon -> { barkod -> true }
  if (sayimSheet && sayimSheet.getLastRow() >= 2) {
    var HEADERS = ['Tarih', 'Saat', 'Personel', 'Ürün Adı', 'Stok Kodu', 'Barkod', 'Birim', 'Eski Stok', 'Sayılan Adet', 'Fark', 'Oturum ID', 'Kayıt ID', 'Reyon'];
    var barcodeCol = HEADERS.indexOf('Barkod');
    var reyonCol = HEADERS.indexOf('Reyon');
    var sayimValues = sayimSheet.getRange(2, 1, sayimSheet.getLastRow() - 1, HEADERS.length).getValues();
    sayimValues.forEach(function (r) {
      var b = String(r[barcodeCol] || '').trim();
      if (b) countedSeen[b] = true;
      var reyon = String(r[reyonCol] || '').trim();
      if (reyon && b) {
        if (!byReyon[reyon]) byReyon[reyon] = {};
        byReyon[reyon][b] = true;
      }
    });
  }

  var countedTotal = Object.keys(countedSeen).length;
  var byReyonCounts = {};
  Object.keys(byReyon).forEach(function (r) { byReyonCounts[r] = Object.keys(byReyon[r]).length; });

  var result = {
    totalCatalog: totalCatalog,
    countedTotal: countedTotal,
    percent: totalCatalog > 0 ? Math.round((countedTotal / totalCatalog) * 1000) / 10 : 0,
    byReyon: byReyonCounts
  };
  var json = JSON.stringify(result);
  if (callback) {
    return ContentService
      .createTextOutput(callback + '(' + json + ')')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

// ============================================================
// SAYIM SEKMESİ: SÜRÜM ve SİLİNDİ İŞARETİ
// 'Sayim' sekmesinin 14. sütunu "Sürüm"dür. Telefon her kaydı bir sürüm
// numarasıyla gönderir; sunucu daha yeni sürümü asla eskisiyle ezmez.
// 'SilinenKayitlar' sekmesi silinen kayıtların kimliklerini tutar — bir kayıt
// silindikten sonra eski bir gönderi onu tabloya geri ekleyemez.
// ============================================================
var SAYIM_HEADERS = ['Tarih', 'Saat', 'Personel', 'Ürün Adı', 'Stok Kodu', 'Barkod', 'Birim', 'Eski Stok', 'Sayılan Adet', 'Fark', 'Oturum ID', 'Kayıt ID', 'Reyon', 'Sürüm'];
var SAYIM_COL = { ADET: 9, FARK: 10, OTURUM: 11, KAYIT_ID: 12, SURUM: 14 };
var SILINEN_HEADERS = ['Kayıt ID', 'Oturum ID', 'Silinme Zamanı', 'Silen'];

// Başlık satırını ve "Sürüm" sütununu hazırlar. Eski (13 sütunlu) sekmede
// sadece 14. sütunun başlığı eklenir; mevcut satırlara dokunulmaz — sürümü
// boş olan eski satırlar 1 kabul edilir.
function ensureSayimColumns(sheet) {
  if (sheet.getMaxColumns() < SAYIM_HEADERS.length) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), SAYIM_HEADERS.length - sheet.getMaxColumns());
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, SAYIM_HEADERS.length).setValues([SAYIM_HEADERS]);
  } else if (String(sheet.getRange(1, SAYIM_COL.SURUM).getValue()) !== 'Sürüm') {
    sheet.getRange(1, SAYIM_COL.SURUM).setValue('Sürüm');
  }
}

function surumOku(v) {
  var n = parseInt(v, 10);
  return (isNaN(n) || n < 1) ? 1 : n;
}

function silinenSheet(olustur) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('SilinenKayitlar');
  if (!sheet && olustur) {
    sheet = ss.insertSheet('SilinenKayitlar');
    sheet.getRange(1, 1, 1, SILINEN_HEADERS.length).setValues([SILINEN_HEADERS]);
    sheet.hideSheet(); // günlük kullanımda kafa karıştırmasın
  }
  return sheet;
}

// Silinen kayıtların kimliklerini { kayıtId: oturumId } olarak döndürür.
function readSilinenler() {
  var map = {};
  var sheet = silinenSheet(false);
  if (!sheet || sheet.getLastRow() < 2) return map;
  sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues().forEach(function (r) {
    if (r[0]) map[String(r[0])] = String(r[1] || '');
  });
  return map;
}

function addSilinenler(ids, sessionId, silen) {
  if (!ids || ids.length === 0) return;
  var sheet = silinenSheet(true);
  var zaman = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'GMT+3', 'yyyy-MM-dd HH:mm:ss');
  var rows = ids.map(function (id) { return [String(id), String(sessionId || ''), zaman, String(silen || '')]; });
  var ilk = sheet.getLastRow() + 1;
  sheet.getRange(ilk, 1, rows.length, 2).setNumberFormat('@'); // kimlikler metin kalsın
  sheet.getRange(ilk, 1, rows.length, SILINEN_HEADERS.length).setValues(rows);
}

// Telefonun gönderim onayı: bir oturumun tablodaki kayıtlarını ('Sayim' ve
// 'GecGelenKayitlar' sekmelerinden) { kayıtId: [sürüm, adet] } ve o oturumda
// silinmiş kimlikleri döndürür.
// Telefon kuyruğundan SADECE burada doğrulanan kayıtları çıkarır:
//  - tablodaki sürüm >= telefondaki sürüm ise kayıt yazılmış demektir,
//  - silinen kimlik tabloda yoksa silme işlenmiş demektir.
// Kilit almadan okur; doPost yazarken okunsa bile en kötü ihtimalle telefon
// kaydı "henüz yazılmadı" sayıp bir sonraki turda tekrar gönderir.
function sayimKontrol(sessionId, nonce, callback) {
  var hedef = String(sessionId || '');
  if (!hedef) return outJson({ status: 'error', message: 'Oturum ID eksik' }, callback);
  if (nonce) {
    try {
      var hazir = CacheService.getScriptCache().get('ack_' + hedef + '_' + nonce);
      if (hazir) {
        var h = JSON.parse(hazir);
        return outJson({ status: 'ok', rows: h.rows || {}, deleted: h.deleted || [], kaynak: 'onbellek' }, callback);
      }
    } catch (ce) { /* önbellek okunamadı: tablo taranır */ }
  }
  var rows = {};
  sayimOturumSatirlari(SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Sayim'), hedef, rows);
  sayimOturumSatirlari(gecGelenSheet(false), hedef, rows); // temizlikten sonra gelen eski kayıtlar
  var silinenler = readSilinenler();
  var deleted = Object.keys(silinenler).filter(function (id) { return silinenler[id] === hedef; });
  return outJson({ status: 'ok', rows: rows, deleted: deleted }, callback);
}

// Sayım satırlarını verilen sekmeye (Sayim ya da GecGelenKayitlar) sürüm
// kontrolüyle yazar. Dönen değer: atlanan (yazılmayan) satır sayısı.
//
// SÜRÜM KONTROLÜ: Her kayıt telefonda bir sürüm numarası (v) taşır; adet her
// değiştiğinde artar. Tablodaki sürüm gelen sürümden küçük değilse satır
// EZİLMEZ — böylece geç ulaşan eski bir gönderi, yeni düzeltmenin (telefondan
// ya da yöneticinin "Düzelt" ekranından) üzerine yazamaz. Sürümsüz gelen
// kayıt (eski uygulama sürümü) v=1 sayılır ve sadece tablodaki satır da hiç
// düzeltilmemişse (v<=1) üzerine yazılır.
function writeSayimRows(sheet, rows, personnel, sessionId, silinenler) {
  // ack: { kayıtId: [tablodaki sürüm, tablodaki adet] }; tablo: tüm kayıtların güncel sürüm/adedi
  var sonuc = { skipped: 0, ack: {}, tablo: { v: {}, q: {} } };
  if (!rows || rows.length === 0) return sonuc;
  ensureSayimColumns(sheet);
  var HEADERS = SAYIM_HEADERS;

  // PERFORMANS: büyük sayımda (18 saat) tablo 80 bin satıra çıkabilir. Her
  // gönderimde 14 sütunun hepsini okumak yerine SADECE gereken 3 sütunu
  // (Kayıt ID, Sürüm, Adet) okuyoruz — okunan hücre sayısı ~5 kat azalır.
  var lastRow = sheet.getLastRow();
  var existing = {};   // kayıtId -> satır numarası
  var existingV = {};  // kayıtId -> tablodaki sürüm
  var existingQ = {};  // kayıtId -> tablodaki adet
  if (lastRow > 1) {
    var n = lastRow - 1;
    var ids = sheet.getRange(2, SAYIM_COL.KAYIT_ID, n, 1).getValues();
    var surumler = sheet.getRange(2, SAYIM_COL.SURUM, n, 1).getValues();
    var adetler = sheet.getRange(2, SAYIM_COL.ADET, n, 1).getValues();
    for (var i = 0; i < n; i++) {
      var key = ids[i][0];
      if (key) {
        existing[key] = i + 2;
        existingV[key] = surumOku(surumler[i][0]);
        existingQ[key] = adetler[i][0];
      }
    }
  }

  // Yeni satırları TEK seferde toplu ekliyoruz (appendRow'u döngüde tekrar
  // tekrar çağırmak yerine) — hem çok daha hızlı hem de sayfa büyüdükçe
  // (binlerce satır, büyük sayım) performansı korur.
  //
  // SÜRÜM KONTROLÜ: Her kayıt telefonda bir sürüm numarası (v) taşır; adet her
  // değiştiğinde artar. Tablodaki sürüm gelen sürümden küçük değilse satır
  // EZİLMEZ — böylece geç ulaşan eski bir gönderi, yeni düzeltmenin (telefondan
  // ya da yöneticinin "Düzelt" ekranından) üzerine yazamaz. Sürümsüz gelen
  // kayıt (eski uygulama sürümü) v=1 sayılır ve sadece tablodaki satır da hiç
  // düzeltilmemişse (v<=1) üzerine yazılır.
  var newRows = [];
  rows.forEach(function (row) {
    var id = row.id ? String(row.id) : '';
    if (id && silinenler[id]) { sonuc.skipped++; return; }
    var surumVar = row.v !== undefined && row.v !== null && row.v !== '';
    var v = surumVar ? surumOku(row.v) : 1;
    var oldStock = (row.oldStock !== '' && row.oldStock !== undefined && !isNaN(Number(row.oldStock))) ? Number(row.oldStock) : '';
    var diff = oldStock !== '' ? (row.qty - oldStock) : '';
    var rowData = [row.date, row.time, personnel, row.name, row.stockCode || '', row.barcode, row.unit || 'Adet', oldStock, row.qty, diff, sessionId, row.id || '', row.reyon || '', v];
    if (id && existing[id] === -1) { sonuc.skipped++; return; } // aynı istekte zaten eklendi
    if (id && existing[id]) {
      var mevcutV = existingV[id];
      var yaz = surumVar ? (v > mevcutV) : (mevcutV <= 1);
      if (!yaz) { sonuc.skipped++; sonuc.ack[id] = [mevcutV, existingQ[id]]; return; }
      sheet.getRange(existing[id], 5, 1, 2).setNumberFormat('@');
      sheet.getRange(existing[id], 1, 1, HEADERS.length).setValues([rowData]);
      existingV[id] = v; existingQ[id] = row.qty;
      sonuc.ack[id] = [v, row.qty];
    } else {
      newRows.push(rowData);
      if (id) { existing[id] = -1; existingV[id] = v; existingQ[id] = row.qty; sonuc.ack[id] = [v, row.qty]; } // aynı istekte tekrar gelirse çift satır olmasın
    }
  });
  if (newRows.length > 0) {
    // Stok kodu ve barkod METİN (baştaki 0 düşmesin, 13 hane bilimsel sayıya dönmesin).
    sheet.getRange(sheet.getLastRow() + 1, 5, newRows.length, 2).setNumberFormat('@');
    sheet.getRange(sheet.getLastRow() + 1, 1, newRows.length, HEADERS.length).setValues(newRows);
  }
  sonuc.tablo = { v: existingV, q: existingQ };
  return sonuc;
}

// Verilen kimlikleri sekmeden siler (sondan başa, satır numaraları kaymasın).
function deleteSayimIds(sheet, ids) {
  var last = sheet.getLastRow();
  if (!ids || ids.length === 0 || last < 2) return;
  var set = {};
  ids.forEach(function (d) { set[String(d)] = true; });
  var idColValues = sheet.getRange(2, SAYIM_COL.KAYIT_ID, last - 1, 1).getValues();
  var rowsToDelete = [];
  for (var j = 0; j < idColValues.length; j++) {
    var cellId = idColValues[j][0];
    if (cellId && set[String(cellId)]) rowsToDelete.push(j + 2);
  }
  rowsToDelete.sort(function (a, b) { return b - a; });
  rowsToDelete.forEach(function (rowNum) { sheet.deleteRow(rowNum); });
}

// Temizlikten önce okutulup temizlikten SONRA gelen kayıtların sekmesi.
// 'Sayim' ile aynı sütunlara sahiptir; rapora (finalize) dahil edilmez.
function gecGelenSheet(olustur) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('GecGelenKayitlar');
  if (!sheet && olustur) {
    sheet = ss.insertSheet('GecGelenKayitlar');
    ensureSayimColumns(sheet);
  }
  return sheet;
}

// Bir sekmedeki, verilen oturuma ait kayıtları { kayıtId: [sürüm, adet] }
// olarak "rows" nesnesine ekler (aynı kimlik iki sekmede varsa yüksek sürüm kalır).
function sayimOturumSatirlari(sheet, hedef, rows) {
  if (!sheet || sheet.getLastRow() < 2) return;
  // Sadece Adet (9) … Sürüm (14) aralığı okunur — ilk 8 sütun gereksiz.
  var ilkSutun = SAYIM_COL.ADET;
  var genislik = Math.min(sheet.getMaxColumns(), SAYIM_HEADERS.length) - ilkSutun + 1;
  var values = sheet.getRange(2, ilkSutun, sheet.getLastRow() - 1, genislik).getValues();
  var o = function (col) { return col - ilkSutun; };
  for (var i = 0; i < values.length; i++) {
    if (String(values[i][o(SAYIM_COL.OTURUM)]) !== hedef) continue;
    var id = values[i][o(SAYIM_COL.KAYIT_ID)];
    if (!id) continue;
    var v = genislik > o(SAYIM_COL.SURUM) ? surumOku(values[i][o(SAYIM_COL.SURUM)]) : 1;
    var onceki = rows[String(id)];
    if (!onceki || onceki[0] < v) rows[String(id)] = [v, values[i][o(SAYIM_COL.ADET)]];
  }
}

// ============================================================
// SİSTEM GÜNLÜĞÜ ve SİSTEM DURUMU
// Her önemli olay (ERP'den katalog/cari yüklemesi, sayım ve mal kayıtları,
// masaüstü aktarımı, reddedilen girişler, sunucu ve telefon hataları) gizli
// 'SistemGunlugu' sekmesine yazılır. Her türün EN SON olayı ayrıca script
// özelliklerinde tutulur ("SON_<tür>") — Sistem Durumu ekranı bunları gösterir.
// Günlüğe yazılamaması asıl işlemi ASLA bozmaz (hatalar yutulur).
// ============================================================
var GUNLUK_BASLIK = ['Zaman', 'Tür', 'Kaynak', 'Detay', 'Durum'];
var GUNLUK_MAX = 2000; // bundan fazlası birikince en eskiler silinir

function simdiMetin() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'GMT+3', 'yyyy-MM-dd HH:mm:ss');
}
function sonKaydet(tur, kaynak, detay, hata) {
  try {
    PropertiesService.getScriptProperties().setProperty('SON_' + tur,
      JSON.stringify({ zaman: simdiMetin(), ms: Date.now(), kaynak: kaynak, detay: String(detay).substring(0, 300), hata: !!hata }));
  } catch (e) { /* günlük asıl işi bozmasın */ }
}
function gunlukYaz(tur, kaynak, detay, hata) {
  try {
    sonKaydet(tur, kaynak, detay, hata);
    if (hata) sonKaydet('hata', kaynak, '[' + tur + '] ' + detay, true);
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('SistemGunlugu');
    if (!sheet) {
      sheet = ss.insertSheet('SistemGunlugu');
      sheet.getRange(1, 1, 1, GUNLUK_BASLIK.length).setValues([GUNLUK_BASLIK]);
      sheet.hideSheet();
    }
    sheet.appendRow([simdiMetin(), tur, String(kaynak || ''), String(detay || '').substring(0, 500), hata ? 'HATA' : 'OK']);
    if (sheet.getLastRow() > GUNLUK_MAX + 500) sheet.deleteRows(2, 500);
  } catch (e) { /* günlük asıl işi bozmasın */ }
}

// Telefonun bildirdiği hata (örn. "3 kez gönderilemedi: zaman aşımı").
// Kimlik doğrulaması istemez; metin kısaltılır, sadece günlüğe yazılır.
// ============================================================
// ŞUBE KONUMLARI
// ============================================================
// SUNUCU VE SÜRELER (yönetici paneli): bekçinin günlük kontrolü (yalnız kendi sunucumuzda;
// sunucu/bekci.js) ve yöneticinin girdiği bitiş tarihleri ('SURELER' özelliği:
// [{ ad, tarih: 'YYYY-AA-GG', not }]). Bitişe 30 / 7 gün kala şirket e-postasına uyarı gider.
// ============================================================
function sunucuDurum(P) {
  var auth = requirePermission(P.user, P.pass, 'ayarlar');
  if (!auth.ok) return outJson({ status: 'error', message: auth.message }, P.callback);
  var sureler = [];
  try { sureler = JSON.parse(PropertiesService.getScriptProperties().getProperty('SURELER') || '[]'); } catch (e) { sureler = []; }
  var durum = null, sunucu = (typeof KRTSunucu !== 'undefined');
  if (sunucu) { try { durum = KRTSunucu.bakim(P.yenile === '1'); } catch (e) { durum = { hata: String(e && e.message || e) }; } }
  return outJson({ status: 'ok', sunucu: sunucu, durum: durum, sureler: Array.isArray(sureler) ? sureler : [] }, P.callback);
}
function surelerKaydet(P) {
  var auth = requirePermission(P.user, P.pass, 'ayarlar');
  if (!auth.ok) return outJson({ status: 'error', message: auth.message }, P.callback);
  var liste;
  try { liste = JSON.parse(P.data || '[]'); } catch (e) { return outJson({ status: 'error', message: 'Liste okunamadı' }, P.callback); }
  if (!Array.isArray(liste)) return outJson({ status: 'error', message: 'Liste okunamadı' }, P.callback);
  var temiz = [];
  for (var i = 0; i < liste.length && temiz.length < 30; i++) {
    var x = liste[i] || {}, ad = String(x.ad || '').trim().substring(0, 80), tarih = String(x.tarih || '').trim();
    if (!ad) continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tarih)) return outJson({ status: 'error', message: '"' + ad + '" için tarih geçersiz' }, P.callback);
    temiz.push({ ad: ad, tarih: tarih, not: String(x.not || '').trim().substring(0, 200) });
  }
  PropertiesService.getScriptProperties().setProperty('SURELER', JSON.stringify(temiz));
  gunlukYaz('yonetim', String(P.user || ''), 'Süre listesi kaydedildi: ' + temiz.map(function (x) { return x.ad + ' ' + x.tarih; }).join(', '), false);
  return outJson({ status: 'ok', sureler: temiz }, P.callback);
}

// 'Subeler' sekmesi: Ad | Enlem | Boylam | Yarıçap (m). Telefon uygulamaya
// girişte GPS konumunu alır; herhangi bir şubenin yarıçapı içindeyse fiyat ve
// stok (yetkisi varsa) görünür, dışındaysa gizlenir. Sayım ve mal kaydı her
// durumda çalışır. Hiç şube tanımlı değilse kısıtlama uygulanmaz.
// ============================================================
// 5. sütun: şubenin WiFi internet adres(ler)i. Bu ağdan bağlanan telefon GPS beklemeden "şubede" sayılır.
var SUBE_BASLIK = ['Ad', 'Enlem', 'Boylam', 'Yarıçap (m)', 'Ağ IP'];
// Kendi sunucumuzda isteğin geldiği adres (sunucu/ana.js koyar); Google'da yoktur, boş döner.
function istemciIp(e) { return String((e && e.istemciIp) || '').trim(); }
function subeleriOku() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Subeler');
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, SUBE_BASLIK.length).getValues().map(function (r) {
    return { ad: String(r[0] || '').trim(), enlem: Number(r[1]), boylam: Number(r[2]), yaricap: Number(r[3]) || 300,
             ipler: String(r[4] || '').split(/[\s,;]+/).filter(Boolean) };
  }).filter(function (b) { return b.ad && !isNaN(b.enlem) && !isNaN(b.boylam) && b.enlem !== 0 && b.boylam !== 0; });
}
function subeKaydet(user, pass, data, callback) {
  var auth = requirePermission(user, pass, 'ayarlar');
  if (!auth.ok) return outJson({ status: 'error', message: auth.message }, callback);
  var liste;
  try { liste = JSON.parse(data || '[]'); } catch (e) { return outJson({ status: 'error', message: 'Şube listesi okunamadı' }, callback); }
  if (!Array.isArray(liste)) return outJson({ status: 'error', message: 'Şube listesi okunamadı' }, callback);
  var satirlar = [];
  for (var i = 0; i < liste.length; i++) {
    var b = liste[i] || {};
    var ad = String(b.ad || '').trim().substring(0, 60);
    var enlem = Number(b.enlem), boylam = Number(b.boylam), yaricap = Math.round(Number(b.yaricap) || 300);
    if (!ad || isNaN(enlem) || isNaN(boylam) || Math.abs(enlem) > 90 || Math.abs(boylam) > 180) {
      return outJson({ status: 'error', message: 'Geçersiz şube: ' + (ad || '(adsız)') }, callback);
    }
    var ipler = (Array.isArray(b.ipler) ? b.ipler : []).map(function (x) { return String(x || '').trim(); })
      .filter(function (x) { return /^[0-9a-fA-F:.]{3,45}$/.test(x); }).slice(0, 10);
    satirlar.push([ad, enlem, boylam, Math.max(50, Math.min(yaricap, 5000)), ipler.join(', ')]);
  }
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Subeler');
  if (!sheet) sheet = ss.insertSheet('Subeler');
  tabloyuDegistir(sheet, SUBE_BASLIK, satirlar);
  gunlukYaz('yonetim', String(user || ''), 'Şube konumları kaydedildi: ' + (satirlar.map(function (r) { return r[0] + ' (' + r[3] + ' m)'; }).join(', ') || 'hiç şube yok'), false);
  return outJson({ status: 'ok', subeler: subeleriOku() }, callback);
}
function konumBildir(p, callback) {
  var personel = String(p.personel || '?').substring(0, 60);
  var detay;
  if (p.durum === 'icerde') detay = 'Giriş: ' + String(p.sube || '').substring(0, 60) + ' içinde';
  else if (p.durum === 'disarda') detay = 'Giriş: ŞUBE DIŞINDA — en yakın ' + String(p.sube || '').substring(0, 60) + ' ' + String(p.mesafe || '?').substring(0, 12) + ' uzakta (fiyat/stok gizlendi)';
  else detay = 'Giriş: konum alınamadı — ' + String(p.hata || '').substring(0, 120) + ' (fiyat/stok gizlendi)';
  if (p.dogruluk) detay += ' · GPS ±' + String(p.dogruluk).substring(0, 8) + ' m';
  gunlukYaz('konum', 'telefon: ' + personel, detay, false);
  return outJson({ status: 'ok' }, callback);
}

function hataBildir(p, callback) {
  var personel = String(p.personel || '?').substring(0, 60);
  var mesaj = String(p.mesaj || '').substring(0, 300);
  if (mesaj) gunlukYaz('telefon_hata', 'telefon: ' + personel + (p.build ? ' (' + String(p.build).substring(0, 20) + ')' : ''), mesaj, true);
  return outJson({ status: 'ok' }, callback);
}

function sistemDurumu(user, pass, callback) {
  var auth = requirePermission(user, pass, 'canli_durum');
  if (!auth.ok) return outJson({ status: 'error', message: auth.message }, callback);
  var props = PropertiesService.getScriptProperties();
  var son = {};
  ['katalog', 'katalog_urun', 'cari', 'sayim', 'mal', 'masaustu_kontrol', 'masaustu', 'yetki', 'telefon_hata', 'hata', 'yonetim', 'konum', 'veritabani', 'guvenlik', 'guvenlik_red'].forEach(function (t) {
    try { var v = props.getProperty('SON_' + t); if (v) son[t] = JSON.parse(v); } catch (e) { /* bozuk kayıt: atla */ }
  });
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var satir = function (ad) { var sh = ss.getSheetByName(ad); return sh ? Math.max(sh.getLastRow() - 1, 0) : 0; };
  var malBekleyen = 0;
  var mal = ss.getSheetByName('MalHareket');
  if (mal && mal.getLastRow() >= 2 && mal.getLastColumn() >= MAL_COL.AKTARILDI) {
    mal.getRange(2, MAL_COL.BATCH, mal.getLastRow() - 1, 2).getValues().forEach(function (r) { if (r[0] && !r[1]) malBekleyen++; });
  }
  var gunluk = [];
  var g = ss.getSheetByName('SistemGunlugu');
  if (g && g.getLastRow() >= 2) {
    var n = Math.min(150, g.getLastRow() - 1);
    gunluk = g.getRange(g.getLastRow() - n + 1, 1, n, GUNLUK_BASLIK.length).getValues().reverse().map(function (r) {
      return { zaman: r[0] instanceof Date ? Utilities.formatDate(r[0], Session.getScriptTimeZone() || 'GMT+3', 'yyyy-MM-dd HH:mm:ss') : String(r[0]),
        tur: String(r[1]), kaynak: String(r[2]), detay: String(r[3]), hata: String(r[4]) === 'HATA' };
    });
  }
  return outJson({
    status: 'ok', surum: GS_VERSION, sunucuZamani: simdiMetin(), sunucuMs: Date.now(),
    son: son,
    sayilar: { katalog: satir('Katalog'), cari: satir('Cari'), sayim: satir('Sayim'), gecGelen: satir('GecGelenKayitlar'), malBekleyenSatir: malBekleyen, dbKuyruk: satir(DB_KUYRUK_SEKME) },
    veritabani: !!dbAyar(),
    katalogSurumu: props.getProperty('KATALOG_VERSION') || '',
    gunluk: gunluk
  }, callback);
}

function doPost(e) {
  var tasima = tasimaKapisi(e, true); if (tasima) return tasima;
  var cevap = doPostIsle(e);
  // Veri tabanı gölge kopyası: kilit bırakıldıktan SONRA, en fazla dakikada bir.
  dbGerekirseGonder();
  return cevap;
}

function doPostIsle(e) {
  // 10+ telefon aynı anda veri gönderebildiği için, sayfaya yazma işlemini
  // KİLİTLİYORUZ. Kilit olmadan iki telefonun isteği aynı anda işlenirse,
  // ikisi de "son satır şurada" bilgisini eski haliyle okuyup üzerine
  // yazabilir — bu veri kaybına yol açar. LockService bunu engeller: bir
  // istek yazarken diğerleri kısa süre (en fazla 30 sn) sırada bekler.
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);
  } catch (lockErr) {
    // 30 saniyede kilit açılmadıysa (aşırı yoğunluk) hatayı bildir —
    // uygulama tarafı bunu ağ hatası gibi algılayıp veriyi kuyrukta tutar,
    // hiçbir kayıt silinmez, birazdan otomatik tekrar dener.
    // Reddedilen verinin türünü ve göndereni günlükte göster (örn. ERP'nin katalog gönderimi).
    var redTur = 'sayım', redKaynak = 'sunucu';
    try {
      var redVeri = JSON.parse(e.postData.contents);
      redTur = redVeri.type || 'sayım';
      redKaynak = redVeri.kaynak || (redVeri.type === 'katalog_bulk' || redVeri.type === 'cari_bulk' ? 'ERP / dış program' : ('telefon: ' + (redVeri.personnel || redVeri.personel || '?')));
    } catch (pe) { /* okunamadıysa genel mesaj */ }
    gunlukYaz('hata', redKaynak, 'Sunucu yoğun: kilit 30 sn içinde alınamadı, gelen ' + redTur + ' verisi REDDEDİLDİ' +
      (redTur === 'katalog_bulk' || redTur === 'cari_bulk' ? ' — bir sonraki zamanlanmış gönderimde tekrar gelmeli' : ' — telefon tekrar gönderecek'), true);
    return ContentService
      .createTextOutput(JSON.stringify({ status: 'error', message: 'Sunucu yoğun, kilit alınamadı — tekrar denenecek' }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  try {
    var data = JSON.parse(e.postData.contents);

    // Kaynak: telefon kendini bildirir ("telefon: Ali"); bildirmeyen gönderici
    // ERP bilgisayarındaki aktarım programıdır.
    var kaynak = data.kaynak ? String(data.kaynak) : 'ERP / dış program';

    // ---- KİMLİK KAPISI (bkz. GÜVENLİK bölümü) ----
    // Katalog/cari listesinin tamamını değiştirmek: ERP anahtarı ya da
    // "ayarlar" yetkili kullanıcı. Diğer her yazma: giriş yapmış kullanıcı.
    var topluMu = data.type === 'katalog_bulk' || data.type === 'cari_bulk' || data.type === 'iade_bulk' || data.type === 'insert_bulk' || data.type === 'sayim_aktar_kontrol';
    var postKapi = (topluMu && erpAnahtarDogru(data.anahtar)) ? { ok: true }
      : kimlikGerek(data.user, data.pass,
          data.type === 'katalog_bulk' ? 'katalog gönderimi' : data.type === 'cari_bulk' ? 'cari gönderimi'
            : data.type === 'etiket_liste' ? 'etiket listesi gönderimi' : data.type === 'etiket_basildi' ? 'etiket basıldı kaydı' : data.type === 'baski_is' ? 'baskı işi gönderimi' : (data.type === 'etiket_bilgi' || data.type === 'etiket_baski_kaydi' || data.type === 'etiket_grup') ? 'etiket bilgisi gönderimi' : data.type === 'katalog_item' ? 'yeni ürün gönderimi' : data.type === 'mal_hareket' ? 'mal hareketi gönderimi' : 'sayım gönderimi',
          topluMu ? 'ayarlar' : null);
    var gonderenAd = data.user ? String(data.user) : '';
    // Etiket işlemleri: geçiş dönemi ayarından bağımsız, her zaman giriş + yetki ister.
    var etiketAuth = null, etiketRedMesaj = '';
    if (ETIKET_POST_TURLERI[data.type]) {
      etiketAuth = kimlikOnbellek(data.user, data.pass);
      var ekYetki = data.type === 'etiket_ayar' ? 'etiket_ayar'
        : (data.type === 'etiket_grup' && Array.isArray(data.gruplar) && data.gruplar.length) ? 'etiket_cesit'
        : (data.type === 'etiket_basildi' && data.elle) ? 'etiket_kuyruk' : null;
      if (!etiketYetki(etiketAuth, ekYetki)) etiketRedMesaj = etiketAuth.ok ? 'Bu etiket işlemi için yetkin yok' : 'Giriş gerekli — çıkış yapıp tekrar giriş yap';
    }
    // Plasiyer kayıtları: geçiş dönemi ayarından bağımsız, her zaman giriş + plasiyer yetkisi.
    var plsK = data.type === 'plasiyer_kayit' ? plsKimlik(data.user, data.pass) : null;
    // Şifre ve anahtar bundan sonra HİÇBİR yere (günlük, kuyruk, veri tabanı) taşınmaz.
    delete data.user; delete data.pass; delete data.anahtar;
    if (plsK) {
      if (!plsK.ok) {
        guvenlikNot('guvenlik_red', 'plasiyer kayıt', 'Plasiyer kaydı REDDEDİLDİ (' + (gonderenAd || 'kimliksiz').substring(0, 60) + '): ' + plsK.message, true);
        return jsonCikti({ status: 'error', kimlik: !!plsK.kimlik, message: plsK.message });
      }
      var plsOut = plsKayitKaydet(data.kayitlar, plsK);
      gunlukYaz('plasiyer', kaynak, 'Plasiyer kaydı: ' + ((data.kayitlar || []).length) + ' kayıt', plsOut.getContent().indexOf('hata:') !== -1);
      return plsOut;
    }
    if (etiketRedMesaj) {
      guvenlikNot('guvenlik_red', 'etiket ' + data.type, 'Etiket isteği REDDEDİLDİ (' + (gonderenAd || 'kimliksiz').substring(0, 60) + '): ' + etiketRedMesaj, true);
      return ContentService.createTextOutput(JSON.stringify({ status: 'error', kimlik: !(etiketAuth && etiketAuth.ok), message: etiketRedMesaj })).setMimeType(ContentService.MimeType.JSON);
    }
    if (!postKapi.ok) {
      return ContentService.createTextOutput(JSON.stringify({ status: 'error', kimlik: !!postKapi.kimlik, message: postKapi.message })).setMimeType(ContentService.MimeType.JSON);
    }

    if (data.type === 'etiket_liste') {
      var eOut = etiketListeKaydet(data, gonderenAd);
      gunlukYaz('etiket_liste', kaynak, 'Etiket listesi: ' + ((data.liste || []).length) + ' ürün', eOut.getContent().indexOf('"error"') !== -1);
      return eOut;
    }
    if (data.type === 'etiket_grup') return etiketGrupKaydet(data.gruplar, data.dagit, gonderenAd);
    if (data.type === 'etiket_bilgi') return etiketBilgiKaydet(data.urunler, gonderenAd);
    if (data.type === 'etiket_baski_kaydi') return etiketBaskiKaydi(data.satirlar, gonderenAd);
    if (data.type === 'baski_is') return baskiIsEkle(data, gonderenAd, etiketAuth);
    if (data.type === 'etiket_ayar') return etiketAyarKaydet(data.ayar, gonderenAd);
    if (data.type === 'etiket_basildi') return etiketBasildiKaydet(data.urunler, gonderenAd);
    if (data.type === 'katalog_bulk') {
      // ERP'nin fiyat değişiklik kaydı ne kadar geriye gidiyorsa "geçmiş başlangıcı" o gündür.
      var gb = erpFiyatTarihi(data.fiyatGecmisBas), gbProps = PropertiesService.getScriptProperties(), gbEski = gbProps.getProperty('FIYAT_IZLEME_BASLANGIC');
      if (gb && (!gbEski || gb < gbEski)) gbProps.setProperty('FIYAT_IZLEME_BASLANGIC', gb);
      var kOut = saveKatalogBulk(data.entries || []);
      var kDegismedi = kOut.getContent().indexOf('degisiklikYok') !== -1;
      var kBos = kOut.getContent().indexOf('bosListe') !== -1;
      gunlukYaz('katalog', kaynak, kBos ? 'BOŞ katalog geldi — reddedildi, mevcut katalog korundu'
        : (data.entries || []).length + ' ürün geldi' + (kDegismedi ? ' — değişiklik yok, tablo aynen kaldı' : ' — katalog güncellendi'), kBos);
      return kOut;
    }
    if (data.type === 'katalog_item') {
      var kiOut = saveKatalogItem(data.entry || {});
      gunlukYaz('katalog_urun', kaynak, 'Tek ürün: ' + ((data.entry && data.entry.name) || '') + ' (' + ((data.entry && data.entry.barcode) || '') + ')', false);
      return kiOut;
    }
    if (data.type === 'iade_bulk') return iadeBulkKaydet(data.fisler);
    if (data.type === 'insert_bulk') return insertBulkKaydet(data.satirlar);
    if (data.type === 'sayim_aktar_kontrol') return sayimAktarKontrol();
    if (data.type === 'cari_bulk') {
      var cOut = saveCariBulk(data.entries || []);
      var cDegismedi = cOut.getContent().indexOf('degisiklikYok') !== -1;
      var cBos = cOut.getContent().indexOf('bosListe') !== -1;
      gunlukYaz('cari', kaynak, cBos ? 'BOŞ cari listesi geldi — reddedildi, mevcut liste korundu'
        : (data.entries || []).length + ' cari geldi' + (cDegismedi ? ' — değişiklik yok' : ' — liste güncellendi'), cBos);
      return cOut;
    }
    if (data.type === 'mal_hareket') {
      var mOut = saveMalHareket(data);
      dbKuyrugaEkle('mal', data);
      // Telefon bu kaydı doğrulayıp "kaydedildi" diyene kadar belge ERP'ye aktarılmasın (yarım gitmesin): işaret.
      // Telefon onaylayınca nabızla 'malKapali' gönderir ve işaret silinir; gelmezse 15 dk sonra kendiliğinden düşer.
      try { if (data.batchId) PropertiesService.getScriptProperties().setProperty('ma|' + String(data.batchId).substring(0, 80), String(Date.now())); } catch (me) { /* işaret önemsiz */ }
      DB_HEMEN = true;   // mal kaydı ERP'ye irsaliye olarak gidecek: veri tabanına BEKLEMEDEN yazılsın
      var mr = {};
      try { mr = JSON.parse(mOut.getContent()); } catch (pe) { /* özet olmadan da günlüğe yaz */ }
      gunlukYaz('mal', 'telefon: ' + (data.personel || '?'),
        (data.tip === 'cikis' ? 'Mal Çıkış' : 'Mal Giriş') + ' · ' + (data.cari || '') + (data.faturaNo ? ' · No ' + data.faturaNo : '') +
        ' · ' + (data.rows || []).length + ' satır (yeni ' + (mr.saved || 0) + ', güncellenen ' + (mr.guncellenen || 0) + ', silinen ' + (mr.silinen || 0) + ')' +
        (mr.kilitli ? ' · ' + mr.kilitli + ' satır ERP\'ye aktarıldığı için değiştirilemedi' : ''), !!mr.kilitli);
      return mOut;
    }

    // ---- Normal sayım verisi ----
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    // ⚠️ ESKİDEN: ss.getSheetByName('Sayim') || ss.getActiveSheet() — "Sayim"
    // sekmesi bulunamazsa, o an kimin tarayıcısında hangi sekme açıksa (ör.
    // Katalog, Kullanicilar) ORAYA yazılıyordu! Bu, farklı bir sekmeye
    // bakarken bir telefon veri gönderirse veri karışmasına yol açabilirdi.
    // Artık "Sayim" sekmesi yoksa GÜVENLE yeni bir tane oluşturuluyor,
    // asla başka bir sekmeye yazılmıyor.
    var sheet = ss.getSheetByName('Sayim');
    if (!sheet) sheet = ss.insertSheet('Sayim');
    ensureSayimColumns(sheet);

    var personnel = data.personnel || '';
    var sessionId = data.sessionId || '';
    var rows = data.rows || [];

    // Silindi işaretleri: yönetici ya da telefon tarafından silinmiş kayıtlar.
    // Eski bir gönderi (örn. sendBeacon ile geç ulaşan) bu kayıtları GERİ
    // GETİREMEZ.
    var silinenler = readSilinenler();

    // GEÇ GELEN KAYITLAR: Yönetici dosyayı temizledikten sonra, temizlikten
    // ÖNCE okutulmuş ama o an gönderilememiş kayıtlar yeni sayımı kirletmesin
    // diye 'Sayim' yerine 'GecGelenKayitlar' sekmesine yazılır (kaybolmaz).
    // Telefon her gönderiye bildiği son temizlik damgasını (resetToken)
    // ekler. Damga eskiyse ve kayıt temizlikten önce okutulduysa (ts) geç
    // gelmiş sayılır.
    var aktifToken = PropertiesService.getScriptProperties().getProperty('RESET_TOKEN') || '';
    var resetZamani = aktifToken ? Date.parse(aktifToken) : NaN;
    var eskiDonem = !!(data.resetToken && aktifToken && String(data.resetToken) !== aktifToken);
    var normalRows = [];
    var gecRows = [];
    rows.forEach(function (row) {
      var ts = Number(row.ts);
      var gec = eskiDonem && (isNaN(resetZamani) || !ts || ts < resetZamani);
      (gec ? gecRows : normalRows).push(row);
    });

    var yazim = writeSayimRows(sheet, normalRows, personnel, sessionId, silinenler);
    var skipped = yazim.skipped;
    var onay = yazim.ack;
    if (gecRows.length > 0) {
      var gecYazim = writeSayimRows(gecGelenSheet(true), gecRows, personnel, sessionId, silinenler);
      skipped += gecYazim.skipped;
      Object.keys(gecYazim.ack).forEach(function (k) { onay[k] = gecYazim.ack[k]; });
    }

    // Telefonda silinmiş kayıtları tablodan da sil. "rows" listesinde
    // artık bulunmaması tek başına yeterli değildir — sunucu bunu "hiç
    // gönderilmedi" ile ayırt edemez, bu yüzden istemci silinen id'leri
    // ayrıca bildirir (deletedIds). Silinen her kayda ayrıca "silindi
    // işareti" konur ki eski bir gönderi onu geri getirmesin.
    var deletedIds = (data.deletedIds || []).map(String);
    if (deletedIds.length > 0) {
      var yeniSilinen = deletedIds.filter(function (d) { return !silinenler[d]; });
      if (yeniSilinen.length > 0) addSilinenler(yeniSilinen, sessionId, personnel || 'telefon');
      deleteSayimIds(sheet, deletedIds);
      var gs = gecGelenSheet(false);
      if (gs) deleteSayimIds(gs, deletedIds);
    }

    // Son yazma zamanı (oturum bazında): yönetici rapor oluştururken
    // "telefonlardan hâlâ veri geliyor mu?" kontrolü için (bkz. handleFinalize).
    if (rows.length > 0 || deletedIds.length > 0) {
      sonYazmaKaydet(sessionId);
      dbKuyrugaEkle('sayim', { personnel: personnel, sessionId: sessionId, resetToken: data.resetToken || '', rows: rows, deletedIds: deletedIds });
    }
    // HIZLI ONAY: Bu gönderinin sonucunu (her kaydın tablodaki sürümü/adedi ve
    // bu oturumda silinenler) kısa süreliğine önbelleğe koy. Telefon hemen
    // ardından "sayim_kontrol" ile aynı "nonce"u sorunca tablo HİÇ taranmadan
    // cevap verilir. Önbellekte yoksa (süresi dolduysa) eski yöntemle tablo taranır.
    if (data.nonce && sessionId) {
      try {
        // Yöneticinin bu oturumda "Düzelt" ekranından değiştirdiği kayıtlar da
        // onaya eklenir — telefon yeni adedi/sürümü hemen kendine alır.
        var duzeltilen = [];
        try { duzeltilen = JSON.parse(CacheService.getScriptCache().get('duzelt_' + sessionId) || '[]'); } catch (de) { duzeltilen = []; }
        duzeltilen.forEach(function (did) {
          if (!onay[did] && yazim.tablo.v[did] !== undefined) onay[did] = [yazim.tablo.v[did], yazim.tablo.q[did]];
        });
        var silinenOturum = deletedIds.slice();
        Object.keys(silinenler).forEach(function (sid) { if (silinenler[sid] === sessionId && silinenOturum.indexOf(sid) === -1) silinenOturum.push(sid); });
        var onayJson = JSON.stringify({ rows: onay, deleted: silinenOturum });
        if (onayJson.length < 90000) CacheService.getScriptCache().put('ack_' + sessionId + '_' + data.nonce, onayJson, 21600);
      } catch (ce) { /* önbellek olmazsa telefon tablo taramasıyla onay alır */ }
    }
    if (rows.length > 0 || deletedIds.length > 0) {
      // Sayım gönderimleri çok sık gelir: "son olay" her seferinde güncellenir
      // (Sistem Durumu kartı anlık kalır) ama günlük sekmesine en fazla
      // dakikada bir satır yazılır — sunucu kilidi gereksiz uzamasın.
      var sayimDetay = rows.length + ' kayıt' + (deletedIds.length ? ', ' + deletedIds.length + ' silme' : '') +
        (skipped ? ', ' + skipped + ' atlandı (eski sürüm/silinmiş)' : '') + (gecRows.length ? ', ' + gecRows.length + ' geç gelen' : '');
      var gProps = PropertiesService.getScriptProperties();
      var sonSatirMs = Number(gProps.getProperty('GUNLUK_SAYIM_MS') || 0);
      if (Date.now() - sonSatirMs > 60000) {
        gProps.setProperty('GUNLUK_SAYIM_MS', String(Date.now()));
        gunlukYaz('sayim', 'telefon: ' + (personnel || '?'), sayimDetay, false);
      } else {
        sonKaydet('sayim', 'telefon: ' + (personnel || '?'), sayimDetay, false);
      }
    }

    return ContentService
      .createTextOutput(JSON.stringify({ status: 'ok', processed: rows.length, skipped: skipped, gecGelen: gecRows.length }))
      .setMimeType(ContentService.MimeType.JSON);

  } catch (err) {
    gunlukYaz('hata', 'sunucu', 'Gelen veri işlenemedi' + (data && data.type ? ' (' + data.type + ')' : '') + ': ' + err.toString(), true);
    return ContentService
      .createTextOutput(JSON.stringify({ status: 'error', message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}

// Sheets, hücreye yazılan METİN sayıları kendi dil ayarına göre otomatik
// yorumlamaya çalışır — Türkçe ayarda "nokta" binlik ayraç sayıldığı için,
// SQL'den gelen "2.00000000" gibi ondalıklı bir metin yanlışlıkla "2 milyar"
// gibi devasa bir sayıya dönüşebiliyordu. Bunu önlemek için, sayısal
// alanları (Eski Stok, Fiyat) sheet'e METİN değil GERÇEK SAYI olarak
// yazıyoruz — bu şekilde Sheets hiçbir yorum yapmadan, olduğu gibi kaydeder.
function cleanNum(v) {
  if (v === '' || v === null || v === undefined) return '';
  if (typeof v === 'number') return isFinite(v) ? v : '';
  var n = sayiOku(v);
  return isNaN(n) ? '' : n;
}
// Metin sayı (build178): virgül varsa Türkçe biçim sayılır ("1,5" → 1.5, "1.250,75" → 1250.75);
// virgül yoksa olduğu gibi ("12.5" → 12.5). Eskiden "1,5" okunamıyor, boş ya da 1 kalıyordu.
function sayiOku(v) {
  if (typeof v === 'number') return v;
  var t = String(v == null ? '' : v).replace(/[\s\u00a0]/g, '');
  if (!t) return NaN;
  if (t.indexOf(',') !== -1) {
    if (t.indexOf('.') !== -1 && t.lastIndexOf('.') > t.lastIndexOf(',')) return NaN;
    t = t.replace(/\./g, '').replace(',', '.');
  }
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}

// Gelen listenin özeti (MD5). ERP programı listeyi 15 dk'da bir gönderiyor;
// liste DEĞİŞMEDİYSE tablo yeniden yazılmaz ve sürüm damgası değişmez —
// böylece sunucu kilidi boşuna tutulmaz ve telefonlar aynı kataloğu tekrar
// tekrar indirmez.
function listeOzeti(rows) {
  var d = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify(rows), Utilities.Charset.UTF_8);
  return Utilities.base64Encode(d);
}

// Koli çarpanı: sadece 1'den büyükse yazılır (adet barkodlarında boş kalır).
function koliCarpan(v) {
  var n = Number(v);
  return (isFinite(n) && n > 1) ? n : '';
}

// ============================================================
// FİYAT İZLEME (etiket ve indirim için)
// Katalog her yenilendiğinde gelen fiyat, tablodaki önceki fiyatla
// karşılaştırılır. Fiyatı değişen her ürün için:
//   • 'Fiyat Tarihi' (9. sütun): fiyatın değiştiği gün → etiketteki "fiyat
//     değişiklik tarihi" buradan gelir, personel elle yazmaz.
//   • 'Önceki Fiyat' (10. sütun): değişimden önceki 10 gün içinde uygulanan EN
//     DÜŞÜK fiyat → "indirim" etiketi basılacaksa gösterilecek önceki fiyat.
//     (1 Ağustos 2026'dan beri yönetmelik: indirimin başlangıcından önceki son 10 gün.)
//   • 'FiyatGecmisi' sekmesine bir satır: Zaman | Barkod | Eski | Yeni. Bu
//     sekme, "önceki fiyat buydu" diyebilmenin KANITIDIR; 400 günden eski
//     satırlar silinir.
// İzleme bu sürümün yüklendiği gün başlar (FIYAT_IZLEME_BASLANGIC); öncesi
// bilinmez, o yüzden ilk 30 gün içindeki "önceki fiyat" eksik olabilir.
// ============================================================
// 11. sütun 'Üretim Yeri': ERP12 stok kartındaki ülke (dbo.ULKE.AD). Etiketteki
// "Üretim yeri" ve yerli üretim logosu buradan gelir; ERP'de boşsa boş kalır.
var KATALOG_BASLIK = ['Ürün Adı', 'Barkod', 'Stok Kodu', 'Eski Stok', 'Fiyat', 'KDV %', 'Koli Çarpanı', 'Birim', 'Fiyat Tarihi', 'Önceki Fiyat', 'Üretim Yeri', 'Promosyon', 'Son Alış', 'Son Net Alış'];
// Promosyon: kasanın miktar indirimi (ERP12 POS_PROMASYON) — "ADET:YÜZDE:BİTİŞ" (örn. "24:10:2029-12-28").
function promosyonMetni(v) { var m = String(v == null ? '' : v).trim(); return /^\d{1,4}(\.\d+)?:\d{1,2}(\.\d+)?:\d{4}-\d\d-\d\d$/.test(m) ? m : ''; }
// ERP'den gelen fiyat tarihi: yalnızca 'yyyy-MM-dd' ve bugünden ileri olmayan değer kabul edilir.
function erpFiyatTarihi(v) {
  var m = /^(\d{4}-\d{2}-\d{2})$/.exec(String(v == null ? '' : v).trim());
  if (!m) return '';
  return m[1] <= Utilities.formatDate(new Date(), fiyatTz(), 'yyyy-MM-dd') ? m[1] : '';
}
function ulkeMetni(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().substring(0, 60); }
var FIYAT_GECMIS_SEKME = 'FiyatGecmisi';
var FIYAT_GECMIS_BASLIK = ['Zaman', 'Barkod', 'Eski Fiyat', 'Yeni Fiyat'];
var ONCEKI_FIYAT_GUN = 10;   // Ticari Reklam ve Haksız Ticari Uygulamalar Yön. (1 Ağustos 2026): indirimden önceki son 10 günün en düşük fiyatı
function fiyatTz() { return Session.getScriptTimeZone() || 'Europe/Istanbul'; }
// Hücredeki tarih (Sheets metni Date'e çevirebilir) → 'yyyy-MM-dd' ya da ''.
function fiyatTarihiMetni(v) {
  if (v instanceof Date) return isNaN(v.getTime()) ? '' : Utilities.formatDate(v, fiyatTz(), 'yyyy-MM-dd');
  var m = /^(\d{4}-\d{2}-\d{2})/.exec(String(v || '').trim());
  return m ? m[1] : '';
}
// Değişen barkodlar için son 10 gündeki en düşük fiyat (geçmiş sekmesinden).
function fiyatGecmisEnDusuk(barkodlar) {
  var sonuc = {};
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(FIYAT_GECMIS_SEKME);
  if (!sh || sh.getLastRow() < 2) return sonuc;
  var sinir = Date.now() - ONCEKI_FIYAT_GUN * 86400000;
  sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues().forEach(function (r) {
    var b = String(r[1]);
    if (!barkodlar[b]) return;
    var z = r[0] instanceof Date ? r[0].getTime() : Date.parse(r[0]);
    if (isNaN(z) || z < sinir) return;
    // O değişimin iki ucu da son 10 günde uygulanmış fiyatlardır.
    [r[2], r[3]].forEach(function (f) { f = Number(f); if (isFinite(f) && f > 0 && (sonuc[b] === undefined || f < sonuc[b])) sonuc[b] = f; });
  });
  return sonuc;
}
function fiyatGecmisYaz(degisen) {
  if (!degisen.length) return;
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(FIYAT_GECMIS_SEKME);
  if (!sh) {
    sh = ss.insertSheet(FIYAT_GECMIS_SEKME);
    sh.getRange(1, 1, 1, FIYAT_GECMIS_BASLIK.length).setValues([FIYAT_GECMIS_BASLIK]);
  }
  var zaman = Utilities.formatDate(new Date(), fiyatTz(), 'yyyy-MM-dd HH:mm:ss');
  var satirlar = degisen.map(function (d) { return [zaman, d[0], d[1], d[2]]; });
  if (sh.getMaxRows() < sh.getLastRow() + satirlar.length) sh.insertRowsAfter(sh.getMaxRows(), sh.getLastRow() + satirlar.length - sh.getMaxRows());
  var ilk = sh.getLastRow() + 1;
  sh.getRange(ilk, 2, satirlar.length, 1).setNumberFormat('@'); // barkod metin kalsın
  sh.getRange(ilk, 1, satirlar.length, 4).setValues(satirlar);
  // 400 günden eski kayıtları baştan sil (sekme sonsuza kadar büyümesin).
  if (sh.getLastRow() > 60000) {
    var sinir = Date.now() - 400 * 86400000;
    var zamanlar = sh.getRange(2, 1, Math.min(sh.getLastRow() - 1, 20000), 1).getValues();
    var sil = 0;
    while (sil < zamanlar.length) { var z = zamanlar[sil][0] instanceof Date ? zamanlar[sil][0].getTime() : Date.parse(zamanlar[sil][0]); if (isNaN(z) || z >= sinir) break; sil++; }
    if (sil > 0) sh.deleteRows(2, sil);
  }
}

// stok kodu -> son net alış (KDV dahil). Veri tabanı yoksa / hata verirse tablodaki son değerler.
function katalogNetAlis(sheet) {
  var h = {};
  var ayar = dbAyar();
  if (ayar) {
    try { var r = dbCagir(ayar, 'son_net_alis_harita', {}); if (r && r.status === 'ok' && r.h) return r.h; }
    catch (e) { gunlukYaz('veritabani', 'son net alış', 'Alınamadı, eski değerler kullanılıyor: ' + e, true); }
  }
  if (sheet && sheet.getLastRow() >= 2 && sheet.getLastColumn() >= 14) {
    sheet.getRange(2, 3, sheet.getLastRow() - 1, 12).getValues().forEach(function (r) { var n = Number(r[11]); if (r[0] && n > 0) h[String(r[0])] = n; });
  }
  return h;
}
function saveKatalogBulk(entries) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Katalog');
  if (!sheet) sheet = ss.insertSheet('Katalog');
  var props = PropertiesService.getScriptProperties();
  // Son NET alış (iskontolu, KDV dahil) veri tabanından; alınamazsa tablodaki eski değerler korunur.
  var netH = katalogNetAlis(sheet);
  // 'm2|': barkod/stok kodu metin biçimine geçişte katalog bir kez yeniden yazılsın (baştaki 0'lar geri gelsin).
  var ozet = 'm2|' + listeOzeti(entries.map(function (e) { return [e.name || '', e.barcode || '', e.stockCode || '', cleanNum(e.oldStock), cleanNum(e.price), cleanNum(e.kdv), koliCarpan(e.carpan), String(e.birim || ''), ulkeMetni(e.ulke), erpFiyatTarihi(e.ft), cleanNum(e.of), promosyonMetni(e.pr), cleanNum(e.af), netH[String(e.stockCode || '')] || '']; }));
  if (entries.length > 0 && ozet === props.getProperty('KATALOG_OZET') && sheet.getLastRow() === entries.length + 1) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'ok', saved: 0, degisiklikYok: true })).setMimeType(ContentService.MimeType.JSON);
  }
  // BOŞ liste = büyük ihtimalle ERP sorgusu başarısız oldu ya da dosya yanlış
  // okundu. Kataloğu silmek yerine reddet; eldeki katalog aynen kalır.
  if (!Array.isArray(entries) || entries.length === 0) {
    return jsonCikti({ status: 'error', bosListe: true, message: 'Boş katalog geldi — mevcut katalog korunuyor' });
  }

  // ---- Fiyat izleme: tablodaki mevcut fiyatlarla karşılaştır ----
  var bugun = Utilities.formatDate(new Date(), fiyatTz(), 'yyyy-MM-dd');
  if (!props.getProperty('FIYAT_IZLEME_BASLANGIC')) props.setProperty('FIYAT_IZLEME_BASLANGIC', bugun);
  var eski = {}; // barkod -> { f: fiyat, ft: fiyat tarihi, of: önceki fiyat }
  if (sheet.getLastRow() >= 2) {
    var gen = Math.min(Math.max(sheet.getLastColumn(), 8), 11); // fiyat izleme + üretim yeri
    sheet.getRange(2, 1, sheet.getLastRow() - 1, gen).getValues().forEach(function (r) {
      var b = String(r[1] || ''); if (!b) return;
      eski[b] = { f: cleanNum(r[4]), ft: gen > 8 ? fiyatTarihiMetni(r[8]) : '', of: gen > 9 ? cleanNum(r[9]) : '', y: gen > 10 ? ulkeMetni(r[10]) : '' };
    });
  }
  var degisen = [], degisenBarkod = {}, erpli = {};
  var rows = entries.map(function (e) {
    var b = String(e.barcode || ''), f = cleanNum(e.price), o = eski[b], ft = '', of = '';
    if (o) {
      ft = o.ft; of = o.of;
      if (typeof f === 'number' && typeof o.f === 'number' && f > 0 && o.f > 0 && Math.abs(f - o.f) > 0.004) {
        degisen.push([b, o.f, f]); degisenBarkod[b] = true;
        ft = bugun; of = o.f; // en düşük fiyat aşağıda geçmişe bakılarak düzeltilir
      }
    }
    // ERP kendi fiyat değişiklik kaydını gönderdiyse (STOK_STOK_BIRIM_DEGISIM) o esastır:
    // gerçek değişiklik günü ve değişiklikten önceki 10 günün en düşük fiyatı.
    var eft = erpFiyatTarihi(e.ft);
    if (eft) { ft = eft; var eof = cleanNum(e.of); of = (typeof eof === 'number' && eof > 0) ? eof : ''; erpli[b] = true; }
    return [e.name || '', e.barcode || '', e.stockCode || '', cleanNum(e.oldStock), f, cleanNum(e.kdv), koliCarpan(e.carpan), String(e.birim || ''), ft, of,
      // Ülke alanı HİÇ gelmediyse (eski ERP betiği) tablodaki üretim yeri silinmez, korunur.
      e.ulke === undefined ? (o ? o.y : '') : ulkeMetni(e.ulke), promosyonMetni(e.pr), cleanNum(e.af), netH[String(e.stockCode || '')] || ''];
  });
  if (degisen.length) {
    var enDusuk = fiyatGecmisEnDusuk(degisenBarkod);
    rows.forEach(function (r) {
      var b = String(r[1]);
      if (degisenBarkod[b] && !erpli[b] && enDusuk[b] !== undefined && typeof r[9] === 'number' && enDusuk[b] < r[9]) r[9] = enDusuk[b];
    });
  }

  // 'Fiyat Tarihi' sütunu METİN kalsın: Sheets "2026-10-03" yazısını tarihe
  // çevirirse saat dilimi farkıyla bir gün kayabiliyor.
  if (sheet.getMaxColumns() < KATALOG_BASLIK.length) sheet.insertColumnsAfter(sheet.getMaxColumns(), KATALOG_BASLIK.length - sheet.getMaxColumns());
  if (sheet.getMaxRows() < rows.length + 1) sheet.insertRowsAfter(sheet.getMaxRows(), rows.length + 1 - sheet.getMaxRows());
  sheet.getRange(1, 9, rows.length + 1, 1).setNumberFormat('@');
  // Barkod ve STOK KODU da METİN: "0306202643" sayıya çevrilince baştaki 0 düşüyor, ürün ERP hareketleriyle
  // (stok kodu "0306202643") eşleşmiyordu — Ürün/Stok Hareketleri, son satış fiyatı, öneri fiyatı boş geliyordu.
  sheet.getRange(1, 2, rows.length + 1, 2).setNumberFormat('@');

  tabloyuDegistir(sheet, KATALOG_BASLIK, rows);
  // Fiyat sütununu her zaman 2 ondalık basamakla göster — Sheets'in
  // "Otomatik" biçimi bazen kuruşu gizleyip tam sayıya yuvarlanmış
  // GÖRÜNMESİNE yol açabiliyor (asıl değer bozulmuyor ama kafa karıştırıyor).
  sheet.getRange(2, 5, rows.length, 1).setNumberFormat('0.00');
  sheet.getRange(2, 6, rows.length, 1).setNumberFormat('0.##');
  sheet.getRange(2, 10, rows.length, 1).setNumberFormat('0.00');
  // Geçmiş, katalog yerine oturduktan SONRA yazılır; yazılamazsa katalog yine
  // doğrudur, sadece o değişimin kanıt satırı eksik kalır (günlüğe düşer).
  if (degisen.length) {
    try { fiyatGecmisYaz(degisen); }
    catch (ge) { gunlukYaz('hata', 'fiyat izleme', 'Fiyat geçmişi yazılamadı (' + degisen.length + ' değişim): ' + ge, true); }
  }
  // Katalog her değiştiğinde bir "sürüm" damgası basıyoruz — telefonlar bunu
  // (resetcheck ile) düzenli kontrol edip kendi sürümünden farklıysa
  // kataloğu OTOMATİK olarak sunucudan çeker, kimse elle "Sunucudan Çek"e
  // basmak zorunda kalmaz.
  props.setProperty('KATALOG_VERSION', new Date().toISOString());
  props.setProperty('KATALOG_OZET', ozet);
  return ContentService
    .createTextOutput(JSON.stringify({ status: 'ok', saved: entries.length, fiyatDegisen: degisen.length }))
    .setMimeType(ContentService.MimeType.JSON);
}

function saveKatalogItem(entry) {
  if (!entry.barcode || !entry.name) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'error', message: 'eksik veri' }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Katalog');
  if (!sheet) {
    sheet = ss.insertSheet('Katalog');
    sheet.appendRow(['Ürün Adı', 'Barkod', 'Stok Kodu', 'Eski Stok', 'Fiyat', 'KDV %', 'Koli Çarpanı', 'Birim']);
  }
  var lastRow = sheet.getLastRow();
  var rowData = [entry.name, entry.barcode, entry.stockCode || '', cleanNum(entry.oldStock), cleanNum(entry.price), cleanNum(entry.kdv), koliCarpan(entry.carpan), String(entry.birim || '')];
  PropertiesService.getScriptProperties().setProperty('KATALOG_VERSION', new Date().toISOString());
  PropertiesService.getScriptProperties().deleteProperty('KATALOG_OZET'); // bir sonraki ERP listesi tabloyu yeniden yazsın
  if (lastRow >= 2) {
    var barcodes = sheet.getRange(2, 2, lastRow - 1, 1).getValues();
    for (var i = 0; i < barcodes.length; i++) {
      if (String(barcodes[i][0]) === String(entry.barcode)) {
        sheet.getRange(i + 2, 2, 1, 2).setNumberFormat('@');
        sheet.getRange(i + 2, 1, 1, 8).setValues([rowData]);
        sheet.getRange(i + 2, 5, 1, 1).setNumberFormat('0.00');
        sheet.getRange(i + 2, 6, 1, 1).setNumberFormat('0.##');
        return ContentService.createTextOutput(JSON.stringify({ status: 'ok', updated: true }))
          .setMimeType(ContentService.MimeType.JSON);
      }
    }
  }
  sheet.getRange(sheet.getLastRow() + 1, 2, 1, 2).setNumberFormat('@');
  sheet.appendRow(rowData);
  sheet.getRange(sheet.getLastRow(), 5, 1, 1).setNumberFormat('0.00');
  sheet.getRange(sheet.getLastRow(), 6, 1, 1).setNumberFormat('0.##');
  return ContentService
    .createTextOutput(JSON.stringify({ status: 'ok', added: true }))
    .setMimeType(ContentService.MimeType.JSON);
}

// ============================================================
// YÖNETİCİ: DOSYA TEMİZLEME
// 'Sayim' sekmesini önce 'Arsiv_TARİH' adıyla kopyalar (veri kaybolmaz),
// sonra boşaltır ve yeni bir RESET_TOKEN üretir. Telefonlar bu token'ı
// açılışta/online olduklarında kontrol edip değiştiğini görünce kendi
// yerel kuyruklarını (henüz gönderilmemiş / eski test taramaları) otomatik
// sıfırlar — "temizlendi ama eski taramalar geri geldi" sorunu budur.
// ============================================================
function handleTemizle(user, pass, callback) {
  var auth = requirePermission(user, pass, 'temizle');
  if (!auth.ok) return outJson({ status: 'error', message: auth.message }, callback);
  var lock = LockService.getScriptLock();
  try { lock.waitLock(30000); } catch (e) { return outJson({ status: 'error', message: 'Sunucu meşgul, birazdan tekrar dene' }, callback); }
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Sayim');
    var archivedName = '(arşivlenecek veri yoktu)';
    if (sheet && sheet.getLastRow() > 1) {
      archivedName = 'Arsiv_' + Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'GMT+3', 'yyyyMMdd_HHmm');
      var copy = sheet.copyTo(ss);
      copy.setName(archivedName);
    }
    if (sheet && sheet.getLastRow() > 1) {
      sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).clearContent();
    }
    var token = new Date().toISOString();
    PropertiesService.getScriptProperties().setProperty('RESET_TOKEN', token);
    dbKuyrugaEkle('donem', { token: token, aciklama: 'Dosya temizlendi, arşiv: ' + archivedName });
    gunlukYaz('yonetim', String(user || ''), 'Sayım dosyası temizlendi, arşiv: ' + archivedName, false);
    return outJson({ status: 'ok', resetToken: token, archivedSheet: archivedName }, callback);
  } catch (err) {
    return outJson({ status: 'error', message: err.toString() }, callback);
  } finally {
    lock.releaseLock();
  }
}

// ============================================================
// YÖNETİCİ: SAYIMI SONLANDIR VE RAPOR OLUŞTUR
// - Aynı Stok Kodu (yoksa Barkod) altındaki tüm okutmaları TEK satıra
//   birleştirir; en son okutulan değeri "final" sayım olarak alır.
// - Ürün adını Katalog sekmesindeki kanonik isimle değiştirir (isim
//   düzeltme burada otomatik olur — ham 'Sayim' verisi hiç bozulmaz).
// - 'Son Stok Sayimi' sekmesine yazar.
// - 'Yönetici Raporu' sekmesine: ürün çeşidi, toplam adet, ortalama
//   doğruluk, personel bazlı hız, dikkat çeken farklar yazar ve bu
//   sekmeyi gizler (hideSheet) — sıradan kullanıcı sekme listesinde
//   görmez. NOT: Sheets'te gerçek "sadece yönetici görsün" ancak ayrı
//   bir dosyada / paylaşım kısıtlamasıyla garanti edilir; hideSheet
//   sadece kazara görülmeyi engeller, sıkı gizlilik değildir.
// - ANTHROPIC_API_KEY script özelliği ayarlıysa, dikkat çeken farklar
//   için kısa bir yapay zeka değerlendirmesi ister.
// ============================================================
// Telefonlardan son veri bu kadar süre içinde geldiyse rapor hemen
// oluşturulmaz; yönetici onaylarsa (force=1) yine de oluşturulur.
var FINALIZE_SESSIZ_MS = 45000;

// { oturumId: son yazma zamanı(ms) } — sadece son 5 dakika tutulur.
function sonYazmalariOku() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('SON_YAZMALAR') || '{}') || {}; }
  catch (e) { return {}; }
}
function sonYazmaKaydet(sessionId) {
  var son = sonYazmalariOku();
  var simdi = Date.now();
  son[String(sessionId || '?')] = simdi;
  Object.keys(son).forEach(function (k) { if (simdi - Number(son[k]) > 300000) delete son[k]; });
  PropertiesService.getScriptProperties().setProperty('SON_YAZMALAR', JSON.stringify(son));
}

// haric: rapor isteyen telefonun kendi oturumları (virgülle) — o telefon
// rapordan hemen önce kendi verisini gönderdiği için bunlar sayılmaz.
function handleFinalize(user, pass, force, haric, callback) {
  var auth = requirePermission(user, pass, 'rapor');
  if (!auth.ok) return outJson({ status: 'error', message: auth.message }, callback);
  var lock = LockService.getScriptLock();
  try { lock.waitLock(30000); } catch (e) { return outJson({ status: 'error', message: 'Sunucu meşgul, birazdan tekrar dene' }, callback); }
  // Gönderim sürerken rapor oluşmasın: telefonlardan çok yakın zamanda veri
  // geldiyse bazı telefonlar hâlâ gönderiyor olabilir — yöneticiye sor.
  if (String(force) !== '1') {
    var haricSet = {};
    String(haric || '').split(',').forEach(function (x) { x = x.trim(); if (x) haricSet[x] = true; });
    var son = sonYazmalariOku();
    var sonYazma = 0;
    Object.keys(son).forEach(function (k) { if (!haricSet[k]) sonYazma = Math.max(sonYazma, Number(son[k]) || 0); });
    var gecen = Date.now() - sonYazma;
    if (sonYazma && gecen < FINALIZE_SESSIZ_MS) {
      lock.releaseLock();
      return outJson({ status: 'busy', saniye: Math.round(gecen / 1000),
        message: 'Telefonlardan ' + Math.round(gecen / 1000) + ' saniye önce veri geldi — gönderim sürüyor olabilir.' }, callback);
    }
  }
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var HEADERS = ['Tarih', 'Saat', 'Personel', 'Ürün Adı', 'Stok Kodu', 'Barkod', 'Birim', 'Eski Stok', 'Sayılan Adet', 'Fark', 'Oturum ID', 'Kayıt ID', 'Reyon'];
    var sayimSheet = ss.getSheetByName('Sayim');
    var rows = [];
    if (sayimSheet && sayimSheet.getLastRow() > 1) {
      rows = sayimSheet.getRange(2, 1, sayimSheet.getLastRow() - 1, HEADERS.length).getValues();
    }
    if (rows.length === 0) return outJson({ status: 'error', message: 'Sayım tablosunda veri yok' }, callback);

    var idx = {}; HEADERS.forEach(function (h, i) { idx[h] = i; });

    // Katalog'dan kanonik isim eşlemesi (Stok Kodu öncelikli, yoksa Barkod)
    var canonByStock = {}, canonByBarcode = {};
    var katalogSheet = ss.getSheetByName('Katalog');
    if (katalogSheet && katalogSheet.getLastRow() >= 2) {
      var kv = katalogSheet.getRange(2, 1, katalogSheet.getLastRow() - 1, 4).getValues();
      kv.forEach(function (r) {
        var name = String(r[0] || '').trim(), barcode = String(r[1] || '').trim(), stock = String(r[2] || '').trim();
        if (stock && name && !canonByStock[stock]) canonByStock[stock] = name;
        if (barcode && name && !canonByBarcode[barcode]) canonByBarcode[barcode] = name;
      });
    }

    // 1. ADIM: Aynı BARKOD birden çok kez okutulmuşsa (koli koli / parça
    //    parça sayım), hepsini TOPLA — düzeltme ihtiyacı olan yanlış bir
    //    okutma varsa zaten "Sayım Kayıtlarını Düzelt" ekranından tek tek
    //    silinip/değiştirilebiliyor, o yüzden burada "son kazanır" değil
    //    "hepsi toplanır" mantığı doğru olan.
    var byBarcode = {};
    rows.forEach(function (r) {
      var stockCode = String(r[idx['Stok Kodu']] || '').trim();
      var barcode = String(r[idx['Barkod']] || '').trim();
      var key = barcode || ('S:' + stockCode);
      if (!key || key === 'S:') return;
      var ts = formatDateValue(r[idx['Tarih']]) + ' ' + formatTimeValue(r[idx['Saat']]);
      if (!byBarcode[key]) {
        byBarcode[key] = {
          stockCode: stockCode, barcode: barcode, name: String(r[idx['Ürün Adı']] || ''),
          unit: String(r[idx['Birim']] || 'Adet'), oldStock: r[idx['Eski Stok']],
          qty: 0, lastPersonnel: String(r[idx['Personel']] || ''),
          lastTs: ts, scanCount: 0
        };
      }
      byBarcode[key].scanCount++;
      byBarcode[key].qty += Number(r[idx['Sayılan Adet']]) || 0;
      if (ts >= byBarcode[key].lastTs) {
        byBarcode[key].lastTs = ts;
        byBarcode[key].lastPersonnel = String(r[idx['Personel']] || '');
        if (r[idx['Eski Stok']] !== '' && r[idx['Eski Stok']] !== undefined) byBarcode[key].oldStock = r[idx['Eski Stok']];
      }
    });

    // 2. ADIM: Aynı STOK KODU altındaki FARKLI barkodların (1. adımdaki
    //    final değerlerini) TOPLA — bunlar gerçek anlamda ayrı sayımlardır
    //    (örn. aynı ürünün 2 farklı barkodu), aynı barkodun tekrarı değil.
    //    "Eski Stok" toplanmaz — kataloğa aynı stok kodu için hangi barkod
    //    satırında girildiyse o değer (hepsinde aynı olması beklenir) esas
    //    alınır.
    var groups = {};
    Object.keys(byBarcode).forEach(function (bKey) {
      var b = byBarcode[bKey];
      var key = b.stockCode || ('B:' + b.barcode);
      if (!groups[key]) {
        groups[key] = {
          stockCode: b.stockCode, barcodes: [], name: b.name,
          unit: b.unit, oldStock: b.oldStock, finalQty: 0,
          lastPersonnel: b.lastPersonnel, lastTs: b.lastTs, scanCount: 0
        };
      }
      groups[key].finalQty += b.qty;
      groups[key].scanCount += b.scanCount;
      if (groups[key].barcodes.indexOf(b.barcode) === -1) groups[key].barcodes.push(b.barcode);
      if (b.lastTs >= groups[key].lastTs) {
        groups[key].lastTs = b.lastTs;
        groups[key].lastPersonnel = b.lastPersonnel;
        if (b.oldStock !== '' && b.oldStock !== undefined) groups[key].oldStock = b.oldStock;
      }
    });

    var finalRows = [];
    var toplamAdet = 0, dogrulukToplam = 0, dogrulukSayisi = 0;
    var anomaliler = [];
    Object.keys(groups).forEach(function (key) {
      var g = groups[key];
      var canonName = (g.stockCode && canonByStock[g.stockCode]) || canonByBarcode[g.barcodes[0]] || g.name;
      var oldStockNum = (g.oldStock !== '' && g.oldStock !== undefined && !isNaN(Number(g.oldStock))) ? Number(g.oldStock) : null;
      var fark = oldStockNum !== null ? (g.finalQty - oldStockNum) : '';
      toplamAdet += g.finalQty;
      if (oldStockNum !== null && oldStockNum > 0) {
        var dogruluk = Math.max(0, 1 - Math.min(1, Math.abs(fark) / oldStockNum));
        dogrulukToplam += dogruluk; dogrulukSayisi++;
        if (Math.abs(fark) / oldStockNum > 0.3) {
          anomaliler.push(canonName + ' (Stok Kodu: ' + (g.stockCode || '-') + '): eski ' + oldStockNum + ', sayılan ' + g.finalQty + ', fark ' + fark);
        }
      }
      finalRows.push([g.stockCode, canonName, g.barcodes.join(' + '), g.unit, oldStockNum === null ? '' : oldStockNum, g.finalQty, fark, g.lastPersonnel, g.lastTs, g.scanCount]);
    });

    var sonSheet = ss.getSheetByName('Son Stok Sayimi');
    if (!sonSheet) sonSheet = ss.insertSheet('Son Stok Sayimi'); else sonSheet.clear();
    sonSheet.appendRow(['Stok Kodu', 'Ürün Adı', 'Barkod', 'Birim', 'Eski Stok', 'Final Adet', 'Fark', 'Son Sayan', 'Son Zaman', 'Kaç Kez Okutuldu']);
    if (finalRows.length > 0) sonSheet.getRange(2, 1, finalRows.length, finalRows[0].length).setValues(finalRows);

    var personelStats = {};
    rows.forEach(function (r) {
      var p = String(r[idx['Personel']] || '—');
      var ts = formatDateValue(r[idx['Tarih']]) + ' ' + formatTimeValue(r[idx['Saat']]);
      if (!personelStats[p]) personelStats[p] = { satir: 0, ilkTs: ts, sonTs: ts, urunler: {} };
      personelStats[p].satir++;
      if (ts < personelStats[p].ilkTs) personelStats[p].ilkTs = ts;
      if (ts > personelStats[p].sonTs) personelStats[p].sonTs = ts;
      var stockKey = String(r[idx['Stok Kodu']] || '') || ('B:' + String(r[idx['Barkod']] || ''));
      personelStats[p].urunler[stockKey] = true;
    });

    var raporSheet = ss.getSheetByName('Yönetici Raporu');
    if (!raporSheet) raporSheet = ss.insertSheet('Yönetici Raporu'); else raporSheet.clear();
    var ortalamaDogruluk = dogrulukSayisi > 0 ? Math.round((dogrulukToplam / dogrulukSayisi) * 1000) / 10 : null;

    raporSheet.appendRow(['MURAT GIDA — SAYIM YÖNETİCİ RAPORU', Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'GMT+3', 'yyyy-MM-dd HH:mm')]);
    raporSheet.appendRow(['']);
    raporSheet.appendRow(['Toplam farklı ürün çeşidi', Object.keys(groups).length]);
    raporSheet.appendRow(['Toplam sayılan adet (final, birleştirilmiş)', toplamAdet]);
    raporSheet.appendRow(['Toplam okutma (ham satır) sayısı', rows.length]);
    raporSheet.appendRow(['Ortalama doğruluk (eski stoğa göre)', ortalamaDogruluk !== null ? ('%' + ortalamaDogruluk) : '—']);
    raporSheet.appendRow(['']);
    raporSheet.appendRow(['PERSONEL BAZLI']);
    raporSheet.appendRow(['Personel', 'Okutma Sayısı', 'Farklı Ürün', 'İlk Kayıt', 'Son Kayıt', 'Süre (saat)', 'Hız (okutma/saat)']);
    var personelListesi = [];
    Object.keys(personelStats).forEach(function (p) {
      var s = personelStats[p];
      var sureSaat = Math.max((new Date(s.sonTs) - new Date(s.ilkTs)) / 3600000, 0.05);
      var hiz = Math.round((s.satir / sureSaat) * 10) / 10;
      raporSheet.appendRow([p, s.satir, Object.keys(s.urunler).length, s.ilkTs, s.sonTs, Math.round(sureSaat * 10) / 10, hiz]);
      personelListesi.push({ personel: p, okutma: s.satir, farkliUrun: Object.keys(s.urunler).length, hiz: hiz });
    });
    raporSheet.appendRow(['']);
    raporSheet.appendRow(['DİKKAT ÇEKEN FARKLAR (eski stoğa göre %30+ sapma)']);
    if (anomaliler.length === 0) raporSheet.appendRow(['(yok)']);
    anomaliler.forEach(function (a) { raporSheet.appendRow([a]); });

    var aiYorum = '';
    var apiKey = PropertiesService.getScriptProperties().getProperty('ANTHROPIC_API_KEY');
    if (apiKey && anomaliler.length > 0) {
      try {
        aiYorum = getAiYorum(apiKey, anomaliler, Object.keys(groups).length, toplamAdet, ortalamaDogruluk);
        if (aiYorum) {
          raporSheet.appendRow(['']);
          raporSheet.appendRow(['YAPAY ZEKA DEĞERLENDİRMESİ']);
          raporSheet.appendRow([aiYorum]);
        }
      } catch (aiErr) {
        raporSheet.appendRow(['YAPAY ZEKA DEĞERLENDİRMESİ (çalışmadı: ' + aiErr + ')']);
      }
    }

    try { raporSheet.hideSheet(); } catch (hideErr) { /* önemli değil */ }

    // Yönetici bir yedek e-posta adresi tanımladıysa, Son Stok Sayımı'nı
    // CSV eki olarak otomatik gönder. Adres tanımlı değilse hiçbir şey
    // yapılmaz, rapor normal şekilde oluşur.
    var backupEmail = PropertiesService.getScriptProperties().getProperty('BACKUP_EMAIL');
    var emailGonderildi = false;
    if (backupEmail) {
      try {
        var csvHeaders = ['Stok Kodu', 'Ürün Adı', 'Barkod', 'Birim', 'Eski Stok', 'Final Adet', 'Fark', 'Son Sayan', 'Son Zaman', 'Kaç Kez Okutuldu'];
        var csvLines = [csvHeaders.join(';')];
        finalRows.forEach(function (r) {
          csvLines.push(r.map(function (v) {
            var s = (v === null || v === undefined) ? '' : String(v);
            if (s.indexOf(';') !== -1 || s.indexOf('"') !== -1) s = '"' + s.replace(/"/g, '""') + '"';
            return s;
          }).join(';'));
        });
        var csvBlob = Utilities.newBlob('\uFEFF' + csvLines.join('\r\n'), 'text/csv', 'son-stok-sayimi.csv');
        var tarihStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'GMT+3', 'yyyy-MM-dd HH:mm');
        MailApp.sendEmail({
          to: backupEmail,
          subject: 'Murat Gıda Sayım Raporu — ' + tarihStr,
          body: 'Sayım tamamlandı.\n\n' +
            'Ürün çeşidi: ' + Object.keys(groups).length + '\n' +
            'Toplam adet: ' + toplamAdet + '\n' +
            'Ortalama doğruluk: %' + (ortalamaDogruluk !== null ? ortalamaDogruluk : '—') + '\n' +
            'Dikkat çeken fark sayısı: ' + anomaliler.length + '\n\n' +
            'Son Stok Sayımı ekte CSV olarak bulunuyor.' +
            (aiYorum ? ('\n\nYapay zeka değerlendirmesi:\n' + aiYorum) : ''),
          attachments: [csvBlob]
        });
        emailGonderildi = true;
      } catch (mailErr) { /* mail gönderilemezse rapor yine de oluşur, sessiz geç */ }
    }

    gunlukYaz('yonetim', String(user || ''), 'Rapor oluşturuldu: ' + Object.keys(groups).length + ' çeşit, ' + toplamAdet + ' adet' + (String(force) === '1' ? ' (veri gelirken zorla)' : ''), false);
    return outJson({
      status: 'ok',
      toplamCesit: Object.keys(groups).length,
      toplamAdet: toplamAdet,
      ortalamaDogruluk: ortalamaDogruluk !== null ? ortalamaDogruluk : '—',
      anomaliSayisi: anomaliler.length,
      anomaliler: anomaliler.slice(0, 40),
      personelListesi: personelListesi,
      aiYorum: aiYorum,
      emailGonderildi: emailGonderildi,
      backupEmail: emailGonderildi ? backupEmail : ''
    }, callback);
  } catch (err) {
    gunlukYaz('hata', 'sunucu', 'Rapor oluşturulamadı: ' + err.toString(), true);
    return outJson({ status: 'error', message: err.toString() }, callback);
  } finally {
    lock.releaseLock();
  }
}

// Dikkat çeken farkları kısaca Türkçe yorumlatmak için Anthropic API'ye
// istek atar. ANTHROPIC_API_KEY ayarlı değilse handleFinalize bu fonksiyonu
// hiç çağırmaz — anahtar yoksa rapor, yapay zeka bölümü olmadan üretilir.
function getAiYorum(apiKey, anomaliler, cesit, adet, dogruluk) {
  var prompt = 'Bir market sayım raporunu değerlendiriyorsun. Toplam ürün çeşidi: ' + cesit +
    ', toplam sayılan adet: ' + adet + ', ortalama doğruluk: %' + dogruluk + '.\n' +
    'Dikkat çeken farklar:\n' + anomaliler.slice(0, 30).join('\n') + '\n\n' +
    'Bu verilere bakarak yöneticiye 3-4 cümlelik, Türkçe, aksiyon odaklı kısa bir değerlendirme yaz ' +
    '(hangi ürünlere öncelikle bakılmalı, olası sayım hatası mı yoksa gerçek stok kaybı mı olabilir).';
  var res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
    payload: JSON.stringify({ model: 'claude-sonnet-5', max_tokens: 400, messages: [{ role: 'user', content: prompt }] }),
    muteHttpExceptions: true
  });
  var body = JSON.parse(res.getContentText());
  if (body.content && body.content[0] && body.content[0].text) return body.content[0].text.trim();
  return '';
}

// ============================================================
// KULLANICI YÖNETİMİ
// getKullanicilar: herkese açık, sadece isim + aktiflik döner (giriş
// ekranındaki kullanıcı adı otomatik tamamlama için) — şifre/rol/yetki
// İÇERMEZ, böylece her telefonun önbelleğinde başkalarının şifresi
// birikmez.
// getKullanicilarDetay: SADECE 'kullanici_yonetimi' yetkisi olan biri
// çağırabilir, tam listeyi (şifreler dahil) döner — Yönetici Paneli'nde
// listeyi düzenlerken mevcut hâlini göstermek için kullanılır.
// ============================================================
function getKullanicilar(callback) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Kullanicilar');
  var users = [];
  if (sheet && sheet.getLastRow() >= 2) {
    var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, 5).getValues();
    users = values.filter(function (r) { return r[0]; }).map(function (r) {
      return { name: String(r[0]).trim(), active: String(r[4] || 'evet').trim().toLowerCase() !== 'hayir' };
    });
  }
  return outJson({ users: users }, callback);
}

function getKullanicilarDetay(user, pass, callback) {
  var auth = requirePermission(user, pass, 'kullanici_yonetimi');
  if (!auth.ok) return outJson({ status: 'error', message: auth.message }, callback);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Kullanicilar');
  var users = [];
  if (sheet && sheet.getLastRow() >= 2) {
    var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, 5).getValues();
    users = values.filter(function (r) { return r[0]; }).map(function (r) {
      return {
        name: String(r[0]).trim(), pass: '', // şifre ASLA geri gönderilmez
        role: String(r[2] || 'kullanici').trim().toLowerCase() === 'yonetici' ? 'yonetici' : 'kullanici',
        yetkiler: String(r[3] || ''), active: String(r[4] || 'evet').trim().toLowerCase() !== 'hayir'
      };
    });
  }
  // sifreOzet: true → uygulama "şifre boş = değişmesin" düzenini kullanabilir.
  return outJson({ status: 'ok', users: users, sifreOzet: true }, callback);
}

// data: "Ad;Şifre;Rol;Yetkiler;Aktif;EskiAd" formatında, her satırda bir kullanıcı.
// Rol "yonetici" ya da boş/"kullanici" olabilir; Yetkiler sadece rol
// "kullanici" iken anlamlıdır (rapor,temizle,kullanici_yonetimi,ayarlar,
// canli_durum,duzelt arasından virgülle ayrılmış bir alt küme). Aktif
// "evet"/"hayir" — boş bırakılırsa "evet" sayılır (geriye dönük uyumluluk).
// Tüm listeyi tek seferde değiştirir — düzenlerken önce getKullanicilarDetay
// ile mevcut hâli çekip üstüne yazman gerekir (Katalog yükleme mantığıyla
// aynı). LockService ile korunur: iki yönetici aynı anda kaydederse biri
// diğerini beklemeden ezmesin diye.
function handleKullanicilarKaydet(user, pass, data, callback) {
  var auth = requirePermission(user, pass, 'kullanici_yonetimi');
  if (!auth.ok) return outJson({ status: 'error', message: auth.message }, callback);
  var lock = LockService.getScriptLock();
  try { lock.waitLock(30000); } catch (e) { return outJson({ status: 'error', message: 'Sunucu meşgul, birazdan tekrar dene' }, callback); }
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Kullanicilar');
    if (!sheet) sheet = ss.insertSheet('Kullanicilar');

    // Mevcut şifreler (ad -> tabloda kayıtlı değer): şifresi boş gönderilen
    // kullanıcının şifresi DEĞİŞMEZ, eski kaydı aynen korunur.
    var eski = {};
    if (sheet.getLastRow() >= 2) {
      sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues().forEach(function (r) {
        var ad = String(r[0] || '').trim().toLowerCase();
        if (ad) eski[ad] = String(r[1] || '');
      });
    }

    // ÖNCE tüm listeyi doğrula — hata varsa tabloya HİÇ dokunulmaz.
    var lines = String(data || '').split('\n');
    var rows = [], gorulen = {}, aktifYonetici = 0, hata = '', benSatir = null;
    lines.forEach(function (line) {
      if (hata) return;
      line = line.trim();
      if (!line) return;
      var parts = line.split(';');
      var name = (parts[0] || '').trim();
      if (!name) return;
      var anahtar = name.toLowerCase();
      if (gorulen[anahtar]) { hata = '"' + name + '" adı listede iki kez geçiyor'; return; }
      gorulen[anahtar] = true;
      var passw = (parts[1] || '').trim();
      var role = (parts[2] || 'kullanici').trim().toLowerCase();
      if (role !== 'yonetici') role = 'kullanici';
      var yetkiler = (parts[3] || '').trim();
      var aktif = (parts[4] || 'evet').trim().toLowerCase();
      if (aktif !== 'hayir') aktif = 'evet';
      var eskiAd = (parts[5] || '').trim().toLowerCase();
      var kayit;
      if (passw) {
        kayit = sifreOzetle(passw);                       // yeni / değiştirilen şifre
      } else {
        kayit = eski[eskiAd] || eski[anahtar] || '';      // boş = mevcut şifre aynen kalsın
        if (!kayit) { hata = '"' + name + '" için şifre girilmeli'; return; }
        if (!sifreOzetMi(kayit)) kayit = sifreOzetle(kayit); // düz metin kaldıysa şimdi özetle
      }
      if (role === 'yonetici' && aktif === 'evet') aktifYonetici++;
      rows.push([name, kayit, role, yetkiler, aktif]);
      if ((eskiAd || anahtar) === String(user || '').trim().toLowerCase()) benSatir = [name, kayit];
    });
    if (hata) return outJson({ status: 'error', message: hata }, callback);
    if (rows.length === 0) return outJson({ status: 'error', message: 'Liste boş — en az bir kullanıcı olmalı' }, callback);
    if (aktifYonetici === 0) return outJson({ status: 'error', message: 'En az bir AKTİF yönetici olmalı — yoksa kimse kullanıcıları düzenleyemez' }, callback);

    tabloyuDegistir(sheet, ['Ad', 'Şifre', 'Rol', 'Yetkiler', 'Aktif'], rows);
    gunlukYaz('yonetim', String(user || ''), 'Kullanıcı listesi kaydedildi: ' + rows.length + ' kullanıcı', false);
    // Kendi adını / şifresini değiştiren yönetici bu telefonda oturumu kaybetmesin: yeni anahtar.
    var benTk = '';
    if (benSatir) { try { benTk = tokenUret(benSatir[0], tokenIz(benSatir[1])); } catch (tkErr) { benTk = ''; } }
    return outJson({ status: 'ok', saved: rows.length, token: benTk }, callback);
  } catch (err) {
    return outJson({ status: 'error', message: err.toString() }, callback);
  } finally {
    lock.releaseLock();
  }
}

// ============================================================
// AYARLAR
// - DEFAULT_WAKE_LOCK: sayım sırasında telefon ekranının açık kalıp
//   kalmayacağı (varsayılan).
// - DEFAULT_IDLE_MINUTES: kaç dakika hiç dokunulmazsa ekranın kendi
//   haline (kararmaya) bırakılacağı — 0 ise devre dışı, hiç kapanmaz.
// - BACKUP_EMAIL: "Sayımı Bitir ve Rapor Oluştur" her çalıştığında, Son
//   Stok Sayımı'nı CSV eki olarak bu adrese otomatik gönderir. Boşsa mail
//   hiç gönderilmez.
// Her telefon kendi ekranında bunu elle de değiştirebilir; buradaki değer
// sadece yeni açılan / hiç değiştirilmemiş telefonlar için varsayılanı
// belirler.
// ============================================================
function handleAyarKaydet(user, pass, wakelock, idleMinutes, backupEmail, malEmail, callback) {
  var auth = requirePermission(user, pass, 'ayarlar');
  if (!auth.ok) return outJson({ status: 'error', message: auth.message }, callback);
  var props = PropertiesService.getScriptProperties();
  props.setProperty('DEFAULT_WAKE_LOCK', wakelock === 'false' ? 'false' : 'true');
  var mins = parseInt(idleMinutes, 10);
  if (isNaN(mins) || mins < 0) mins = 0;
  props.setProperty('DEFAULT_IDLE_MINUTES', String(mins));
  var email = String(backupEmail || '').trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return outJson({ status: 'error', message: 'Geçersiz e-posta adresi' }, callback);
  }
  // Mal Giriş/Çıkış e-postası: parametre hiç gelmediyse (eski sürüm bir telefon)
  // mevcut değere dokunma; boş gelirse mail özelliğini kapat.
  if (malEmail !== undefined) {
    var mEmail = String(malEmail || '').trim();
    if (mEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mEmail)) {
      return outJson({ status: 'error', message: 'Geçersiz mal giriş/çıkış e-posta adresi' }, callback);
    }
    props.setProperty('MAL_EMAIL', mEmail);
  }
  props.setProperty('BACKUP_EMAIL', email);
  return outJson({ status: 'ok' }, callback);
}

// Ayarlar sadece 'ayarlar' yetkisi olana gösterilir — resetcheck (herkese
// açık) yalnızca defaultWakeLock/idleMinutes döner, e-posta adresini asla
// içermez (gereksiz yere her telefona sızmasın diye).
function getAyarlar(user, pass, callback) {
  var auth = requirePermission(user, pass, 'ayarlar');
  if (!auth.ok) return outJson({ status: 'error', message: auth.message }, callback);
  var props = PropertiesService.getScriptProperties();
  return outJson({
    status: 'ok',
    defaultWakeLock: props.getProperty('DEFAULT_WAKE_LOCK') || 'true',
    idleMinutes: props.getProperty('DEFAULT_IDLE_MINUTES') || '0',
    backupEmail: props.getProperty('BACKUP_EMAIL') || '',
    // Hiç ayarlanmamışsa (null) sabit varsayılanı göster — panelde boş görünmesin,
    // "zaten bir adrese gidiyor" belli olsun. Bilerek boşaltılmışsa boş kalır.
    malEmail: (function () { var v = props.getProperty('MAL_EMAIL'); return v === null ? VARSAYILAN_MAL_EMAIL : v; })()
  }, callback);
}

// ============================================================
// SON STOK SAYIMINI İNDİRME (CSV için veri kaynağı)
// "Sayımı Bitir ve Rapor Oluştur" ile üretilen 'Son Stok Sayimi' sekmesini
// JSON olarak döner — istemci bunu CSV'ye çevirip telefona indirir.
// ============================================================
function getSonStokGetir(user, pass, callback) {
  var auth = requirePermission(user, pass, 'rapor');
  if (!auth.ok) return outJson({ status: 'error', message: auth.message }, callback);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Son Stok Sayimi');
  var headers = [];
  var rows = [];
  if (sheet && sheet.getLastRow() >= 1) {
    headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
    if (sheet.getLastRow() >= 2) {
      rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).getValues();
    }
  }
  return outJson({ status: 'ok', headers: headers, rows: rows }, callback);
}

// ============================================================
// CANLI DURUM
// 'Sayim' sekmesindeki TÜM ham satırlardan, her personelin en son ne zaman
// okutma yaptığını ve o ana kadar kaç farklı ürün / toplam kaç okutma
// yaptığını çıkarır. Gerçek "şu an aktif mi" bilgisi yok (telefonlar
// heartbeat göndermiyor) — bunun yerine en son okutma zamanını "aktif/son
// görülme" göstergesi olarak sunuyoruz: 10 dakikadan yeniyse muhtemelen hâlâ
// sayıyor, değilse durmuş/molada demektir.
// ============================================================
// 📱 TELEFON NABZI: her telefon (internet varken) dakikada bir "bende gönderilmeyen N kayıt var" der.
// Canlı Durum bunu gösterir: gönderilmeyen kaydı olan telefonlar, bir süredir haber vermeyen telefonlar.
// Kayıt: ScriptProperties 'tn|<kullanıcı>|<cihaz>' = {p, n, b, z, h, s} (7 günden eskiler okurken silinir).
function telefonNabiz(p, callback) {
  var auth = kimlikOnbellek(p.user, p.pass);
  if (!auth.ok) return outJson({ status: 'error', kimlik: true, message: 'Giriş gerekli' }, callback);
  var cihaz = String(p.cihaz || '').replace(/[^\w-]/g, '').substring(0, 24);
  if (!cihaz) return outJson({ status: 'error', message: 'cihaz yok' }, callback);
  var v = { p: String(p.personel || p.user || '').substring(0, 60), n: Math.max(0, parseInt(p.bekleyen, 10) || 0), b: String(p.build || '').substring(0, 20),
    z: Date.now(), h: String(p.hata || '').substring(0, 160), s: Math.max(0, parseInt(p.oturum, 10) || 0),
    m: String(p.malAcik || '').replace(/[^\w,.-]/g, '').substring(0, 300) };
  try { PropertiesService.getScriptProperties().setProperty('tn|' + String(p.user || '').substring(0, 60) + '|' + cihaz, JSON.stringify(v)); } catch (e) { /* nabız kaybı önemsiz */ }
  // Telefonda kaydı onaylanan mal belgeleri: ERP aktarımını bekleten işaret kaldırılır.
  String(p.malKapali || '').split(',').forEach(function (b) {
    b = b.replace(/[^\w.-]/g, '').substring(0, 80);
    if (b) { try { PropertiesService.getScriptProperties().deleteProperty('ma|' + b); } catch (e) {} }
  });
  return outJson({ status: 'ok' }, callback);
}
function telefonNabizListe() {
  var props = PropertiesService.getScriptProperties(), all = props.getProperties(), simdi = Date.now(), l = [];
  Object.keys(all).forEach(function (k) {
    if (k.indexOf('tn|') !== 0) return;
    var v; try { v = JSON.parse(all[k]); } catch (e) { v = null; }
    if (!v || simdi - Number(v.z || 0) > 7 * 86400000) { try { props.deleteProperty(k); } catch (e) {} return; }
    var parca = k.split('|');
    l.push({ kullanici: parca[1] || '', cihaz: parca[2] || '', personel: v.p || parca[1] || '', bekleyen: v.n || 0, build: v.b || '', dakikaOnce: Math.round((simdi - v.z) / 60000), hata: v.h || '', oturumOkutma: v.s || 0,
      malAcik: String(v.m || '').split(',').filter(Boolean) });
  });
  return l.sort(function (a, b) { return (b.bekleyen - a.bekleyen) || (a.dakikaOnce - b.dakikaOnce); });
}
function getCanliDurum(user, pass, callback) {
  var auth = requirePermission(user, pass, 'canli_durum');
  if (!auth.ok) return outJson({ status: 'error', message: auth.message }, callback);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Sayim');
  var HEADERS = ['Tarih', 'Saat', 'Personel', 'Ürün Adı', 'Stok Kodu', 'Barkod', 'Birim', 'Eski Stok', 'Sayılan Adet', 'Fark', 'Oturum ID', 'Kayıt ID', 'Reyon'];
  var idx = {}; HEADERS.forEach(function (h, i) { idx[h] = i; });
  var stats = {}, reyonlar = {}, dikkat = [], yakin = {}, simdiMs = Date.now();
  if (sheet && sheet.getLastRow() >= 2) {
    var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, HEADERS.length).getValues();
    values.forEach(function (r) {
      var p = String(r[idx['Personel']] || '—');
      var tsStr = formatDateValue(r[idx['Tarih']]) + 'T' + formatTimeValue(r[idx['Saat']]);
      var ts = new Date(tsStr).getTime();
      if (!stats[p]) stats[p] = { okutma: 0, urunler: {}, sonTs: 0, sonZaman: '', sonUrun: '', sonReyon: '', son: [], saatlik: 0 };
      stats[p].okutma++;
      // Reyon özeti ve dikkat listesi (yanlış okutma adayları)
      var ry = String(r[idx['Reyon']] || '') || '(reyonsuz)', adetR = Number(r[idx['Sayılan Adet']]) || 0, bkR = String(r[idx['Barkod']] || '');
      var kayR = { id: String(r[idx['Kayıt ID']] || ''), p: p, ad: String(r[idx['Ürün Adı']] || ''), b: bkR, adet: adetR, reyon: ry, saat: formatTimeValue(r[idx['Saat']]), ts: ts };
      var R = reyonlar[ry] || (reyonlar[ry] = { okutma: 0, urun: {}, kisi: {}, sonTs: 0 });
      R.okutma++; R.urun[String(r[idx['Stok Kodu']] || '') || bkR] = 1; R.kisi[p] = 1; if (ts > R.sonTs) R.sonTs = ts;
      if (!isNaN(ts) && simdiMs - ts < 3600000) stats[p].saatlik++;
      stats[p].son.push(kayR); if (stats[p].son.length > 8) stats[p].son.shift();
      if (adetR >= 300) dikkat.push(['Çok yüksek adet', kayR]);
      else if (adetR === 0) dikkat.push(['Adet 0', kayR]);
      var yk = p + '|' + bkR + '|' + ry, once = yakin[yk];
      if (once && !isNaN(ts) && Math.abs(ts - once.ts) <= 180000) dikkat.push(['3 dk içinde aynı ürün 2. kez (çift okutma?)', kayR]);
      yakin[yk] = kayR;
      var stockKey = String(r[idx['Stok Kodu']] || '') || ('B:' + String(r[idx['Barkod']] || ''));
      stats[p].urunler[stockKey] = true;
      if (!isNaN(ts) && ts >= stats[p].sonTs) {
        stats[p].sonTs = ts;
        stats[p].sonZaman = formatDateValue(r[idx['Tarih']]) + ' ' + formatTimeValue(r[idx['Saat']]);
        stats[p].sonUrun = String(r[idx['Ürün Adı']] || '');
        stats[p].sonReyon = String(r[idx['Reyon']] || '');
      }
    });
  }
  var now = new Date().getTime();
  var personeller = Object.keys(stats).map(function (p) {
    var s = stats[p];
    var dakikaOnce = s.sonTs ? Math.round((now - s.sonTs) / 60000) : null;
    return {
      personel: p, okutma: s.okutma, farkliUrun: Object.keys(s.urunler).length,
      sonZaman: s.sonZaman, sonUrun: s.sonUrun, sonReyon: s.sonReyon,
      dakikaOnce: dakikaOnce, aktif: dakikaOnce !== null && dakikaOnce <= 10
    };
  }).sort(function (a, b) { return (a.dakikaOnce === null ? 999999 : a.dakikaOnce) - (b.dakikaOnce === null ? 999999 : b.dakikaOnce); });
  var reyonListe = Object.keys(reyonlar).map(function (k) {
    var R = reyonlar[k]; return { reyon: k, okutma: R.okutma, urun: Object.keys(R.urun).length, kisi: Object.keys(R.kisi), dakikaOnce: R.sonTs ? Math.round((now - R.sonTs) / 60000) : null };
  }).sort(function (a, b) { return (a.dakikaOnce === null ? 1e9 : a.dakikaOnce) - (b.dakikaOnce === null ? 1e9 : b.dakikaOnce); });
  personeller.forEach(function (x) { var st = stats[x.personel]; x.son = st.son.slice().reverse().map(function (k) { return [k.saat, k.ad, k.adet, k.reyon]; }); x.saatlik = st.saatlik; });
  dikkat.sort(function (a, b) { return (b[1].ts || 0) - (a[1].ts || 0); });
  return outJson({ status: 'ok', personeller: personeller, reyonlar: reyonListe, telefonlar: telefonNabizListe(), dikkat: dikkat.slice(0, 60).map(function (d) { var k = d[1]; return [d[0], k.saat, k.p, k.ad, k.b, k.adet, k.reyon]; }) }, callback);
}

// ============================================================
// SAYIM KAYITLARINI DÜZELTME
// sayimAra: ürün adı / personel / barkod / stok koduna göre ham 'Sayim'
// satırlarını arar (q boşsa en son 50 kaydı döner). sayimGuncelle: bir
// kaydın adedini değiştirir (Farkı da yeniden hesaplar). sayimSil: bir
// kaydı tamamen siler. Hepsi 'Kayıt ID' üzerinden çalışır — bu kolon her
// satır için benzersizdir (doPost sırasında telefon tarafında üretilir).
// ============================================================
function sayimAra(user, pass, q, callback) {
  var auth = requirePermission(user, pass, 'duzelt');
  if (!auth.ok) return outJson({ status: 'error', message: auth.message }, callback);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Sayim');
  var HEADERS = ['Tarih', 'Saat', 'Personel', 'Ürün Adı', 'Stok Kodu', 'Barkod', 'Birim', 'Eski Stok', 'Sayılan Adet', 'Fark', 'Oturum ID', 'Kayıt ID', 'Reyon'];
  var idx = {}; HEADERS.forEach(function (h, i) { idx[h] = i; });
  var sonuc = [];
  if (sheet && sheet.getLastRow() >= 2) {
    var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, HEADERS.length).getValues();
    var kelimeler = String(q || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    for (var i = values.length - 1; i >= 0 && sonuc.length < 100; i--) {
      var r = values[i];
      if (kelimeler.length > 0) {
        var hedef = (String(r[idx['Ürün Adı']] || '') + ' ' + String(r[idx['Personel']] || '') + ' ' + String(r[idx['Barkod']] || '') + ' ' + String(r[idx['Stok Kodu']] || '')).toLowerCase();
        var hepsiVar = kelimeler.every(function (k) { return hedef.indexOf(k) !== -1; });
        if (!hepsiVar) continue;
      }
      sonuc.push({
        kayitId: String(r[idx['Kayıt ID']] || ''), tarih: formatDateValue(r[idx['Tarih']]), saat: formatTimeValue(r[idx['Saat']]),
        personel: String(r[idx['Personel']] || ''), ad: String(r[idx['Ürün Adı']] || ''), stokKodu: String(r[idx['Stok Kodu']] || ''),
        barkod: String(r[idx['Barkod']] || ''), birim: String(r[idx['Birim']] || 'Adet'), eskiStok: r[idx['Eski Stok']],
        adet: r[idx['Sayılan Adet']], fark: r[idx['Fark']], reyon: String(r[idx['Reyon']] || '')
      });
      if (kelimeler.length === 0 && sonuc.length >= 50) break;
    }
  }
  return outJson({ status: 'ok', sonuclar: sonuc }, callback);
}

function sayimGuncelle(user, pass, kayitId, adet, callback) {
  var auth = requirePermission(user, pass, 'duzelt');
  if (!auth.ok) return outJson({ status: 'error', message: auth.message }, callback);
  if (!kayitId) return outJson({ status: 'error', message: 'Kayıt ID eksik' }, callback);
  var yeniAdet = sayiOku(adet);
  if (isNaN(yeniAdet) || yeniAdet < 0) return outJson({ status: 'error', message: 'Geçersiz adet' }, callback);
  var lock = LockService.getScriptLock();
  try { lock.waitLock(30000); } catch (e) { return outJson({ status: 'error', message: 'Sunucu meşgul, birazdan tekrar dene' }, callback); }
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Sayim');
    var HEADERS = SAYIM_HEADERS;
    var idx = {}; HEADERS.forEach(function (h, i) { idx[h] = i; });
    if (!sheet || sheet.getLastRow() < 2) return outJson({ status: 'error', message: 'Kayıt bulunamadı' }, callback);
    ensureSayimColumns(sheet);
    var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, HEADERS.length).getValues();
    for (var i = 0; i < values.length; i++) {
      if (String(values[i][idx['Kayıt ID']]) === String(kayitId)) {
        var rowNum = i + 2;
        var eskiStok = values[i][idx['Eski Stok']];
        var fark = (eskiStok !== '' && eskiStok !== undefined && !isNaN(Number(eskiStok))) ? (yeniAdet - Number(eskiStok)) : '';
        sheet.getRange(rowNum, idx['Sayılan Adet'] + 1).setValue(yeniAdet);
        sheet.getRange(rowNum, idx['Fark'] + 1).setValue(fark);
        // Sürümü artır: telefonda kuyrukta bekleyen (ya da geç ulaşan) ESKİ
        // sürüm artık bu düzeltmenin üzerine yazamaz. Telefon bir sonraki
        // onayda yeni adedi ve sürümü kendine alır.
        var yeniV = surumOku(values[i][idx['Sürüm']]) + 1;
        sheet.getRange(rowNum, idx['Sürüm'] + 1).setValue(yeniV);
        dbKuyrugaEkle('guncelle', { kayitId: String(kayitId), adet: yeniAdet, yonetici: String(user || '') });
        // Telefonun hızlı onayına eklensin diye oturum bazında not al (6 saat).
        try {
          var oturum = String(values[i][idx['Oturum ID']] || '');
          if (oturum) {
            var c = CacheService.getScriptCache();
            var liste = JSON.parse(c.get('duzelt_' + oturum) || '[]');
            if (liste.indexOf(String(kayitId)) === -1) liste.push(String(kayitId));
            c.put('duzelt_' + oturum, JSON.stringify(liste.slice(-500)), 21600);
          }
        } catch (ce) { /* not alınamazsa 10 dk'lık tam kontrol yakalar */ }
        return outJson({ status: 'ok', v: yeniV }, callback);
      }
    }
    return outJson({ status: 'error', message: 'Kayıt bulunamadı (silinmiş olabilir)' }, callback);
  } catch (err) {
    return outJson({ status: 'error', message: err.toString() }, callback);
  } finally {
    lock.releaseLock();
  }
}

function sayimSil(user, pass, kayitId, callback) {
  var auth = requirePermission(user, pass, 'duzelt');
  if (!auth.ok) return outJson({ status: 'error', message: auth.message }, callback);
  if (!kayitId) return outJson({ status: 'error', message: 'Kayıt ID eksik' }, callback);
  var lock = LockService.getScriptLock();
  try { lock.waitLock(30000); } catch (e) { return outJson({ status: 'error', message: 'Sunucu meşgul, birazdan tekrar dene' }, callback); }
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Sayim');
    var HEADERS = SAYIM_HEADERS;
    var idx = {}; HEADERS.forEach(function (h, i) { idx[h] = i; });
    if (!sheet || sheet.getLastRow() < 2) return outJson({ status: 'error', message: 'Kayıt bulunamadı' }, callback);
    ensureSayimColumns(sheet);
    var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, HEADERS.length).getValues();
    for (var i = 0; i < values.length; i++) {
      if (String(values[i][idx['Kayıt ID']]) === String(kayitId)) {
        // Silindi işareti: telefonun kuyruğunda bekleyen eski bir gönderi bu
        // kaydı tabloya GERİ GETİREMEZ; telefon da bir sonraki onayda kaydı
        // kendi listesinden kaldırır.
        addSilinenler([kayitId], values[i][idx['Oturum ID']], String(user || 'yonetici'));
        sheet.deleteRow(i + 2);
        dbKuyrugaEkle('sil', { kayitId: String(kayitId), yonetici: String(user || 'yonetici') });
        return outJson({ status: 'ok' }, callback);
      }
    }
    return outJson({ status: 'error', message: 'Kayıt bulunamadı (zaten silinmiş olabilir)' }, callback);
  } catch (err) {
    return outJson({ status: 'error', message: err.toString() }, callback);
  } finally {
    lock.releaseLock();
  }
}

// ============================================================
// VERİ TABANI GÖLGE KOPYASI (Supabase / PostgreSQL)
// Sheets ASIL kayıt yeri olmaya devam eder. Sheets'e başarıyla yazılan her
// sayım/mal/düzeltme/silme/temizleme ayrıca gizli 'DbKuyruk' sekmesine not
// edilir ve arka planda veri tabanına gönderilir. Veri tabanına ulaşılamazsa
// kuyrukta bekler, sonra tekrar denenir. Telefonlar bundan ETKİLENMEZ:
// onay yine Sheets'ten gelir.
//
// AÇMAK İÇİN (bir kez): Apps Script → Proje Ayarları → Komut dosyası
// özellikleri → ekle:  DB_URL = https://<proje>.supabase.co
//                     DB_ANAHTAR = Supabase "secret" anahtarı (sb_secret_...)
// Sonra düzenleyicide dbKur fonksiyonunu bir kez çalıştırın.
// KAPATMAK İÇİN: DB_KAPALI = 1 ekleyin (kuyruğa yazma ve gönderim durur).
// Bu ayarlar yoksa bu bölümün hiçbir etkisi yoktur.
// ============================================================
var DB_KUYRUK_SEKME = 'DbKuyruk';
var DB_HUCRE_MAX = 45000;       // bir hücreye yazılan en uzun parça (Sheets sınırı 50.000)
var DB_GONDERIM_ARALIK_MS = 60000; // telefon isteklerinin ardından en fazla dakikada bir gönderim

function dbAyar() {
  var p = PropertiesService.getScriptProperties();
  if (String(p.getProperty('DB_KAPALI') || '') === '1') return null;
  var url = String(p.getProperty('DB_URL') || '').trim().replace(/\/+$/, '');
  var anahtar = String(p.getProperty('DB_ANAHTAR') || '').trim();
  return (url && anahtar) ? { url: url, anahtar: anahtar } : null;
}

function dbKuyrukSheet(olustur) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(DB_KUYRUK_SEKME);
  if (!sheet && olustur) {
    sheet = ss.insertSheet(DB_KUYRUK_SEKME);
    sheet.getRange(1, 1, 1, 4).setValues([['Kuyruk ID', 'Zaman', 'Tür', 'Veri (parça parça)']]);
    sheet.hideSheet();
  }
  return sheet;
}

// Kuyruğa ekle. Sheets'e yazan fonksiyonlar bunu KİLİT ALTINDA çağırır,
// böylece kuyruk sırası Sheets'teki yazma sırasıyla aynıdır. Hata olursa
// asıl işi (Sheets kaydını) asla bozmaz, sadece günlüğe yazar.
function dbKuyrugaEkle(tur, veri) {
  try {
    if (!dbAyar()) return;
    var metin = JSON.stringify(veri);
    var satir = [Utilities.getUuid(), simdiMetin(), tur];
    for (var i = 0; i < metin.length; i += DB_HUCRE_MAX) satir.push(metin.substring(i, i + DB_HUCRE_MAX));
    var sheet = dbKuyrukSheet(true);
    var hedef = sheet.getLastRow() + 1;
    sheet.getRange(hedef, 1, 1, satir.length).setNumberFormat('@').setValues([satir]);
  } catch (e) {
    gunlukYaz('veritabani', 'gölge kopya', 'Kuyruğa eklenemedi (' + tur + '): ' + e, true);
  }
}

// Veri tabanı fonksiyonunu çağırır. Ağ/HTTP hatasında İSTİSNA atar (kayıt
// kuyrukta kalır); fonksiyonun kendisi "status: error" dönerse sonucu döndürür.
function dbCagir(ayar, fonksiyon, govde) {
  var yanit = UrlFetchApp.fetch(ayar.url + '/rest/v1/rpc/' + fonksiyon, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(govde),
    headers: { apikey: ayar.anahtar },
    muteHttpExceptions: true
  });
  var kod = yanit.getResponseCode();
  var metin = yanit.getContentText() || '';
  if (kod < 200 || kod >= 300) throw new Error('HTTP ' + kod + ' — ' + metin.substring(0, 200));
  try { return JSON.parse(metin || 'null'); } catch (pe) { return metin; }
}

function dbKuyrukKaydiGonder(ayar, tur, veri) {
  if (tur === 'sayim') return dbCagir(ayar, 'sayim_yaz', { p: veri });
  if (tur === 'mal') return dbCagir(ayar, 'mal_yaz', { p: veri });
  if (tur === 'guncelle') return dbCagir(ayar, 'sayim_guncelle', { p_kayit: veri.kayitId, p_adet: veri.adet, p_yonetici: veri.yonetici || '' });
  if (tur === 'sil') return dbCagir(ayar, 'sayim_sil', { p_kayit: veri.kayitId, p_yonetici: veri.yonetici || '' });
  if (tur === 'donem') return dbCagir(ayar, 'yeni_donem', { p_aciklama: veri.aciklama || '', p_token: veri.token || '' });
  return { status: 'error', message: 'Bilinmeyen kuyruk türü: ' + tur };
}

// Kuyruktaki kayıtları SIRAYLA gönderir; ilk ağ hatasında durur (sıra
// bozulmasın). Gönderilenler kuyruktan silinir. Aynı anda tek gönderim.
// Veri tabanının hiç kabul etmediği kuyruk kaydı: silinmez, 'DbKuyrukHata' sekmesinde saklanır (incelenip geri alınabilir).
function dbKarantinaYaz(r, hata) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName('DbKuyrukHata');
  if (!sh) { sh = ss.insertSheet('DbKuyrukHata'); sh.getRange(1, 1, 1, 5).setValues([['Zaman', 'Hata', 'Kuyruk ID', 'Kayıt Zamanı', 'Tür']]); }
  var satir = [simdiMetin(), String(hata).substring(0, 500)].concat(r.map(function (x) { return x === null || x === undefined ? '' : x; }));
  var hedef = sh.getLastRow() + 1;
  sh.getRange(hedef, 1, 1, satir.length).setNumberFormat('@').setValues([satir]);
}
// Kuyruğun durumu (İrsaliyeler ekranı, yönetici özeti, bekçi): bekleyen kayıt, en eski kaydın yaşı, son hata.
function dbKuyrukDurum() {
  var sh = dbKuyrukSheet(false), n = sh ? Math.max(sh.getLastRow() - 1, 0) : 0, dk = 0, malBatch = {};
  if (n > 0) {
    var v = sh.getRange(2, 1, Math.min(n, 2000), 4).getValues();
    var ilk = String(v[0][1] || ''), t = Date.parse(ilk.replace(' ', 'T') + '+03:00');
    if (!isNaN(t)) dk = Math.max(0, Math.round((Date.now() - t) / 60000));
    v.forEach(function (r) { if (String(r[2]) === 'mal') { var m = /"batchId":"([^"]+)"/.exec(String(r[3] || '')); if (m) malBatch[m[1]] = 1; } });
  }
  var ks = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('DbKuyrukHata');
  var props = PropertiesService.getScriptProperties();
  return { bekleyen: n, enEskiDk: dk, sonHata: props.getProperty('DB_SON_HATA') || '', karantina: ks ? Math.max(ks.getLastRow() - 1, 0) : 0, malBatch: malBatch };
}

function dbKuyrukGonder(sureMs) {
  var ayar = dbAyar();
  if (!ayar) return { durum: 'kapali' };
  var cache = CacheService.getScriptCache();
  if (cache.get('db_gonderim_aktif')) return { durum: 'mesgul' };
  cache.put('db_gonderim_aktif', '1', 360);
  var props = PropertiesService.getScriptProperties();
  props.setProperty('DB_SON_GONDERIM_MS', String(Date.now()));
  var baslangic = Date.now();
  var gonderilen = {}, gonderilenSayi = 0, reddedilen = 0, agHatasi = null;
  try {
    var sheet = dbKuyrukSheet(false);
    if (!sheet || sheet.getLastRow() < 2) return { durum: 'bos', kalan: 0 };
    var n = Math.min(sheet.getLastRow() - 1, 200);
    var degerler = sheet.getRange(2, 1, n, Math.max(sheet.getLastColumn(), 4)).getValues();
    for (var i = 0; i < degerler.length; i++) {
      if (Date.now() - baslangic > sureMs) break;
      var r = degerler[i];
      var kimlik = String(r[0] || '');
      if (!kimlik) continue;
      var metin = '';
      for (var c = 3; c < r.length; c++) metin += String(r[c] || '');
      var veri;
      try { veri = JSON.parse(metin); } catch (pe) {
        gunlukYaz('veritabani', 'gölge kopya', 'Bozuk kuyruk kaydı atlandı (' + r[2] + ', ' + r[1] + ')', true);
        gonderilen[kimlik] = true; reddedilen++; continue;
      }
      var sonuc;
      try { sonuc = dbKuyrukKaydiGonder(ayar, String(r[2]), veri); }
      catch (ag) {
        var hm = String(ag.message || ag), hk = (/HTTP (\d{3})/.exec(hm) || [])[1] || '';
        props.setProperty('DB_SON_HATA', simdiMetin() + ' | ' + r[2] + ' | ' + hm.substring(0, 300));
        // KALICI VERİ HATASI (HTTP 400/409/422: veri tabanı bu kaydı hiçbir zaman kabul etmeyecek): kayıt karantinaya
        // alınır, SIRA DEVAM EDER. Eskiden tek bir bozuk kayıt kuyruğun başında kalıp arkasındaki bütün mal / sayım
        // kayıtlarını (ve ERP'ye irsaliye aktarımını) süresiz durduruyordu. Ağ / yetki / salt-okunur veri tabanı gibi
        // GEÇİCİ hatalarda eskisi gibi beklenir (sıra bozulmaz).
        if ((hk === '400' || hk === '409' || hk === '422') && !/read-only|salt|quota|disk/i.test(hm)) {
          try { dbKarantinaYaz(r, hm); } catch (ke) { /* karantina yazılamazsa da sıra açılsın */ }
          gunlukYaz('veritabani', 'gölge kopya', 'KAYIT KARANTİNAYA ALINDI (' + r[2] + ', ' + r[1] + '): ' + hm.substring(0, 200) + ' — sıradaki kayıtlar gönderilmeye devam ediyor', true);
          gonderilen[kimlik] = true; reddedilen++;
          continue;
        }
        agHatasi = hm; break;
      }
      gonderilen[kimlik] = true;
      gonderilenSayi++;
      if (sonuc && sonuc.status === 'error') {
        // Veri tabanı kaydı reddetti (örn. düzeltilen kayıt orada yok): tekrar
        // denemek sonucu değiştirmez — günlüğe yaz, sıradakine geç.
        reddedilen++;
        gunlukYaz('veritabani', 'gölge kopya', 'Veri tabanı kaydı kabul etmedi (' + r[2] + '): ' + sonuc.message, true);
      }
    }
  } finally {
    // Gönderilenleri kuyruktan sil. Telefon istekleri sona satır ekleyebildiği
    // için kısa bir kilitle, satırları KİMLİĞİNE göre bulup siliyoruz.
    var silinecek = Object.keys(gonderilen).length;
    var kalan = 0;
    if (silinecek > 0) {
      var lock = LockService.getScriptLock();
      if (lock.tryLock(20000)) {
        try {
          var sh = dbKuyrukSheet(false);
          var son = sh.getLastRow();
          var idler = son >= 2 ? sh.getRange(2, 1, son - 1, 1).getValues() : [];
          var ilkK = 0;
          while (ilkK < idler.length && gonderilen[String(idler[ilkK][0])]) ilkK++;
          if (ilkK === silinecek) {
            sh.deleteRows(2, ilkK); // olağan durum: baştaki satırlar
          } else {
            for (var j = idler.length - 1; j >= 0; j--) if (gonderilen[String(idler[j][0])]) sh.deleteRow(j + 2);
          }
          kalan = Math.max(sh.getLastRow() - 1, 0);
        } finally { lock.releaseLock(); }
      } else {
        // Silinemediyse bir sonraki turda TEKRAR gönderilir; sayım/mal/dönem
        // tekrarı zararsızdır (sürüm kontrolü), düzeltme bir sürüm fazla artar.
        agHatasi = agHatasi || 'kuyruk temizlenemedi (sunucu meşgul)';
      }
    } else {
      var sh2 = dbKuyrukSheet(false);
      kalan = sh2 ? Math.max(sh2.getLastRow() - 1, 0) : 0;
    }
    cache.remove('db_gonderim_aktif');
    var ozet = gonderilenSayi + ' gönderildi' + (reddedilen ? ', ' + reddedilen + ' reddedildi' : '') + ', kuyrukta ' + kalan;
    if (agHatasi) {
      // Hata günlüğü en fazla 10 dakikada bir (ağ kesintisinde günlük dolmasın).
      var sonHata = Number(props.getProperty('DB_SON_HATA_MS') || 0);
      if (Date.now() - sonHata > 600000) {
        props.setProperty('DB_SON_HATA_MS', String(Date.now()));
        gunlukYaz('veritabani', 'gölge kopya', 'Veri tabanına ulaşılamadı: ' + agHatasi + ' — ' + ozet + ' (veri Sheets\'te güvende)', true);
      } else {
        sonKaydet('veritabani', 'gölge kopya', 'Ulaşılamadı: ' + agHatasi + ' — ' + ozet, true);
      }
    } else if (gonderilenSayi > 0) {
      sonKaydet('veritabani', 'gölge kopya', ozet, false);
    }
  }
  return { durum: agHatasi ? 'hata' : 'ok', gonderilen: gonderilenSayi, reddedilen: reddedilen, hata: agHatasi };
}

// Telefon isteğinden SONRA (kilit bırakıldıktan sonra) çağrılır: son
// gönderimin üzerinden 1 dakika geçtiyse kuyruğu en fazla 10 sn gönderir.
var DB_HEMEN = false;   // bu istekte acil (mal) kayıt kuyruğa girdi mi
function dbGerekirseGonder() {
  var hemen = DB_HEMEN; DB_HEMEN = false;
  try {
    if (!dbAyar()) return;
    var son = Number(PropertiesService.getScriptProperties().getProperty('DB_SON_GONDERIM_MS') || 0);
    if (!hemen && Date.now() - son < DB_GONDERIM_ARALIK_MS) return;
    dbKuyrukGonder(10000);
  } catch (e) { /* gölge kopya asıl cevabı asla bozmaz */ }
}

// Zamanlayıcı (5 dakikada bir): telefon isteği gelmese de kuyruk boşalsın.
function dbZamanlayici() {
  dbKuyrukGonder(240000);
}

// BİR KEZ çalıştırın (Apps Script düzenleyicisinde fonksiyonu seçip ▶).
// 1) Bağlantıyı dener, 2) 5 dakikalık zamanlayıcıyı kurar, 3) Sheets'teki
// güncel sayım dönemini veri tabanına bildirir.
function dbKur() {
  var ayar = dbAyar();
  if (!ayar) throw new Error('Önce Komut dosyası özelliklerine DB_URL ve DB_ANAHTAR ekleyin (DB_KAPALI=1 ise kaldırın).');
  var token = PropertiesService.getScriptProperties().getProperty('RESET_TOKEN') || '';
  if (token) dbCagir(ayar, 'yeni_donem', { p_aciklama: 'Sheets dönemi (kurulum)', p_token: token });
  var varMi = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'dbZamanlayici'; });
  if (!varMi) ScriptApp.newTrigger('dbZamanlayici').timeBased().everyMinutes(5).create();
  gunlukYaz('veritabani', 'gölge kopya', 'Kurulum tamam: bağlantı çalışıyor, 5 dk zamanlayıcı ' + (varMi ? 'zaten vardı' : 'kuruldu'), false);
  Logger.log('Tamam — veri tabanı bağlantısı çalışıyor.');
}

// İSTEĞE BAĞLI, bir kez: gölge mod açılmadan ÖNCE Sheets'te olan sayım
// satırlarını da kuyruğa ekler (karşılaştırma tam olsun diye).
function dbMevcutSayimiAktar() {
  if (!dbAyar()) throw new Error('Gölge kopya kapalı (DB_URL / DB_ANAHTAR yok)');
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Sayim');
    if (!sheet || sheet.getLastRow() < 2) return;
    var token = PropertiesService.getScriptProperties().getProperty('RESET_TOKEN') || '';
    var degerler = sheet.getRange(2, 1, sheet.getLastRow() - 1, SAYIM_HEADERS.length).getValues();
    var oturumlar = {};
    degerler.forEach(function (r) {
      var id = String(r[11] || '');
      if (!id) return;
      var anahtar = String(r[10] || '') + '\u0001' + String(r[2] || '');
      (oturumlar[anahtar] = oturumlar[anahtar] || []).push({
        id: id, v: surumOku(r[13]), date: formatDateValue(r[0]), time: formatTimeValue(r[1]), name: String(r[3] || ''),
        stockCode: String(r[4] || ''), barcode: String(r[5] || ''), unit: String(r[6] || 'Adet'), oldStock: r[7] === '' ? '' : String(r[7]),
        qty: r[8], reyon: String(r[12] || '')
      });
    });
    var toplam = 0;
    Object.keys(oturumlar).forEach(function (k) {
      var p = k.split('\u0001');
      var liste = oturumlar[k];
      for (var i = 0; i < liste.length; i += 300) {
        dbKuyrugaEkle('sayim', { sessionId: p[0] || 'eski-kayit', personnel: p[1], resetToken: token, rows: liste.slice(i, i + 300), deletedIds: [] });
      }
      toplam += liste.length;
    });
    gunlukYaz('veritabani', 'gölge kopya', 'Mevcut ' + toplam + ' sayım satırı veri tabanı kuyruğuna eklendi', false);
  } finally { lock.releaseLock(); }
}

// Karşılaştırma: Sheets'teki 'Sayim' ile veri tabanındaki aktif dönem
// kayıtlarını kayıt kayıt karşılaştırır (sürüm + adet). Sonucu günlüğe yazar.
function dbKarsilastir() {
  var ayar = dbAyar();
  if (!ayar) throw new Error('Gölge kopya kapalı');
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Sayim');
  var sheetsK = {};
  if (sheet && sheet.getLastRow() >= 2) {
    var n = sheet.getLastRow() - 1;
    var ids = sheet.getRange(2, SAYIM_COL.KAYIT_ID, n, 1).getValues();
    var v = sheet.getRange(2, SAYIM_COL.SURUM, n, 1).getValues();
    var q = sheet.getRange(2, SAYIM_COL.ADET, n, 1).getValues();
    for (var i = 0; i < n; i++) if (ids[i][0]) sheetsK[String(ids[i][0])] = [surumOku(v[i][0]), Number(q[i][0])];
  }
  var token = PropertiesService.getScriptProperties().getProperty('RESET_TOKEN') || '';
  var dbK = {};
  var sayfa = 0, boyut = 1000;
  while (true) {
    var yanit = UrlFetchApp.fetch(ayar.url + '/rest/v1/sayim_kayitlari?select=kayit_id,surum,adet,gec_geldi,sayim_donemleri!inner(token)' +
      '&sayim_donemleri.token=eq.' + encodeURIComponent(token) + '&gec_geldi=eq.false&order=kayit_id', {
      headers: { apikey: ayar.anahtar, Range: (sayfa * boyut) + '-' + (sayfa * boyut + boyut - 1) }, muteHttpExceptions: true });
    if (yanit.getResponseCode() >= 300) throw new Error('Veri tabanı okunamadı: HTTP ' + yanit.getResponseCode() + ' ' + yanit.getContentText().substring(0, 200));
    var liste = JSON.parse(yanit.getContentText());
    liste.forEach(function (r) { dbK[r.kayit_id] = [r.surum, Number(r.adet)]; });
    if (liste.length < boyut) break;
    sayfa++;
  }
  var eksikDb = [], fazlaDb = [], farkli = [];
  Object.keys(sheetsK).forEach(function (id) {
    if (!dbK[id]) eksikDb.push(id);
    else if (dbK[id][0] !== sheetsK[id][0] || dbK[id][1] !== sheetsK[id][1]) farkli.push(id);
  });
  Object.keys(dbK).forEach(function (id) { if (!sheetsK[id]) fazlaDb.push(id); });
  var kuyruk = dbKuyrukSheet(false);
  var bekleyen = kuyruk ? Math.max(kuyruk.getLastRow() - 1, 0) : 0;
  var tamam = !eksikDb.length && !fazlaDb.length && !farkli.length;
  var ozet = 'Karşılaştırma: Sheets ' + Object.keys(sheetsK).length + ' kayıt, veri tabanı ' + Object.keys(dbK).length + ' kayıt — ' +
    (tamam ? 'BİREBİR AYNI ✅' : ('veri tabanında eksik ' + eksikDb.length + ', fazla ' + fazlaDb.length + ', farklı ' + farkli.length +
      (bekleyen ? ' (kuyrukta hâlâ ' + bekleyen + ' kayıt var, gönderilince tekrar deneyin)' : '') +
      ' · örnek: ' + eksikDb.concat(fazlaDb, farkli).slice(0, 5).join(', ')));
  gunlukYaz('veritabani', 'karşılaştırma', ozet, !tamam);
  Logger.log(ozet);
  return ozet;
}

// ============================================================
// ÜRÜN HAREKETLERİ: bir ürünün ERP12'deki alışları (kimden, ne zaman, hangi
// belgeyle, kaç TL'ye) ve satışları. Veri, ERP bilgisayarındaki
// hareket-gonder.ps1 ile veri tabanına (Supabase) yazılır; telefon ona
// DOĞRUDAN erişemez — burada "hareket" yetkisi kontrol edilip gizli
// anahtarla okunur. (DB_KAPALI sadece gölge yazmayı durdurur, bunu değil.)
// ============================================================
function urunHareket(p, callback) {
  var auth = requirePermission(p.user, p.pass, 'hareket');
  if (!auth.ok) return outJson({ status: 'error', message: auth.message }, callback);
  var props = PropertiesService.getScriptProperties();
  var url = String(props.getProperty('DB_URL') || '').trim().replace(/\/+$/, '');
  var anahtar = String(props.getProperty('DB_ANAHTAR') || '').trim();
  if (!url || !anahtar) return outJson({ status: 'error', message: 'Veri tabanı ayarı yok (DB_URL / DB_ANAHTAR)' }, callback);
  var stokKodu = String(p.stokKodu || '').substring(0, 60);
  var barkod = String(p.barkod || '').substring(0, 60);
  if (!stokKodu && !barkod) return outJson({ status: 'error', message: 'Ürün seçilmedi' }, callback);
  var gun = parseInt(p.gun, 10); if (isNaN(gun) || gun < 0 || gun > 3650) gun = 365;
  try {
    var sonuc = dbCagir({ url: url, anahtar: anahtar }, 'urun_hareket', { p_stok_kodu: stokKodu, p_barkod: barkod, p_gun: gun, p_limit: 200 });
    if (!sonuc || sonuc.status !== 'ok') return outJson({ status: 'error', message: (sonuc && sonuc.message) || 'Veri tabanı cevap vermedi' }, callback);
    return outJson(sonuc, callback);
  } catch (err) {
    gunlukYaz('veritabani', 'ürün hareketleri', 'Sorgu başarısız: ' + err, true);
    return outJson({ status: 'error', message: 'Veri tabanına ulaşılamadı — biraz sonra tekrar dene' }, callback);
  }
}

// ============================================================
// CARİ HAREKETLERİ (cari hesap ekstresi): ERP12 FINANS_DETAY'dan
// cari-hareket-gonder.ps1 ile veri tabanına yazılır. "cari_hareket" yetkisi
// kontrol edilip gizli anahtarla okunur; telefon veri tabanına doğrudan erişemez.
// ============================================================
function cariHareket(p, callback) {
  var auth = requirePermission(p.user, p.pass, 'cari_hareket');
  if (!auth.ok) return outJson({ status: 'error', message: auth.message }, callback);
  var props = PropertiesService.getScriptProperties();
  var url = String(props.getProperty('DB_URL') || '').trim().replace(/\/+$/, '');
  var anahtar = String(props.getProperty('DB_ANAHTAR') || '').trim();
  if (!url || !anahtar) return outJson({ status: 'error', message: 'Veri tabanı ayarı yok (DB_URL / DB_ANAHTAR)' }, callback);
  // ne: 'hareket' (ekstre, varsayılan) · 'stok' (carinin stok hareketleri) · 'fis' (bir belgenin ürün satırları)
  //     'vade' (carinin açık kalemleri ve vade özeti) · 'vadeRapor' (bütün cariler; yon: alacak | borc)
  // Perakende (Peşin Satış) günlük toplamları cari kodu '__PERAKENDE__' ile gelir.
  var ne = String(p.ne || 'hareket'), fn, govde;
  if (ne === 'vadeRapor') {
    fn = 'vade_raporu'; govde = { p_yon: String(p.yon) === 'borc' ? 'borc' : 'alacak' };
  } else if (ne === 'fis') {
    var fisId = parseInt(p.fisId, 10);
    if (!(fisId > 0)) return outJson({ status: 'error', message: 'Belge seçilmedi' }, callback);
    fn = 'fis_detay'; govde = { p_kaynak: String(p.kaynak || '').substring(0, 40), p_fis_id: fisId };
  } else {
    var kod = String(p.cariKod || '').trim().substring(0, 80);
    if (!kod) return outJson({ status: 'error', message: 'Carinin kodu yok — ERP\'de cari koduna bak' }, callback);
    var gun = parseInt(p.gun, 10); if (isNaN(gun) || gun < 0 || gun > 3650) gun = 90;
    if (ne === 'vade') { fn = 'cari_vade'; govde = { p_cari_kod: kod }; }
    else if (ne === 'oneri') { fn = 'tedarikci_oneri'; govde = { p_cari_kod: kod, p_gun: 365, p_satis_gun: 60 }; }
    else { fn = ne === 'stok' ? 'cari_stok' : 'cari_hareket'; govde = { p_cari_kod: kod, p_gun: gun, p_limit: 500 }; }
  }
  try {
    var sonuc = dbCagir({ url: url, anahtar: anahtar }, fn, govde);
    if (!sonuc || sonuc.status !== 'ok') return outJson({ status: 'error', message: (sonuc && sonuc.message) || 'Veri tabanı cevap vermedi' }, callback);
    // Vade sekmesi: ödeme alışkanlığı ve risk de eklenir (009_odeme_risk.sql yoksa sessizce atlanır).
    // Sipariş önerisi: alış fiyatı (maliyet) yalnız yetkiliye gider.
    if (fn === 'tedarikci_oneri' && !alisGorur(auth)) { (sonuc.satirlar || []).forEach(function (r) { r[5] = null; }); }
    if (fn === 'cari_vade') { try { sonuc.odeme = dbCagir({ url: url, anahtar: anahtar }, 'cari_odeme', { p_cari_kod: govde.p_cari_kod }); } catch (oe) { sonuc.odeme = null; } }
    return outJson(sonuc, callback);
  } catch (err) {
    gunlukYaz('veritabani', 'cari hareketleri', 'Sorgu başarısız (' + fn + '): ' + err, true);
    // Asıl sebep ekranda görünsün (zaman aşımı mı, veri tabanı hatası mı) — yalnız kısa teknik özet.
    var ozet = String(err && err.message || err).replace(/apikey[^,}]*/ig, '').substring(0, 160);
    return outJson({ status: 'error', message: 'Veri tabanına ulaşılamadı — biraz sonra tekrar dene (' + ozet + ')' }, callback);
  }
}

// ============================================================
// 🛒 TEDARİKÇİ SİPARİŞİ: bütün tedarikçiler, azalan ürünler, firmanın son faturaları ve sipariş önerisi.
// "tedarik" yetkisi. Yalnız okur; ERP'ye hiçbir şey yazılmaz. Alış fiyatı / fatura tutarı yalnız alisGorur.
//   ne: 'genel' (firmalar + ürünler) · 'firma' (cariKod) · 'fis' (fisId, kaynak)
// ============================================================
function tedarik(p, callback) {
  var auth = requirePermission(p.user, p.pass, 'tedarik');
  if (!auth.ok) return outJson({ status: 'error', message: auth.message }, callback);
  var props = PropertiesService.getScriptProperties();
  var url = String(props.getProperty('DB_URL') || '').trim().replace(/\/+$/, '');
  var anahtar = String(props.getProperty('DB_ANAHTAR') || '').trim();
  if (!url || !anahtar) return outJson({ status: 'error', message: 'Veri tabanı ayarı yok (DB_URL / DB_ANAHTAR)' }, callback);
  var ne = String(p.ne || 'genel'), fn, govde, alis = alisGorur(auth);
  if (ne === 'fis') {
    var fisId = parseInt(p.fisId, 10);
    if (!(fisId > 0)) return outJson({ status: 'error', message: 'Belge seçilmedi' }, callback);
    fn = 'fis_detay'; govde = { p_kaynak: String(p.kaynak || '').substring(0, 40), p_fis_id: fisId };
  } else if (ne === 'firma') {
    var kod = String(p.cariKod || '').trim().substring(0, 80);
    if (!kod) return outJson({ status: 'error', message: 'Firma seçilmedi' }, callback);
    fn = 'tedarikci_firma'; govde = { p_cari_kod: kod };
  } else if (ne === 'urun') {
    var stokKodu = String(p.stokKodu || '').substring(0, 60), barkod = String(p.barkod || '').substring(0, 60);
    if (!stokKodu && !barkod) return outJson({ status: 'error', message: 'Ürün seçilmedi' }, callback);
    fn = 'stok_hareket'; govde = { p_stok_kodu: stokKodu, p_barkod: barkod, p_gun: 365, p_limit: 120 };
  } else if (ne === 'kaydet') {
    // Sipariş taslağı / ERP'ye gönder / iptal. ERP'ye buradan yazılmaz (ERP bilgisayarı alır).
    var sid = String(p.id || '').replace(/[^A-Za-z0-9_-]/g, '').substring(0, 60), skod = String(p.cariKod || '').trim().substring(0, 80);
    var sdurum = String(p.durum || 'taslak'); if (['taslak', 'gonder', 'iptal'].indexOf(sdurum) === -1) sdurum = 'taslak';
    var ham; try { ham = JSON.parse(String(p.satirlar || '[]')); } catch (je) { ham = null; }
    if (!sid || !skod || !Array.isArray(ham)) return outJson({ status: 'error', message: 'Sipariş bilgisi eksik' }, callback);
    if (ham.length > 300) return outJson({ status: 'error', message: 'Bir siparişte en fazla 300 ürün olabilir' }, callback);
    var satirlar = [];
    for (var i = 0; i < ham.length; i++) {
      var h = ham[i] || [], m = Number(h[3]);
      if (!(m > 0) || m > 1e6) continue;
      satirlar.push({ barkod: String(h[0] || '').substring(0, 40), stok_kodu: String(h[1] || '').substring(0, 40), urun_adi: String(h[2] || '').substring(0, 80), miktar: Math.round(m * 1000) / 1000 });
    }
    if (sdurum === 'gonder' && !satirlar.length) return outJson({ status: 'error', message: 'Siparişte ürün yok' }, callback);
    fn = 'tedarik_siparis_yaz';
    govde = { p: { id: sid, cari_kod: skod, cari_ad: String(p.cariAd || '').substring(0, 150), satirlar: satirlar,
      aciklama: String(p.aciklama || '').substring(0, 300), olusturan: String(p.user || '').substring(0, 60), durum: sdurum } };
  } else if (ne === 'not') {
    // Firma notu (anahtar boş) ya da ürün notu. Boş metin = notu sil.
    var nkod = String(p.cariKod || '').trim().substring(0, 80);
    if (!nkod) return outJson({ status: 'error', message: 'Firma seçilmedi' }, callback);
    fn = 'tedarik_not_yaz';
    govde = { p: { cari_kod: nkod, anahtar: String(p.anahtar || '').substring(0, 60), metin: String(p.metin || '').substring(0, 500), yazan: String(p.user || '').substring(0, 60) } };
  } else { fn = 'tedarikci_genel'; govde = { p_gun: 365, p_satis_gun: 60 }; }
  try {
    var sonuc = dbCagir({ url: url, anahtar: anahtar }, fn, govde);
    // Firma sayfası: diğer tedarikçilerdeki fiyatlar + notlar (026 SQL yoksa sessizce yok sayılır).
    if (fn === 'tedarikci_firma' && sonuc && sonuc.status === 'ok') {
      try { var ek = dbCagir({ url: url, anahtar: anahtar }, 'tedarik_ek', { p_cari_kod: govde.p_cari_kod }); if (ek && ek.status === 'ok') sonuc.ek = ek; } catch (ee) { /* 026 yok */ }
      try { var ac = dbCagir({ url: url, anahtar: anahtar }, 'tedarik_acik_siparis', { p_cari_kod: govde.p_cari_kod, p_carpan: koliCarpanHarita() }); if (ac && ac.status === 'ok') sonuc.acik = ac; } catch (ea) { /* 030 yok */ }
    }
    if (fn === 'tedarik_not_yaz' && sonuc && sonuc.status === 'ok') gunlukYaz('tedarik', String(p.user || ''), 'Tedarikçi notu: ' + govde.p.cari_kod + (govde.p.anahtar ? ' / ' + govde.p.anahtar : '') + (govde.p.metin ? '' : ' (silindi)'), false);
    if (fn === 'tedarik_siparis_yaz' && sonuc && sonuc.status === 'ok') gunlukYaz('tedarik', String(p.user || ''), 'Tedarikçi siparişi ' + govde.p.durum + ': ' + govde.p.cari_ad + ' (' + govde.p.satirlar.length + ' ürün)', false);
    if (!sonuc || sonuc.status !== 'ok') return outJson({ status: 'error', message: (sonuc && sonuc.message) || 'Veri tabanı cevap vermedi' }, callback);
    if (!alis) {
      if (fn === 'tedarikci_genel') (sonuc.firmalar || []).forEach(function (r) { r[9] = null; });
      if (fn === 'tedarikci_firma') {
        (sonuc.satirlar || []).forEach(function (r) { r[5] = null; });
        (sonuc.faturalar || []).forEach(function (r) { r[6] = null; });
        sonuc.onceki = [];
        if (sonuc.ek) sonuc.ek.fiyatlar = {};   // diğer firmaların fiyatları da alış fiyatıdır
      }
      if (fn === 'stok_hareket') (sonuc.satirlar || []).forEach(function (r) { r[5] = null; r[6] = null; });
      if (fn === 'fis_detay') { sonuc.toplam = null; (sonuc.satirlar || []).forEach(function (r) { r[4] = null; r[5] = null; }); }
    }
    sonuc.alis = alis;
    return outJson(sonuc, callback);
  } catch (err) {
    gunlukYaz('veritabani', 'tedarikçi siparişi', 'Sorgu başarısız: ' + err, true);
    return outJson({ status: 'error', message: 'Veri tabanına ulaşılamadı — biraz sonra tekrar dene' }, callback);
  }
}

// ============================================================
// 🧾 İRSALİYELER: telefondan giden irsaliyelerin ERP'ye aktarım durumu ve ERP'deki irsaliyeler.
// Giriş yapmış herkes (Mal Giriş/Çıkış kullananlar). Yalnız okur. Tutar / birim fiyat yalnız alisGorur.
//   ne: 'aktarim' · 'liste' (gun, ara) · 'fis' (fisId, kaynak)
// ============================================================
function erpDurum(p, callback) {
  // Mal Giriş/Çıkış yapan herkes görebilir (giriş yeter); tutar/fiyat yalnız alisGorur.
  var auth = kimlikOnbellek(p.user, p.pass);
  if (!auth.ok) return outJson({ status: 'error', kimlik: true, message: 'Giriş gerekli — çıkış yapıp tekrar giriş yap' }, callback);
  var props = PropertiesService.getScriptProperties();
  var url = String(props.getProperty('DB_URL') || '').trim().replace(/\/+$/, '');
  var anahtar = String(props.getProperty('DB_ANAHTAR') || '').trim();
  if (!url || !anahtar) return outJson({ status: 'error', message: 'Veri tabanı ayarı yok (DB_URL / DB_ANAHTAR)' }, callback);
  var ne = String(p.ne || 'aktarim'), fn, govde, alis = alisGorur(auth);
  if (ne === 'belge') {
    // Telefondan kaydedilmiş belgenin içeriği (yazdırmak için; fiyatsız). Satırlar okutulma sırasıyla.
    var bid = String(p.batchId || '').substring(0, 80);
    if (!bid) return outJson({ status: 'error', message: 'Belge seçilmedi' }, callback);
    var msh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('MalHareket');
    var bas = null, bsat = [];
    if (msh && msh.getLastRow() >= 2) {
      msh.getRange(2, 1, msh.getLastRow() - 1, MAL_COL.ACIKLAMA).getValues().forEach(function (r) {
        if (String(r[MAL_COL.BATCH - 1]) !== bid) return;
        if (!bas) bas = { tarih: String(r[0] || ''), saat: String(r[1] || ''), tip: String(r[2] || ''), cari: String(r[3] || ''), belgeNo: String(r[4] || ''),
          personel: String(r[5] || ''), belgeTuru: String(r[12] || ''), cariKodu: String(r[13] || ''), aciklama: String(r[MAL_COL.ACIKLAMA - 1] || '') };
        bsat.push([String(r[6] || ''), String(r[7] || ''), String(r[8] || ''), Number(r[9]) || 0, String(r[10] || ''), r[15] === '' || r[15] === null || r[15] === undefined ? '' : Number(r[15])]);
      });
    }
    if (!bas) return outJson({ status: 'error', message: 'Belge bulunamadı' }, callback);
    bas.status = 'ok'; bas.satirlar = bsat;
    // ERP'ye geçtiyse ERP'deki GÜNCEL hâli de gelir (muhasebe ERP'de düzeltmiş olabilir; 031 SQL yoksa sessizce yok sayılır).
    var erpNo = String(p.erpNo || '').trim().substring(0, 60);
    if (erpNo && bas.cariKodu) {
      try { var eh = dbCagir({ url: url, anahtar: anahtar }, 'erp_belge_hali', { p_belge_no: erpNo, p_cari_kod: bas.cariKodu }); if (eh && eh.status === 'ok') bas.erp = eh; } catch (ehe) { /* 031 yok */ }
    }
    return outJson(bas, callback);
  }
  if (ne === 'fis') {
    var fisId = parseInt(p.fisId, 10);
    if (!(fisId > 0)) return outJson({ status: 'error', message: 'Belge seçilmedi' }, callback);
    fn = 'fis_detay'; govde = { p_kaynak: String(p.kaynak || '').substring(0, 40), p_fis_id: fisId };
  } else if (ne === 'liste') {
    var gun = parseInt(p.gun, 10); if (!(gun > 0)) gun = 30;
    fn = 'erp_irsaliyeler'; govde = { p_gun: Math.min(gun, 400), p_ara: String(p.ara || '').trim().substring(0, 60) };
  } else { fn = 'erp_aktarim_durum'; govde = { p_gun: 7 }; }
  try {
    var sonuc = dbCagir({ url: url, anahtar: anahtar }, fn, govde);
    if (!sonuc || sonuc.status !== 'ok') return outJson({ status: 'error', message: (sonuc && sonuc.message) || 'Veri tabanı cevap vermedi — 026 SQL çalıştırıldı mı?' }, callback);
    if (!alis) {
      if (fn === 'erp_irsaliyeler') (sonuc.irsaliyeler || []).forEach(function (r) { r[9] = null; });
      if (fn === 'fis_detay') { sonuc.toplam = null; (sonuc.satirlar || []).forEach(function (r) { r[4] = null; r[5] = null; }); }
    }
    sonuc.alis = alis;
    if (fn === 'erp_aktarim_durum') {
      // Sunucuda kaydedilmiş ama BULUTA (ERP programının baktığı yere) henüz ulaşmamış belgeler de listelensin:
      // ERP programı onları göremez; sorun sunucu → bulut gönderimindedir.
      try {
        var kd = dbKuyrukDurum(); sonuc.kuyruk = { bekleyen: kd.bekleyen, enEskiDk: kd.enEskiDk, sonHata: kd.sonHata, karantina: kd.karantina };
        var var_ = {}; (sonuc.belgeler || []).forEach(function (r) { var_[r[0]] = 1; });
        var ms = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('MalHareket'), ek = {};
        if (ms && ms.getLastRow() >= 2) {
          var sinirT = Utilities.formatDate(new Date(Date.now() - 3 * 86400000), 'Europe/Istanbul', 'yyyy-MM-dd');
          ms.getRange(2, 1, ms.getLastRow() - 1, MAL_COL.BATCH).getValues().forEach(function (r) {
            var b = String(r[MAL_COL.BATCH - 1] || ''), bt = String(r[12] || '');
            if (!b || var_[b] || !kd.malBatch[b] || !/rsaliye/i.test(bt) || formatDateValue(r[0]) < sinirT) return;
            if (!ek[b]) ek[b] = [b, bt, String(r[3] || ''), String(r[5] || ''), formatDateValue(r[0]) + ' ' + formatTimeValue(r[1]), 'kuyruk', '', 'Sunucuda kayıtlı, buluta henüz gönderilmedi', kd.enEskiDk, 0, String(r[2] || '')];
            ek[b][9]++;
          });
        }
        Object.keys(ek).forEach(function (b) { sonuc.belgeler.unshift(ek[b]); });
        if (Object.keys(ek).length) sonuc.ozet.kuyruk = Object.keys(ek).length;
      } catch (ke) { /* kuyruk okunamadı: liste yine gelir */ }
    }
    return outJson(sonuc, callback);
  } catch (err) {
    gunlukYaz('veritabani', 'irsaliyeler', 'Sorgu başarısız: ' + err, true);
    return outJson({ status: 'error', message: 'Veri tabanına ulaşılamadı — biraz sonra tekrar dene' }, callback);
  }
}

// ============================================================
// 🎯 GÜNLÜK MİNİ SAYIM: her gün riskli ürünlerden kısa bir sayım listesi (herkese aynı liste).
// Kör sayım: personel sistem stoğunu görmez. Sonuçlar 'MiniSayim' sekmesine yazılır; ERP'ye YAZILMAZ.
//   ne: 'liste' (giriş yapan herkes) · 'kaydet' (satirlar: [[barkod, sayılan, kayıtId]]) · 'sonuc' (rapor yetkisi)
// Risk: eksi stok, mini sayımda önceden fark, geçen büyük sayımda fark, çok satan (ciro), pahalı, satışı durmuş,
//       uzun süredir sayılmamış. Son 14 günde mini sayımda sayılan (farksız) ürün tekrar gelmez.
// ============================================================
// Onay: yönetici "ERP'ye düzelt" dediğinde (kim · zaman). ERP: sayim-aktar.ps1 7) ile yazıldığında (SAYIM no · zaman).
var MINI_BASLIK = ['Tarih', 'Saat', 'Personel', 'Barkod', 'Ürün', 'Stok Kodu', 'Birim', 'Sistem Stok', 'Sayılan', 'Fark', 'Liste Günü', 'Kayıt ID', 'Onay', 'ERP'];
function miniSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName('MiniSayim');
  if (!sh) { sh = ss.insertSheet('MiniSayim'); sh.getRange(1, 1, 1, MINI_BASLIK.length).setValues([MINI_BASLIK]); }
  else if (String(sh.getRange(1, 13).getValue()) !== 'Onay') sh.getRange(1, 1, 1, MINI_BASLIK.length).setValues([MINI_BASLIK]);   // eski sekmeye yeni sütunlar
  return sh;
}
// Kayıt ID → satır numarası (son 60 gün)
function miniSatirBul(sh, idler) {
  var n = sh.getLastRow(), m = {}; if (n < 2) return m;
  var bas = Math.max(2, n - 20000);
  sh.getRange(bas, 12, n - bas + 1, 1).getValues().forEach(function (r, i) { var id = String(r[0]); if (idler[id]) m[id] = bas + i; });
  return m;
}
// ERP programı: onaylı ve henüz yazılmamış düzeltmeler / yazıldı işareti
function miniDuzeltmeErp(p, callback) {
  var lock = LockService.getScriptLock(); try { lock.waitLock(20000); } catch (e) { return outJson({ status: 'error', message: 'Meşgul, tekrar deneyin' }, callback); }
  try {
    var sh = miniSheet(), n = sh.getLastRow();
    if (String(p.ne || 'liste') === 'yazildi') {
      var ids = {}; String(p.idler || '').split(',').forEach(function (x) { x = x.trim(); if (x) ids[x] = true; });
      var yer = miniSatirBul(sh, ids), not = String(p.belge || '').substring(0, 40) + ' · ' + simdiMetin();
      Object.keys(yer).forEach(function (id) { sh.getRange(yer[id], 14).setValue(not); });
      gunlukYaz('mini_sayim', 'ERP', 'Mini sayım düzeltmesi ERP\'ye yazıldı: ' + Object.keys(yer).length + ' kayıt (' + not + ')', false);
      return outJson({ status: 'ok', isaretlenen: Object.keys(yer).length }, callback);
    }
    var out = [];
    if (n >= 2) sh.getRange(2, 1, n - 1, MINI_BASLIK.length).getValues().forEach(function (r) {
      if (!String(r[12] || '') || String(r[13] || '')) return;
      out.push({ id: String(r[11]), tarih: formatDateValue(r[0]), saat: String(formatTimeValue(r[1]) || r[1]).substring(0, 8), kim: String(r[2]), barkod: String(r[3]), ad: String(r[4]), kod: String(r[5]), sayilan: Number(r[8]), onay: String(r[12]) });
    });
    return outJson({ status: 'ok', satirlar: out }, callback);
  } finally { try { lock.releaseLock(); } catch (e) {} }
}
function miniGun() { return Utilities.formatDate(new Date(), 'Europe/Istanbul', 'yyyy-MM-dd'); }
function miniKayitlar(gunSayisi) {
  var sh = miniSheet(), n = sh.getLastRow();
  if (n < 2) return [];
  var sinir = Utilities.formatDate(new Date(Date.now() - gunSayisi * 86400000), 'Europe/Istanbul', 'yyyy-MM-dd');
  return sh.getRange(2, 1, n - 1, MINI_BASLIK.length).getValues().filter(function (r) { return String(r[0]) >= sinir; });
}
// Katalog: koli (çok adetli) barkod → koli içi adet. Telefondan koliyle girilen mal adede çevrilsin diye.
function koliCarpanHarita() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Katalog'), m = {};
  if (!sh || sh.getLastRow() < 2) return m;
  sh.getRange(2, 2, sh.getLastRow() - 1, 6).getValues().forEach(function (r) { var c = Number(r[5]); if (r[0] && c > 1) m[String(r[0]).trim()] = c; });
  return m;
}
function miniKatalog() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Katalog'), m = {};
  if (!sh || sh.getLastRow() < 2) return m;
  sh.getRange(2, 1, sh.getLastRow() - 1, 8).getValues().forEach(function (r) {
    var bk = String(r[1] || '').trim(); if (!bk) return;
    var koli = Number(r[6]) > 1;
    m[bk] = { ad: String(r[0] || ''), barkod: bk, kod: String(r[2] || '').trim(), stok: Number(r[3]), fiyat: Number(r[4]) || 0, birim: String(r[7] || ''), koli: koli };
  });
  return m;
}
function miniListeHesapla(adet) {
  var kat = miniKatalog(), aday = {}, ayar = dbAyar();
  if (ayar) { try { var r = dbCagir(ayar, 'mini_sayim_aday', {}); if (r && r.status === 'ok') aday = r.urunler || {}; } catch (e) { gunlukYaz('veritabani', 'mini sayım', 'Aday verisi alınamadı: ' + e, true); } }
  // stok kodu / barkod → son mini sayım [gün, fark]. Fark sonradan ERP'de düzeltildiyse (SAYIM-AKTAR 7 ile yazıldı ya da
  // ERP'de elle düzeltildi: bugünkü stok sayılan adede, sayım anındaki sistem stoğundan daha yakın) fark kapanmış sayılır.
  var son = {};
  miniKayitlar(30).forEach(function (r) {
    var k = String(r[5] || r[3]); if (son[k] && String(r[0]) + String(r[1]) < son[k][2]) return;
    var fark = Number(r[9]) || 0, u = kat[String(r[3])];
    if (fark && String(r[13] || '')) fark = 0;
    else if (fark && u && !isNaN(u.stok) && r[7] !== '' && Math.abs(u.stok - Number(r[8])) < Math.abs(u.stok - Number(r[7]))) fark = 0;
    son[k] = [String(r[0]), fark, String(r[0]) + String(r[1])];
  });
  var bugun = miniGun(), sinir14 = Utilities.formatDate(new Date(Date.now() - 14 * 86400000), 'Europe/Istanbul', 'yyyy-MM-dd');
  var sinir90 = Utilities.formatDate(new Date(Date.now() - 90 * 86400000), 'Europe/Istanbul', 'yyyy-MM-dd');
  var gorulen = {}, liste = [];
  Object.keys(kat).forEach(function (bk) {
    var u = kat[bk]; if (u.koli || isNaN(u.stok)) return;
    var anahtar = u.kod || bk; if (gorulen[anahtar]) return; gorulen[anahtar] = true;
    var a = aday[u.kod] || [0, 0, null, null], s30 = Number(a[0]) || 0, s90 = Number(a[1]) || 0, ms = son[anahtar];
    if (u.stok === 0 && s90 <= 0) return;                                  // ölü ürün
    var puan = 0, neden = [];
    if (ms && ms[0] >= sinir14 && !ms[1]) return;                          // yakında sayıldı, fark yoktu
    if (ms && ms[0] === bugun) return;                                     // bugün zaten sayıldı
    if (u.stok < 0) { puan += 100; neden.push('Eksi stok'); }
    if (ms && ms[1]) { puan += 60; neden.push('Mini sayımda fark çıkmıştı'); }
    var gf = a[3] === null || a[3] === undefined ? 0 : Math.abs(Number(a[3])) * u.fiyat;
    if (gf >= 200) { puan += 40 + Math.min(30, gf / 500); neden.push('Geçen sayımda fark'); }
    var ciro = s30 * u.fiyat;
    if (ciro >= 5000) { puan += Math.min(40, ciro / 2500); neden.push('Çok satan'); }
    if (u.fiyat >= 300 && u.stok > 0) { puan += 15; neden.push('Pahalı ürün'); }
    if (u.stok > 0 && s30 <= 0 && s90 > 0) { puan += 25; neden.push('Satışı durdu'); }
    if (!a[2] || String(a[2]) < sinir90) { puan += 10; if (puan > 10) neden.push('Uzun süredir sayılmadı'); }
    if (puan < 25) return;
    liste.push([bk, u.ad, u.kod, u.birim, neden, Math.round(puan)]);
  });
  liste.sort(function (x, y) { return y[5] - x[5]; });
  // Eksi stoktaki ürünlerin HEPSİ listeye girer (uzunluk sınırına sayılmaz); "normal" ürünlerden en riskli 'adet' tanesi.
  var eksiler = liste.filter(function (x) { return x[4].indexOf('Eksi stok') !== -1; });
  return eksiler.concat(liste.filter(function (x) { return x[4].indexOf('Eksi stok') === -1; }).slice(0, adet));
}
// =====================================================================
//  📍 ÜRÜN YERLERİ: her ürün mağazada nerede, depoda nerede.
//  İlk eşleştirme büyük sayımın okutmalarından (her okutma hangi reyonda yapıldıysa); sonra personel ürün kartından düzeltir.
//  Elle girilen yer, sayımdan gelen hesapla EZİLMEZ.
// =====================================================================
var URUN_YERI_BASLIK = ['Anahtar', 'Barkod', 'Ürün', 'Mağaza', 'Mağaza Kaynak', 'Mağaza Tarih', 'Depo', 'Depo Kaynak', 'Depo Tarih', 'Diğer Yerler'];
function urunYeriSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName('UrunYeri');
  if (!sh) { sh = ss.insertSheet('UrunYeri'); sh.getRange(1, 1, 1, URUN_YERI_BASLIK.length).setValues([URUN_YERI_BASLIK]).setFontWeight('bold'); sh.setFrozenRows(1); }
  return sh;
}
function urunYeriOku() {
  var sh = urunYeriSheet(), n = sh.getLastRow() - 1, m = {};
  if (n < 1) return m;
  sh.getRange(2, 1, n, URUN_YERI_BASLIK.length).getValues().forEach(function (r, i) {
    var k = String(r[0] || ''); if (!k) return;
    m[k] = { satir: i + 2, b: String(r[1] || ''), ad: String(r[2] || ''), m: String(r[3] || ''), mk: String(r[4] || ''), mt: String(r[5] || ''), d: String(r[6] || ''), dk: String(r[7] || ''), dt: String(r[8] || ''), diger: String(r[9] || '') };
  });
  return m;
}
function urunYeriAnahtar(kod, bk) { kod = String(kod || '').trim(); return kod ? kod : (String(bk || '').trim() ? 'B:' + String(bk).trim() : ''); }
// Depo tarafı: "Depo / …" ve "İade / …" (iade bekleyen mallar depodadır); geri kalan her bölge mağaza tarafı
function urunYeriDepoMu(reyon) { return /^(depo|iade|İade)(\s|\/|$)/i.test(String(reyon || '').trim()); }
// Sayım okutmalarından: her ürün için mağaza tarafında ve depo tarafında en çok adet okutulan reyon
function urunYeriSayimdan() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Sayim'), sonuc = {};
  if (!sh || sh.getLastRow() < 2) return sonuc;
  sh.getRange(2, 1, sh.getLastRow() - 1, 13).getValues().forEach(function (r) {
    var reyon = String(r[12] || '').replace(/\s*\/\s*/g, ' / ').trim(); if (!reyon || reyon === '(reyonsuz)') return;
    var k = urunYeriAnahtar(r[4], r[5]); if (!k) return;
    var u = sonuc[k] || (sonuc[k] = { b: String(r[5] || ''), ad: String(r[3] || ''), m: {}, d: {} });
    var taraf = urunYeriDepoMu(reyon) ? u.d : u.m, adet = Math.abs(Number(r[8]) || 0);
    var x = taraf[reyon] || (taraf[reyon] = { adet: 0, kez: 0 }); x.adet += adet; x.kez++;
  });
  var enIyi = function (t) { var en = '', ea = -1, ek = -1; Object.keys(t).forEach(function (r) { if (t[r].adet > ea || (t[r].adet === ea && t[r].kez > ek)) { en = r; ea = t[r].adet; ek = t[r].kez; } }); return en; };
  Object.keys(sonuc).forEach(function (k) {
    var u = sonuc[k]; u.mY = enIyi(u.m); u.dY = enIyi(u.d);
    u.digerY = Object.keys(u.m).concat(Object.keys(u.d)).filter(function (r) { return r !== u.mY && r !== u.dY; });
  });
  return sonuc;
}
function urunYeri(p, callback) {
  var auth = kimlikOnbellek(p.user, p.pass);
  if (!auth.ok) return outJson({ status: 'error', kimlik: true, message: 'Giriş gerekli' }, callback);
  var ne = String(p.ne || 'liste'), yon = auth.role === 'yonetici', ben = String(p.user || '');
  if (ne === 'liste') {   // telefon önbelleği: [anahtar, barkod, mağaza, depo, diğer]
    var m = urunYeriOku();
    return outJson({ status: 'ok', yerler: Object.keys(m).map(function (k) { var u = m[k]; return [k, u.b, u.m, u.d, u.diger]; }) }, callback);
  }
  if (ne === 'onizle' || ne === 'uygula') {
    if (!yon) return outJson({ status: 'error', message: 'Bu işlem yalnız yönetici için' }, callback);
    var kilit = LockService.getScriptLock(); if (!kilit.tryLock(30000)) return outJson({ status: 'error', message: 'Başka bir işlem sürüyor, biraz sonra dene' }, callback);
    try {
      var hs = urunYeriSayimdan(), mevcut = urunYeriOku(), st = { urun: 0, ikisi: 0, sadeceMagaza: 0, sadeceDepo: 0, cokYer: 0, yeni: 0, degisen: 0, elleKorunan: 0 }, ornek = [];
      var zaman = Utilities.formatDate(new Date(), 'Europe/Istanbul', 'yyyy-MM-dd HH:mm'), yazilacak = [];
      Object.keys(hs).forEach(function (k) {
        var u = hs[k], e = mevcut[k]; st.urun++;
        if (u.mY && u.dY) st.ikisi++; else if (u.mY) st.sadeceMagaza++; else if (u.dY) st.sadeceDepo++;
        if (u.digerY.length) { st.cokYer++; if (ornek.length < 25) ornek.push([u.ad, u.mY, u.dY, u.digerY.join(' · ')]); }
        var yeniM = u.mY, yeniD = u.dY, mk = 'sayım', dk = 'sayım', mt = zaman, dt = zaman;
        if (e) {   // elle girilen korunur
          if (/^(elle|raf)/.test(e.mk)) { yeniM = e.m; mk = e.mk; mt = e.mt; st.elleKorunan++; }
          if (/^(elle|raf)/.test(e.dk)) { yeniD = e.d; dk = e.dk; dt = e.dt; }
          if (yeniM === e.m && yeniD === e.d) { if (!yeniM && !yeniD) return; yazilacak.push([k, u.b || e.b, u.ad || e.ad, e.m, e.mk, e.mt, e.d, e.dk, e.dt, u.digerY.join(' · ')]); return; }
          st.degisen++;
        } else st.yeni++;
        yazilacak.push([k, u.b, u.ad, yeniM, yeniM ? mk : '', yeniM ? mt : '', yeniD, yeniD ? dk : '', yeniD ? dt : '', u.digerY.join(' · ')]);
      });
      // Sayımda hiç okutulmamış ama daha önce elle girilmiş ürünler kalır
      Object.keys(mevcut).forEach(function (k) { if (!hs[k]) { var e = mevcut[k]; yazilacak.push([k, e.b, e.ad, e.m, e.mk, e.mt, e.d, e.dk, e.dt, e.diger]); } });
      if (ne === 'onizle') return outJson({ status: 'ok', ozet: st, ornek: ornek, toplam: yazilacak.length }, callback);
      var sh = urunYeriSheet();
      if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, URUN_YERI_BASLIK.length).clearContent();
      if (yazilacak.length) sh.getRange(2, 1, yazilacak.length, URUN_YERI_BASLIK.length).setNumberFormat('@').setValues(yazilacak);
      gunlukYaz('urun_yeri', ben, 'Sayımdan ürün yerleri yazıldı: ' + yazilacak.length + ' ürün', false);
      return outJson({ status: 'ok', ozet: st, toplam: yazilacak.length }, callback);
    } finally { kilit.releaseLock(); }
  }
  if (ne === 'ayarla') {   // ürün kartından elle: taraf m (mağaza) / d (depo), yer boş = sil
    var k = urunYeriAnahtar(p.stokKodu, p.barkod); if (!k) return outJson({ status: 'error', message: 'Ürün yok' }, callback);
    var taraf = String(p.taraf) === 'd' ? 'd' : 'm', yer = String(p.yer || '').replace(/\s*\/\s*/g, ' / ').trim().substring(0, 120);
    if (yer && (taraf === 'd') !== urunYeriDepoMu(yer)) return outJson({ status: 'error', message: taraf === 'd' ? 'Depo yeri "Depo" bölgesinden seçilmeli' : 'Mağaza yeri depodan seçilemez' }, callback);
    var kl = LockService.getScriptLock(); kl.waitLock(20000);
    try {
      var sh2 = urunYeriSheet(), mv = urunYeriOku(), e2 = mv[k], z2 = Utilities.formatDate(new Date(), 'Europe/Istanbul', 'yyyy-MM-dd HH:mm');
      var satir = e2 ? [k, e2.b || String(p.barkod || ''), e2.ad || String(p.ad || ''), e2.m, e2.mk, e2.mt, e2.d, e2.dk, e2.dt, e2.diger] : [k, String(p.barkod || ''), String(p.ad || '').substring(0, 120), '', '', '', '', '', '', ''];
      if (taraf === 'm') { satir[3] = yer; satir[4] = yer ? 'elle: ' + ben : ''; satir[5] = yer ? z2 : ''; } else { satir[6] = yer; satir[7] = yer ? 'elle: ' + ben : ''; satir[8] = yer ? z2 : ''; }
      var hedef = e2 ? sh2.getRange(e2.satir, 1, 1, URUN_YERI_BASLIK.length) : sh2.getRange(sh2.getLastRow() + 1, 1, 1, URUN_YERI_BASLIK.length);
      hedef.setNumberFormat('@').setValues([satir]);
      return outJson({ status: 'ok', yer: [k, satir[1], satir[3], satir[6], satir[9]] }, callback);
    } finally { kl.releaseLock(); }
  }
  // ---------------- RAFLAR: yapışkanlı raf etiketi (Code128 "RAF-D003"), ürünler rafa okutularak yerleştirilir ----------------
  var rafYetki = yon || auth.permissions.indexOf('rapor') !== -1 || auth.permissions.indexOf('ayarlar') !== -1;
  var rafSh = function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName('Raflar');
    if (!sh) { sh = ss.insertSheet('Raflar'); sh.setFrozenRows(1); }
    if (String(sh.getRange(1, 9).getValue()) !== 'Koridor') sh.getRange(1, 1, 1, 10).setValues([['Kod', 'Taraf', 'Ad', 'Oluşturan', 'Tarih', 'Durum', 'Kat Sayısı', 'Tip', 'Koridor', 'Not']]).setFontWeight('bold');
    return sh;
  };
  // Raf detayı: kat sayısı (1 = en alt), tip (raf / palet / dolap / soğutucu / stand…), koridor, not
  var rafOku = function () {
    var sh = rafSh(), n = sh.getLastRow() - 1; if (n < 1) return [];
    return sh.getRange(2, 1, n, 10).getValues().map(function (r, i) {
      return { kod: String(r[0]), taraf: String(r[1]), ad: String(r[2]), satir: i + 2, durum: String(r[5] || ''), kat: Number(r[6]) || 1, tip: String(r[7] || 'Raf'), koridor: String(r[8] || ''), not: String(r[9] || '') };
    }).filter(function (r) { return r.kod && r.durum !== 'silindi'; });
  };
  var rafDis = function (r) { return [r.kod, r.taraf, r.ad, 0, r.kat, r.tip, r.koridor, r.not]; };
  // Ürünün yeri: "Depo / Gıda / Raf 4 [D-004/3]" → raf D-004, 3. kat (kat yoksa "[D-004]")
  var rafYer = function (r, kat) { kat = parseInt(kat, 10) || 0; return r.ad + ' [' + r.kod + (kat > 0 && kat <= r.kat ? '/' + kat : '') + ']'; };
  var rafEk = function (yer) { var m = /\[([DMZKI]-\d+)(\/\d+)?\]\s*$/.exec(String(yer || '')); return m ? m[1] : ''; };
  var rafKatEk = function (yer) { var m = /\[[DMZKI]-\d+\/(\d+)\]\s*$/.exec(String(yer || '')); return m ? m[1] : ''; };
  // Raf kodunun ilk harfi alanı söyler: D depo, I iade (depo tarafı) · M mağaza, Z züccaciye, K kırtasiye (mağaza tarafı)
  var RAF_ALAN = { D: 'd', I: 'd', M: 'm', Z: 'm', K: 'm' };
  if (ne === 'raflar') {
    var mv0 = urunYeriOku(), say = {};
    Object.keys(mv0).forEach(function (k) { [rafEk(mv0[k].m), rafEk(mv0[k].d)].forEach(function (x) { if (x) say[x] = (say[x] || 0) + 1; }); });
    return outJson({ status: 'ok', yetki: rafYetki, raflar: rafOku().map(function (r) { var x = rafDis(r); x[3] = say[r.kod] || 0; return x; }) }, callback);
  }
  if (ne === 'raf_ekle') {
    if (!rafYetki) return outJson({ status: 'error', message: 'Raf tanımlama yetkin yok (yönetici / rapor)' }, callback);
    var on = String(p.on || '').toUpperCase(); if (!RAF_ALAN[on]) on = String(p.taraf) === 'd' ? 'D' : 'M';
    var tr = RAF_ALAN[on], ad0 = String(p.ad || '').replace(/\s*\/\s*/g, ' / ').replace(/[\[\]]/g, '').trim().substring(0, 90);
    if (!ad0) return outJson({ status: 'error', message: 'Raf adı boş' }, callback);
    if ((tr === 'd') !== urunYeriDepoMu(ad0)) return outJson({ status: 'error', message: tr === 'd' ? 'Depo rafı "Depo" bölgesinde olmalı' : 'Mağaza rafı depoda olamaz' }, callback);
    var adet = Math.max(1, Math.min(60, parseInt(p.sayi, 10) || 1)), bas = Math.max(1, parseInt(p.baslangic, 10) || 1);
    var katS = Math.max(1, Math.min(12, parseInt(p.kat, 10) || 1)), tip = String(p.tip || 'Raf').substring(0, 20), kor = String(p.koridor || '').replace(/[\[\]\/]/g, '').trim().substring(0, 10), not0 = String(p.not || '').substring(0, 100);
    if (kor) ad0 += ' / Koridor ' + kor;
    var kl0 = LockService.getScriptLock(); kl0.waitLock(20000);
    try {
      var tum = rafSh().getLastRow() > 1 ? rafSh().getRange(2, 1, rafSh().getLastRow() - 1, 1).getValues() : [], enb = 0;
      tum.forEach(function (r) { var m = new RegExp('^' + on + '-(\\d+)$').exec(String(r[0])); if (m) enb = Math.max(enb, Number(m[1])); });
      var z0 = Utilities.formatDate(new Date(), 'Europe/Istanbul', 'yyyy-MM-dd HH:mm'), yeni = [];
      var tipAd = tip === 'Raf' ? 'Raf ' : tip + ' ';
      for (var i = 0; i < adet; i++) { var kod = on + '-' + ('00' + (enb + i + 1)).slice(-3); yeni.push([kod, tr, adet > 1 ? ad0 + ' / ' + tipAd + (bas + i) : ad0, ben, z0, '', String(katS), tip, kor, not0]); }
      var sh0 = rafSh(); sh0.getRange(sh0.getLastRow() + 1, 1, yeni.length, 10).setNumberFormat('@').setValues(yeni);
      return outJson({ status: 'ok', raflar: yeni.map(function (r) { return [r[0], r[1], r[2], 0, katS, tip, kor, not0]; }) }, callback);
    } finally { kl0.releaseLock(); }
  }
  if (ne === 'raf_duzenle' || ne === 'raf_sil') {   // ad değişince ürünlerdeki yer yazısı da güncellenir; silinince ürünler o raftan çıkar
    if (!rafYetki) return outJson({ status: 'error', message: 'Raf yetkin yok' }, callback);
    var kl1 = LockService.getScriptLock(); kl1.waitLock(20000);
    try {
      var rf = rafOku().filter(function (r) { return r.kod === String(p.kod); })[0]; if (!rf) return outJson({ status: 'error', message: 'Raf bulunamadı' }, callback);
      var yeniAd = ne === 'raf_sil' ? '' : String(p.ad || rf.ad).replace(/\s*\/\s*/g, ' / ').replace(/[\[\]]/g, '').trim().substring(0, 90);
      if (ne === 'raf_duzenle' && (!yeniAd || (rf.taraf === 'd') !== urunYeriDepoMu(yeniAd))) return outJson({ status: 'error', message: 'Geçersiz raf adı' }, callback);
      if (ne === 'raf_sil') rafSh().getRange(rf.satir, 6).setValue('silindi');
      else {
        rafSh().getRange(rf.satir, 3).setValue(yeniAd);
        if (p.kat !== undefined && p.kat !== '') { rf.kat = Math.max(1, Math.min(12, parseInt(p.kat, 10) || 1)); rafSh().getRange(rf.satir, 7).setValue(String(rf.kat)); }
        if (p.tip) rafSh().getRange(rf.satir, 8).setValue(String(p.tip).substring(0, 20));
        if (p.koridor !== undefined) rafSh().getRange(rf.satir, 9).setValue(String(p.koridor).replace(/[\[\]\/]/g, '').trim().substring(0, 10));
        if (p.not !== undefined) rafSh().getRange(rf.satir, 10).setValue(String(p.not).substring(0, 100));
      }
      var sh1 = urunYeriSheet(), mv1 = urunYeriOku(), deg = 0;
      Object.keys(mv1).forEach(function (k) {
        var u = mv1[k], yaz = false;
        var yeniYer = function (eski) { var k = parseInt(rafKatEk(eski), 10) || 0; return yeniAd ? yeniAd + ' [' + rf.kod + (k > 0 && k <= rf.kat ? '/' + k : '') + ']' : ''; };
        if (rafEk(u.m) === rf.kod) { u.m = yeniYer(u.m); yaz = true; }
        if (rafEk(u.d) === rf.kod) { u.d = yeniYer(u.d); yaz = true; }
        if (yaz) { deg++; sh1.getRange(u.satir, 4).setValue(u.m); sh1.getRange(u.satir, 7).setValue(u.d); }
      });
      return outJson({ status: 'ok', urun: deg }, callback);
    } finally { kl1.releaseLock(); }
  }
  if (ne === 'ata') {   // rafa yerleştir: [[stokKodu, barkod, ad], ...] — ürünün o taraftaki yeri bu raf olur (eski raftan kendiliğinden çıkar)
    var rf2 = rafOku().filter(function (r) { return r.kod === String(p.kod); })[0]; if (!rf2) return outJson({ status: 'error', message: 'Raf bulunamadı: ' + p.kod }, callback);
    var liste = []; try { liste = JSON.parse(String(p.urunler || '[]')); } catch (e) { liste = []; }
    if (!liste.length) return outJson({ status: 'ok', yerler: [] }, callback);
    var kl2 = LockService.getScriptLock(); kl2.waitLock(25000);
    try {
      var sh2 = urunYeriSheet(), mv2 = urunYeriOku(), z2 = Utilities.formatDate(new Date(), 'Europe/Istanbul', 'yyyy-MM-dd HH:mm'), sonuc = [], ekle = [];
      var gorulen = {};
      liste.slice(0, 300).forEach(function (u) {
        var k = urunYeriAnahtar(u[0], u[1]); if (!k || gorulen[k]) return; gorulen[k] = 1;
        var e = mv2[k], satir = e ? [k, e.b || String(u[1] || ''), e.ad || String(u[2] || ''), e.m, e.mk, e.mt, e.d, e.dk, e.dt, e.diger] : [k, String(u[1] || ''), String(u[2] || '').substring(0, 120), '', '', '', '', '', '', ''];
        var yer2 = rafYer(rf2, u[3]);
        if (rf2.taraf === 'd') { satir[6] = yer2; satir[7] = 'raf: ' + ben; satir[8] = z2; } else { satir[3] = yer2; satir[4] = 'raf: ' + ben; satir[5] = z2; }
        if (e) sh2.getRange(e.satir, 1, 1, URUN_YERI_BASLIK.length).setNumberFormat('@').setValues([satir]);
        else ekle.push(satir);
        sonuc.push([k, satir[1], satir[3], satir[6], satir[9]]);
      });
      if (ekle.length) sh2.getRange(sh2.getLastRow() + 1, 1, ekle.length, URUN_YERI_BASLIK.length).setNumberFormat('@').setValues(ekle);
      return outJson({ status: 'ok', yerler: sonuc }, callback);
    } finally { kl2.releaseLock(); }
  }
  if (ne === 'yazicilar') {   // raf etiketi için: baskı programının bildirdiği yazıcılar (açık olanlar önce)
    var yl = baskiYazicilar().filter(function (y) { return !y.gizli; }).map(function (y) { return [y.kimlik, y.ad, y.konum, y.cevrimici]; });
    yl.sort(function (a, b) { return (b[3] ? 1 : 0) - (a[3] ? 1 : 0); });
    return outJson({ status: 'ok', yazicilar: yl }, callback);
  }
  if (ne === 'raf_bas') {   // raf etiketlerini baskı programına iş olarak gönder (Zebra rulo / 58x40 / A4); sayfa etiket.html'de çizilir
    var yz = baskiYazicilar().filter(function (y) { return y.kimlik === String(p.yazici || ''); })[0];
    if (!yz) return outJson({ status: 'error', message: 'Yazıcı bulunamadı' }, callback);
    var et = []; try { et = JSON.parse(String(p.etiketler || '[]')); } catch (e) { et = []; }
    et = et.slice(0, 300).map(function (x) { return [String(x[0]).substring(0, 8), String(x[1]).substring(0, 12), String(x[2]).substring(0, 70), Number(x[3]) || 0, String(x[4] || '').substring(0, 20), Number(x[5]) || 1]; });
    if (!et.length) return outJson({ status: 'error', message: 'Etiket yok' }, callback);
    var tur = ['rulo', 'zebra', 'a4'].indexOf(String(p.tur)) !== -1 ? String(p.tur) : 'rulo';
    var isId = 'RF' + Utilities.getUuid().replace(/-/g, '').substring(0, 20), z = baskiZaman();
    // Zebra (rulo 58x32 / 58x40): ürün etiketindeki Zebra yolunun aynısı — baskı programı her etiketi 203 dpi görüntü olarak basar.
    // A4: PDF olarak.
    var bicimR = tur === 'a4' ? 'a4' : 'zebra';
    // ham: 'epl' → baskı programı (sürüm 172+) Zebra'ya sürücüyü atlayarak doğrudan EPL ile basar: kâğıt eni/boyu ve
    // "sürekli kâğıt" komutla gider, Windows'taki sürücü ayarı (ürün etiketinin ölçüsü) değişmeden kalır.
    var ayarR = tur === 'a4' ? { bicim: 'a4' } : { bicim: 'zebra', zebra: { w: 58, h: tur === 'rulo' ? 30 : 40, ham: 'epl', surekli: tur === 'rulo' } };
    var veriR = JSON.stringify({ liste: [], ayar: ayarR, raf: { e: et, tur: tur } });
    var bsh = baskiSayfa(BASKI_IS_SEKME, BASKI_IS_BASLIK);
    bsh.getRange(bsh.getLastRow() + 1, 1, 1, 10).setNumberFormat('@').setValues([[isId, z, ben.substring(0, 60), yz.kimlik, bicimR, String(et.length), yz.mod === 'manuel' ? 'onay_bekliyor' : 'bekliyor', '', z, veriR]]);
    var fazla = bsh.getLastRow() - 1 - BASKI_IS_SAKLA; if (fazla > 0) bsh.deleteRows(2, fazla);
    return outJson({ status: 'ok', isId: isId, cevrimici: yz.cevrimici, yazici: yz.ad }, callback);
  }
  if (ne === 'is_durum' || ne === 'is_islem') {   // gönderilen raf etiketi işinin süreci (etiketteki gibi): bekliyor → basılıyor → basıldı / hata
    var isNo = String(p.id || ''); if (!/^RF[0-9a-f]+$/i.test(isNo)) return outJson({ status: 'error', message: 'Geçersiz iş' }, callback);
    var bdS = baskiSayfa(BASKI_IS_SEKME, BASKI_IS_BASLIK), bdR = baskiSatirlar(bdS, 9), bul = null;
    for (var bi = bdR.length - 1; bi >= 0; bi--) { if (String(bdR[bi][0]) === isNo) { bul = bdR[bi]; break; } }
    if (!bul) return outJson({ status: 'error', message: 'İş bulunamadı' }, callback);
    if (ne === 'is_islem') {
      if (String(bul[2]).toLowerCase() !== ben.toLowerCase() && !yon) return outJson({ status: 'error', message: 'Bu iş senin değil' }, callback);
      return baskiIslem(isNo, String(p.islem) === 'iptal' ? 'iptal' : 'tekrar', callback);
    }
    try { baskiTakilanlariKapat(bdS, bdR); } catch (te) {}
    var yzA = baskiYazicilar().filter(function (y) { return y.kimlik === String(bul[3]); })[0];
    return outJson({ status: 'ok', is: baskiIsOzet(bul), yazici: yzA ? yzA.ad : String(bul[3]), cevrimici: yzA ? !!yzA.cevrimici : false }, callback);
  }
  if (ne === 'raftan_cikar') {   // raf kontrolü: "burada yok" denen ürünler raftan çıkar
    var kod3 = String(p.kod || ''), ank = []; try { ank = JSON.parse(String(p.anahtarlar || '[]')); } catch (e) { ank = []; }
    var kl3 = LockService.getScriptLock(); kl3.waitLock(20000);
    try {
      var sh3 = urunYeriSheet(), mv3 = urunYeriOku(), cik = [];
      ank.forEach(function (k) {
        var u = mv3[String(k)]; if (!u) return;
        if (rafEk(u.m) === kod3) { u.m = ''; sh3.getRange(u.satir, 4, 1, 3).setValues([['', '', '']]); }
        if (rafEk(u.d) === kod3) { u.d = ''; sh3.getRange(u.satir, 7, 1, 3).setValues([['', '', '']]); }
        cik.push([String(k), u.b, u.m, u.d, u.diger]);
      });
      return outJson({ status: 'ok', yerler: cik }, callback);
    } finally { kl3.releaseLock(); }
  }
  return outJson({ status: 'error', message: 'Bilinmeyen işlem' }, callback);
}
function miniListeOku() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('MiniListe');
  if (!sh || sh.getLastRow() < 1) return null;
  var bas = sh.getRange(1, 1, 1, 3).getValues()[0], n = sh.getLastRow() - 1;
  var liste = n > 0 ? sh.getRange(2, 1, n, 6).getValues().map(function (r) {
    return [String(r[0]), String(r[1]), String(r[2]), String(r[3]), r[4] ? String(r[4]).split(' · ') : [], Number(r[5]) || 0];
  }) : [];
  return { gun: String(bas[0]), surum: String(bas[1]), adet: Number(bas[2]) || 0, liste: liste };
}
function miniListeYaz(k) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName('MiniListe');
  if (!sh) { sh = ss.insertSheet('MiniListe'); try { sh.hideSheet(); } catch (e) {} }
  sh.clearContents();
  sh.getRange(1, 1, 1, 3).setNumberFormat('@').setValues([[k.gun, k.surum, k.adet]]);
  if (k.liste.length) {
    var r = sh.getRange(2, 1, k.liste.length, 6); r.setNumberFormat('@');
    r.setValues(k.liste.map(function (x) { return [x[0], x[1], x[2], x[3], (x[4] || []).join(' · '), String(x[5])]; }));
  }
}
function miniAdetAyar() { return Math.max(5, Math.min(2000, parseInt(PropertiesService.getScriptProperties().getProperty('MINI_SAYIM_ADET') || '20', 10) || 20)); }
function miniSayim(p, callback) {
  var auth = kimlikOnbellek(p.user, p.pass);
  if (!auth.ok) return outJson({ status: 'error', kimlik: true, message: 'Giriş gerekli' }, callback);
  var ne = String(p.ne || 'liste'), props = PropertiesService.getScriptProperties(), gun = miniGun();
  var rapor = auth.role === 'yonetici' || auth.permissions.indexOf('rapor') !== -1;
  if (ne === 'liste') {
    var kayit = null; try { kayit = miniListeOku(); } catch (e) { kayit = null; }
    var surum = props.getProperty('KATALOG_VERSION') || '', adet = miniAdetAyar();
    var sayilan = {};
    miniKayitlar(1).forEach(function (r) { if (String(r[10]) === gun) sayilan[String(r[3])] = { kim: String(r[2]), m: Number(r[8]) }; });
    if (!kayit || kayit.gun !== gun || kayit.adet !== adet || kayit.surum !== surum || p.yenile === '1' && rapor) {
      var kilit = LockService.getScriptLock();
      if (kilit.tryLock(20000)) {
        try {
          var yeniListe = miniListeHesapla(adet), icinde = {};
          yeniListe.forEach(function (x) { icinde[x[0]] = true; });
          // Bugün sayılmış ürünler (hesap artık dışarıda bıraksa da) listede kalsın → "Saydıklarım"da görünsün
          if (kayit && kayit.gun === gun) kayit.liste.forEach(function (x) { if (sayilan[x[0]] && !icinde[x[0]]) { yeniListe.push(x); icinde[x[0]] = true; } });
          kayit = { gun: gun, surum: surum, adet: adet, liste: yeniListe };
          miniListeYaz(kayit);
        } finally { kilit.releaseLock(); }
      } else if (!kayit) return outJson({ status: 'error', message: 'Liste hazırlanıyor, biraz sonra tekrar dene' }, callback);
    }
    return outJson({ status: 'ok', gun: gun, rapor: rapor, adet: adet, liste: kayit.liste.map(function (x) {
      return { b: x[0], a: x[1], k: x[2], br: x[3], neden: rapor ? x[4] : [], e: (x[4] || []).indexOf('Eksi stok') !== -1 ? 1 : 0, sayildi: sayilan[x[0]] ? sayilan[x[0]] : null };
    }) }, callback);
  }
  if (ne === 'kaydet') {
    var ham; try { ham = JSON.parse(String(p.satirlar || '[]')); } catch (e) { ham = null; }
    if (!Array.isArray(ham) || !ham.length) return outJson({ status: 'error', message: 'Sayım yok' }, callback);
    var kat = miniKatalog(), sh = miniSheet(), var_ = {};
    miniKayitlar(2).forEach(function (r) { var_[String(r[11])] = true; });
    var t = simdiMetin(), tarih = gun, saat = Utilities.formatDate(new Date(), 'Europe/Istanbul', 'HH:mm:ss'), yeni = [], tamam = [];
    ham.slice(0, 200).forEach(function (h) {
      var bk = String(h[0] || '').trim(), m = Number(h[1]), id = String(h[2] || '').substring(0, 60);
      if (!bk || !(m >= 0) || m > 1e6 || !id) return;
      tamam.push(id); if (var_[id]) return; var_[id] = true;
      var u = kat[bk] || { ad: '', kod: '', birim: '', stok: NaN };
      var sist = isNaN(u.stok) ? '' : u.stok;
      yeni.push([tarih, saat, String(p.user || ''), bk, u.ad, u.kod, u.birim, sist, m, sist === '' ? '' : Math.round((m - sist) * 1000) / 1000, gun, id, '', '']);
    });
    if (yeni.length) {
      var ilk = sh.getLastRow() + 1;
      sh.getRange(ilk, 1, yeni.length, 1).setNumberFormat('@'); sh.getRange(ilk, 4, yeni.length, 1).setNumberFormat('@'); sh.getRange(ilk, 6, yeni.length, 1).setNumberFormat('@');
      sh.getRange(ilk, 1, yeni.length, MINI_BASLIK.length).setValues(yeni);
      gunlukYaz('mini_sayim', String(p.user || ''), 'Mini sayım: ' + yeni.length + ' ürün sayıldı', false);
    }
    return outJson({ status: 'ok', tamam: tamam }, callback);
  }
  if (ne === 'ayar') {   // günlük liste uzunluğu (yönetici / rapor yetkisi); liste hemen yeniden hesaplanır
    if (!rapor) return outJson({ status: 'error', message: 'Bu işlem için yetkin yok' }, callback);
    var yeniAdet = Math.max(5, Math.min(2000, parseInt(p.adet, 10) || 20));
    props.setProperty('MINI_SAYIM_ADET', String(yeniAdet)); props.deleteProperty('MINI_SAYIM_LISTE');   // eski (9 KB'a sığmayan) kayıt
    gunlukYaz('mini_sayim', String(p.user || ''), 'Mini sayım liste uzunluğu: ' + yeniAdet, false);
    return outJson({ status: 'ok', adet: yeniAdet }, callback);
  }
  if (ne === 'urun') {   // bir ürünü kim, ne zaman, kaç saydı: mini sayımlar (90 gün) + büyük sayım okutmaları (Sayim sekmesi)
    if (!rapor && auth.permissions.indexOf('duzelt') === -1) return outJson({ status: 'error', message: 'Bu işlem için yetkin yok' }, callback);
    var uBk = String(p.barkod || '').trim(), uKod = String(p.stokKodu || '').trim();
    if (!uBk && !uKod) return outJson({ status: 'error', message: 'Ürün yok' }, callback);
    var tz = 'Europe/Istanbul';
    var metinT = function (v, f) { return v instanceof Date ? Utilities.formatDate(v, tz, f) : String(v || ''); };
    var miniS = miniKayitlar(90).filter(function (r) { return uKod ? String(r[5]) === uKod || String(r[3]) === uBk : String(r[3]) === uBk; })
      .map(function (r) { return [metinT(r[0], 'yyyy-MM-dd'), metinT(r[1], 'HH:mm:ss'), String(r[2]), Number(r[8]), r[9] === '' ? null : Number(r[9]), String(r[12] || ''), String(r[13] || '')]; });
    var sayimS = [], sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Sayim');
    if (sh && sh.getLastRow() >= 2) {
      // Stok koduna göre (aynı ürünün koli / farklı barkodları da gelsin); stok kodu yoksa barkoda göre. TextFinder: tüm sayfayı okumadan bulur.
      var kolon = uKod ? 5 : 6, aranan = uKod || uBk, satirNo = {};
      // (TextFinder kendi sunucumuzda yok: sütun bir kez okunup taranır)
      sh.getRange(2, kolon, sh.getLastRow() - 1, 1).getValues().forEach(function (r, i) { if (String(r[0]).trim() === aranan) satirNo[i + 2] = true; });
      var nolar = Object.keys(satirNo).map(Number).sort(function (x, y) { return x - y; }).slice(-300);
      var ekle = function (r) { sayimS.push([metinT(r[0], 'yyyy-MM-dd'), metinT(r[1], 'HH:mm:ss'), String(r[2] || ''), String(r[12] || ''), Number(r[8]) || 0, String(r[5] || '')]); };
      if (nolar.length <= 25) nolar.forEach(function (rn) { ekle(sh.getRange(rn, 1, 1, 13).getValues()[0]); });
      else { var ilkS = nolar[0], blok = sh.getRange(ilkS, 1, nolar[nolar.length - 1] - ilkS + 1, 13).getValues(); nolar.forEach(function (rn) { ekle(blok[rn - ilkS]); }); }
    }
    return outJson({ status: 'ok', mini: miniS, sayim: sayimS }, callback);
  }
  if (ne === 'onay') {   // farkı ERP'ye düzeltme olarak yazılsın (ERP bilgisayarında sayim-aktar.ps1 7) ya da onay geri alınsın
    if (!rapor) return outJson({ status: 'error', message: 'Bu işlem için yetkin yok' }, callback);
    var oIds = {}; String(p.idler || '').split(',').forEach(function (x) { x = x.trim(); if (x) oIds[x] = true; });
    var lk = LockService.getScriptLock(); try { lk.waitLock(20000); } catch (e) { return outJson({ status: 'error', message: 'Meşgul, tekrar dene' }, callback); }
    try {
      var shO = miniSheet(), yerO = miniSatirBul(shO, oIds), say = 0, iptal = String(p.iptal || '') === '1';
      Object.keys(yerO).forEach(function (id) {
        if (String(shO.getRange(yerO[id], 14).getValue() || '')) return;   // ERP'ye yazılmış: değişmez
        shO.getRange(yerO[id], 13).setValue(iptal ? '' : String(p.user || '') + ' · ' + simdiMetin()); say++;
      });
      gunlukYaz('mini_sayim', String(p.user || ''), 'Mini sayım ' + (iptal ? 'onayı geri alındı' : 'ERP düzeltmesine onaylandı') + ': ' + say + ' kayıt', false);
      return outJson({ status: 'ok', sayi: say }, callback);
    } finally { try { lk.releaseLock(); } catch (e) {} }
  }
  if (ne === 'sonuc') {
    if (!rapor) return outJson({ status: 'error', message: 'Bu işlem için yetkin yok' }, callback);
    var kat2 = miniKatalog(), fiyatlar = {};
    Object.keys(kat2).forEach(function (bk) { fiyatlar[bk] = kat2[bk].fiyat; });
    // [0 tarih, 1 saat, 2 kim, 3 barkod, 4 ad, 5 sistem, 6 sayılan, 7 fark, 8 fark TL, 9 kayıt id, 10 onay, 11 ERP, 12 stok kodu]
    var sat = miniKayitlar(Math.max(14, Math.min(60, parseInt(p.gun, 10) || 30))).map(function (r) {
      var fark = r[9] === '' ? null : Number(r[9]);
      return [String(r[0]), String(r[1]).substring(0, 5), String(r[2]), String(r[3]), String(r[4]), r[7] === '' ? null : Number(r[7]), Number(r[8]), fark,
        fark === null ? null : Math.round(fark * (fiyatlar[String(r[3])] || 0) * 100) / 100, String(r[11] || ''), String(r[12] || ''), String(r[13] || ''), String(r[5] || '')];
    }).reverse();
    return outJson({ status: 'ok', satirlar: sat }, callback);
  }
  return outJson({ status: 'error', message: 'Bilinmeyen işlem' }, callback);
}

// ============================================================
// 📦 SAYIM AKTAR KONTROLÜ (erp/sayim-aktar.ps1, ERP anahtarıyla): ERP programı okutmaları veri tabanı
// kopyasından alır; yazmadan önce buradaki ASIL kayıtlarla (Sayim sekmesi) birebir karşılaştırır.
// Kuyrukta gönderilmemiş / karantinada kayıt varsa ya da bir kayıt eksik/farklıysa ERP'ye yazılmaz.
// ============================================================
// Mal belgesi ERP'ye YARIM gitmesin: satırları hâlâ sunucu kuyruğunda (buluta yazılmamış), karantinada ya da
// bir telefonda AÇIK (kaydedilmemiş / yeniden düzenlenen) olan belgeler. Aktarım programı bunları bekletir.
// Telefon bilgisi son 12 saatte haber veren telefonlardan alınır (kapalı kalan telefon belgeyi süresiz kilitlemesin).
function malAktarEngel(callback) {
  var k = dbKuyrukDurum(), engel = {};
  Object.keys(k.malBatch || {}).forEach(function (b) { engel[b] = 'sunucu kuyruğunda, buluta henüz yazılmadı'; });
  try {
    var ks = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('DbKuyrukHata');
    if (ks && ks.getLastRow() >= 2) {
      ks.getRange(2, 1, ks.getLastRow() - 1, Math.max(ks.getLastColumn(), 5)).getValues().forEach(function (r) {
        if (String(r[4]) !== 'mal') return;
        var m = /"batchId":"([^"]+)"/.exec(r.slice(5).join('')); if (m) engel[m[1]] = 'bulut kabul etmedi (DbKuyrukHata sekmesi) — yöneticiye haber verin';
      });
    }
  } catch (e) { /* karantina okunamazsa kuyruk bilgisi yine döner */ }
  var props = PropertiesService.getScriptProperties(), tum = props.getProperties(), simdi = Date.now();
  Object.keys(tum).forEach(function (key) {
    if (key.indexOf('ma|') !== 0) return;
    var yas = simdi - Number(tum[key] || 0);
    if (!(yas >= 0 && yas < 15 * 60000)) { if (yas > 86400000 || isNaN(yas)) { try { props.deleteProperty(key); } catch (e) {} } return; }
    var b = key.substring(3); if (!engel[b]) engel[b] = 'telefon kaydı henüz onaylamadı (' + Math.round(yas / 60000) + ' dk önce kaydedildi)';
  });
  telefonNabizListe().forEach(function (t) {
    if (t.dakikaOnce > 720) return;
    (t.malAcik || []).forEach(function (b) { if (!engel[b]) engel[b] = 'telefonda açık / kaydedilmemiş (' + t.personel + ', ' + t.dakikaOnce + ' dk önce)'; });
  });
  return outJson({ status: 'ok', engel: engel, kuyruk: k.bekleyen, sunucuMs: Date.now() }, callback);
}

function sayimAktarKontrol() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Sayim'), l = [];
  if (sh && sh.getLastRow() >= 2) {
    sh.getRange(2, 1, sh.getLastRow() - 1, SAYIM_COL.KAYIT_ID).getValues().forEach(function (r) {
      var id = String(r[SAYIM_COL.KAYIT_ID - 1] || ''); if (id) l.push([id, Number(r[SAYIM_COL.ADET - 1]) || 0]);
    });
  }
  var k = dbKuyrukDurum();
  return outJson({ status: 'ok', resetToken: PropertiesService.getScriptProperties().getProperty('RESET_TOKEN') || '',
    kuyruk: { bekleyen: k.bekleyen, enEskiDk: k.enEskiDk, karantina: k.karantina, sonHata: k.sonHata }, kayitlar: l,
    // Telefonlarda gönderilmemiş okutma: bunlar ne sunucuda ne bulutta var, aktarım bunları göremez.
    telefonlar: telefonNabizListe().filter(function (t) { return t.bekleyen > 0 && t.dakikaOnce <= 1440; })
      .map(function (t) { return [t.personel, t.bekleyen, t.dakikaOnce]; }),
    sunucuMs: Date.now() });
}

// ============================================================
// 📂 SAYIM BÖLÜMLERİ ve 🔍 BÖLÜM KONTROLÜ
// Reyon "Bölge / Bölüm / Raf" biçiminde okutulur (ör. "Mağaza / Atıştırmalık / Çikolata"). Bölüm = ilk iki parça.
// Her bölüm ayrı görünür: ilk ve son okutma (tarih saat dakika), okutma / ürün / personel, raflar, kontrol sonuçları.
// Kontrol: bölümün okutmalarından rastgele ürünler (çok satan / pahalı daha sık) kör olarak yeniden sayılır;
// Karşılaştır'da okutulan toplamla kıyaslanır ('BolumKontrol' sekmesi). Yetki: 'rapor' ya da 'duzelt'. ERP'ye yazılmaz.
//   ne: 'bolumler' · 'liste' (bolum, adet) · 'kaydet' (kid, satirlar: [[anahtar, sayılan]]) · 'indir' (bolum; boş = hepsi)
// ============================================================
var BK_BASLIK = ['Tarih', 'Saat', 'Kontrol Eden', 'Kontrol ID', 'Bölüm', 'Ürün', 'Stok Kodu', 'Barkod', 'Okutulan (sayım)', 'Kontrol', 'Fark', 'Sonuç'];
function bolumAdi(reyon) {
  var p = String(reyon || '').split('/').map(function (x) { return x.trim(); }).filter(Boolean);
  return p.length ? p.slice(0, 2).join(' / ') : '(reyonsuz)';
}
function bkSayimSatirlari() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Sayim'), l = [];
  if (!sh || sh.getLastRow() < 2) return l;
  sh.getRange(2, 1, sh.getLastRow() - 1, 13).getValues().forEach(function (r) {
    var tarih = formatDateValue(r[0]), saat = formatTimeValue(r[1]), ts = new Date(tarih + 'T' + saat).getTime();
    var kod = String(r[4] || '').trim(), bk = String(r[5] || '').trim(), reyon = String(r[12] || '').trim();
    l.push({ ts: ts, tarih: tarih, saat: saat, personel: String(r[2] || ''), ad: String(r[3] || ''), kod: kod, bk: bk, birim: String(r[6] || ''), adet: Number(r[8]) || 0,
      reyon: reyon || '(reyonsuz)', bolum: bolumAdi(reyon), anahtar: kod || ('B:' + bk) });
  });
  return l;
}
function bkToplamlar(satirlar, bolum) {
  var t = {};
  satirlar.forEach(function (x) {
    if (x.bolum !== bolum) return;
    var u = t[x.anahtar] || (t[x.anahtar] = { ad: x.ad, kod: x.kod, bk: x.bk, adet: 0, okutma: 0, reyon: {} });
    u.adet += x.adet; u.okutma++; u.reyon[x.reyon] = true;
  });
  return t;
}
function bolumKontrol(p, callback) {
  var auth = kimlikOnbellek(p.user, p.pass);
  if (!auth.ok) return outJson({ status: 'error', kimlik: true, message: 'Giriş gerekli' }, callback);
  if (auth.role !== 'yonetici' && auth.permissions.indexOf('rapor') === -1 && auth.permissions.indexOf('duzelt') === -1) return outJson({ status: 'error', message: 'Bu işlem için yetkin yok' }, callback);
  var ne = String(p.ne || ''), cache = CacheService.getScriptCache();
  if (ne === 'bolumler') {
    var b = {};
    bkSayimSatirlari().forEach(function (x) {
      var B = b[x.bolum] || (b[x.bolum] = { okutma: 0, adet: 0, urun: {}, kisi: {}, raf: {}, ilk: 0, son: 0 });
      B.okutma++; B.adet += x.adet; B.urun[x.anahtar] = 1; B.kisi[x.personel] = 1;
      var raf = x.reyon.split('/').slice(2).join('/').trim(); if (raf) B.raf[raf] = (B.raf[raf] || 0) + 1;
      if (!isNaN(x.ts)) { var z = x.tarih + ' ' + x.saat.substring(0, 5); if (!B.ilk || x.ts < B.ilk) { B.ilk = x.ts; B.ilkM = z; } if (x.ts >= B.son) { B.son = x.ts; B.sonM = z; } }
    });
    var kon = {}, ks = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('BolumKontrol');
    if (ks && ks.getLastRow() >= 2) {
      ks.getRange(2, 1, ks.getLastRow() - 1, BK_BASLIK.length).getValues().forEach(function (r) {
        var k = kon[String(r[4])] || (kon[String(r[4])] = { urun: {}, son: '' });
        k.urun[String(r[6] || r[7])] = String(r[11]) === 'Tamam';   // ürünün EN SON kontrol sonucu geçerli
        var z = formatDateValue(r[0]) + ' ' + formatTimeValue(r[1]).substring(0, 5); if (z > k.son) k.son = z;
      });
    }
    var l = Object.keys(b).map(function (ad) {
      var B = b[ad], k = kon[ad], ku = k ? Object.keys(k.urun) : [];
      return { ad: ad, okutma: B.okutma, adet: Math.round(B.adet * 1000) / 1000, urun: Object.keys(B.urun).length, kisi: Object.keys(B.kisi), ilk: B.ilkM || '', son: B.sonM || '', dk: B.ilk && B.son ? Math.round((B.son - B.ilk) / 60000) : 0, ilkMs: B.ilk,
        raflar: Object.keys(B.raf).sort().map(function (r) { return [r, B.raf[r]]; }),
        kontrol: k ? { urun: ku.length, uyusmayan: ku.filter(function (u) { return !k.urun[u]; }).length, son: k.son } : null };
    }).sort(function (x, y) { return (x.ilkMs || 0) - (y.ilkMs || 0); });
    return outJson({ status: 'ok', bolumler: l, sunucuMs: Date.now() }, callback);
  }
  if (ne === 'urun') {
    // Bir ürünün bu sayım dönemindeki BÜTÜN okutmaları: nerede, ne zaman, kim, kaç (yeniden kontrol için)
    var kod = String(p.stokKodu || '').trim(), bk = String(p.barkod || '').trim();
    if (!kod && !bk) return outJson({ status: 'error', message: 'Ürün yok' }, callback);
    var sat2 = bkSayimSatirlari().filter(function (x) { return (kod && x.kod === kod) || (bk && x.bk === bk); })
      .sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); })
      .map(function (x) { return [x.tarih, x.saat, x.personel, x.reyon, x.adet, x.birim, x.bk]; });
    return outJson({ status: 'ok', satirlar: sat2 }, callback);
  }
  if (ne === 'indir') {
    var hedef = String(p.bolum || '');
    var sat = bkSayimSatirlari().filter(function (x) { return !hedef || x.bolum === hedef; }).map(function (x) {
      return [x.tarih, x.saat, x.personel, x.ad, x.kod, x.bk, x.birim, x.adet, x.reyon];
    });
    return outJson({ status: 'ok', satirlar: sat }, callback);
  }
  if (ne === 'liste') {
    var bolum = String(p.bolum || '');
    if (!bolum) return outJson({ status: 'error', message: 'Bölüm seç' }, callback);
    var adet = Math.max(3, Math.min(40, parseInt(p.adet, 10) || 10));
    var top = bkToplamlar(bkSayimSatirlari(), bolum), anahtarlar = Object.keys(top);
    if (!anahtarlar.length) return outJson({ status: 'error', message: 'Bu bölümde okutma yok' }, callback);
    var kat = miniKatalog(), fiyat = {}, aday = {}, ayar = dbAyar();
    Object.keys(kat).forEach(function (bk) { var u = kat[bk]; if (u.kod && !fiyat[u.kod]) fiyat[u.kod] = u.fiyat; fiyat['B:' + bk] = u.fiyat; });
    if (ayar) { try { var r = dbCagir(ayar, 'mini_sayim_aday', {}); if (r && r.status === 'ok') aday = r.urunler || {}; } catch (e) { /* ağırlıksız seçilir */ } }
    // Ağırlık: 1 + aylık satış cirosu + pahalılık + birden çok rafta duran ürün
    var havuz = anahtarlar.map(function (k) {
      var u = top[k], f = fiyat[k] || fiyat['B:' + u.bk] || 0, s30 = Number((aday[u.kod] || [])[0]) || 0;
      var w = 1 + Math.min(8, s30 * f / 2000) + (f >= 300 ? 2 : 0) + (u.okutma > 1 ? 1 : 0);
      return { k: k, w: w, neden: s30 * f >= 5000 ? 'Çok satan' : f >= 300 ? 'Pahalı' : u.okutma > 1 ? 'Birden çok yerde' : 'Rastgele' };
    });
    var secilen = [];
    while (secilen.length < adet && havuz.length) {
      var toplamW = havuz.reduce(function (t, x) { return t + x.w; }, 0), r2 = Math.random() * toplamW, i = 0;
      for (; i < havuz.length - 1; i++) { r2 -= havuz[i].w; if (r2 <= 0) break; }
      secilen.push(havuz.splice(i, 1)[0]);
    }
    var kid = 'BK' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
    cache.put('bk_' + kid, JSON.stringify({ bolum: bolum, anahtarlar: secilen.map(function (x) { return x.k; }) }), 21600);
    return outJson({ status: 'ok', kid: kid, urunSayisi: anahtarlar.length, liste: secilen.map(function (x) {
      var u = top[x.k]; return { k: x.k, a: u.ad, b: u.bk, kod: u.kod, reyon: Object.keys(u.reyon), neden: x.neden };
    }) }, callback);
  }
  if (ne === 'kaydet') {
    var kayit = null; try { kayit = JSON.parse(cache.get('bk_' + String(p.kid || '')) || 'null'); } catch (e) { kayit = null; }
    if (!kayit) return outJson({ status: 'error', message: 'Kontrol listesinin süresi doldu — yeni liste oluştur' }, callback);
    var ham; try { ham = JSON.parse(String(p.satirlar || '[]')); } catch (e) { ham = null; }
    if (!Array.isArray(ham) || !ham.length) return outJson({ status: 'error', message: 'Adet girilmemiş' }, callback);
    var gecerli = {}; kayit.anahtarlar.forEach(function (k) { gecerli[k] = true; });
    // Beklenen: okutmalar ŞİMDİ yeniden toplanır (kontrol öncesi yapılan düzeltmeler de sayılır)
    var top2 = bkToplamlar(bkSayimSatirlari(), kayit.bolum);
    var simdi = new Date(), tarih = Utilities.formatDate(simdi, 'Europe/Istanbul', 'yyyy-MM-dd'), saatM = Utilities.formatDate(simdi, 'Europe/Istanbul', 'HH:mm:ss');
    var sonuc = [], yaz = [];
    ham.slice(0, 60).forEach(function (h) {
      var k = String(h[0] || ''), m = Number(h[1]);
      if (!gecerli[k] || !(m >= 0) || m > 1e6) return;
      var u = top2[k] || { ad: '', kod: '', bk: '', adet: 0 }, fark = Math.round((m - u.adet) * 1000) / 1000;
      sonuc.push({ k: k, beklenen: u.adet, sayilan: m, fark: fark });
      yaz.push([tarih, saatM, String(p.user || ''), String(p.kid), kayit.bolum, u.ad, u.kod, u.bk, u.adet, m, fark, fark ? 'UYUŞMADI' : 'Tamam']);
    });
    if (yaz.length) {
      var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName('BolumKontrol');
      if (!sh) { sh = ss.insertSheet('BolumKontrol'); sh.getRange(1, 1, 1, BK_BASLIK.length).setValues([BK_BASLIK]); }
      var ilk = sh.getLastRow() + 1;
      sh.getRange(ilk, 1, yaz.length, 1).setNumberFormat('@'); sh.getRange(ilk, 7, yaz.length, 2).setNumberFormat('@');
      sh.getRange(ilk, 1, yaz.length, BK_BASLIK.length).setValues(yaz);
      var hatali = sonuc.filter(function (x) { return x.fark; }).length;
      gunlukYaz('bolum_kontrol', String(p.user || ''), 'Bölüm kontrolü (' + kayit.bolum + '): ' + yaz.length + ' ürün, ' + hatali + ' uyuşmadı', false);
    }
    return outJson({ status: 'ok', sonuc: sonuc }, callback);
  }
  return outJson({ status: 'error', message: 'Bilinmeyen işlem' }, callback);
}

// ============================================================
// 📊 YÖNETİCİ ÖZETİ: yalnız müdahale gerektirenler, tek ekranda. "rapor" yetkisi.
// ============================================================
function yoneticiOzet(p, callback) {
  var auth = kimlikOnbellek(p.user, p.pass);
  if (!auth.ok) return outJson({ status: 'error', kimlik: true, message: 'Giriş gerekli' }, callback);
  if (!(auth.role === 'yonetici' || auth.permissions.indexOf('rapor') !== -1)) return outJson({ status: 'error', message: 'Bu ekran için yetkin yok' }, callback);
  var maddeler = [];   // [seviye: 'acil'|'uyari'|'bilgi', başlık, açıklama, ekran]
  var ayar = dbAyar();
  // 0) Sunucu → bulut (veri tabanı) gönderimi: takılırsa ERP programı yeni belgeleri hiç göremez
  if (ayar) {
    try {
      var kq = dbKuyrukDurum();
      if (kq.bekleyen && kq.enEskiDk >= 10) maddeler.push(['acil', 'Buluta gönderim takıldı: ' + kq.bekleyen + ' kayıt ' + kq.enEskiDk + ' dakikadır bekliyor', 'Mal / sayım kayıtları sunucuda güvende ama buluta (ERP programının baktığı yere) gitmiyor. Son hata: ' + (kq.sonHata || '—'), 'irs']);
      if (kq.karantina) maddeler.push(['uyari', kq.karantina + ' kayıt veri tabanınca kabul edilmedi (karantinada)', 'DbKuyrukHata sekmesinde. Son hata: ' + (kq.sonHata || '—'), '']);
    } catch (e0) { /* kuyruk yok */ }
  }
  // 1) ERP'ye irsaliye aktarımı
  if (ayar) {
    try {
      var d = dbCagir(ayar, 'erp_aktarim_durum', { p_gun: 3 });
      if (d && d.status === 'ok') {
        var o = d.ozet || {}, n = d.nabiz;
        if (n && Number(n.dk) > 15 && Number(o.bekliyor) > 0) maddeler.push(['acil', 'ERP aktarım programı çalışmıyor', n.dk + ' dakikadır haber yok, ' + o.bekliyor + ' belge bekliyor. ERP bilgisayarını kontrol et.', 'irs']);
        if (Number(o.hata) > 0) maddeler.push(['acil', o.hata + ' belge ERP\'ye yazılamadı', 'İrsaliyeler ekranında sebebi yazıyor.', 'irs']);
        if (Number(o.degisti) > 0) maddeler.push(['uyari', o.degisti + ' belge ERP\'ye gittikten sonra değişti', 'ERP\'deki belge eski hâliyle duruyor; muhasebe düzeltmeli.', 'irs']);
        var yanlis = (d.belgeler || []).filter(function (r) { return r[5] === 'iade_yanlis'; }), yok = (d.belgeler || []).filter(function (r) { return r[5] === 'erpde_yok'; });
        if (yanlis.length) maddeler.push(['acil', yanlis.length + ' tedarikçi iadesi ERP\'ye GİTMEDİ (Satış İrsaliyesi olarak işlenmiş)', yanlis.slice(0, 5).map(function (r) { return r[2] + ' (' + r[4] + ')'; }).join('; ') + ' — "Alıştan İade İrsaliyesi" olmalıydı.', 'irs']);
        if (yok.length) maddeler.push(['acil', yok.length + ' belge ERP\'ye yazıldı görünüyor ama ERP\'de YOK', yok.slice(0, 5).map(function (r) { return r[6] + ' / ' + r[2]; }).join('; ') + ' — ERP\'de silinmiş olabilir.', 'irs']);
        var gec = (d.belgeler || []).filter(function (r) { return r[5] === 'bekliyor' && Number(r[8]) >= 30; }).length;
        if (gec && !(n && Number(n.dk) > 15)) maddeler.push(['uyari', gec + ' belge 30 dakikadan uzun süredir bekliyor', '', 'irs']);
        var sy = (d.nabizlar || {}).erp_sql_yedek;
        if (!sy || /^HATA/.test(String(sy.mesaj)) || Number(sy.dk) > 50 * 60) maddeler.push(['uyari', 'ERP SQL yedeği', sy ? sy.mesaj + ' (' + sy.zaman + ')' : 'Yedek bilgisi hiç gelmedi', '']);
      }
    } catch (e) { maddeler.push(['uyari', 'ERP aktarım durumu okunamadı', String(e).substring(0, 120), '']); }
  }
  // 2) Mini sayım farkları (bugün + dün)
  try {
    var dun = Utilities.formatDate(new Date(Date.now() - 86400000), 'Europe/Istanbul', 'yyyy-MM-dd');
    var kat = miniKatalog(), fiyat = function (bk) { return (kat[bk] && kat[bk].fiyat) || 0; };
    var farklar = miniKayitlar(2).filter(function (r) { return String(r[0]) >= dun && r[9] !== '' && Number(r[9]) !== 0; });
    if (farklar.length) {
      var tutar = farklar.reduce(function (t, r) { return t + Number(r[9]) * fiyat(String(r[3])); }, 0);
      maddeler.push([Math.abs(tutar) >= 1000 ? 'acil' : 'uyari', 'Mini sayımda ' + farklar.length + ' üründe fark', 'Toplam ' + trSayi(Math.round(tutar * 100) / 100, 2) + ' ₺ (satış fiyatıyla). En büyükleri: ' +
        farklar.sort(function (a, b) { return Math.abs(Number(b[9]) * fiyat(String(b[3]))) - Math.abs(Number(a[9]) * fiyat(String(a[3]))); }).slice(0, 3).map(function (r) { return r[4] + ' (' + (Number(r[9]) > 0 ? '+' : '') + r[9] + ')'; }).join(', '), 'mini']);
    }
    var lk = null; try { lk = miniListeOku(); } catch (e2) { lk = null; }
    if (lk && lk.gun === miniGun()) {
      var sayilan = {}; miniKayitlar(1).forEach(function (r) { if (String(r[10]) === lk.gun) sayilan[String(r[3])] = 1; });
      var kalan = lk.liste.filter(function (x) { return !sayilan[x[0]]; }).length;
      var saat = Number(Utilities.formatDate(new Date(), 'Europe/Istanbul', 'H'));
      if (kalan && saat >= 15) maddeler.push(['bilgi', 'Bugünkü mini sayımda ' + kalan + ' ürün sayılmadı', lk.liste.length + ' üründen ' + (lk.liste.length - kalan) + ' tanesi sayıldı.', 'mini']);
    }
    // 3) Eksi stok
    var eksi = Object.keys(kat).filter(function (bk) { return !kat[bk].koli && kat[bk].stok < 0; });
    if (eksi.length) maddeler.push(['uyari', eksi.length + ' ürün eksi stokta', 'ERP\'de stok eksiye düşmüş: giriş unutulmuş ya da yanlış barkodla satılmış olabilir. Mini sayım listesine öncelikle girer.', 'mini']);
  } catch (e3) { maddeler.push(['uyari', 'Sayım verisi okunamadı', String(e3).substring(0, 120), '']); }
  // 4) Tedarikçiden eksik / fazla gelen mal (son 2 gün, Mal Giriş'te siparişle karşılaştırılanlar)
  try {
    var tf = teslimatFarklari(2), firma = {};
    tf.forEach(function (r) { if (r[4] === 'Eksik' || r[4] === 'Fazla') { var f = firma[r[1]] = firma[r[1]] || { e: 0, z: 0, ornek: [] }; if (r[4] === 'Eksik') f.e++; else f.z++; if (f.ornek.length < 3) f.ornek.push(r[2] + ' (' + (r[3] > 0 ? '+' : '') + trSayi(r[3]) + ')'); } });
    Object.keys(firma).forEach(function (ad) { var f = firma[ad];
      maddeler.push(['uyari', ad + ': siparişten farklı mal geldi', (f.e ? f.e + ' üründe eksik' : '') + (f.e && f.z ? ', ' : '') + (f.z ? f.z + ' üründe fazla' : '') + '. ' + f.ornek.join(', ') + ' — firmaya bildir / faturayı kontrol et.', '']); });
  } catch (e5) { /* sekme yok */ }
  // 5) Kasa tahsilatları: 1 günden eski olup hâlâ ERP'ye işlenmemiş olanlar
  try {
    var dunK = Utilities.formatDate(new Date(Date.now() - 86400000), 'Europe/Istanbul', 'yyyy-MM-dd');
    var bek = kasaSatirlar('KasaTahsilat', KASA_TAH_BASLIK).map(kasaNesne).filter(function (t) { return t.durum === 'aktif' && t.erpDurum === 'bekliyor' && t.tarih <= dunK; });
    if (bek.length) maddeler.push(['uyari', bek.length + ' kasa tahsilatı ERP\'ye işlenmedi', 'Toplam ' + trSayi(bek.reduce(function (a, t) { return a + t.tutar; }, 0), 2) + ' TL. Muhasebe ERP\'ye kasa tahsilatı olarak girmeli: ' +
      bek.slice(0, 3).map(function (t) { return t.no + ' ' + t.cariAd + ' ' + trSayi(t.tutar, 2); }).join(', '), 'kasa']);
  } catch (e6) { /* sekme yok */ }
  // 6) Sunucu bekçisi (alan adı, disk, yedek, ERP verisi)
  if (typeof KRTSunucu !== 'undefined') {
    try {
      var b = KRTSunucu.bakim(false);
      ((b && b.maddeler) || []).forEach(function (m) { if (m.durum === 'acil' || m.durum === 'uyari') maddeler.push([m.durum, m.ad, m.metin, 'bakim']); });
    } catch (e4) { /* bekçi yok */ }
  }
  var sira = { acil: 0, uyari: 1, bilgi: 2 };
  maddeler.sort(function (a, b) { return sira[a[0]] - sira[b[0]]; });
  return outJson({ status: 'ok', zaman: simdiMetin(), maddeler: maddeler }, callback);
}

// Mal Giriş (alış): bu firmaya verilmiş, malı henüz tam gelmemiş siparişler — gelen malı siparişle karşılaştırmak için.
// Giriş yeter; yalnız miktar gider (fiyat yok).
function malSiparis(p, callback) {
  var auth = kimlikOnbellek(p.user, p.pass);
  if (!auth.ok) return outJson({ status: 'error', kimlik: true, message: 'Giriş gerekli' }, callback);
  var cariKod = String(p.cariKod || '').trim().substring(0, 80);
  if (!cariKod) return outJson({ status: 'ok', siparisler: [] }, callback);
  var ayar = dbAyar(); if (!ayar) return outJson({ status: 'ok', siparisler: [], dbYok: true }, callback);
  try {
    var r = dbCagir(ayar, 'tedarik_acik_siparis', { p_cari_kod: cariKod, p_carpan: koliCarpanHarita() });
    if (!r || r.status !== 'ok') throw new Error((r && r.message) || 'cevap yok');
    return outJson({ status: 'ok', siparisler: r.siparisler || [] }, callback);
  } catch (err) {
    if (/tedarik_acik_siparis/.test(String(err))) return outJson({ status: 'ok', siparisler: [], sqlYok: true }, callback);
    gunlukYaz('veritabani', 'mal sipariş', 'Sorgu başarısız: ' + err, true);
    return outJson({ status: 'error', message: 'Açık siparişler alınamadı' }, callback);
  }
}

// Mal Giriş "Satıştan İade": bu carinin her ürünü EN SON hangi fiyattan aldığı (net, KDV dahil).
// Giriş + fiyat görme yetkisi. Yalnız satış fiyatı gider (maliyet/oran gitmez).
// r: [stok kodu, barkod, son net satış fiyatı (KDV dahil)]
function malCariFiyat(p, callback) {
  var auth = kimlikOnbellek(p.user, p.pass);
  if (!auth.ok) return outJson({ status: 'error', kimlik: true, message: 'Giriş gerekli' }, callback);
  if (!fiyatGorur(auth)) return outJson({ status: 'ok', satirlar: [], fiyatYok: true }, callback);
  var cariKod = String(p.cariKod || '').trim().substring(0, 80);
  if (!cariKod) return outJson({ status: 'ok', satirlar: [] }, callback);
  var ayar = dbAyar(); if (!ayar) return outJson({ status: 'ok', satirlar: [], dbYok: true }, callback);
  try {
    var r = dbCagir(ayar, 'plasiyer_son_fiyat', { p_cari_kod: cariKod, p_gun: 730 });
    if (!r || r.status !== 'ok') throw new Error((r && r.message) || 'cevap yok');
    return outJson({ status: 'ok', satirlar: (r.satirlar || []).map(function (x) { return [String(x[0] || ''), String(x[1] || ''), Number(x[2]) || 0]; }).filter(function (x) { return x[2] > 0; }) }, callback);
  } catch (err) {
    gunlukYaz('veritabani', 'mal cari fiyat', 'Sorgu başarısız: ' + err, true);
    return outJson({ status: 'error', message: 'Carinin son fiyatları alınamadı' }, callback);
  }
}

// ============================================================
// STOK HAREKETLERİ: bir ürünün bütün giriş/çıkışları (alış, satış, iade, depo, sarf,
// fire, sayım; perakende gün toplamı) ve belge (fatura/fiş) detayı. "stok_hareket" yetkisi.
// ============================================================
function stokHareket(p, callback) {
  var auth = requirePermission(p.user, p.pass, 'stok_hareket');
  if (!auth.ok) return outJson({ status: 'error', message: auth.message }, callback);
  var props = PropertiesService.getScriptProperties();
  var url = String(props.getProperty('DB_URL') || '').trim().replace(/\/+$/, '');
  var anahtar = String(props.getProperty('DB_ANAHTAR') || '').trim();
  if (!url || !anahtar) return outJson({ status: 'error', message: 'Veri tabanı ayarı yok (DB_URL / DB_ANAHTAR)' }, callback);
  var fn, govde;
  if (String(p.ne || '') === 'fis') {
    var fisId = parseInt(p.fisId, 10);
    if (!(fisId > 0)) return outJson({ status: 'error', message: 'Belge seçilmedi' }, callback);
    fn = 'fis_detay'; govde = { p_kaynak: String(p.kaynak || '').substring(0, 40), p_fis_id: fisId };
  } else {
    var stokKodu = String(p.stokKodu || '').substring(0, 60), barkod = String(p.barkod || '').substring(0, 60);
    if (!stokKodu && !barkod) return outJson({ status: 'error', message: 'Ürün seçilmedi' }, callback);
    var gun = parseInt(p.gun, 10); if (isNaN(gun) || gun < 0 || gun > 3650) gun = 90;
    fn = 'stok_hareket'; govde = { p_stok_kodu: stokKodu, p_barkod: barkod, p_gun: gun, p_limit: 500 };
  }
  try {
    var sonuc = dbCagir({ url: url, anahtar: anahtar }, fn, govde);
    if (!sonuc || sonuc.status !== 'ok') return outJson({ status: 'error', message: (sonuc && sonuc.message) || 'Veri tabanı cevap vermedi' }, callback);
    return outJson(sonuc, callback);
  } catch (err) {
    gunlukYaz('veritabani', 'stok hareketleri', 'Sorgu başarısız: ' + err, true);
    return outJson({ status: 'error', message: 'Veri tabanına ulaşılamadı — biraz sonra tekrar dene' }, callback);
  }
}


// ============================================================
// PERSONEL MESAİ TAKİBİ (deneme) — sayım ve mal kayıtlarından tamamen ayrı
// 'Mesai' sekmesi: her giriş/çıkış bir satır. Saat TELEFONDAN DEĞİL sunucudan
// alınır (telefon saati değiştirilerek oynanamaz). Bir giriş/çıkışın kabul
// edilmesi için İKİSİ BİRDEN gerekir:
//   1) Telefonun konumu bir şubenin yarıçapı içinde ('Subeler' sekmesi),
//   2) Mağazadaki ekranda görünen, 30 saniyede bir değişen 6 haneli kod.
// Sahte konum uygulamasıyla GPS kandırılsa bile kod ancak mağazada görülür.
// Konum sadece personel Giriş/Çıkış'a bastığı anda bir kez alınır (sürekli
// takip YOK). Reddedilen denemeler Sistem Günlüğü'ne yazılır.
// ============================================================
var MESAI_SEKME = 'Mesai';
var MESAI_BASLIK = ['Zaman', 'Tarih', 'Saat', 'Personel', 'Tip', 'Şube', 'Mesafe (m)', 'GPS ± (m)', 'Enlem', 'Boylam', 'Konum Yaşı (sn)', 'Cihaz', 'Not'];
var MESAI_KOD_SN = 30;

function mesaiSir() {
  var props = PropertiesService.getScriptProperties();
  var s = props.getProperty('MESAI_SIR');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); props.setProperty('MESAI_SIR', s); }
  return s;
}
function mesaiKodHesapla(pencere) {
  var b = Utilities.computeHmacSha256Signature('MKM' + pencere, mesaiSir());
  var n = ((b[0] & 0x7f) * 16777216) + ((b[1] & 0xff) * 65536) + ((b[2] & 0xff) * 256) + (b[3] & 0xff);
  return ('000000' + (n % 1000000)).slice(-6);
}
function mesaiPencere(ms) { return Math.floor((ms || Date.now()) / 1000 / MESAI_KOD_SN); }
// Ekrandaki kod en fazla ~1 dakika geçerli (şimdiki ve bir önceki pencere).
function mesaiKodGecerli(kod) {
  kod = String(kod || '').replace(/\D/g, '');
  if (kod.length !== 6) return false;
  var w = mesaiPencere();
  return kod === mesaiKodHesapla(w) || kod === mesaiKodHesapla(w - 1);
}
function mesaiSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(MESAI_SEKME);
  if (!sh) { sh = ss.insertSheet(MESAI_SEKME); sh.appendRow(MESAI_BASLIK); sh.setFrozenRows(1); }
  return sh;
}
function mesaiTz() { return Session.getScriptTimeZone() || 'Europe/Istanbul'; }
function mesaiSatirlar() {
  var sh = mesaiSheet();
  if (sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, MESAI_BASLIK.length).getValues().map(function (r, i) {
    var z = r[0] instanceof Date ? r[0] : new Date(r[0]);
    return { satir: i + 2, zaman: z, personel: String(r[3] || ''), tip: String(r[4] || ''), sube: String(r[5] || ''), not: String(r[12] || '') };
  }).filter(function (x) { return !isNaN(x.zaman.getTime()) && x.personel && x.not.indexOf('İPTAL') !== 0; });
}
function mesaiSaat(d) { return Utilities.formatDate(d, mesaiTz(), 'HH:mm'); }
function mesaiTarih(d) { return Utilities.formatDate(d, mesaiTz(), 'yyyy-MM-dd'); }

// Bir kişinin kayıtlarını günlere böler: giriş → sonraki çıkış bir çalışma
// aralığıdır ve GİRİŞİN günü sayılır (gece yarısını geçen vardiya dahil).
function mesaiGunler(kayitlar) {
  kayitlar = kayitlar.slice().sort(function (a, b) { return a.zaman - b.zaman; });
  var gunler = {}, acik = null;
  function gun(t) { if (!gunler[t]) gunler[t] = { tarih: t, araliklar: [], dakika: 0, eksik: false }; return gunler[t]; }
  kayitlar.forEach(function (k) {
    if (k.tip === 'giris') {
      if (acik) gun(mesaiTarih(acik.zaman)).araliklar.push({ giris: mesaiSaat(acik.zaman), cikis: '', eksik: true });
      acik = k;
    } else if (k.tip === 'cikis') {
      if (!acik) { gun(mesaiTarih(k.zaman)).araliklar.push({ giris: '', cikis: mesaiSaat(k.zaman), eksik: true }); return; }
      var dk = Math.round((k.zaman - acik.zaman) / 60000);
      var g = gun(mesaiTarih(acik.zaman));
      g.araliklar.push({ giris: mesaiSaat(acik.zaman), cikis: mesaiSaat(k.zaman), dakika: dk });
      g.dakika += dk;
      acik = null;
    }
  });
  var simdiIceride = null;
  if (acik) {
    gun(mesaiTarih(acik.zaman)).araliklar.push({ giris: mesaiSaat(acik.zaman), cikis: '', acik: true });
    simdiIceride = { giris: mesaiSaat(acik.zaman), tarih: mesaiTarih(acik.zaman), sube: acik.sube };
  }
  Object.keys(gunler).forEach(function (t) { gunler[t].eksik = gunler[t].araliklar.some(function (a) { return a.eksik; }); });
  return { gunler: Object.keys(gunler).sort().reverse().map(function (t) { return gunler[t]; }), iceride: simdiIceride };
}

// Giriş/çıkış yapabilmek için "mesai" (ya da "mesai_yonetim") yetkisi gerekir.
function mesaiYetkili(p) {
  var auth = authenticate(p.user, p.pass);
  if (!auth.ok) return auth;
  if (auth.permissions.indexOf('mesai') === -1 && auth.permissions.indexOf('mesai_yonetim') === -1) {
    gunlukYaz('yetki', String(p.user || ''), '"mesai" yetkisi yok, işlem reddedildi', true);
    return { ok: false, message: 'Mesai yetkin yok — yöneticinden iste' };
  }
  return auth;
}

function mesaiKaydet(p, callback) {
  var auth = mesaiYetkili(p);
  if (!auth.ok) return outJson({ status: 'error', message: auth.message }, callback);
  var personel = String(p.user || '').trim();
  var tip = p.tip === 'cikis' ? 'cikis' : (p.tip === 'giris' ? 'giris' : '');
  if (!tip) return outJson({ status: 'error', message: 'Giriş mi çıkış mı belli değil' }, callback);
  var red = function (sebep) {
    gunlukYaz('mesai', personel, (tip === 'giris' ? 'Giriş' : 'Çıkış') + ' REDDEDİLDİ: ' + sebep, true);
    return outJson({ status: 'error', message: sebep }, callback);
  };
  if (!mesaiKodGecerli(p.kod)) return red('Mağaza kodu yanlış ya da süresi geçmiş — ekrandaki GÜNCEL kodu gir');
  var enlem = Number(p.enlem), boylam = Number(p.boylam), dogruluk = Math.round(Number(p.dogruluk) || 0);
  if (!p.enlem || !p.boylam || isNaN(enlem) || isNaN(boylam)) return red('Konum alınamadı — konum iznini aç');
  var subeler = subeleriOku();
  if (!subeler.length) return red('Şube konumu tanımlı değil — yönetici Ayarlar\'dan şube eklemeli');
  var enYakin = null;
  subeler.forEach(function (b) {
    var m = mesaiMesafe(enlem, boylam, b.enlem, b.boylam);
    if (!enYakin || m < enYakin.m) enYakin = { b: b, m: m };
  });
  if (enYakin.m > enYakin.b.yaricap) return red('Şube dışındasın (' + enYakin.b.ad + '\'e ' + Math.round(enYakin.m) + ' m)');
  if (dogruluk > Math.max(150, enYakin.b.yaricap)) return red('GPS çok zayıf (±' + dogruluk + ' m) — açık alana çıkıp tekrar dene');
  var simdi = new Date();
  var yas = p.konumZaman ? Math.round((simdi.getTime() - Number(p.konumZaman)) / 1000) : '';
  var notlar = [];
  if (dogruluk === 0) notlar.push('GPS doğruluğu 0 (şüpheli)');
  if (yas !== '' && Math.abs(yas) > 300) notlar.push('telefon saati/konum zamanı ' + yas + ' sn farklı');

  var lock = LockService.getScriptLock();
  try { lock.waitLock(20000); } catch (e) { return outJson({ status: 'error', message: 'Sunucu meşgul — birazdan tekrar dene' }, callback); }
  try {
    var sh = mesaiSheet();
    // Aynı kişinin 1 dakika içindeki aynı kaydı (çift dokunma / tekrar gönderim) yazılmaz.
    var kendi = mesaiSatirlar().filter(function (k) { return k.personel.toLowerCase() === personel.toLowerCase(); });
    var son = kendi.length ? kendi.reduce(function (a, b) { return a.zaman > b.zaman ? a : b; }) : null;
    if (son && son.tip === tip && simdi - son.zaman < 60000) {
      return outJson({ status: 'ok', tekrar: true, zaman: mesaiSaat(son.zaman), sube: son.sube, tip: tip }, callback);
    }
    if (son && son.tip === tip) notlar.push(tip === 'giris' ? 'önceki girişin çıkışı yok' : 'önceki çıkışın girişi yok');
    sh.appendRow([simdi, mesaiTarih(simdi), mesaiSaat(simdi), personel, tip, enYakin.b.ad, Math.round(enYakin.m), dogruluk,
      enlem, boylam, yas, String(p.cihaz || '').substring(0, 120), notlar.join('; ')]);
  } finally { lock.releaseLock(); }
  gunlukYaz('mesai', personel, (tip === 'giris' ? 'Giriş' : 'Çıkış') + ': ' + enYakin.b.ad + ' (' + Math.round(enYakin.m) + ' m, GPS ±' + dogruluk + ' m)' + (notlar.length ? ' — ' + notlar.join('; ') : ''), false);
  return outJson({ status: 'ok', zaman: mesaiSaat(simdi), sube: enYakin.b.ad, tip: tip }, callback);
}
function mesaiMesafe(a1, o1, a2, o2) {
  var R = 6371000, r = Math.PI / 180;
  var da = (a2 - a1) * r, dO = (o2 - o1) * r;
  var x = Math.sin(da / 2) * Math.sin(da / 2) + Math.cos(a1 * r) * Math.cos(a2 * r) * Math.sin(dO / 2) * Math.sin(dO / 2);
  return 2 * R * Math.asin(Math.sqrt(x));
}

// Kişinin kendi son 31 günü (ve şu an içeride mi).
function mesaiBenim(p, callback) {
  var auth = mesaiYetkili(p);
  if (!auth.ok) return outJson({ status: 'error', message: auth.message }, callback);
  var ad = String(p.user || '').trim().toLowerCase();
  var sinir = Date.now() - 32 * 86400000;
  var kendi = mesaiSatirlar().filter(function (k) { return k.personel.toLowerCase() === ad && k.zaman.getTime() >= sinir; });
  var g = mesaiGunler(kendi);
  return outJson({ status: 'ok', gunler: g.gunler.slice(0, 31), iceride: g.iceride, yonetici: auth.permissions.indexOf('mesai_yonetim') !== -1 }, callback);
}

// Mağaza ekranındaki 6 haneli kod (sadece mesai yöneticisi açabilir).
function mesaiKod(p, callback) {
  var auth = requirePermission(p.user, p.pass, 'mesai_yonetim');
  if (!auth.ok) return outJson({ status: 'error', message: auth.message }, callback);
  var simdi = Date.now();
  var w = mesaiPencere(simdi);
  var kalan = MESAI_KOD_SN - Math.floor((simdi / 1000) % MESAI_KOD_SN);
  return outJson({ status: 'ok', kod: mesaiKodHesapla(w), kalanSn: kalan, sureSn: MESAI_KOD_SN }, callback);
}

// Aylık puantaj: herkesin gün gün giriş/çıkış ve toplam süresi + şu an içeride olanlar.
function mesaiRapor(p, callback) {
  var auth = requirePermission(p.user, p.pass, 'mesai_yonetim');
  if (!auth.ok) return outJson({ status: 'error', message: auth.message }, callback);
  var ay = /^\d{4}-\d{2}$/.test(String(p.ay || '')) ? String(p.ay) : Utilities.formatDate(new Date(), mesaiTz(), 'yyyy-MM');
  var kisiler = {};
  mesaiSatirlar().forEach(function (k) { (kisiler[k.personel] = kisiler[k.personel] || []).push(k); });
  var sonuc = [], iceride = [];
  Object.keys(kisiler).sort(function (a, b) { return a.localeCompare(b, 'tr'); }).forEach(function (ad) {
    var g = mesaiGunler(kisiler[ad]);
    if (g.iceride) iceride.push({ personel: ad, giris: g.iceride.giris, tarih: g.iceride.tarih, sube: g.iceride.sube });
    var gunler = g.gunler.filter(function (x) { return x.tarih.indexOf(ay) === 0; }).reverse();
    if (!gunler.length) return;
    sonuc.push({ personel: ad, gunler: gunler, toplamDakika: gunler.reduce(function (t, x) { return t + x.dakika; }, 0) });
  });
  return outJson({ status: 'ok', ay: ay, kisiler: sonuc, iceride: iceride }, callback);
}

// ============================================================
// EKİP — bölümler, personel bilgisi, vardiya, izin, duyuru, görev, pano
// Yetkiler: "mesai" = personel (giriş/çıkış, kendi vardiyası/izni, duyuru,
// görev). "mesai_yonetim" = ⭐ EKİP LİDERİ (bölümleri ve personeli tanımlar,
// vardiya planı, izin onayı, düzeltme, duyuru/görev, pano, puantaj).
// Yöneticilerde ikisi de otomatik var. Kullanıcı şifreleri/rolleri buradan
// DEĞİŞTİRİLEMEZ (o iş Yönetici Paneli'nde).
// Sekmeler: Bolumler, PersonelBilgi, Vardiya, Izinler, Duyurular, Gorevler.
// ============================================================
var EKIP_SEKME = {
  Bolumler: ['Bölüm'],
  PersonelBilgi: ['Personel', 'Bölümler', 'İşe Giriş', 'Doğum Tarihi', 'İzin Devri (gün)', 'Not'],
  Vardiya: ['Hafta', 'Personel', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz', 'Güncelleyen', 'Zaman'],
  Izinler: ['ID', 'Personel', 'Tür', 'Başlangıç', 'Bitiş', 'Gün', 'Açıklama', 'Durum', 'Talep Zamanı', 'Karar Veren', 'Karar Zamanı', 'Karar Notu'],
  Duyurular: ['ID', 'Zaman', 'Yazan', 'Hedef', 'Başlık', 'Metin', 'Okuyanlar'],
  Gorevler: ['ID', 'Tarih', 'Bölüm', 'Görev', 'Atanan', 'Oluşturan', 'Durum', 'Tamamlayan', 'Tamamlama Zamanı']
};
var IZIN_TURLERI = { yillik: 'Yıllık İzin', rapor: 'Raporlu', mazeret: 'Mazeret İzni', ucretsiz: 'Ücretsiz İzin' };
var EKIP_GEC_TOLERANS_DK = 5;
var HAFTALIK_NORMAL_DK = 45 * 60;

function ekipSheet(ad) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(ad);
  if (!sh) { sh = ss.insertSheet(ad); sh.appendRow(EKIP_SEKME[ad]); sh.setFrozenRows(1); }
  return sh;
}
function ekipOku(ad) {
  var sh = ekipSheet(ad), n = EKIP_SEKME[ad].length;
  if (sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, n).getValues().map(function (r, i) { r.satir = i + 2; return r; });
}
function ekipYazSatir(ad, satir, degerler) { ekipSheet(ad).getRange(satir, 1, 1, degerler.length).setValues([degerler]); }
function ekipTarihMetni(v) {
  if (v instanceof Date) return Utilities.formatDate(v, mesaiTz(), 'yyyy-MM-dd');
  var s = String(v || '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}
// Benzersiz kayıt kimliği (aynı milisaniyede iki kayıt çakışmasın).
function ekipId(on) { return on + Date.now().toString(36) + Utilities.getUuid().replace(/-/g, '').slice(0, 6); }
function ekipBugun() { return Utilities.formatDate(new Date(), mesaiTz(), 'yyyy-MM-dd'); }
function ekipGunEkle(t, n) { var p = t.split('-'); var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + n)); return d.toISOString().slice(0, 10); }
function ekipHaftaGunu(t) { var p = t.split('-'); return (new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay() + 6) % 7; } // 0=Pzt
function ekipPazartesi(t) { return ekipGunEkle(t, -ekipHaftaGunu(t)); }
function ekipMetin(v, n) { return String(v == null ? '' : v).replace(/[\r\n\t]+/g, ' ').trim().substring(0, n || 200); }
function ekipListe(v) { return String(v || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean); }

// Mesai kullanan aktif kullanıcılar (Kullanicilar sekmesinden; şifreler okunmaz).
function ekipKullanicilar() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Kullanicilar');
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, 5).getValues().map(function (r) {
    var rol = String(r[2] || '').trim().toLowerCase() === 'yonetici' ? 'yonetici' : 'kullanici';
    var yetki = ekipListe(r[3]);
    return { ad: String(r[0] || '').trim(), rol: rol, lider: rol === 'yonetici' || yetki.indexOf('mesai_yonetim') !== -1,
      mesai: rol === 'yonetici' || yetki.indexOf('mesai') !== -1 || yetki.indexOf('mesai_yonetim') !== -1,
      aktif: String(r[4] || 'evet').trim().toLowerCase() !== 'hayir' };
  }).filter(function (u) { return u.ad && u.aktif && u.mesai; });
}
function ekipBolumler() { return ekipOku('Bolumler').map(function (r) { return ekipMetin(r[0], 40); }).filter(Boolean); }
function ekipPersonelBilgi() {
  var m = {};
  ekipOku('PersonelBilgi').forEach(function (r) {
    var ad = String(r[0] || '').trim(); if (!ad) return;
    m[ad.toLowerCase()] = { satir: r.satir, ad: ad, bolumler: ekipListe(r[1]), iseGiris: ekipTarihMetni(r[2]), dogum: ekipTarihMetni(r[3]),
      izinDevri: Number(r[4]) || 0, not: String(r[5] || '') };
  });
  return m;
}
function ekipPersonel(adi, bilgi) {
  var b = (bilgi || ekipPersonelBilgi())[String(adi || '').toLowerCase()];
  return b || { ad: adi, bolumler: [], iseGiris: '', dogum: '', izinDevri: 0, not: '' };
}

// ---- Yıllık izin hakkı (4857 s. İş K. md. 53): 1-5 yıl (5 dahil) 14, 5-15 yıl 20,
// 15 yıl ve üstü 26 gün; 18 yaş ve altı / 50 yaş ve üstü en az 20 gün. ----
function ekipYilFarki(bas, son) {
  var a = bas.split('-').map(Number), b = son.split('-').map(Number);
  var y = b[0] - a[0];
  if (b[1] < a[1] || (b[1] === a[1] && b[2] < a[2])) y--;
  return y;
}
function ekipIzinHak(p, izinler) {
  var bugun = ekipBugun();
  var sonuc = { kidemYil: 0, kazanilan: 0, kullanilan: 0, bekleyen: 0, devir: p.izinDevri || 0, kalan: 0, yillikHak: 0, sonrakiHak: '' };
  izinler.forEach(function (z) {
    if (z.personel.toLowerCase() !== String(p.ad).toLowerCase() || z.tur !== 'yillik') return;
    if (z.durum === 'onaylandi') sonuc.kullanilan += z.gun; else if (z.durum === 'bekliyor') sonuc.bekleyen += z.gun;
  });
  if (p.iseGiris) {
    var yil = Math.max(0, ekipYilFarki(p.iseGiris, bugun));
    sonuc.kidemYil = yil;
    for (var y = 1; y <= yil; y++) {
      var gun = y <= 5 ? 14 : (y < 15 ? 20 : 26);
      if (p.dogum) {
        var yildonumu = (Number(p.iseGiris.slice(0, 4)) + y) + p.iseGiris.slice(4);
        var yas = ekipYilFarki(p.dogum, yildonumu);
        if (yas <= 18 || yas >= 50) gun = Math.max(gun, 20);
      }
      sonuc.kazanilan += gun;
      sonuc.yillikHak = gun;
    }
    sonuc.sonrakiHak = (Number(p.iseGiris.slice(0, 4)) + yil + 1) + p.iseGiris.slice(4);
  }
  sonuc.kalan = sonuc.kazanilan + sonuc.devir - sonuc.kullanilan;
  return sonuc;
}
// Yıllık izinde Pazar (hafta tatili) sayılmaz; diğer türlerde takvim günü.
function ekipIzinGun(tur, bas, bit) {
  var n = 0;
  for (var t = bas; t <= bit; t = ekipGunEkle(t, 1)) { if (tur === 'yillik' && ekipHaftaGunu(t) === 6) continue; n++; if (n > 400) break; }
  return n;
}
function ekipIzinler() {
  return ekipOku('Izinler').map(function (r) {
    return { satir: r.satir, id: String(r[0]), personel: String(r[1] || ''), tur: String(r[2] || ''), bas: ekipTarihMetni(r[3]), bit: ekipTarihMetni(r[4]),
      gun: Number(r[5]) || 0, aciklama: String(r[6] || ''), durum: String(r[7] || ''), talep: r[8] instanceof Date ? Utilities.formatDate(r[8], mesaiTz(), 'yyyy-MM-dd HH:mm') : String(r[8] || ''),
      karar: String(r[9] || ''), kararNot: String(r[11] || '') };
  }).filter(function (z) { return z.id && z.personel && z.bas && z.bit; });
}
function ekipIzinGunde(izinler, ad, t) {
  for (var i = 0; i < izinler.length; i++) {
    var z = izinler[i];
    if (z.durum === 'onaylandi' && z.personel.toLowerCase() === ad.toLowerCase() && z.bas <= t && t <= z.bit) return z;
  }
  return null;
}

// ---- Vardiya: hücre "09:00-18:00" (ya da "9-18"), "İzin", "Tatil" ya da boş ----
function ekipVardiyaCoz(h) {
  h = String(h || '').trim();
  var m = /^(\d{1,2})(?::(\d{2}))?\s*-\s*(\d{1,2})(?::(\d{2}))?$/.exec(h);
  if (!m) return null;
  var bas = Number(m[1]) * 60 + Number(m[2] || 0), bit = Number(m[3]) * 60 + Number(m[4] || 0);
  if (bas >= 24 * 60 || bit > 24 * 60) return null;
  if (bit <= bas) bit += 24 * 60; // gece vardiyası
  return { bas: bas, bit: bit, dakika: bit - bas };
}
function ekipVardiyaNormal(h) {
  h = String(h || '').trim();
  if (!h) return '';
  if (/^(izin|tatil|off|yok)$/i.test(h)) return h.charAt(0).toLocaleUpperCase('tr') + h.slice(1).toLocaleLowerCase('tr');
  var v = ekipVardiyaCoz(h);
  if (!v) return null;
  var f = function (dk) { dk = dk % (24 * 60); return ('0' + Math.floor(dk / 60)).slice(-2) + ':' + ('0' + dk % 60).slice(-2); };
  return f(v.bas) + '-' + f(v.bit);
}
function ekipVardiyalar() {
  var m = {}; // "hafta|personel" -> {satir, gunler[7]}
  ekipOku('Vardiya').forEach(function (r) {
    var h = ekipTarihMetni(r[0]), ad = String(r[1] || '').trim();
    if (!h || !ad) return;
    m[h + '|' + ad.toLowerCase()] = { satir: r.satir, gunler: [r[2], r[3], r[4], r[5], r[6], r[7], r[8]].map(function (x) { return String(x || ''); }) };
  });
  return m;
}
function ekipVardiyaGunde(vardiyalar, ad, t) {
  var v = vardiyalar[ekipPazartesi(t) + '|' + ad.toLowerCase()];
  return v ? v.gunler[ekipHaftaGunu(t)] : '';
}
function ekipDk(saat) { var p = String(saat || '').split(':'); return p.length === 2 ? Number(p[0]) * 60 + Number(p[1]) : null; }

// ---- Tek bir günün özeti: gerçek çalışma + plan + geç/erken + izin ----
function ekipGunOzeti(ad, t, gun, vardiyalar, izinler) {
  var plan = ekipVardiyaGunde(vardiyalar, ad, t);
  var pv = ekipVardiyaCoz(plan);
  var izin = ekipIzinGunde(izinler, ad, t);
  var o = { tarih: t, plan: plan, dakika: gun ? gun.dakika : 0, araliklar: gun ? gun.araliklar : [], eksik: gun ? gun.eksik : false,
    izin: izin ? (IZIN_TURLERI[izin.tur] || izin.tur) : '', gecDk: 0, erkenDk: 0, planDk: pv ? pv.dakika : 0 };
  if (pv && gun && gun.araliklar.length) {
    var ilk = ekipDk(gun.araliklar[0].giris), son = ekipDk(gun.araliklar[gun.araliklar.length - 1].cikis);
    if (ilk !== null && ilk - pv.bas > EKIP_GEC_TOLERANS_DK) o.gecDk = ilk - pv.bas;
    if (son !== null) { if (son < ilk) son += 24 * 60; if (pv.bit - son > EKIP_GEC_TOLERANS_DK) o.erkenDk = pv.bit - son; }
  }
  return o;
}

function ekipIstek(p, callback) {
  var a = String(p.action || '');
  try {
    var auth = mesaiYetkili(p);
    if (!auth.ok) return outJson({ status: 'error', message: auth.message }, callback);
    var ben = String(p.user || '').trim();
    var lider = auth.permissions.indexOf('mesai_yonetim') !== -1;
    var liderGerek = function () { if (!lider) throw new Error('Bu işlem için Ekip Lideri yetkisi gerekir'); };
    // ---- herkes ----
    if (a === 'ekip_benim') return outJson(ekipBenim(ben, lider), callback);
    if (a === 'ekip_izin_talep') return outJson(ekipYaz(function () { return ekipIzinTalep(ben, lider, p); }), callback);
    if (a === 'ekip_duyuru_okudum') return outJson(ekipYaz(function () { return ekipDuyuruOkudum(ben, p.id); }), callback);
    if (a === 'ekip_gorev_tamam') return outJson(ekipYaz(function () { return ekipGorevTamam(ben, lider, p.id); }), callback);
    // ---- Ekip Lideri ----
    liderGerek();
    if (a === 'ekip_lider') return outJson(ekipLider(p), callback);
    if (a === 'ekip_bolum_kaydet') return outJson(ekipYaz(function () { return ekipBolumKaydet(ben, p.liste); }), callback);
    if (a === 'ekip_personel_kaydet') return outJson(ekipYaz(function () { return ekipPersonelKaydet(ben, p); }), callback);
    if (a === 'ekip_vardiya_kaydet') return outJson(ekipYaz(function () { return ekipVardiyaKaydet(ben, p); }), callback);
    if (a === 'ekip_izin_karar') return outJson(ekipYaz(function () { return ekipIzinKarar(ben, p); }), callback);
    if (a === 'ekip_duzeltme') return outJson(ekipYaz(function () { return ekipDuzeltme(ben, p); }), callback);
    if (a === 'ekip_duyuru_ekle') return outJson(ekipYaz(function () { return ekipDuyuruEkle(ben, p); }), callback);
    if (a === 'ekip_gorev_ekle') return outJson(ekipYaz(function () { return ekipGorevEkle(ben, p); }), callback);
    if (a === 'ekip_puantaj') return outJson(ekipPuantaj(p), callback);
    return outJson({ status: 'error', message: 'Bilinmeyen işlem' }, callback);
  } catch (err) {
    var m = String(err && err.message || err);
    if (!/yetki|geçersiz|gir|seç|bulunamadı|zaten|olmalı|boş/i.test(m)) gunlukYaz('mesai', String(p.user || ''), a + ' hatası: ' + m, true);
    return outJson({ status: 'error', message: m }, callback);
  }
}
function ekipYaz(fn) {
  var lock = LockService.getScriptLock();
  try { lock.waitLock(20000); } catch (e) { throw new Error('Sunucu meşgul — birazdan tekrar dene'); }
  try { var r = fn(); r.status = r.status || 'ok'; return r; } finally { lock.releaseLock(); }
}

// ---- Personelin kendi ekranı: durum, son günler, vardiya, izin, duyuru, görev ----
function ekipBenim(ben, lider) {
  var bilgi = ekipPersonelBilgi(), p = ekipPersonel(ben, bilgi), bugun = ekipBugun();
  var sinir = Date.now() - 32 * 86400000;
  var g = mesaiGunler(mesaiSatirlar().filter(function (k) { return k.personel.toLowerCase() === ben.toLowerCase() && k.zaman.getTime() >= sinir; }));
  var vardiyalar = ekipVardiyalar(), izinler = ekipIzinler();
  var buHafta = ekipPazartesi(bugun);
  var vardiya = [0, 7].map(function (ek) {
    var h = ekipGunEkle(buHafta, ek), v = vardiyalar[h + '|' + ben.toLowerCase()];
    return { hafta: h, gunler: v ? v.gunler : ['', '', '', '', '', '', ''] };
  });
  var gunMap = {}; g.gunler.forEach(function (x) { gunMap[x.tarih] = x; });
  var gunler = g.gunler.slice(0, 31).map(function (x) { return ekipGunOzeti(ben, x.tarih, x, vardiyalar, izinler); });
  var benimIzin = izinler.filter(function (z) { return z.personel.toLowerCase() === ben.toLowerCase(); }).reverse().slice(0, 30);
  var duyurular = ekipDuyurular().filter(function (d) { return lider || d.hedef === 'Herkes' || d.hedefler.some(function (h) { return p.bolumler.indexOf(h) !== -1; }); })
    .slice(0, 30).map(function (d) { return { id: d.id, zaman: d.zaman, yazan: d.yazan, hedef: d.hedef, baslik: d.baslik, metin: d.metin, okudum: d.okuyanlar.indexOf(ben) !== -1 }; });
  var gorevler = ekipGorevler().filter(function (t) {
    if (t.tarih > bugun || t.tarih < ekipGunEkle(bugun, -7)) return false;
    if (t.durum === 'tamam' && t.tarih < bugun) return false;
    return t.atanan ? t.atanan.toLowerCase() === ben.toLowerCase() : (lider || p.bolumler.indexOf(t.bolum) !== -1);
  });
  var kutlama = '';
  if (p.dogum && p.dogum.slice(5) === bugun.slice(5)) kutlama = '🎂 Doğum günün kutlu olsun!';
  else if (p.iseGiris && p.iseGiris.slice(5) === bugun.slice(5) && p.iseGiris < bugun) kutlama = '🎉 Bizimle ' + ekipYilFarki(p.iseGiris, bugun) + '. yılın — iyi ki varsın!';
  return { status: 'ok', ben: ben, lider: lider, bolumler: p.bolumler, iceride: g.iceride, gunler: gunler, vardiya: vardiya,
    bugunPlan: ekipVardiyaGunde(vardiyalar, ben, bugun), izinHak: ekipIzinHak(p, izinler), izinler: benimIzin, duyurular: duyurular, gorevler: gorevler,
    kutlama: kutlama, izinTurleri: IZIN_TURLERI, bugun: bugun };
}

function ekipIzinTalep(ben, lider, p) {
  var kim = lider && p.personel ? ekipMetin(p.personel, 60) : ben;
  var tur = IZIN_TURLERI[p.tur] ? p.tur : '';
  if (!tur) throw new Error('İzin türünü seç');
  var bas = ekipTarihMetni(p.bas), bit = ekipTarihMetni(p.bit || p.bas);
  if (!bas || !bit || bit < bas) throw new Error('Tarihleri kontrol et (bitiş, başlangıçtan önce olamaz)');
  var gun = ekipIzinGun(tur, bas, bit);
  if (!gun) throw new Error('Seçilen aralıkta izin günü yok');
  var cakisan = ekipIzinler().filter(function (z) { return z.personel.toLowerCase() === kim.toLowerCase() && z.durum !== 'reddedildi' && z.durum !== 'iptal' && !(z.bit < bas || z.bas > bit); });
  if (cakisan.length) throw new Error('Bu tarihlerde zaten bir izin kaydı var (' + cakisan[0].bas + ' – ' + cakisan[0].bit + ')');
  var otomatik = lider && kim.toLowerCase() !== ben.toLowerCase(); // lider başkası için girerse onaylı
  var simdi = new Date(), id = ekipId('IZ');
  ekipSheet('Izinler').appendRow([id, kim, tur, bas, bit, gun, ekipMetin(p.aciklama, 300), otomatik ? 'onaylandi' : 'bekliyor', simdi,
    otomatik ? ben : '', otomatik ? simdi : '', otomatik ? 'Ekip Lideri girdi' : '']);
  gunlukYaz('mesai', ben, 'İzin ' + (otomatik ? 'girildi' : 'talebi') + ': ' + kim + ' · ' + IZIN_TURLERI[tur] + ' ' + bas + ' – ' + bit + ' (' + gun + ' gün)', false);
  return { id: id, gun: gun, durum: otomatik ? 'onaylandi' : 'bekliyor' };
}
function ekipIzinKarar(ben, p) {
  var karar = p.karar === 'onay' ? 'onaylandi' : (p.karar === 'red' ? 'reddedildi' : (p.karar === 'iptal' ? 'iptal' : ''));
  if (!karar) throw new Error('Karar geçersiz');
  var z = ekipIzinler().filter(function (x) { return x.id === String(p.id); })[0];
  if (!z) throw new Error('İzin kaydı bulunamadı');
  if (karar !== 'iptal' && z.durum !== 'bekliyor') throw new Error('Bu talep zaten karara bağlanmış');
  var sh = ekipSheet('Izinler');
  sh.getRange(z.satir, 8, 1, 5).setValues([[karar, sh.getRange(z.satir, 9).getValue(), ben, new Date(), ekipMetin(p.not, 200)]]);
  gunlukYaz('mesai', ben, 'İzin ' + karar + ': ' + z.personel + ' · ' + (IZIN_TURLERI[z.tur] || z.tur) + ' ' + z.bas + ' – ' + z.bit, false);
  return { durum: karar };
}

function ekipBolumKaydet(ben, liste) {
  var l;
  try { l = JSON.parse(liste || '[]'); } catch (e) { throw new Error('Bölüm listesi okunamadı'); }
  var temiz = [];
  (l || []).forEach(function (x) { x = ekipMetin(x, 40).replace(/,/g, ' '); if (x && temiz.indexOf(x) === -1) temiz.push(x); });
  var sh = ekipSheet('Bolumler');
  if (sh.getLastRow() >= 2) sh.getRange(2, 1, sh.getLastRow() - 1, 1).clearContent();
  if (temiz.length) sh.getRange(2, 1, temiz.length, 1).setValues(temiz.map(function (x) { return [x]; }));
  gunlukYaz('mesai', ben, 'Bölümler: ' + (temiz.join(', ') || '(boş)'), false);
  return { bolumler: temiz };
}
function ekipPersonelKaydet(ben, p) {
  var ad = ekipMetin(p.personel, 60);
  if (!ekipKullanicilar().some(function (u) { return u.ad.toLowerCase() === ad.toLowerCase(); })) throw new Error('Personel bulunamadı (Mesai yetkisi olan aktif kullanıcı olmalı)');
  var tanimli = ekipBolumler();
  var bolumler = ekipListe(p.bolumler).filter(function (b) { return tanimli.indexOf(b) !== -1; });
  var iseGiris = p.iseGiris ? ekipTarihMetni(p.iseGiris) : '', dogum = p.dogum ? ekipTarihMetni(p.dogum) : '';
  if (p.iseGiris && !iseGiris) throw new Error('İşe giriş tarihi geçersiz');
  if (p.dogum && !dogum) throw new Error('Doğum tarihi geçersiz');
  var satir = [ad, bolumler.join(', '), iseGiris, dogum, Number(p.izinDevri) || 0, ekipMetin(p.not, 200)];
  var mevcut = ekipPersonelBilgi()[ad.toLowerCase()];
  if (mevcut) ekipYazSatir('PersonelBilgi', mevcut.satir, satir); else ekipSheet('PersonelBilgi').appendRow(satir);
  return { personel: ad };
}
function ekipVardiyaKaydet(ben, p) {
  var hafta = ekipTarihMetni(p.hafta);
  if (!hafta || ekipHaftaGunu(hafta) !== 0) throw new Error('Hafta Pazartesi tarihi olmalı');
  var ad = ekipMetin(p.personel, 60);
  if (!ekipKullanicilar().some(function (u) { return u.ad.toLowerCase() === ad.toLowerCase(); })) throw new Error('Personel bulunamadı');
  var g;
  try { g = JSON.parse(p.gunler || '[]'); } catch (e) { throw new Error('Vardiya okunamadı'); }
  if (!Array.isArray(g) || g.length !== 7) throw new Error('Vardiya 7 gün olmalı');
  var norm = g.map(function (h, i) {
    var n = ekipVardiyaNormal(h);
    if (n === null) throw new Error(['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'][i] + ' geçersiz: "' + ekipMetin(h, 20) + '" — örnek: 09:00-18:00, İzin, boş');
    return n;
  });
  var satir = [hafta, ad].concat(norm).concat([ben, new Date()]);
  var mevcut = ekipVardiyalar()[hafta + '|' + ad.toLowerCase()];
  if (mevcut) ekipYazSatir('Vardiya', mevcut.satir, satir); else ekipSheet('Vardiya').appendRow(satir);
  return { gunler: norm };
}
function ekipDuzeltme(ben, p) {
  var ad = ekipMetin(p.personel, 60), gerekce = ekipMetin(p.gerekce, 200);
  if (!gerekce) throw new Error('Gerekçe yazmak zorunlu');
  if (p.iptalSatir) {
    var k = mesaiSatirlar().filter(function (x) { return x.satir === Number(p.iptalSatir) && x.personel.toLowerCase() === ad.toLowerCase(); })[0];
    if (!k) throw new Error('Kayıt bulunamadı');
    mesaiSheet().getRange(k.satir, 13).setValue('İPTAL (' + ben + ', ' + Utilities.formatDate(new Date(), mesaiTz(), 'yyyy-MM-dd HH:mm') + '): ' + gerekce + (k.not ? ' | önceki not: ' + k.not : ''));
    gunlukYaz('mesai', ben, 'Düzeltme — kayıt iptal: ' + ad + ' ' + mesaiTarih(k.zaman) + ' ' + mesaiSaat(k.zaman) + ' (' + gerekce + ')', false);
    return { iptal: true };
  }
  if (!ekipKullanicilar().some(function (u) { return u.ad.toLowerCase() === ad.toLowerCase(); })) throw new Error('Personel bulunamadı');
  var tip = p.tip === 'cikis' ? 'cikis' : (p.tip === 'giris' ? 'giris' : '');
  var t = ekipTarihMetni(p.tarih), dk = ekipDk(p.saat);
  if (!tip || !t || dk === null || dk >= 24 * 60) throw new Error('Tür, tarih ve saati kontrol et');
  var p2 = t.split('-').map(Number);
  // Türkiye saati (UTC+3) ile kayıt zamanı
  var zaman = new Date(Date.UTC(p2[0], p2[1] - 1, p2[2], Math.floor(dk / 60) - 3, dk % 60));
  if (zaman.getTime() > Date.now() + 60000) throw new Error('İleri bir saate kayıt eklenemez');
  mesaiSheet().appendRow([zaman, t, mesaiSaat(zaman), ad, tip, '', '', '', '', '', '', 'Ekip Lideri: ' + ben, 'DÜZELTME (' + ben + '): ' + gerekce]);
  gunlukYaz('mesai', ben, 'Düzeltme — ' + (tip === 'giris' ? 'giriş' : 'çıkış') + ' eklendi: ' + ad + ' ' + t + ' ' + mesaiSaat(zaman) + ' (' + gerekce + ')', false);
  return { eklendi: true };
}

function ekipDuyurular() {
  return ekipOku('Duyurular').map(function (r) {
    var hedef = String(r[3] || 'Herkes');
    return { satir: r.satir, id: String(r[0]), zaman: r[1] instanceof Date ? Utilities.formatDate(r[1], mesaiTz(), 'yyyy-MM-dd HH:mm') : String(r[1] || ''),
      yazan: String(r[2] || ''), hedef: hedef, hedefler: hedef === 'Herkes' ? [] : ekipListe(hedef), baslik: String(r[4] || ''), metin: String(r[5] || ''), okuyanlar: ekipListe(r[6]) };
  }).filter(function (d) { return d.id; }).reverse();
}
function ekipDuyuruEkle(ben, p) {
  var baslik = ekipMetin(p.baslik, 80), metin = String(p.metin || '').trim().substring(0, 1000);
  if (!baslik) throw new Error('Başlık boş olamaz');
  var hedefler = ekipListe(p.hedef).filter(function (b) { return ekipBolumler().indexOf(b) !== -1; });
  var id = ekipId('DY');
  ekipSheet('Duyurular').appendRow([id, new Date(), ben, hedefler.length ? hedefler.join(', ') : 'Herkes', baslik, metin, '']);
  return { id: id };
}
function ekipDuyuruOkudum(ben, id) {
  var d = ekipDuyurular().filter(function (x) { return x.id === String(id); })[0];
  if (!d) throw new Error('Duyuru bulunamadı');
  if (d.okuyanlar.indexOf(ben) === -1) { d.okuyanlar.push(ben); ekipSheet('Duyurular').getRange(d.satir, 7).setValue(d.okuyanlar.join(', ')); }
  return {};
}
function ekipGorevler() {
  return ekipOku('Gorevler').map(function (r) {
    return { satir: r.satir, id: String(r[0]), tarih: ekipTarihMetni(r[1]), bolum: String(r[2] || ''), gorev: String(r[3] || ''), atanan: String(r[4] || ''),
      olusturan: String(r[5] || ''), durum: String(r[6] || 'acik'), tamamlayan: String(r[7] || ''),
      tamamZaman: r[8] instanceof Date ? Utilities.formatDate(r[8], mesaiTz(), 'HH:mm') : String(r[8] || '') };
  }).filter(function (t) { return t.id && t.tarih; });
}
function ekipGorevEkle(ben, p) {
  var gorev = ekipMetin(p.gorev, 200), t = ekipTarihMetni(p.tarih) || ekipBugun();
  if (!gorev) throw new Error('Görev boş olamaz');
  var bolum = ekipMetin(p.bolum, 40), atanan = ekipMetin(p.atanan, 60);
  if (!bolum && !atanan) throw new Error('Bölüm ya da kişi seç');
  var id = ekipId('GV');
  ekipSheet('Gorevler').appendRow([id, t, bolum, gorev, atanan, ben, 'acik', '', '']);
  return { id: id };
}
function ekipGorevTamam(ben, lider, id) {
  var t = ekipGorevler().filter(function (x) { return x.id === String(id); })[0];
  if (!t) throw new Error('Görev bulunamadı');
  if (t.durum === 'tamam') return { zaten: true };
  if (!lider && t.atanan && t.atanan.toLowerCase() !== ben.toLowerCase()) throw new Error('Bu görev başkasına atanmış');
  ekipSheet('Gorevler').getRange(t.satir, 7, 1, 3).setValues([['tamam', ben, new Date()]]);
  return {};
}

// ---- Ekip Lideri ekranı: pano, personel, bölümler, bekleyen izinler, vardiya haftası ----
function ekipLider(p) {
  var bugun = ekipBugun(), simdiDk = ekipDk(Utilities.formatDate(new Date(), mesaiTz(), 'HH:mm'));
  var kullanicilar = ekipKullanicilar(), bilgi = ekipPersonelBilgi(), izinler = ekipIzinler(), vardiyalar = ekipVardiyalar();
  var hafta = ekipTarihMetni(p.hafta); if (!hafta) hafta = ekipPazartesi(bugun); hafta = ekipPazartesi(hafta);
  var kisiler = {}; mesaiSatirlar().forEach(function (k) { (kisiler[k.personel.toLowerCase()] = kisiler[k.personel.toLowerCase()] || []).push(k); });
  var personel = kullanicilar.map(function (u) {
    var b = ekipPersonel(u.ad, bilgi);
    var kayit = kisiler[u.ad.toLowerCase()] || [];
    var g = mesaiGunler(kayit.filter(function (k) { return k.zaman.getTime() >= Date.now() - 3 * 86400000; }));
    var bugunGun = g.gunler.filter(function (x) { return x.tarih === bugun; })[0];
    var plan = ekipVardiyaGunde(vardiyalar, u.ad, bugun), pv = ekipVardiyaCoz(plan), izin = ekipIzinGunde(izinler, u.ad, bugun);
    var durum, detay = '';
    if (g.iceride) { durum = 'iceride'; detay = g.iceride.giris + '\'den beri'; }
    else if (izin) { durum = 'izinde'; detay = IZIN_TURLERI[izin.tur] || izin.tur; }
    else if (bugunGun && bugunGun.araliklar.length) { durum = 'cikti'; detay = sureMetniSunucu(bugunGun.dakika) + ' çalıştı'; }
    else if (pv && simdiDk > pv.bas + 15) { durum = 'gelmedi'; detay = 'Vardiya ' + plan; }
    else if (pv) { durum = 'bekleniyor'; detay = 'Vardiya ' + plan; }
    else { durum = 'plansiz'; detay = /izin|tatil/i.test(plan) ? plan : 'Bugün vardiya yok'; }
    var gecDk = 0;
    if (pv && bugunGun && bugunGun.araliklar.length) { var ilk = ekipDk(bugunGun.araliklar[0].giris); if (ilk !== null && ilk - pv.bas > EKIP_GEC_TOLERANS_DK) gecDk = ilk - pv.bas; }
    var v = vardiyalar[hafta + '|' + u.ad.toLowerCase()];
    return { ad: u.ad, lider: u.lider, bolumler: b.bolumler, iseGiris: b.iseGiris, dogum: b.dogum, izinDevri: b.izinDevri, not: b.not,
      durum: durum, detay: detay, gecDk: gecDk, izinHak: ekipIzinHak(b, izinler), vardiya: v ? v.gunler : ['', '', '', '', '', '', ''] };
  });
  // Yaklaşan doğum günleri / iş yıldönümleri (7 gün)
  var kutlamalar = [];
  for (var i = 0; i <= 7; i++) {
    var t = ekipGunEkle(bugun, i);
    personel.forEach(function (x) {
      if (x.dogum && x.dogum.slice(5) === t.slice(5)) kutlamalar.push({ tarih: t, ad: x.ad, tur: '🎂 Doğum günü', gun: i });
      if (x.iseGiris && x.iseGiris.slice(5) === t.slice(5) && x.iseGiris < t) kutlamalar.push({ tarih: t, ad: x.ad, tur: '🎉 ' + ekipYilFarki(x.iseGiris, t) + '. iş yılı', gun: i });
    });
  }
  var gorevler = ekipGorevler().filter(function (t) { return t.tarih >= ekipGunEkle(bugun, -7); }).reverse();
  var duyurular = ekipDuyurular().slice(0, 20).map(function (d) { return { id: d.id, zaman: d.zaman, yazan: d.yazan, hedef: d.hedef, baslik: d.baslik, metin: d.metin, okuyanlar: d.okuyanlar }; });
  var bekleyen = izinler.filter(function (z) { return z.durum === 'bekliyor'; });
  var sonIzinler = izinler.filter(function (z) { return z.durum !== 'bekliyor'; }).reverse().slice(0, 40);
  return { status: 'ok', bugun: bugun, hafta: hafta, bolumler: ekipBolumler(), personel: personel, kutlamalar: kutlamalar,
    bekleyenIzin: bekleyen, sonIzinler: sonIzinler, gorevler: gorevler, duyurular: duyurular, izinTurleri: IZIN_TURLERI };
}
function sureMetniSunucu(dk) { dk = Math.round(dk || 0); return Math.floor(dk / 60) + ' sa ' + ('0' + dk % 60).slice(-2) + ' dk'; }

// ---- Aylık puantaj: gün gün plan/gerçek, geç/erken, izin; haftalık fazla mesai ----
function ekipPuantaj(p) {
  var ay = /^\d{4}-\d{2}$/.test(String(p.ay || '')) ? String(p.ay) : ekipBugun().slice(0, 7);
  var kullanicilar = ekipKullanicilar(), bilgi = ekipPersonelBilgi(), izinler = ekipIzinler(), vardiyalar = ekipVardiyalar();
  var kisiler = {}; mesaiSatirlar().forEach(function (k) { (kisiler[k.personel.toLowerCase()] = kisiler[k.personel.toLowerCase()] || []).push(k); });
  var ayBas = ay + '-01', aySon = ekipGunEkle(ekipGunEkle(ayBas, 32).slice(0, 8) + '01', -1);
  var bugun = ekipBugun();
  var sonuc = kullanicilar.map(function (u) {
    var g = mesaiGunler(kisiler[u.ad.toLowerCase()] || []);
    var gm = {}; g.gunler.forEach(function (x) { gm[x.tarih] = x; });
    var gunler = [], toplam = 0, gecToplam = 0, erkenToplam = 0, izinGun = 0, eksik = 0;
    for (var t = ayBas; t <= aySon && t <= bugun; t = ekipGunEkle(t, 1)) {
      var o = ekipGunOzeti(u.ad, t, gm[t], vardiyalar, izinler);
      if (!o.dakika && !o.plan && !o.izin && !o.araliklar.length) continue;
      gunler.push(o); toplam += o.dakika; gecToplam += o.gecDk; erkenToplam += o.erkenDk; if (o.izin) izinGun++; if (o.eksik) eksik++;
    }
    // Haftalık fazla mesai: Pzt–Paz toplamı 45 saati aşan kısım; haftayı Perşembesi bu ayda olan ay sayar.
    var haftalar = [], fazla = 0;
    for (var h = ekipPazartesi(ayBas); h <= aySon; h = ekipGunEkle(h, 7)) {
      var per = ekipGunEkle(h, 3); if (per.slice(0, 7) !== ay) continue;
      var dk = 0; for (var d = 0; d < 7; d++) { var x = gm[ekipGunEkle(h, d)]; if (x) dk += x.dakika; }
      var f = Math.max(0, dk - HAFTALIK_NORMAL_DK); fazla += f;
      haftalar.push({ hafta: h, dakika: dk, fazlaDk: f });
    }
    var b = ekipPersonel(u.ad, bilgi);
    return { personel: u.ad, bolumler: b.bolumler, gunler: gunler, toplamDakika: toplam, gecDk: gecToplam, erkenDk: erkenToplam, izinGun: izinGun,
      eksikGun: eksik, haftalar: haftalar, fazlaDk: fazla, calisilanGun: gunler.filter(function (x) { return x.dakika > 0; }).length };
  }).filter(function (x) { return x.gunler.length; });
  return { status: 'ok', ay: ay, kisiler: sonuc };
}


// ============================================================
// PLASİYER (saha satış) — ERP'YE HİÇBİR ŞEY YAZILMAZ.
// Siparişler, araçtan satışlar ve tahsilat notları Google Sheets'te durur:
//   PlasiyerBelge     : sipariş / araçtan satış (bir satır = bir belge, kalemler JSON)
//   PlasiyerTahsilat  : tahsilat notu (ERP'ye yazılmaz, sadece prim ve gün sonu için)
//   PlasiyerMusteri   : hangi müşteri hangi plasiyerin
//   PlasiyerOzelFiyat : müşteriye özel fiyat (yönetici girer)
// ERP'den sadece OKUNAN bilgiler: cari bakiyesi (Cari sekmesi), risk (vade_raporu),
// müşteriye son satış fiyatı ve ürünün tedarikçi/alış fiyatı (010_plasiyer.sql).
// Yetkiler: "plasiyer" (kullanır), "plasiyer_maliyet" (tedarikçi, alış fiyatı, kâr marjı),
// "plasiyer_yonetim" (ayarlar, müşteri atama, özel fiyat, iptal, herkesin raporu). Yönetici = hepsi.
// Tüm fiyatlar KDV DAHİL. Maliyet = katalogdaki son alış (KDV hariç) × (1 + KDV/100).
// Taban: fiyat, maliyetin "altYuzde" (yönetici ayarlar, varsayılan %10) altına inemez.
// ============================================================
var PLS_SEKME = {
  PlasiyerBelge: ['Id', 'Zaman', 'Tarih', 'Plasiyer', 'Tür', 'Cari Kodu', 'Cari Adı', 'Kalem', 'Toplam', 'Satırlar (JSON)', 'Not', 'Uyarı', 'Durum', 'İptal Eden', 'İptal Nedeni', 'İptal Zamanı', 'Cihaz Zamanı'],
  PlasiyerTahsilat: ['Id', 'Zaman', 'Tarih', 'Plasiyer', 'Cari Kodu', 'Cari Adı', 'Tutar', 'Yöntem', 'Not', 'Bağlı Belge', 'Durum', 'İptal Eden', 'İptal Nedeni', 'İptal Zamanı', 'Cihaz Zamanı'],
  PlasiyerMusteri: ['Cari Kodu', 'Cari Adı', 'Plasiyer', 'Zaman', 'Değiştiren'],
  PlasiyerOzelFiyat: ['Cari Kodu', 'Stok Kodu', 'Barkod', 'Ürün', 'Fiyat', 'Zaman', 'Giren'],
  SiparisHazirlik: ['Belge Id', 'Durum', 'Hazırlayan', 'Başlama', 'Bitiş', 'Hazırlanan (JSON)', 'Koli', 'Not', 'Teslim Alan', 'Teslim Zamanı', 'Teslim Eden', 'Güncelleme', 'Ek (JSON)']
};
var PLS_AYAR_OZELLIK = 'PLASIYER_AYAR';
var PLS_AYAR_VARSAYILAN = { altYuzde: 10, primSatis: 0, primTahsilat: 0, fiyatSerbest: true };
var PLS_YONTEMLER = { nakit: 'Nakit', kart: 'Kredi kartı', havale: 'Havale/EFT', cek: 'Çek', senet: 'Senet' };
var PLS_MAX_KALEM = 300;
var PLS_JSON_MAX = 45000;

var plsBaslikBakildi = {};
function plsSheet(ad) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(ad);
  if (!sh) {
    sh = ss.insertSheet(ad);
    sh.getRange(1, 1, 1, PLS_SEKME[ad].length).setValues([PLS_SEKME[ad]]);
    sh.setFrozenRows(1);
  } else if (!plsBaslikBakildi[ad]) {
    // Sonradan eklenen sütunların başlığı (ör. SiparisHazirlik 'Ek (JSON)') eski sekmeye yazılır.
    var n = PLS_SEKME[ad].length;
    if (sh.getLastColumn() < n) sh.getRange(1, 1, 1, n).setValues([PLS_SEKME[ad]]);
  }
  plsBaslikBakildi[ad] = true;
  return sh;
}
// Tutar sütunları sayı, diğerleri METİN yazılır (Sheets "2026-10-12"yi tarihe, "00123"ü sayıya çevirmesin).
var PLS_SAYI_SUTUN = { PlasiyerBelge: { 7: 1, 8: 1 }, PlasiyerTahsilat: { 6: 1 }, PlasiyerOzelFiyat: { 4: 1 }, PlasiyerMusteri: {}, SiparisHazirlik: { 6: 1 } }; // 0 tabanlı
function plsSatirYaz(ad, ilkSatir, satirlar) {
  if (!satirlar.length) return;
  var sh = plsSheet(ad), n = satirlar[0].length, ss = PLS_SAYI_SUTUN[ad] || {};
  var bicim = satirlar.map(function () { var b = []; for (var i = 0; i < n; i++) b.push(ss[i] ? '0.00' : '@'); return b; });
  sh.getRange(ilkSatir, 1, satirlar.length, n).setNumberFormats(bicim).setValues(satirlar);
}
function plsEkle(ad, satirlar) { if (satirlar.length) plsSatirYaz(ad, plsSheet(ad).getLastRow() + 1, satirlar); }
function plsOku(ad) {
  var sh = plsSheet(ad), n = PLS_SEKME[ad].length;
  if (sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, n).getValues().map(function (r, i) { r.satir = i + 2; return r; });
}
// ---- HIZ (build188): bütün sekmeyi okumadan hedefli okuma ----
// Tek bir sütunu okumak, ~17 sütunluk (içinde kalem JSON'u olan) satırların hepsini okumaktan kat kat hızlıdır.
function plsSutunOku(sh, sutun) { var n = sh.getLastRow(); return n < 2 ? [] : sh.getRange(2, sutun, n - 1, 1).getValues(); }
// Id ile tek satır: önce A sütunu, sonra yalnız o satır. sonuncu: aynı Id birden çoksa sonuncusu (harita okumasıyla aynı).
function plsSatirBul(ad, id, sonuncu) {
  id = String(id || ''); if (!id) return null;
  var sh = plsSheet(ad), a = plsSutunOku(sh, 1), bul = -1;
  if (sonuncu) { for (var i = a.length - 1; i >= 0; i--) if (String(a[i][0]) === id) { bul = i; break; } }
  else { for (var j = 0; j < a.length; j++) if (String(a[j][0]) === id) { bul = j; break; } }
  if (bul < 0) return null;
  var r = sh.getRange(bul + 2, 1, 1, PLS_SEKME[ad].length).getValues()[0]; r.satir = bul + 2;
  return r;
}
// Koşulu sağlayan İLK satırdan sona kadar okur (öncesindeki satırların hiçbiri koşulu sağlamaz — kayıp olmaz).
// Satırlar eklenme sırasında durduğu için "tarih >= X" gibi koşullarda eski satırlar hiç okunmaz.
function plsOkuDan(ad, sutun, kosul) {
  var sh = plsSheet(ad), n = PLS_SEKME[ad].length, s = plsSutunOku(sh, sutun), bas = -1;
  for (var i = 0; i < s.length; i++) if (kosul(s[i][0])) { bas = i; break; }
  if (bas < 0) return [];
  return sh.getRange(bas + 2, 1, s.length - bas, n).getValues().map(function (r, j) { r.satir = bas + j + 2; return r; });
}
// Tarih (3. sütun) >= bas olan canlı satırlar + gerekiyorsa arşiv (bas, arşiv sınırından eskiyse).
function plsOkuTarihten(ad, bas) {
  var canli = plsOkuDan(ad, 3, function (v) { return plsTarih(v) >= bas; });
  var arsiv = arsivOku(ad, bas); if (!arsiv.length) return canli;
  var var_ = {}; canli.forEach(function (r) { var_[String(r[0])] = 1; }); // yarıda kalan arşivleme: aynı kayıt iki yerde olabilir
  return arsiv.filter(function (r) { return plsTarih(r[2]) >= bas && !var_[String(r[0])]; }).concat(canli);
}

function plsMetin(v, n) { return String(v == null ? '' : v).replace(/[\r\n\t]+/g, ' ').trim().substring(0, n || 200); }
function plsSayi(v) { var n = Number(String(v == null ? '' : v).replace(',', '.')); return isFinite(n) ? n : 0; }
function plsYuvarla(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function plsTarih(v) {
  if (v instanceof Date) return Utilities.formatDate(v, mesaiTz(), 'yyyy-MM-dd');
  var s = String(v || '').trim();
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.substring(0, 10) : '';
}
function plsZamanMetni(d) { return Utilities.formatDate(d || new Date(), mesaiTz(), 'yyyy-MM-dd HH:mm:ss'); }

function plsAyar() {
  var a = {}; try { a = JSON.parse(PropertiesService.getScriptProperties().getProperty(PLS_AYAR_OZELLIK) || '{}') || {}; } catch (e) { a = {}; }
  var o = {};
  Object.keys(PLS_AYAR_VARSAYILAN).forEach(function (k) { o[k] = (a[k] === undefined || a[k] === null) ? PLS_AYAR_VARSAYILAN[k] : a[k]; });
  return o;
}

// Kimlik: geçiş döneminden bağımsız, HER ZAMAN giriş + yetki ister (fiyat, bakiye, maliyet içerir).
function plsKimlik(user, pass) {
  var a = kimlikOnbellek(user, pass);
  if (!a.ok) return { ok: false, kimlik: true, message: 'Giriş gerekli — çıkış yapıp tekrar giriş yap' };
  var yon = a.role === 'yonetici', p = a.permissions || [];
  var yonetim = yon || p.indexOf('plasiyer_yonetim') !== -1;
  var kullanir = yonetim || p.indexOf('plasiyer') !== -1;
  if (!kullanir) return { ok: false, message: 'Plasiyer yetkin yok — yöneticinden iste' };
  return { ok: true, ben: String(user || '').trim(), yonetim: yonetim, maliyet: yon || p.indexOf('plasiyer_maliyet') !== -1, stok: yon || p.indexOf('stok') !== -1 };
}

// Plasiyer kullanıcıları (şifreler okunmaz).
function plsKullanicilar() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Kullanicilar');
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, 5).getValues().filter(function (r) {
    var ad = String(r[0] || '').trim(); if (!ad) return false;
    if (String(r[4] || 'evet').trim().toLowerCase() === 'hayir') return false;
    var yetki = String(r[3] || '').split(',').map(function (x) { return x.trim(); });
    return yetki.indexOf('plasiyer') !== -1;
  }).map(function (r) { return String(r[0]).trim(); });
}

// Cari sekmesi: kod -> { ad, bakiye }
function plsCariHarita() {
  var m = {}, sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Cari');
  if (!sheet || sheet.getLastRow() < 2) return m;
  sheet.getRange(2, 1, sheet.getLastRow() - 1, 3).getValues().forEach(function (r) {
    var kod = String(r[1] || '').trim(); if (!kod) return;
    m[kod] = { ad: String(r[0] || ''), bakiye: r[2] === '' || r[2] === null ? null : plsSayi(r[2]) };
  });
  return m;
}
// Müşteri atamaları: kod -> { ad, plasiyer, satir }
function plsAtamalar() {
  var m = {};
  plsOku('PlasiyerMusteri').forEach(function (r) {
    var kod = String(r[0] || '').trim(); if (!kod) return;
    m[kod] = { ad: String(r[1] || ''), plasiyer: String(r[2] || '').trim(), satir: r.satir };
  });
  return m;
}
function plsBenimMi(atama, ben) { return !!atama && atama.plasiyer.toLowerCase() === String(ben || '').toLowerCase(); }

// Katalog: barkod -> { fiyat, kdv, af(KDV hariç son alış), kod, ad }
function plsKatalog() {
  var m = {}, sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Katalog');
  if (!sheet || sheet.getLastRow() < 2) return m;
  var gen = Math.min(sheet.getLastColumn(), KATALOG_BASLIK.length);
  sheet.getRange(2, 1, sheet.getLastRow() - 1, gen).getValues().forEach(function (r) {
    var b = String(r[1] || '').trim(); if (!b) return;
    m[b] = plsKatalogNesne(r, gen);
  });
  return m;
}
function plsKatalogNesne(r, gen) {
  return { ad: String(r[0] || ''), kod: String(r[2] || ''), fiyat: plsSayi(r[4]), kdv: plsSayi(r[5]), af: gen > 12 ? plsSayi(r[12]) : 0, an: gen > 13 ? plsSayi(r[13]) : 0 };
}
// Tek ürün: yalnız barkod sütunu + o satır (~20 bin satırın tamamı okunmaz). Aynı barkod çoksa sonuncusu.
function plsKatalogBir(barkod) {
  barkod = String(barkod || '').trim(); if (!barkod) return undefined;
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Katalog');
  if (!sheet || sheet.getLastRow() < 2) return undefined;
  var b = sheet.getRange(2, 2, sheet.getLastRow() - 1, 1).getValues();
  for (var i = b.length - 1; i >= 0; i--) {
    if (String(b[i][0] || '').trim() !== barkod) continue;
    var gen = Math.min(sheet.getLastColumn(), KATALOG_BASLIK.length);
    return plsKatalogNesne(sheet.getRange(i + 2, 1, 1, gen).getValues()[0], gen);
  }
  return undefined;
}
// KDV dahil maliyet ve taban (yoksa null).
// Maliyet = SON NET ALIŞ (tüm iskontolar düşülmüş, KDV dahil); yoksa ERP'nin son alış fiyatı × (1 + KDV).
function plsMaliyet(k) { return !k ? null : k.an > 0 ? plsYuvarla(k.an) : k.af > 0 ? plsYuvarla(k.af * (1 + (k.kdv || 0) / 100)) : null; }
function plsTaban(maliyet, ayar) { return maliyet ? plsYuvarla(maliyet * (1 - (Number(ayar.altYuzde) || 0) / 100)) : null; }

// Risk: vade_raporu('alacak') 20 dakika önbellekte. kod -> [açık, geçmiş, risk, seviye]
function plsRiskler() {
  var c = null, anahtar = 'pls_risk_v1';
  try { c = CacheService.getScriptCache(); var v = c.get(anahtar); if (v) return JSON.parse(v); } catch (e) { /* önbelleksiz */ }
  var ayar = dbAyar(); if (!ayar) return {};
  var m = {};
  try {
    var r = dbCagir(ayar, 'vade_raporu', { p_yon: 'alacak' });
    ((r && r.satirlar) || []).forEach(function (s) { m[String(s[0])] = [s[2], s[3], s[8], s[9]]; });
    var metin = JSON.stringify(m);
    if (c && metin.length < 95000) c.put(anahtar, metin, 1200);
  } catch (err) { gunlukYaz('veritabani', 'plasiyer risk', 'Sorgu başarısız: ' + err, true); }
  return m;
}

// Plasiyer / sipariş hazırlama yazmaları AYRI kilitle (belge kilidi) sıraya girer (build180).
// Eskiden sayım, katalog (ERP 15 dk'da bir ~20 bin ürün yazar), mal hareketi ile AYNI kilidi bekliyordu;
// katalog yazılırken "Sunucu meşgul" çıkıyordu. Bu işlemler yalnızca Plasiyer*/SiparisHazirlik sekmelerine
// yazar; plasiyer kaydı (POST) PlasiyerBelge'ye yalnızca SONA ekler, burada ise var olan satır güncellenir —
// birbirini bozmaz. Belge kilidi alınamazsa (bağlı olmayan proje) eskisi gibi genel kilit.
function plsYaz(fn) {
  var lock = null;
  try { lock = LockService.getDocumentLock(); } catch (e0) { lock = null; }
  if (!lock) lock = LockService.getScriptLock();
  try { lock.waitLock(25000); } catch (e) { throw new Error('Sunucu meşgul — birazdan tekrar dene'); }
  try { var r = fn(); r.status = r.status || 'ok'; return r; } finally { lock.releaseLock(); }
}

function plasiyerIstek(p, callback) {
  var a = String(p.action || '');
  try {
    var k = plsKimlik(p.user, p.pass);
    if (!k.ok) return outJson({ status: 'error', kimlik: !!k.kimlik, message: k.message }, callback);
    var yonetimGerek = function () { if (!k.yonetim) throw new Error('Bu işlem için Plasiyer Yönetimi yetkisi gerekir'); };
    if (a === 'plasiyer_veri') return outJson(plsVeri(k), callback);
    if (a === 'plasiyer_kontrol') return outJson(plsKontrol(p.ids), callback);
    if (a === 'plasiyer_son_fiyat') return outJson(plsSonFiyat(k, p.cariKod), callback);
    if (a === 'plasiyer_urun') return outJson(plsUrun(k, p.stokKodu, p.barkod), callback);
    if (a === 'plasiyer_oneri') return outJson(plsOneri(k, p), callback);
    if (a === 'plasiyer_risk') return outJson(plsRiskDetay(k, p.cariKod), callback);
    if (a === 'plasiyer_liste') return outJson(plsListe(k, p), callback);
    if (a === 'plasiyer_rapor') return outJson(plsRapor(k, p.ay), callback);
    if (a === 'plasiyer_iptal') return outJson(plsYaz(function () { return plsIptal(k, p); }), callback);
    if (a === 'plasiyer_fiyat_kontrol') return outJson(plsFiyatKontrol(k, p), callback);
    yonetimGerek();
    if (a === 'plasiyer_menu_kaydet') return outJson(plsYaz(function () { return plsMenuKaydet(k, p); }), callback);
    if (a === 'plasiyer_ayar_kaydet') return outJson(plsYaz(function () { return plsAyarKaydet(k, p); }), callback);
    if (a === 'plasiyer_musteri_ata') return outJson(plsYaz(function () { return plsMusteriAta(k, p); }), callback);
    if (a === 'plasiyer_ozel_kaydet') return outJson(plsYaz(function () { return plsOzelKaydet(k, p); }), callback);
    if (a === 'plasiyer_cariler') return outJson(plsCariler(), callback);
    return outJson({ status: 'error', message: 'Bilinmeyen işlem' }, callback);
  } catch (err) {
    var m = String(err && err.message || err);
    if (!/yetki|geçersiz|gir|seç|bulunamadı|zaten|olmalı|boş|meşgul|değil/i.test(m)) gunlukYaz('plasiyer', String(p.user || ''), a + ' hatası: ' + m, true);
    return outJson({ status: 'error', message: m }, callback);
  }
}

// ---- Açılış verisi: müşterilerim (bakiye, risk), özel fiyatlar, ayarlar ----
function plsVeri(k) {
  var cari = plsCariHarita(), atama = plsAtamalar(), risk = plsRiskler();
  var kodlar = Object.keys(atama).filter(function (kod) { return k.yonetim || plsBenimMi(atama[kod], k.ben); });
  var musteriler = kodlar.map(function (kod) {
    var c = cari[kod] || {}, r = risk[kod];
    return { kod: kod, ad: c.ad || atama[kod].ad, plasiyer: atama[kod].plasiyer, bakiye: c.bakiye === undefined ? null : c.bakiye,
      acik: r ? r[0] : null, gecmis: r ? r[1] : null, risk: r ? r[2] : null, seviye: r ? r[3] : '', erpteYok: !cari[kod] };
  }).sort(function (x, y) { return String(x.ad).localeCompare(String(y.ad), 'tr'); });
  var izinli = {}; kodlar.forEach(function (kod) { izinli[kod] = 1; });
  var ozel = {};
  plsOku('PlasiyerOzelFiyat').forEach(function (r) {
    var kod = String(r[0] || '').trim(); if (!izinli[kod]) return;
    var anahtar = String(r[1] || '').trim() || String(r[2] || '').trim(); if (!anahtar) return;
    (ozel[kod] = ozel[kod] || {})[anahtar] = [plsSayi(r[4]), String(r[3] || ''), plsTarih(r[5]), String(r[2] || '')];
  });
  var sonuc = { status: 'ok', ben: k.ben, yonetim: k.yonetim, maliyet: k.maliyet, stok: k.stok, ayar: plsAyar(), menu: plsMenu(), musteriler: musteriler, ozel: ozel,
    yontemler: PLS_YONTEMLER, bugun: ekipBugun(), riskVar: Object.keys(risk).length > 0 };
  if (k.yonetim) sonuc.plasiyerler = plsKullanicilar();
  // Teslim edilmemiş BEKLEYEN siparişler (depoda eksik çıkan kalemler), müşteri başına — yeni siparişte uyarı için.
  var hz = hzHarita(), bek = {};
  plsOkuDan('PlasiyerBelge', 5, function (v) { return String(v) === 'bekleyen'; }).forEach(function (r) {
    if (String(r[4]) !== 'bekleyen' || String(r[12]) === 'iptal' || !izinli[String(r[5])]) return;
    var h = hz[String(r[0])]; if (h && h.durum === 'teslim') return;
    var kl = []; try { kl = JSON.parse(String(r[9] || '[]')); } catch (e) { kl = []; }
    (bek[String(r[5])] = bek[String(r[5])] || []).push({ id: String(r[0]), tarih: plsTarih(r[2]), durum: h ? h.durum : 'bekliyor',
      satirlar: kl.map(function (x) { return [x.b, x.a, x.m]; }) });
  });
  sonuc.bekleyen = bek;
  return sonuc;
}

// ---- Telefon gönderdiği kayıtların sunucuda olup olmadığını sorar ----
function plsKontrol(ids) {
  var istenen = {};
  String(ids || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 200).forEach(function (x) { istenen[x] = 1; });
  var bulunan = [];
  ['PlasiyerBelge', 'PlasiyerTahsilat'].forEach(function (ad) {
    var sh = plsSheet(ad); if (sh.getLastRow() < 2) return;
    sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().forEach(function (r) { var id = String(r[0] || ''); if (istenen[id]) bulunan.push(id); });
  });
  return { status: 'ok', bulunan: bulunan };
}

// ---- POST: telefonun kuyruğundaki kayıtlar (belge + tahsilat). Aynı Id tekrar gelirse atlanır. ----
// doPostIsle kilidi altında çağrılır.
function plsKayitKaydet(kayitlar, k) {
  if (!Array.isArray(kayitlar) || !kayitlar.length) return jsonCikti({ status: 'ok', sonuc: {} });
  var ayar = plsAyar(), katalog = null, atama = plsAtamalar(), sonuc = {};
  var mevcut = {};
  ['PlasiyerBelge', 'PlasiyerTahsilat'].forEach(function (ad) {
    var sh = plsSheet(ad); if (sh.getLastRow() < 2) return;
    sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().forEach(function (r) { mevcut[String(r[0] || '')] = 1; });
  });
  var simdi = new Date(), simdiMetin = plsZamanMetni(simdi), bugun = ekipBugun();
  var belgeSatir = [], tahsilatSatir = [];
  kayitlar.slice(0, 50).forEach(function (x) {
    var id = plsMetin(x && x.id, 60);
    if (!/^[A-Za-z0-9_-]{8,60}$/.test(id)) return;
    if (mevcut[id]) { sonuc[id] = 'zaten'; return; }
    var cariKod = plsMetin(x.cariKod, 80), cariAd = plsMetin(x.cariAd, 150);
    if (!cariKod) { sonuc[id] = 'hata: müşteri yok'; return; }
    var uyarilar = [];
    if (!k.yonetim && !plsBenimMi(atama[cariKod], k.ben)) uyarilar.push('müşteri bu plasiyere atanmış değil');
    // Prim müşterinin PLASİYERİNE yazılır: yönetici atanmış müşteriye girerse kayıt plasiyerin adına,
    // girenin adı uyarı/not alanına düşer. Atanmamış müşteride giren kişinin adına.
    var sahip = k.ben;
    if (k.yonetim && atama[cariKod] && atama[cariKod].plasiyer && atama[cariKod].plasiyer.toLowerCase() !== k.ben.toLowerCase()) {
      sahip = atama[cariKod].plasiyer; uyarilar.push('giren: ' + k.ben);
    }
    // Tarih: telefonda kaydın girildiği an (internetsiz girilen kayıt kendi gününe yazılsın).
    // Telefon saati ileri ya da 7 günden eski ise sunucu günü kullanılır ve uyarı düşülür.
    var cz = new Date(String(x.cz || '')), tarih = bugun;
    if (isNaN(cz.getTime())) uyarilar.push('telefon zamanı okunamadı');
    else if (cz.getTime() > simdi.getTime() + 10 * 60000) uyarilar.push('telefon saati ileri (' + plsZamanMetni(cz) + ')');
    else if (cz.getTime() < simdi.getTime() - 7 * 86400000) uyarilar.push('7 günden eski kayıt (' + plsZamanMetni(cz) + ')');
    else tarih = Utilities.formatDate(cz, mesaiTz(), 'yyyy-MM-dd');
    var czMetin = isNaN(cz.getTime()) ? '' : plsZamanMetni(cz);

    if (x.tur === 'tahsilat') {
      var tutar = plsYuvarla(plsSayi(x.tutar));
      if (!(tutar > 0) || tutar > 100000000) { sonuc[id] = 'hata: tutar geçersiz'; return; }
      var yontem = PLS_YONTEMLER[x.yontem] ? x.yontem : 'nakit';
      tahsilatSatir.push([id, simdiMetin, tarih, sahip, cariKod, cariAd, tutar, yontem, plsMetin(x.not, 300) + (uyarilar.length ? ' ⚠️ ' + uyarilar.join('; ') : ''),
        plsMetin(x.bagli, 60), 'aktif', '', '', '', czMetin]);
      mevcut[id] = 1; sonuc[id] = 'ok'; return;
    }
    if (x.tur !== 'belge') { sonuc[id] = 'hata: bilinmeyen tür'; return; }
    var cesit = x.cesit === 'arac' ? 'arac' : 'siparis';
    if (!katalog) katalog = plsKatalog();
    var kalemler = [], toplam = 0, tabanAlti = 0;
    (Array.isArray(x.satirlar) ? x.satirlar : []).slice(0, PLS_MAX_KALEM).forEach(function (s) {
      var m = plsSayi(s.m), f = plsYuvarla(plsSayi(s.f));
      if (!(m > 0) || f < 0) return;
      var b = plsMetin(s.b, 60), kat = katalog[b];
      var kalem = { b: b, k: plsMetin(s.k, 60) || (kat ? kat.kod : ''), a: plsMetin(s.a, 150) || (kat ? kat.ad : ''), m: m, f: f,
        lf: kat ? kat.fiyat : plsYuvarla(plsSayi(s.lf)), kdv: kat ? kat.kdv : plsSayi(s.kdv) };
      if (s.of) kalem.of = plsYuvarla(plsSayi(s.of));
      if (s.sf) kalem.sf = plsYuvarla(plsSayi(s.sf));
      if (s.n) kalem.n = plsMetin(s.n, 150);   // ürün notu (depo ve sevk fişinde görünür)
      // Taban denetimi SUNUCUDA da yapılır (telefon eski katalogla çalışmış olabilir). Kayıt REDDEDİLMEZ
      // (sahadaki sipariş kaybolmasın), satır ve belge işaretlenir; yönetici görür.
      var mal = plsMaliyet(kat), taban = plsTaban(mal, ayar);
      if (mal) kalem.mal = mal;
      if (taban && f < taban - 0.005) { kalem.taban = taban; tabanAlti++; }
      kalemler.push(kalem); toplam += m * f;
    });
    if (!kalemler.length) { sonuc[id] = 'hata: kalem yok'; return; }
    if (tabanAlti) uyarilar.push(tabanAlti + ' kalem taban fiyatın altında');
    var json = JSON.stringify(kalemler);
    if (json.length > PLS_JSON_MAX) { sonuc[id] = 'hata: belge çok büyük'; return; }
    belgeSatir.push([id, simdiMetin, tarih, sahip, cesit, cariKod, cariAd, kalemler.length, plsYuvarla(toplam), json, plsMetin(x.not, 300),
      uyarilar.join('; '), 'aktif', '', '', '', czMetin]);
    mevcut[id] = 1; sonuc[id] = 'ok';
  });
  plsEkle('PlasiyerBelge', belgeSatir);
  plsEkle('PlasiyerTahsilat', tahsilatSatir);
  return jsonCikti({ status: 'ok', sonuc: sonuc });
}

// ---- Müşteriye son satış fiyatları (ERP) ----
function plsSonFiyat(k, cariKod) {
  cariKod = plsMetin(cariKod, 80);
  if (!cariKod) throw new Error('Müşteri seç');
  if (!k.yonetim && !plsBenimMi(plsAtamalar()[cariKod], k.ben)) throw new Error('Bu müşteri sana atanmış değil');
  var ayar = dbAyar(); if (!ayar) return { status: 'ok', satirlar: [], dbYok: true };
  try {
    var r = dbCagir(ayar, 'plasiyer_son_fiyat', { p_cari_kod: cariKod, p_gun: 365 });
    if (!r || r.status !== 'ok') throw new Error((r && r.message) || 'cevap yok');
    // Öneri fiyatı: EN SON alış × bu müşteriye bu üründe ortalama satış oranı (013_oneri_fiyat.sql).
    // Telefona yalnızca öneri gider; oran ve alış fiyatı SADECE maliyet yetkilisine.
    r.satirlar = (r.satirlar || []).map(function (x) {
      var y = x.slice(0, 8), oran = Number(x[8]) || 0, alis = Number(x[9]) || 0;
      y[8] = (oran > 0 && alis > 0) ? plsOneriYuvarla(alis * oran) : null;
      y[9] = y[8] ? 'urun' : '';
      if (k.maliyet) { y[10] = oran || null; y[11] = alis || null; y[12] = Number(x[10]) || 0; }
      return y;
    });
    var genel = Number(r.genelOran) || 0;
    if (k.maliyet) r.genelOran = genel || null; else delete r.genelOran;
    try { CacheService.getScriptCache().put('pls_genel_oran_' + cariKod, String(genel), 21600); } catch (e) { /* önbelleksiz */ }
    return r;
  } catch (err) {
    gunlukYaz('veritabani', 'plasiyer son fiyat', 'Sorgu başarısız: ' + err, true);
    return { status: 'error', message: 'Son satış fiyatları alınamadı — biraz sonra tekrar dene' };
  }
}

// Öneri fiyatı kuruşu yukarı, 10 kuruşa yuvarlanır (kâr oranı aşağı kaçmasın).
function plsOneriYuvarla(n) { return Math.ceil(n * 10 - 1e-6) / 10; }

// Müşteriye HİÇ satılmamış ürün: müşterinin genel oranı (ürün oranlarının ortancası) × güncel alış.
function plsOneri(k, p) {
  var cariKod = plsMetin(p.cariKod, 80), stokKodu = plsMetin(p.stokKodu, 60), barkod = plsMetin(p.barkod, 60);
  if (!cariKod || (!stokKodu && !barkod)) throw new Error('Müşteri ve ürün seç');
  if (!k.yonetim && !plsBenimMi(plsAtamalar()[cariKod], k.ben)) throw new Error('Bu müşteri sana atanmış değil');
  var ayar = dbAyar(); if (!ayar) return { status: 'ok', oneri: null };
  var genel = null;
  try { var c = CacheService.getScriptCache().get('pls_genel_oran_' + cariKod); if (c !== null && c !== undefined) genel = Number(c) || 0; } catch (e) { /* önbelleksiz */ }
  try {
    if (genel === null) { var r = dbCagir(ayar, 'plasiyer_son_fiyat', { p_cari_kod: cariKod, p_gun: 365 }); genel = Number(r && r.genelOran) || 0; }
    if (!genel) return { status: 'ok', oneri: null };
    var a = dbCagir(ayar, 'plasiyer_guncel_alis', { p_stok_kodu: stokKodu, p_barkod: barkod });
    var alis = Number(a && a.alis) || 0;
    if (!alis) return { status: 'ok', oneri: null };
    var sonuc = { status: 'ok', oneri: plsOneriYuvarla(alis * genel), tur: 'genel' };
    if (k.maliyet) { sonuc.oran = genel; sonuc.alis = alis; }
    return sonuc;
  } catch (err) {
    return { status: 'ok', oneri: null };
  }
}

// ---- Ürün: tedarikçi, alış fiyatı, kâr marjı (yalnızca maliyet yetkisi) ----
function plsUrun(k, stokKodu, barkod) {
  if (!k.maliyet) throw new Error('Maliyet bilgisi yetkin yok');
  stokKodu = plsMetin(stokKodu, 60); barkod = plsMetin(barkod, 60);
  if (!stokKodu && !barkod) throw new Error('Ürün seç');
  var kat = plsKatalogBir(barkod) || null, ayar = plsAyar();
  var mal = plsMaliyet(kat);
  var sonuc = { status: 'ok', fiyat: kat ? kat.fiyat : null, kdv: kat ? kat.kdv : null, alisKdvHaric: kat && kat.af ? kat.af : null,
    maliyet: mal, taban: plsTaban(mal, ayar), alislar: [], tedarikciler: [] };
  var db = dbAyar();
  if (db) {
    try {
      var r = dbCagir(db, 'plasiyer_urun_alis', { p_stok_kodu: stokKodu, p_barkod: barkod, p_limit: 8 });
      if (r && r.status === 'ok') {
        var cari = null;
        var ad = function (kod, ad0) { if (ad0) return ad0; if (!cari) cari = plsCariHarita(); return (cari[kod] && cari[kod].ad) || kod; };
        sonuc.alislar = (r.alislar || []).map(function (s) { s[2] = ad(s[1], s[2]); return s; });
        sonuc.tedarikciler = (r.tedarikciler || []).map(function (s) { s[1] = ad(s[0], s[1]); return s; });
        if (r.sonNet !== undefined && r.sonNet !== null) sonuc.sonNet = Number(r.sonNet); // son NET alış (iskontolar düşülmüş, KDV dahil) — 011_net_fiyat.sql
      }
    } catch (err) { sonuc.dbHata = 'Alış geçmişi alınamadı'; gunlukYaz('veritabani', 'plasiyer ürün', 'Sorgu başarısız: ' + err, true); }
  } else sonuc.dbYok = true;
  return sonuc;
}

// ---- Fiyat taban kontrolü — maliyeti GÖSTERMEDEN (maliyet yetkisi olmayan plasiyer için) ----
// Dönüş yalnızca uygun / uygun değil. Deneme-yanılma ile tabanı bulmayı zorlaştırmak için
// kullanıcı başına 10 dakikada en fazla 40 soru.
function plsFiyatKontrol(k, p) {
  var barkod = plsMetin(p.barkod, 60), fiyat = plsYuvarla(plsSayi(p.fiyat));
  if (!barkod || !(fiyat > 0)) throw new Error('Ürün ve fiyat gir');
  if (!k.maliyet) {
    var c = CacheService.getScriptCache(), ck = 'pls_fk_' + k.ben.toLowerCase(), n = Number(c.get(ck) || 0);
    if (n >= 40) {
      guvenlikNot('plasiyer', 'fiyat kontrol', k.ben + ': 10 dakikada 40\'tan fazla fiyat denemesi', true);
      throw new Error('Çok fazla fiyat denemesi — biraz sonra tekrar dene');
    }
    c.put(ck, String(n + 1), 600);
  }
  var kat = plsKatalogBir(barkod), taban = plsTaban(plsMaliyet(kat), plsAyar());
  var uygun = !taban || fiyat >= taban - 0.005;
  var sonuc = { status: 'ok', uygun: uygun };
  if (k.maliyet && taban) sonuc.taban = taban;
  return sonuc;
}

// ---- Müşterinin risk ayrıntısı (nedenleri) ----
function plsRiskDetay(k, cariKod) {
  cariKod = plsMetin(cariKod, 80);
  if (!cariKod) throw new Error('Müşteri seç');
  if (!k.yonetim && !plsBenimMi(plsAtamalar()[cariKod], k.ben)) throw new Error('Bu müşteri sana atanmış değil');
  var ayar = dbAyar(); if (!ayar) return { status: 'ok', dbYok: true };
  try { var r = dbCagir(ayar, 'cari_odeme', { p_cari_kod: cariKod }); delete r.kapanan; return r; }
  catch (err) { return { status: 'error', message: 'Risk bilgisi alınamadı — biraz sonra tekrar dene' }; }
}

// Satırı istemciye giden nesneye çevirir.
function plsBelgeNesne(r, maliyetGorur) {
  var kalemler = []; try { kalemler = JSON.parse(String(r[9] || '[]')); } catch (e) { kalemler = []; }
  // Maliyet yetkisi yoksa satırdaki maliyet ve taban DEĞERİ gönderilmez (sadece "taban altı" işareti).
  if (!maliyetGorur) kalemler.forEach(function (s) { delete s.mal; if (s.taban) s.taban = true; });
  return { id: String(r[0]), zaman: String(r[1]), tarih: plsTarih(r[2]), plasiyer: String(r[3]), cesit: String(r[4]), cariKod: String(r[5]), cariAd: String(r[6]),
    kalem: Number(r[7]) || 0, toplam: plsSayi(r[8]), satirlar: kalemler, not: String(r[10] || ''), uyari: String(r[11] || ''), durum: String(r[12] || 'aktif'),
    iptalEden: String(r[13] || ''), iptalNeden: String(r[14] || ''), iptalZaman: String(r[15] || ''), cihazZaman: String(r[16] || '') };
}
function plsTahsilatNesne(r) {
  return { id: String(r[0]), zaman: String(r[1]), tarih: plsTarih(r[2]), plasiyer: String(r[3]), cariKod: String(r[4]), cariAd: String(r[5]),
    tutar: plsSayi(r[6]), yontem: String(r[7]), not: String(r[8] || ''), bagli: String(r[9] || ''), durum: String(r[10] || 'aktif'),
    iptalEden: String(r[11] || ''), iptalNeden: String(r[12] || ''), iptalZaman: String(r[13] || ''), cihazZaman: String(r[14] || '') };
}

// ---- Kayıt listesi (gün sonu, geçmiş, yöneticinin iptal ekranı) ----
// Plasiyer sadece kendininkini görür. En fazla 62 gün.
function plsListe(k, p) {
  var bugun = ekipBugun();
  var bas = /^\d{4}-\d{2}-\d{2}$/.test(String(p.bas || '')) ? String(p.bas) : bugun;
  var bit = /^\d{4}-\d{2}-\d{2}$/.test(String(p.bit || '')) ? String(p.bit) : bas;
  if (bit < bas) { var t = bas; bas = bit; bit = t; }
  if (ekipGunEkle(bas, 62) < bit) throw new Error('En fazla 62 günlük liste alınabilir');
  var kim = k.yonetim ? String(p.kim || '').trim().toLowerCase() : k.ben.toLowerCase();
  var uygun = function (tarih, pls) { return tarih >= bas && tarih <= bit && (!kim || String(pls).trim().toLowerCase() === kim); };
  var belgeler = plsOkuTarihten('PlasiyerBelge', bas).filter(function (r) { return uygun(plsTarih(r[2]), r[3]); }).map(function (r) { return plsBelgeNesne(r, k.maliyet); });
  var hz = hzHarita(bas);
  belgeler.forEach(function (b) { var h = hz[b.id]; if (b.cesit === 'siparis' || b.cesit === 'bekleyen') b.hazirlik = h ? hzOzet(h, b) : { durum: 'bekliyor' }; });
  var tahsilatlar = plsOkuTarihten('PlasiyerTahsilat', bas).filter(function (r) { return uygun(plsTarih(r[2]), r[3]); }).map(plsTahsilatNesne);
  belgeler.sort(function (x, y) { return x.zaman < y.zaman ? 1 : -1; });
  tahsilatlar.sort(function (x, y) { return x.zaman < y.zaman ? 1 : -1; });
  return { status: 'ok', bas: bas, bit: bit, kim: kim, belgeler: belgeler, tahsilatlar: tahsilatlar, ayar: plsAyar() };
}

// ---- Ay sonu prim raporu: iptal edilmemiş belge ve tahsilat notlarından ----
function plsRapor(k, ay) {
  ay = /^\d{4}-\d{2}$/.test(String(ay || '')) ? String(ay) : ekipBugun().slice(0, 7);
  var ayar = plsAyar(), kisiler = {};
  var kisi = function (ad) {
    var a = String(ad || '').trim(), key = a.toLowerCase();
    return kisiler[key] = kisiler[key] || { plasiyer: a, siparis: 0, siparisAdet: 0, arac: 0, aracAdet: 0, tahsilat: 0, tahsilatAdet: 0,
      yontem: {}, iptalAdet: 0, iptalTutar: 0, tabanUyari: 0, musteri: {} };
  };
  var izinli = function (ad) { return k.yonetim || String(ad || '').trim().toLowerCase() === k.ben.toLowerCase(); };
  plsOkuTarihten('PlasiyerBelge', ay + '-01').forEach(function (r) {
    if (plsTarih(r[2]).slice(0, 7) !== ay || !izinli(r[3])) return;
    var o = kisi(r[3]), tutar = plsSayi(r[8]);
    if (String(r[12]) === 'iptal') { o.iptalAdet++; o.iptalTutar += tutar; return; }
    if (String(r[4]) === 'bekleyen') { o.bekleyenAdet = (o.bekleyenAdet || 0) + 1; return; } // asıl sipariş primde zaten sayıldı
    if (String(r[4]) === 'arac') { o.arac += tutar; o.aracAdet++; } else { o.siparis += tutar; o.siparisAdet++; }
    if (/taban/.test(String(r[11] || ''))) o.tabanUyari++;
    o.musteri[String(r[5])] = 1;
  });
  plsOkuTarihten('PlasiyerTahsilat', ay + '-01').forEach(function (r) {
    if (plsTarih(r[2]).slice(0, 7) !== ay || !izinli(r[3])) return;
    var o = kisi(r[3]), tutar = plsSayi(r[6]);
    if (String(r[10]) === 'iptal') { o.iptalAdet++; return; }
    o.tahsilat += tutar; o.tahsilatAdet++;
    var y = String(r[7] || 'nakit'); o.yontem[y] = plsYuvarla((o.yontem[y] || 0) + tutar);
  });
  if (!k.yonetim) kisi(k.ben);
  var liste = Object.keys(kisiler).map(function (key) {
    var o = kisiler[key];
    o.satis = plsYuvarla(o.siparis + o.arac);
    o.siparis = plsYuvarla(o.siparis); o.arac = plsYuvarla(o.arac); o.tahsilat = plsYuvarla(o.tahsilat); o.iptalTutar = plsYuvarla(o.iptalTutar);
    o.primSatis = plsYuvarla(o.satis * (Number(ayar.primSatis) || 0) / 100);
    o.primTahsilat = plsYuvarla(o.tahsilat * (Number(ayar.primTahsilat) || 0) / 100);
    o.prim = plsYuvarla(o.primSatis + o.primTahsilat);
    o.musteriAdet = Object.keys(o.musteri).length; delete o.musteri;
    return o;
  }).sort(function (x, y) { return y.satis - x.satis; });
  return { status: 'ok', ay: ay, ayar: ayar, kisiler: liste, olusturma: plsZamanMetni() };
}

// ---- İptal işareti: yönetici her kaydı; plasiyer yalnız kendi kaydını, kayıt günü ----
// geri=1 ile iptal kaldırılır (yalnız yönetici). Kayıt SİLİNMEZ.
function plsIptal(k, p) {
  var id = plsMetin(p.id, 60), tur = p.tur === 'tahsilat' ? 'PlasiyerTahsilat' : 'PlasiyerBelge';
  if (!id) throw new Error('Kayıt seç');
  var geri = String(p.geri || '') === '1';
  var neden = plsMetin(p.neden, 200);
  var sutun = tur === 'PlasiyerBelge' ? { durum: 13, pls: 4, tarih: 3 } : { durum: 11, pls: 4, tarih: 3 }; // 1 tabanlı
  var sh = plsSheet(tur), hedef = plsSatirBul(tur, id);
  if (!hedef) throw new Error('Kayıt bulunamadı' + (arsivSinir() ? ' (2 aydan eski kayıtlar arşivdedir, iptal edilemez)' : ''));
  var kendi = String(hedef[sutun.pls - 1]).trim().toLowerCase() === k.ben.toLowerCase();
  if (!k.yonetim) {
    if (geri) throw new Error('İptali yalnızca yönetici geri alır');
    if (!kendi) throw new Error('Başkasının kaydını iptal etme yetkin yok');
    var bekleyenMi = tur === 'PlasiyerBelge' && String(hedef[4]) === 'bekleyen';
    if (!bekleyenMi && plsTarih(hedef[sutun.tarih - 1]) !== ekipBugun()) throw new Error('Geçmiş günün kaydını yalnızca yönetici iptal eder');
  }
  if (!geri && !neden) throw new Error('İptal nedenini yaz');
  // Depo hazırlamaya başladıysa siparişi yalnızca yönetim iptal eder (depo ekranında kırmızı görünür).
  if (!geri && !k.yonetim && tur === 'PlasiyerBelge') {
    var hzk = hzKayit(id);
    if (hzk && hzk.durum !== 'bekliyor') throw new Error('Depo bu siparişi hazırlamaya başladı — iptal için yöneticine söyle');
  }
  var deger = geri ? ['aktif', '', '', ''] : ['iptal', k.ben, neden, plsZamanMetni()];
  sh.getRange(hedef.satir, sutun.durum, 1, 4).setNumberFormat('@').setValues([deger]);
  // Araçtan satışın PEŞİN tahsilat notu belgeye bağlıdır: belgeyle birlikte iptal edilir / geri alınır.
  var bagli = 0;
  if (tur === 'PlasiyerBelge') {
    var th = plsSheet('PlasiyerTahsilat');
    plsOku('PlasiyerTahsilat').forEach(function (r) {
      if (String(r[9]) !== id) return;
      if (geri ? String(r[10]) !== 'iptal' : String(r[10]) === 'iptal') return;
      th.getRange(r.satir, 11, 1, 4).setNumberFormat('@').setValues([geri ? deger : ['iptal', k.ben, 'Bağlı belge iptal: ' + neden, deger[3]]]);
      bagli++;
    });
  }
  gunlukYaz('plasiyer', k.ben, (geri ? 'İptal geri alındı: ' : 'İptal: ') + (tur === 'PlasiyerBelge' ? 'belge ' : 'tahsilat ') + id + (neden ? ' — ' + neden : '') + (bagli ? ' (+' + bagli + ' bağlı tahsilat)' : ''), false);
  return { durum: deger[0], bagli: bagli };
}

// Düğün / Mevlüt menü oranları (yönetim değiştirir): { oran: { 'yemek.malzeme': kişi başı g/ml/adet }, pay: % }.
var PLS_MENU_OZELLIK = 'PLASIYER_MENU';
function plsMenu() { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty(PLS_MENU_OZELLIK) || '{}') || {}; } catch (e) { return {}; } }
function plsMenuKaydet(k, p) {
  var g = {}; try { g = JSON.parse(String(p.menu || '{}')) || {}; } catch (e) { throw new Error('Menü okunamadı'); }
  var oran = {}, n = 0;
  Object.keys(g.oran || {}).forEach(function (a) {
    if (++n > 400 || !/^[a-z0-9_.]{3,80}$/.test(a)) return;
    var v = plsSayi(g.oran[a]); if (v >= 0 && v <= 5000) oran[a] = Math.round(v * 1000) / 1000;
  });
  var pay = plsSayi(g.pay); if (!(pay >= 0 && pay <= 50)) pay = 5;
  var menu = { oran: oran, pay: pay, zaman: plsZamanMetni(), kim: k.ben };
  PropertiesService.getScriptProperties().setProperty(PLS_MENU_OZELLIK, JSON.stringify(menu));
  return { status: 'ok', menu: menu };
}
function plsAyarKaydet(k, p) {
  var a = plsAyar();
  var sinirli = function (v, en, ek) { var n = plsSayi(v); if (!(n >= en && n <= ek)) throw new Error('Ayar değeri geçersiz: ' + v); return Math.round(n * 100) / 100; };
  if (p.altYuzde !== undefined) a.altYuzde = sinirli(p.altYuzde, 0, 100);
  if (p.primSatis !== undefined) a.primSatis = sinirli(p.primSatis, 0, 50);
  if (p.primTahsilat !== undefined) a.primTahsilat = sinirli(p.primTahsilat, 0, 50);
  if (p.fiyatSerbest !== undefined) a.fiyatSerbest = String(p.fiyatSerbest) === '1';
  PropertiesService.getScriptProperties().setProperty(PLS_AYAR_OZELLIK, JSON.stringify(a));
  gunlukYaz('plasiyer', k.ben, 'Ayar: taban %' + a.altYuzde + ' altı, prim satış %' + a.primSatis + ', tahsilat %' + a.primTahsilat + ', fiyat ' + (a.fiyatSerbest ? 'serbest' : 'sabit'), false);
  return { ayar: a };
}

// Bir müşteriyi bir plasiyere ata (plasiyer boş = atamayı kaldır).
function plsMusteriAta(k, p) {
  var kod = plsMetin(p.cariKod, 80), pls = plsMetin(p.plasiyer, 80);
  if (!kod) throw new Error('Müşteri seç');
  var cari = plsCariHarita();
  var ad = (cari[kod] && cari[kod].ad) || plsMetin(p.cariAd, 150);
  if (!cari[kod] && !ad) throw new Error('Müşteri ERP cari listesinde bulunamadı');
  if (pls && plsKullanicilar().map(function (x) { return x.toLowerCase(); }).indexOf(pls.toLowerCase()) === -1) throw new Error('Plasiyer bulunamadı — kullanıcıya "Plasiyer" yetkisi ver');
  var atama = plsAtamalar(), sh = plsSheet('PlasiyerMusteri'), satir = [kod, ad, pls, plsZamanMetni(), k.ben];
  if (atama[kod]) {
    if (!pls) sh.deleteRow(atama[kod].satir);
    else plsSatirYaz('PlasiyerMusteri', atama[kod].satir, [satir]);
  } else if (pls) plsEkle('PlasiyerMusteri', [satir]);
  return { cariKod: kod, plasiyer: pls };
}

// Müşteriye özel fiyat (fiyat boş/0 = kaldır). Anahtar: stok kodu (yoksa barkod).
function plsOzelKaydet(k, p) {
  var kod = plsMetin(p.cariKod, 80), stok = plsMetin(p.stokKodu, 60), barkod = plsMetin(p.barkod, 60);
  if (!kod) throw new Error('Müşteri seç');
  if (!stok && !barkod) throw new Error('Ürün seç');
  var fiyat = plsYuvarla(plsSayi(p.fiyat));
  if (fiyat < 0) throw new Error('Fiyat geçersiz');
  var sh = plsSheet('PlasiyerOzelFiyat'), satirlar = plsOku('PlasiyerOzelFiyat'), hedef = null;
  for (var i = 0; i < satirlar.length; i++) {
    var r = satirlar[i];
    if (String(r[0]) === kod && ((stok && String(r[1]) === stok) || (!stok && String(r[2]) === barkod))) { hedef = r; break; }
  }
  var uyari = '';
  if (fiyat > 0) {
    var kat = plsKatalogBir(barkod), taban = plsTaban(plsMaliyet(kat), plsAyar());
    if (taban && fiyat < taban - 0.005) throw new Error('Özel fiyat taban fiyatın altında olamaz (maliyetin %' + plsAyar().altYuzde + ' altı)');
    if (!kat) uyari = 'ürün katalogda yok';
  }
  var satir = [kod, stok, barkod, plsMetin(p.ad, 150), fiyat, plsZamanMetni(), k.ben];
  if (hedef) {
    if (!(fiyat > 0)) sh.deleteRow(hedef.satir);
    else plsSatirYaz('PlasiyerOzelFiyat', hedef.satir, [satir]);
  } else if (fiyat > 0) plsEkle('PlasiyerOzelFiyat', [satir]);
  return { fiyat: fiyat, uyari: uyari };
}

// Yönetici atama ekranı için TÜM cariler (ad, kod, bakiye) + mevcut atamalar.
function plsCariler() {
  var cari = plsCariHarita(), atama = plsAtamalar();
  var liste = Object.keys(cari).map(function (kod) { return [kod, cari[kod].ad, cari[kod].bakiye, atama[kod] ? atama[kod].plasiyer : '']; });
  Object.keys(atama).forEach(function (kod) { if (!cari[kod]) liste.push([kod, atama[kod].ad, null, atama[kod].plasiyer]); });
  return { status: 'ok', cariler: liste, plasiyerler: plsKullanicilar() };
}


// ============================================================
// SİPARİŞ HAZIRLAMA (depo) — plasiyer siparişlerinin toplanması. ERP'YE YAZMAZ.
// 'SiparisHazirlik' sekmesi: her sipariş için bir satır (hiç dokunulmamış sipariş satırsızdır = bekliyor).
// Durum: bekliyor → hazirlaniyor (bir kişi üstlenir) → hazir (koli sayısıyla) → teslim (BAŞKA biri kontrol edip
// teslim aldı = SEVKİYATTA) → sevkiyat: yolda → müşteriye teslim edildi / edilemedi.
// Ek (JSON): okut {sıra: okutma sayısı}, elle {sıra: neden} (okutmadan işaretlenen), log [[zaman, kim, olay]],
//            kontrol {kim, zaman, koli, elle}, sevk {durum, kim, cikis, zaman, kisi, neden}.
// Hazırlanan miktarlar sipariş satırının SIRASIYLA tutulur ({ "0": 12, "3": 0 }); sipariş belgesi değişmez.
// Depocuya fiyat GÖNDERİLMEZ. Yetki: "siparis_hazirla" ya da "plasiyer_yonetim" (yönetici = hepsi).
// ============================================================
var HZ_DURUMLAR = { bekliyor: 1, hazirlaniyor: 1, hazir: 1, teslim: 1 };
function hzKimlik(user, pass) {
  var a = kimlikOnbellek(user, pass);
  if (!a.ok) return { ok: false, kimlik: true, message: 'Giriş gerekli — çıkış yapıp tekrar giriş yap' };
  var p = a.permissions || [], yon = a.role === 'yonetici';
  var yonetim = yon || p.indexOf('plasiyer_yonetim') !== -1;
  var hazirla = yonetim || p.indexOf('siparis_hazirla') !== -1, sevkiyat = yonetim || p.indexOf('sevkiyat') !== -1;
  if (!hazirla && !sevkiyat) return { ok: false, message: 'Sipariş hazırlama / sevkiyat yetkin yok — yöneticinden iste' };
  return { ok: true, ben: String(user || '').trim(), yonetim: yonetim, hazirla: hazirla, sevkiyat: sevkiyat, stok: yon || p.indexOf('stok') !== -1 };
}
function hzSatirNesne(r) {
  var h = {}; try { h = JSON.parse(String(r[5] || '{}')) || {}; } catch (e) { h = {}; }
  return { satir: r.satir, id: String(r[0]), durum: HZ_DURUMLAR[String(r[1])] ? String(r[1]) : 'bekliyor', hazirlayan: String(r[2] || ''),
    basla: String(r[3] || ''), bitis: String(r[4] || ''), hazirlanan: h, koli: Number(r[6]) || 0, not: String(r[7] || ''),
    teslimAlan: String(r[8] || ''), teslimZaman: String(r[9] || ''), teslimEden: String(r[10] || ''), guncelleme: String(r[11] || ''), ek: hzEkOku(r[12]) };
}
function hzEkOku(v) {
  var e = {}; try { e = JSON.parse(String(v || '{}')) || {}; } catch (er) { e = {}; }
  e.okut = e.okut || {}; e.elle = e.elle || {}; e.log = e.log || [];
  return e;
}
function hzLog(h, kim, olay) {
  h.ek = h.ek || hzEkOku('');
  h.ek.log.push([plsZamanMetni(), kim, plsMetin(olay, 200)]);
  if (h.ek.log.length > 150) h.ek.log = h.ek.log.slice(-150);
}
// Telefondan gelen okutma bilgisi: { okut: {sıra: n}, elle: {sıra: neden} } — yalnız geçerli sıralar.
function hzEkAl(json, b) {
  if (json === undefined || json === null || json === '') return null;
  var o = {}; try { o = JSON.parse(String(json)) || {}; } catch (e) { return null; }
  var n = (b.satirlar || []).length, okut = {}, elle = {};
  Object.keys(o.okut || {}).forEach(function (i) { var ix = parseInt(i, 10), v = Math.round(Number(o.okut[i]) || 0); if (ix >= 0 && ix < n && v > 0 && v <= 100000) okut[ix] = v; });
  Object.keys(o.elle || {}).forEach(function (i) { var ix = parseInt(i, 10); if (ix >= 0 && ix < n && o.elle[i]) elle[ix] = plsMetin(o.elle[i], 60); });
  return { okut: okut, elle: elle };
}
// Okutulmadan (> 0 miktarla) işaretlenmiş ve nedeni yazılmamış kalem sayısı.
function hzOkutmasiz(b, mik, ek) {
  return (b.satirlar || []).filter(function (s, i) { return Number(mik[i]) > 0 && !ek.okut[i] && !ek.elle[i]; }).length;
}
// bas verilir ve arşiv sınırından eskiyse arşivdeki hazırlıklar da (salt okunur) eklenir.
function hzHarita(bas) {
  var m = {}, ekle = function (r) { var o = hzSatirNesne(r); if (o.id) m[o.id] = o; };
  if (bas) arsivOku('SiparisHazirlik', bas).forEach(ekle);
  plsOku('SiparisHazirlik').forEach(ekle);
  return m;
}
function hzYaz(h) {
  var satir = [h.id, h.durum, h.hazirlayan, h.basla, h.bitis, JSON.stringify(h.hazirlanan || {}), h.koli || 0, h.not || '', h.teslimAlan || '', h.teslimZaman || '', h.teslimEden || '', plsZamanMetni(),
    JSON.stringify(h.ek || {})];
  if (h.satir) plsSatirYaz('SiparisHazirlik', h.satir, [satir]); else plsEkle('SiparisHazirlik', [satir]);
}
// Belge + hazırlık → özet: kaç kalem tamam / eksik / fazla.
function hzOzet(h, b) {
  var tam = 0, eksik = 0, fazla = 0, dokunulan = 0, kalemler = (b && b.satirlar) || [];
  kalemler.forEach(function (s, i) {
    var v = h.hazirlanan[i]; if (v === undefined || v === null || v === '') return;
    dokunulan++; v = Number(v) || 0;
    if (Math.abs(v - s.m) < 0.0005) tam++; else if (v < s.m) eksik++; else fazla++;
  });
  var ek = h.ek || {}, elle = Object.keys(ek.elle || {}).length;
  return { durum: h.durum, hazirlayan: h.hazirlayan, basla: h.basla, bitis: h.bitis, koli: h.koli, tam: tam, eksik: eksik, fazla: fazla, dokunulan: dokunulan,
    teslimAlan: h.teslimAlan, teslimZaman: h.teslimZaman, teslimEden: h.teslimEden, not: h.not, elle: elle,
    kontrol: ek.kontrol ? { kim: ek.kontrol.kim, zaman: ek.kontrol.zaman } : null, sevk: ek.sevk || null };
}
function hzBelgeBul(id) {
  var r = plsSatirBul('PlasiyerBelge', id);
  if (!r) throw new Error('Sipariş bulunamadı');
  var b = plsBelgeNesne(r, false);
  if (b.cesit !== 'siparis' && b.cesit !== 'bekleyen') throw new Error('Bu bir sipariş değil (araçtan satış)');
  return b;
}
// Depocuya giden satırlar: fiyatsız.
function hzSatirlar(b, stokGor, kat) {
  kat = kat || plsKatalogStok();
  return (b.satirlar || []).map(function (s) {
    var o = { b: s.b, k: s.k, a: s.a, m: s.m };
    if (s.n) o.n = s.n;
    if (kat[s.b] !== undefined) { if (stokGor) o.stok = kat[s.b]; if (kat[s.b] < s.m) o.az = 1; } // stok yetmeyebilir (miktar gizli)
    return o;
  });
}
// Stok haritası (barkod → stok): katalog her değiştiğinde (KATALOG_VERSION) yeniden okunur, arada önbellekten
// (parçalı; her parça < 90 KB). Depo ekranında her sipariş açılışında ~20 bin satır okunmaz.
function plsKatalogStok() {
  var surum = PropertiesService.getScriptProperties().getProperty('KATALOG_VERSION') || 'yok';
  var onek = 'kstok_' + sifreHex('kstok', surum).slice(0, 12) + '_', c = null;
  try {
    c = CacheService.getScriptCache();
    var adet = Number(c.get(onek + 'n') || 0);
    if (adet > 0) {
      var anahtarlar = []; for (var i = 0; i < adet; i++) anahtarlar.push(onek + i);
      var parca = c.getAll(anahtarlar), m0 = {}, tam = true;
      anahtarlar.forEach(function (a) { if (!parca[a]) { tam = false; return; } var o = JSON.parse(parca[a]); for (var x in o) m0[x] = o[x]; });
      if (tam) return m0;
    }
  } catch (e) { /* önbelleksiz devam */ }
  var m = {}, sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Katalog');
  if (!sheet || sheet.getLastRow() < 2) return m;
  sheet.getRange(2, 2, sheet.getLastRow() - 1, 3).getValues().forEach(function (r) { if (r[0] && r[2] !== '' && r[2] !== null) m[String(r[0])] = Number(r[2]); });
  if (c) {
    try {
      var yaz = {}, n = 0, cur = {}, boy = 0;
      Object.keys(m).forEach(function (b) {
        cur[b] = m[b]; boy += b.length + String(m[b]).length + 6;
        if (boy > 85000) { yaz[onek + n++] = JSON.stringify(cur); cur = {}; boy = 0; }
      });
      if (boy > 0) yaz[onek + n++] = JSON.stringify(cur);
      if (n <= 60) { c.putAll(yaz, 1800); c.put(onek + 'n', String(n), 1800); }
    } catch (e2) { /* önemli değil */ }
  }
  return m;
}

function hazirlaIstek(p, callback) {
  var a = String(p.action || '');
  try {
    var k = hzKimlik(p.user, p.pass);
    if (!k.ok) return outJson({ status: 'error', kimlik: !!k.kimlik, message: k.message }, callback);
    if (a === 'hazirla_liste') return outJson(hzListe(k, p), callback);
    if (a === 'hazirla_ac') return outJson(hzAc(k, p.id), callback);
    if (a === 'hazirla_rapor') return outJson(hzRapor(k, p), callback);
    var fn = { hazirla_basla: hzBasla, hazirla_kaydet: hzKaydet, hazirla_bitir: hzBitir, hazirla_teslim: hzTeslim, hazirla_birak: hzBirak, hazirla_geri: hzGeri,
      hazirla_kontrol: hzKontrol, hazirla_fark: hzFark, hazirla_sevk: hzSevk }[a];
    if (!fn) return outJson({ status: 'error', message: 'Bilinmeyen işlem' }, callback);
    // Yalnız sevkiyat yetkisi olan: kontrol-teslim ve sevkiyat işlemleri.
    if (!k.hazirla && !{ hazirla_kontrol: 1, hazirla_fark: 1, hazirla_sevk: 1 }[a]) throw new Error('Bu işlem için Sipariş Hazırlama yetkisi gerekir');
    return outJson(plsYaz(function () { return fn(k, p); }), callback);
  } catch (err) {
    var m = String(err && err.message || err);
    if (!/yetki|geçersiz|gir|seç|bulunamadı|zaten|olmalı|boş|meşgul|değil|iptal|hazırlıyor|önce|fark|kontrol|neden/i.test(m)) gunlukYaz('hazirlama', String(p.user || ''), a + ' hatası: ' + m, true);
    return outJson({ status: 'error', message: m }, callback);
  }
}

// Liste: teslim edilmemiş (son 30 gün) + bugün teslim edilenler. Hazırlığı başlamış iptaller de görünür (durdurulsun).
function hzListe(k) {
  var bugun = ekipBugun(), sinir = ekipGunEkle(bugun, -30), hz = hzHarita(), kat = plsKatalogStok();
  var liste = [];
  plsOkuDan('PlasiyerBelge', 3, function (v) { return plsTarih(v) >= sinir; }).forEach(function (r) {
    if (String(r[4]) !== 'siparis' && String(r[4]) !== 'bekleyen') return;
    var tarih = plsTarih(r[2]); if (tarih < sinir) return;
    var b = plsBelgeNesne(r, false), h = hz[b.id];
    var durum = h ? h.durum : 'bekliyor';
    if (b.durum === 'iptal' && (durum === 'bekliyor' || durum === 'teslim')) return;
    // Sevkiyattakiler müşteriye teslim edilene kadar listede kalır; teslim edilenler yalnız o gün.
    if (durum === 'teslim') { var sv = h.ek.sevk || {}; if (sv.durum === 'edildi' && String(sv.zaman || '').slice(0, 10) !== bugun) return; }
    if (!k.hazirla && durum !== 'hazir' && durum !== 'teslim') return; // yalnız sevkiyat yetkisi
    var o = h ? hzOzet(h, b) : { durum: 'bekliyor' };
    if (durum === 'bekliyor' || durum === 'hazirlaniyor') o.stokAz = (b.satirlar || []).filter(function (s) { return kat[s.b] !== undefined && kat[s.b] < s.m; }).length;
    liste.push({ id: b.id, zaman: b.zaman, tarih: b.tarih, plasiyer: b.plasiyer, cariKod: b.cariKod, cariAd: b.cariAd, kalem: b.kalem, not: b.not, bekleyen: b.cesit === 'bekleyen',
      iptal: b.durum === 'iptal', iptalNeden: b.iptalNeden, hazirlik: o, miktar: (b.satirlar || []).reduce(function (t, s) { return t + (Number(s.m) || 0); }, 0) });
  });
  liste.sort(function (x, y) { return x.zaman < y.zaman ? -1 : 1; }); // en eski önce
  return { status: 'ok', ben: k.ben, yonetim: k.yonetim, hazirla: k.hazirla, sevkiyat: k.sevkiyat, siparisler: liste, bugun: bugun };
}
function hzAc(k, id) {
  id = plsMetin(id, 60);
  var b = hzBelgeBul(id), h = hzKayit(id) || { id: id, durum: 'bekliyor', hazirlanan: {}, ek: hzEkOku('') };
  if (!k.hazirla && h.durum !== 'hazir' && h.durum !== 'teslim') throw new Error('Bu sipariş henüz hazır değil');
  return { status: 'ok', ben: k.ben, yonetim: k.yonetim, hazirla: k.hazirla, sevkiyat: k.sevkiyat, belge: { id: b.id, zaman: b.zaman, plasiyer: b.plasiyer, cariKod: b.cariKod, cariAd: b.cariAd, not: b.not, bekleyen: b.cesit === 'bekleyen',
    iptal: b.durum === 'iptal', iptalNeden: b.iptalNeden, satirlar: hzSatirlar(b, k.stok) },
    hazirlik: { durum: h.durum, hazirlayan: h.hazirlayan || '', basla: h.basla || '', bitis: h.bitis || '', hazirlanan: h.hazirlanan || {}, koli: h.koli || 0, not: h.not || '',
      teslimAlan: h.teslimAlan || '', teslimZaman: h.teslimZaman || '', teslimEden: h.teslimEden || '',
      okut: h.ek.okut, elle: h.ek.elle, log: h.ek.log, kontrol: h.ek.kontrol || null, sevk: h.ek.sevk || null } };
}
function hzKayit(id) { var r = plsSatirBul('SiparisHazirlik', id, true); return r ? hzSatirNesne(r) : null; }
function hzSahibiMi(k, h) { return k.yonetim || String(h.hazirlayan).toLowerCase() === k.ben.toLowerCase(); }
// Gelen miktarlar: { sıra: miktar } — yalnız geçerli sıralar, 0..100000.
function hzMiktarlar(json, b) {
  var o = {}; try { o = JSON.parse(String(json || '{}')) || {}; } catch (e) { throw new Error('Miktarlar okunamadı'); }
  var n = (b.satirlar || []).length, temiz = {};
  Object.keys(o).forEach(function (i) {
    var ix = parseInt(i, 10), v = o[i];
    if (!(ix >= 0 && ix < n) || v === '' || v === null || v === undefined) return;
    v = Math.round(Number(v) * 1000) / 1000;
    if (!(v >= 0 && v <= 100000)) throw new Error('Miktar geçersiz');
    temiz[ix] = v;
  });
  return temiz;
}
function hzBasla(k, p) {
  var id = plsMetin(p.id, 60), b = hzBelgeBul(id), h = hzKayit(id);
  if (b.durum === 'iptal') throw new Error('Sipariş iptal edilmiş — hazırlanmaz');
  if (h && h.durum === 'hazirlaniyor' && !hzSahibiMi(k, h)) throw new Error(h.hazirlayan + ' bu siparişi hazırlıyor');
  if (h && (h.durum === 'hazir' || h.durum === 'teslim')) throw new Error('Sipariş zaten ' + (h.durum === 'hazir' ? 'hazır' : 'teslim edildi'));
  h = h || { id: id, hazirlanan: {}, ek: hzEkOku('') };
  // Yönetim başkasının hazırlığını devralabilir; hazırlanan miktarlar korunur.
  var devir = h.hazirlayan && h.hazirlayan.toLowerCase() !== k.ben.toLowerCase() ? h.hazirlayan : '';
  h.durum = 'hazirlaniyor'; h.hazirlayan = k.ben; h.basla = h.basla || plsZamanMetni();
  hzLog(h, k.ben, devir ? 'Devraldı (önceki: ' + devir + ')' : 'Hazırlamaya başladı');
  hzYaz(h);
  if (devir) gunlukYaz('hazirlama', k.ben, 'Sipariş ' + id + ' devralındı (önceki: ' + devir + ')', false);
  return { durum: 'hazirlaniyor', hazirlayan: k.ben };
}
function hzKaydet(k, p) {
  var id = plsMetin(p.id, 60), b = hzBelgeBul(id), h = hzKayit(id);
  if (!h || h.durum !== 'hazirlaniyor') throw new Error('Önce hazırlamaya başla');
  if (!hzSahibiMi(k, h)) throw new Error(h.hazirlayan + ' bu siparişi hazırlıyor');
  h.hazirlanan = hzMiktarlar(p.miktarlar, b);
  var ek = hzEkAl(p.ek, b); if (ek) { h.ek.okut = ek.okut; h.ek.elle = ek.elle; }
  if (p.not !== undefined) h.not = plsMetin(p.not, 300);
  hzYaz(h);
  return { iptal: b.durum === 'iptal' };
}
function hzBitir(k, p) {
  var id = plsMetin(p.id, 60), b = hzBelgeBul(id), h = hzKayit(id);
  if (b.durum === 'iptal') throw new Error('Sipariş iptal edilmiş — hazır yapılamaz');
  if (!h || h.durum !== 'hazirlaniyor') throw new Error('Önce hazırlamaya başla');
  if (!hzSahibiMi(k, h)) throw new Error(h.hazirlayan + ' bu siparişi hazırlıyor');
  h.hazirlanan = hzMiktarlar(p.miktarlar, b);
  // Dokunulmamış satır kalmasın: bitirirken her kalem ya hazırlanmış ya da "yok" (0) olmalı.
  var bos = (b.satirlar || []).filter(function (s, i) { return h.hazirlanan[i] === undefined; }).length;
  if (bos) throw new Error(bos + ' kalem işaretlenmedi — hazırla ya da "yok" de');
  // Okutmadan işaretlenen kalemin nedeni olmalı (eski sürüm telefon ek göndermez: kontrol yapılamaz, kayda düşer).
  var ek = hzEkAl(p.ek, b);
  if (ek) {
    var okutmasiz = hzOkutmasiz(b, h.hazirlanan, ek);
    if (okutmasiz) throw new Error(okutmasiz + ' kalem okutulmadan işaretlenmiş — okut ya da neden seç');
    h.ek.okut = ek.okut; h.ek.elle = ek.elle;
  } else hzLog(h, k.ben, 'Okutma kontrolü yapılamadı (eski sürüm uygulama)');
  var koli = parseInt(p.koli, 10);
  if (!(koli >= 0 && koli <= 9999)) throw new Error('Koli / paket sayısını gir');
  h.koli = koli; if (p.not !== undefined) h.not = plsMetin(p.not, 300);
  // Eksik kalan kalemler istenirse BEKLEYEN SİPARİŞ olur (aynı müşteri, aynı fiyatlar); mal gelince depoda hazırlanır.
  var bekleyenId = '';
  if (String(p.bekleyen || '') === '1') bekleyenId = hzBekleyenOlustur(k, b, h);
  h.durum = 'hazir'; h.bitis = plsZamanMetni();
  var elleSay = Object.keys(h.ek.elle || {}).length;
  hzLog(h, k.ben, 'Hazır: ' + koli + ' koli' + (elleSay ? ', ' + elleSay + ' kalem elle (okutmasız)' : '') + (bekleyenId ? ', eksikler bekleyen sipariş oldu' : ''));
  hzYaz(h);
  var o = hzOzet(h, b);
  gunlukYaz('hazirlama', k.ben, 'Sipariş hazır: ' + b.cariAd + ' (' + id + '), ' + o.tam + ' tam' + (o.eksik ? ', ' + o.eksik + ' eksik' : '') + (o.fazla ? ', ' + o.fazla + ' fazla' : '') + ', ' + koli + ' koli' + (bekleyenId ? ', bekleyen sipariş ' + bekleyenId : ''), false);
  return { ozet: o, bekleyenId: bekleyenId };
}
// Eksikleri yeni bir belgeye (cesit 'bekleyen') yazar. Aynı siparişten ikinci kez oluşmaz.
// PlasiyerBelge'ye telefon kayıtları (genel kilit altında) SONA eklendiği için burada da kısa süre genel kilit alınır.
function hzBekleyenOlustur(k, b, h) {
  var eksikler = [];
  (b.satirlar || []).forEach(function (s, i) {
    var v = Number(h.hazirlanan[i]) || 0, kalan = Math.round((Number(s.m) - v) * 1000) / 1000;
    if (kalan > 0.0005) { var y = JSON.parse(JSON.stringify(s)); y.m = kalan; delete y.taban; eksikler.push(y); }
  });
  if (!eksikler.length) return '';
  var yeniId = ('B' + String(b.id)).substring(0, 60);
  if (plsSatirBul('PlasiyerBelge', yeniId)) return yeniId;
  var genel = LockService.getScriptLock();
  try { genel.waitLock(20000); } catch (e) { throw new Error('Sunucu meşgul — birazdan tekrar dene'); }
  try {
    var toplam = eksikler.reduce(function (t, s) { return t + s.m * (Number(s.f) || 0); }, 0);
    plsEkle('PlasiyerBelge', [[yeniId, plsZamanMetni(), ekipBugun(), b.plasiyer, 'bekleyen', b.cariKod, b.cariAd, eksikler.length, plsYuvarla(toplam),
      JSON.stringify(eksikler), plsMetin('Bekleyen: ' + plsTarih(b.tarih) + ' tarihli siparişin eksikleri (' + b.id + ')' + (h.not ? ' · ' + h.not : ''), 300), '', 'aktif', '', '', '', '']]);
  } finally { genel.releaseLock(); }
  return yeniId;
}
// Kontrolsüz teslim: YALNIZ yönetim (acil durum); kayda "kontrolsüz" düşer.
function hzTeslim(k, p) {
  if (!k.yonetim) throw new Error('Teslim için siparişi başka biri kontrol etmeli (🔍 Kontrol et ve teslim al)');
  var id = plsMetin(p.id, 60), b = hzBelgeBul(id), h = hzKayit(id);
  if (!h || h.durum !== 'hazir') throw new Error('Sipariş önce hazır olmalı');
  if (b.durum === 'iptal') throw new Error('Sipariş iptal edilmiş');
  h.durum = 'teslim'; h.teslimAlan = plsMetin(p.teslimAlan, 80) || b.plasiyer; h.teslimZaman = plsZamanMetni(); h.teslimEden = k.ben;
  h.ek.sevk = { durum: 'bekliyor' };
  hzLog(h, k.ben, 'KONTROLSÜZ teslim (yönetim) → ' + h.teslimAlan);
  hzYaz(h);
  return { durum: 'teslim' };
}
// Kontrol ve teslim: hazırlayandan BAŞKA biri her kalemi yeniden sayar; hazırlananla ve koli sayısıyla birebir
// tutarsa sipariş teslim alınır ve SEVKİYAT bölümüne düşer. Fark varsa teslim olmaz (hzFark ile geri gönderilir).
function hzKontrol(k, p) {
  var id = plsMetin(p.id, 60), b = hzBelgeBul(id), h = hzKayit(id);
  if (!h || h.durum !== 'hazir') throw new Error('Sipariş önce hazır olmalı');
  if (b.durum === 'iptal') throw new Error('Sipariş iptal edilmiş');
  if (String(h.hazirlayan).toLowerCase() === k.ben.toLowerCase() && !k.yonetim) throw new Error('Kendi hazırladığın siparişi kontrol edemezsin — başka biri kontrol etmeli');
  var say = hzMiktarlar(p.miktarlar, b), fark = [];
  (b.satirlar || []).forEach(function (s, i) {
    var beklenen = Number(h.hazirlanan[i]) || 0, v = Number(say[i]) || 0;
    if (Math.abs(beklenen - v) > 0.0005) fark.push(s.a + ': ' + v + ' / ' + beklenen);
  });
  if (fark.length) throw new Error('Kontrolde fark var (' + fark.length + ' kalem) — teslim alınamaz: ' + fark.slice(0, 3).join('; '));
  var koli = parseInt(p.koli, 10);
  if (koli !== (Number(h.koli) || 0)) throw new Error('Koli sayısı tutmuyor: sayılan ' + (isFinite(koli) ? koli : '—') + ', hazırlanan ' + (h.koli || 0));
  var ek = hzEkAl(p.ek, b) || { okut: {}, elle: {} };
  var elle = Object.keys(ek.elle).length;
  h.durum = 'teslim'; h.teslimAlan = plsMetin(p.teslimAlan, 80) || k.ben; h.teslimZaman = plsZamanMetni(); h.teslimEden = h.hazirlayan;
  h.ek.kontrol = { kim: k.ben, zaman: h.teslimZaman, koli: koli, elle: elle };
  h.ek.sevk = { durum: 'bekliyor' };
  hzLog(h, k.ben, 'Kontrol etti, teslim aldı (' + koli + ' koli' + (elle ? ', ' + elle + ' kalem elle' : '') + ') → sevkiyat');
  hzYaz(h);
  return { durum: 'teslim' };
}
// Kontrolde fark: sipariş hazırlayana geri döner (hazırlanıyor), fark nota ve kayda yazılır.
function hzFark(k, p) {
  var id = plsMetin(p.id, 60), b = hzBelgeBul(id), h = hzKayit(id);
  if (!h || h.durum !== 'hazir') throw new Error('Sipariş hazır durumda değil');
  var aciklama = plsMetin(p.fark, 250);
  if (!aciklama) throw new Error('Farkı yaz');
  h.durum = 'hazirlaniyor'; h.bitis = '';
  h.not = plsMetin('KONTROL FARKI (' + k.ben + '): ' + aciklama + (h.not ? ' · ' + h.not : ''), 300);
  h.ek.farkSay = (Number(h.ek.farkSay) || 0) + 1;
  hzLog(h, k.ben, 'Kontrolde FARK — hazırlayana geri gönderdi: ' + aciklama);
  hzYaz(h);
  gunlukYaz('hazirlama', k.ben, 'Kontrol farkı: ' + b.cariAd + ' (' + id + ') — ' + aciklama, false);
  return { durum: 'hazirlaniyor' };
}
// Sevkiyat: yolda / müşteriye teslim edildi (teslim alan kişi) / teslim edilemedi (neden).
function hzSevk(k, p) {
  if (!k.sevkiyat && !k.hazirla) throw new Error('Sevkiyat yetkin yok');
  var id = plsMetin(p.id, 60), b = hzBelgeBul(id), h = hzKayit(id);
  if (!h || h.durum !== 'teslim') throw new Error('Sipariş sevkiyatta değil');
  var adim = String(p.adim || ''), sv = h.ek.sevk || { durum: 'bekliyor' }, z = plsZamanMetni();
  if (sv.durum === 'edildi' && !k.yonetim) throw new Error('Sipariş zaten müşteriye teslim edildi');
  if (adim === 'yolda') { sv = { durum: 'yolda', kim: k.ben, cikis: z }; hzLog(h, k.ben, 'Yola çıktı'); }
  else if (adim === 'edildi') {
    var kisi = plsMetin(p.kisi, 80); if (!kisi) throw new Error('Teslim alan kişinin adını gir');
    sv.durum = 'edildi'; sv.kim = k.ben; sv.zaman = z; sv.kisi = kisi; sv.cikis = sv.cikis || z;
    hzLog(h, k.ben, 'Müşteriye teslim edildi → ' + kisi);
  } else if (adim === 'edilemedi') {
    var neden = plsMetin(p.neden, 200); if (!neden) throw new Error('Neden teslim edilemediğini yaz');
    sv.durum = 'edilemedi'; sv.kim = k.ben; sv.zaman = z; sv.neden = neden;
    hzLog(h, k.ben, 'Teslim EDİLEMEDİ: ' + neden);
  } else throw new Error('Geçersiz işlem');
  h.ek.sevk = sv;
  hzYaz(h);
  return { sevk: sv };
}
// Performans: ay içinde biten hazırlıklar (kişi başı) + sevkiyat teslimleri.
function hzRapor(k, p) {
  if (!k.yonetim) throw new Error('Rapor için Plasiyer Yönetimi yetkisi gerekir');
  var ay = /^\d{4}-\d{2}$/.test(String(p.ay || '')) ? String(p.ay) : ekipBugun().slice(0, 7);
  var rbas = ekipGunEkle(ay + '-01', -45); // ay içinde biten hazırlığın siparişi en fazla ~45 gün önce girilmiştir
  var belge = {}; plsOkuTarihten('PlasiyerBelge', rbas).forEach(function (r) { belge[String(r[0])] = r; });
  var kisi = {}, sevk = {};
  var kayit = function (ad) { return kisi[ad] = kisi[ad] || { kisi: ad, siparis: 0, kalem: 0, sure: 0, sureAdet: 0, eksik: 0, fazla: 0, elle: 0, fark: 0, kontrol: 0 }; };
  var hzm = hzHarita(rbas);
  Object.keys(hzm).forEach(function (hid) {
    var h = hzm[hid];
    (h.ek.log || []).forEach(function (l) { if (String(l[0]).slice(0, 7) === ay && /FARK/.test(l[2])) { var x = String(h.hazirlayan || '?'); kayit(x).fark++; } });
    if (h.ek.kontrol && String(h.ek.kontrol.zaman).slice(0, 7) === ay) kayit(h.ek.kontrol.kim).kontrol++;
    var sv = h.ek.sevk; if (sv && sv.durum === 'edildi' && String(sv.zaman).slice(0, 7) === ay) { sevk[sv.kim] = sevk[sv.kim] || { kisi: sv.kim, teslim: 0 }; sevk[sv.kim].teslim++; }
    if (!h.bitis || String(h.bitis).slice(0, 7) !== ay || (h.durum !== 'hazir' && h.durum !== 'teslim')) return;
    var o = kayit(h.hazirlayan || '?'), br = belge[h.id], b = br ? plsBelgeNesne(br, false) : null;
    o.siparis++; o.elle += Object.keys(h.ek.elle || {}).length;
    if (b) { var oz = hzOzet(h, b); o.kalem += (b.satirlar || []).length; o.eksik += oz.eksik; o.fazla += oz.fazla; }
    var t1 = new Date(String(h.basla).replace(' ', 'T')), t2 = new Date(String(h.bitis).replace(' ', 'T'));
    if (!isNaN(t1) && !isNaN(t2) && t2 > t1) { o.sure += (t2 - t1) / 60000; o.sureAdet++; }
  });
  var l = Object.keys(kisi).map(function (x) { var o = kisi[x]; o.ortDk = o.sureAdet ? Math.round(o.sure / o.sureAdet) : null; delete o.sure; delete o.sureAdet; return o; });
  l.sort(function (a, b) { return b.siparis - a.siparis; });
  return { status: 'ok', ay: ay, kisiler: l, sevkiyat: Object.keys(sevk).map(function (x) { return sevk[x]; }) };
}
// Hazırlayan bırakır: miktarlar kalır, sipariş yeniden "bekliyor" olur (başkası devam edebilir).
function hzBirak(k, p) {
  var id = plsMetin(p.id, 60), h = hzKayit(id);
  if (!h || h.durum !== 'hazirlaniyor') throw new Error('Sipariş hazırlanmıyor');
  if (!hzSahibiMi(k, h)) throw new Error(h.hazirlayan + ' bu siparişi hazırlıyor');
  if (p.miktarlar !== undefined) { var bb = hzBelgeBul(id); h.hazirlanan = hzMiktarlar(p.miktarlar, bb); var ek = hzEkAl(p.ek, bb); if (ek) { h.ek.okut = ek.okut; h.ek.elle = ek.elle; } }
  hzLog(h, k.ben, 'Bıraktı');
  h.durum = 'bekliyor'; h.hazirlayan = '';
  hzYaz(h);
  return { durum: 'bekliyor' };
}
// Yönetim: hazır / teslim edilmiş siparişi yeniden açar (hazırlanıyor durumuna, aynı kişiyle).
function hzGeri(k, p) {
  if (!k.yonetim) throw new Error('Bu işlem için Plasiyer Yönetimi yetkisi gerekir');
  var id = plsMetin(p.id, 60), h = hzKayit(id);
  if (!h || (h.durum !== 'hazir' && h.durum !== 'teslim')) throw new Error('Sipariş hazır ya da teslim edilmiş değil');
  if (h.durum === 'teslim' && h.ek.sevk && h.ek.sevk.durum === 'edildi') throw new Error('Müşteriye teslim edilmiş sipariş yeniden açılamaz');
  var once = h.durum;
  h.durum = 'hazirlaniyor'; h.hazirlayan = h.hazirlayan || k.ben; h.bitis = ''; h.teslimAlan = ''; h.teslimZaman = ''; h.teslimEden = '';
  delete h.ek.kontrol; delete h.ek.sevk;
  hzLog(h, k.ben, 'Yeniden açtı (' + once + ' → hazırlanıyor)');
  hzYaz(h);
  gunlukYaz('hazirlama', k.ben, 'Sipariş yeniden açıldı (' + once + ' → hazırlanıyor): ' + id, false);
  return { durum: 'hazirlaniyor' };
}

// ============================================================
// GECE BAKIMI (build188): YEDEK + ARŞİV
// kurulum() Apps Script düzenleyicisinden BİR KEZ çalıştırılır (Drive ve tetikleyici izni ister);
// her gece 03:00'te gunlukBakim çalışır:
//  1) YEDEK: tablonun tam kopyası Drive'da "MK ERP Yedekleri" klasörüne. Son 30 gün her gün,
//     ayrıca son 12 ayın her birinden bir yedek saklanır; daha eskiler çöp kutusuna gider.
//  2) ARŞİV: 2 aydan eski, işi bitmiş plasiyer belgeleri / tahsilatlar / hazırlıklar canlı sekmeden
//     yıllık "Arşiv ..." sekmelerine taşınır. Hiçbir kayıt SİLİNMEZ; raporlar ve listeler eski aya
//     bakınca arşivi de okur. Canlı sekmeler küçük kalır → plasiyer ve depo ekranları hızlı kalır.
// ============================================================
var YEDEK_KLASOR = 'MK ERP Yedekleri';
var BAKIM_OZELLIK = 'BAKIM_DURUM';
var ARSIV_OZELLIK = 'ARSIV_SINIR';
var ARSIV_SEKMELER = ['PlasiyerBelge', 'PlasiyerTahsilat', 'SiparisHazirlik'];

function kurulum() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'gunlukBakim') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('gunlukBakim').timeBased().everyDays(1).atHour(3).create();
  var r = gunlukBakim();
  Logger.log('Kurulum tamam. Her gece 03:00 yedek + arşiv. İlk çalıştırma: ' + JSON.stringify(r));
  return r;
}

function gunlukBakim() {
  if (PropertiesService.getScriptProperties().getProperty('YENI_SUNUCU')) return { zaman: plsZamanMetni(), atlandi: 'veriler kendi sunucumuzda' };
  var d = { zaman: plsZamanMetni() };
  try { d.yedek = yedekAl(); } catch (e) { d.yedekHata = String(e && e.message || e); }
  try { d.arsiv = arsivle(); } catch (e2) { d.arsivHata = String(e2 && e2.message || e2); }
  try { PropertiesService.getScriptProperties().setProperty(BAKIM_OZELLIK, JSON.stringify(d)); } catch (e3) {}
  var hata = d.yedekHata || d.arsivHata;
  gunlukYaz('bakim', 'gece', hata ? 'Bakım HATASI: ' + (d.yedekHata ? 'yedek: ' + d.yedekHata + ' ' : '') + (d.arsivHata ? 'arşiv: ' + d.arsivHata : '')
    : 'Yedek alındı (' + d.yedek.ad + ', toplam ' + d.yedek.adet + '); arşive taşınan: ' + d.arsiv.belge + ' belge, ' + d.arsiv.tahsilat + ' tahsilat, ' + d.arsiv.hazirlik + ' hazırlık', !!hata);
  return d;
}

function yedekAl() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var it = DriveApp.getFoldersByName(YEDEK_KLASOR), klasor = it.hasNext() ? it.next() : DriveApp.createFolder(YEDEK_KLASOR);
  var ad = 'Yedek ' + ss.getName() + ' ' + Utilities.formatDate(new Date(), mesaiTz(), 'yyyy-MM-dd HH-mm');
  DriveApp.getFileById(ss.getId()).makeCopy(ad, klasor);
  var liste = [], f = klasor.getFiles();
  while (f.hasNext()) { var x = f.next(); if (x.getName().indexOf('Yedek ') === 0) liste.push(x); }
  liste.sort(function (a, b) { return a.getDateCreated() - b.getDateCreated(); }); // eskiden yeniye
  var simdi = Date.now(), ayIlk = {}, silinen = 0;
  liste.forEach(function (x) {
    var t = x.getDateCreated().getTime(), ay = Utilities.formatDate(x.getDateCreated(), mesaiTz(), 'yyyy-MM');
    var ilk = !ayIlk[ay]; ayIlk[ay] = 1;
    var tut = simdi - t < 31 * 864e5 || (ilk && simdi - t < 366 * 864e5);
    if (!tut) { x.setTrashed(true); silinen++; }
  });
  return { ad: ad, adet: liste.length - silinen, silinen: silinen };
}

function arsivSinir() { return PropertiesService.getScriptProperties().getProperty(ARSIV_OZELLIK) || ''; }
// Yeni sınır: içinde bulunulan ay + önceki 2 ay canlı kalır (ör. 15 Ekim → 1 Ağustos'tan eskiler arşive).
function arsivSinirHesap(bugun) {
  var y = Number(bugun.slice(0, 4)), m = Number(bugun.slice(5, 7)) - 2;
  while (m < 1) { m += 12; y--; }
  return y + '-' + (m < 10 ? '0' : '') + m + '-01';
}
function arsivAdi(ad, yil) { return 'Arşiv ' + ad + ' ' + yil; }
function arsivSekme(ad, yil, olustur) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName(arsivAdi(ad, yil));
  if (!sh && olustur) {
    sh = ss.insertSheet(arsivAdi(ad, yil));
    sh.getRange(1, 1, 1, PLS_SEKME[ad].length).setValues([PLS_SEKME[ad]]);
    sh.setFrozenRows(1);
  }
  return sh;
}
// bas tarihinden itibaren gereken arşiv satırları (bas arşiv sınırından yeniyse hiç okunmaz). Salt okunur: satir yok.
function arsivOku(ad, bas) {
  var sinir = arsivSinir();
  if (!sinir || !bas || bas >= sinir) return [];
  var n = PLS_SEKME[ad].length, son = Number(ekipBugun().slice(0, 4)), out = [];
  for (var y = Math.max(Number(String(bas).slice(0, 4)) || son, 2020); y <= son; y++) {
    var sh = arsivSekme(ad, y, false); if (!sh || sh.getLastRow() < 2) continue;
    sh.getRange(2, 1, sh.getLastRow() - 1, n).getValues().forEach(function (r) { r.arsiv = true; out.push(r); });
  }
  return out;
}
function arsivMetin(v) {
  if (!(v instanceof Date)) return v;
  var t = Utilities.formatDate(v, mesaiTz(), 'yyyy-MM-dd HH:mm:ss');
  return t.slice(11) === '00:00:00' ? t.slice(0, 10) : t;
}
// Seçilen satırları arşive ekler (zaten orada olan Id atlanır), sonra canlı sekmeden siler.
// Silme alttan yukarı, ardışık bloklar hâlinde: kalan satırlara hiç dokunulmaz.
function arsivTasi(ad, giden, yilFn) {
  if (!giden.length) return 0;
  var n = PLS_SEKME[ad].length, gruplar = {};
  giden.forEach(function (r) { var y = yilFn(r); (gruplar[y] = gruplar[y] || []).push(r); });
  Object.keys(gruplar).forEach(function (y) {
    var sh = arsivSekme(ad, y, true), var_ = {};
    plsSutunOku(sh, 1).forEach(function (r) { var_[String(r[0])] = 1; });
    var yeni = gruplar[y].filter(function (r) { return !var_[String(r[0])]; }).map(function (r) { return r.slice(0, n).map(arsivMetin); });
    if (!yeni.length) return;
    var ss = PLS_SAYI_SUTUN[ad] || {};
    var bicim = yeni.map(function () { var b = []; for (var i = 0; i < n; i++) b.push(ss[i] ? '0.00' : '@'); return b; });
    sh.getRange(sh.getLastRow() + 1, 1, yeni.length, n).setNumberFormats(bicim).setValues(yeni);
  });
  var canli = plsSheet(ad), satirlar = giden.map(function (r) { return r.satir; }).sort(function (a, b) { return b - a; });
  for (var i = 0; i < satirlar.length;) {
    var son = satirlar[i], j = i;
    while (j + 1 < satirlar.length && satirlar[j + 1] === satirlar[j] - 1) j++;
    var ilk = satirlar[j], adet = son - ilk + 1;
    if (canli.getLastRow() - adet >= 2) canli.deleteRows(ilk, adet);
    else canli.getRange(ilk, 1, adet, canli.getLastColumn()).clearContent(); // sekmede veri satırı kalmıyorsa silmek yerine boşalt
    i = j + 1;
  }
  return giden.length;
}
function arsivle() {
  var genel = LockService.getScriptLock(), belgeKilit = null;
  try { genel.waitLock(60000); } catch (e) { throw new Error('Sunucu meşgul, arşiv yarın'); }
  try {
    try { belgeKilit = LockService.getDocumentLock(); if (belgeKilit) belgeKilit.waitLock(60000); } catch (e1) { belgeKilit = null; }
    var sinir = arsivSinirHesap(ekipBugun());
    var hz = hzHarita(), belgeler = plsOku('PlasiyerBelge'), gidenB = [], gidenId = {}, kalanId = {};
    belgeler.forEach(function (r) {
      var id = String(r[0]), tarih = plsTarih(r[2]), h = hz[id];
      // Açık bekleyen sipariş (mal gelince hazırlanacak) yaşına bakılmadan canlıda kalır.
      var acikBekleyen = String(r[4]) === 'bekleyen' && String(r[12]) !== 'iptal' && !(h && h.durum === 'teslim');
      if (tarih && tarih < sinir && !acikBekleyen) { gidenB.push(r); gidenId[id] = 1; } else kalanId[id] = 1;
    });
    var yilB = function (r) { return plsTarih(r[2]).slice(0, 4) || ekipBugun().slice(0, 4); };
    var gidenH = plsOku('SiparisHazirlik').filter(function (r) {
      var id = String(r[0]);
      return gidenId[id] || (!kalanId[id] && plsTarih(r[11]) && plsTarih(r[11]) < sinir);
    });
    var yilH = function (r) { return (plsTarih(r[11]) || plsTarih(r[3]) || ekipBugun()).slice(0, 4); };
    var gidenT = plsOku('PlasiyerTahsilat').filter(function (r) { var t = plsTarih(r[2]); return t && t < sinir; });
    // Önce sınır yazılır: taşıma yarıda kalsa da okuyucular arşive bakar (kayıt iki yerde olabilir, tekilleştirilir).
    PropertiesService.getScriptProperties().setProperty(ARSIV_OZELLIK, sinir > arsivSinir() ? sinir : arsivSinir());
    var sonuc = { sinir: sinir, belge: arsivTasi('PlasiyerBelge', gidenB, yilB), hazirlik: arsivTasi('SiparisHazirlik', gidenH, yilH),
      tahsilat: arsivTasi('PlasiyerTahsilat', gidenT, yilB) };
    return sonuc;
  } finally {
    try { if (belgeKilit) belgeKilit.releaseLock(); } catch (e2) {}
    genel.releaseLock();
  }
}
// Yönetim paneli: son bakımın durumu / şimdi çalıştır.
function bakimIstek(p, callback) {
  var a = requirePermission(p.user, p.pass, 'ayarlar');
  if (!a.ok) return outJson({ status: 'error', message: a.message }, callback);
  try {
    if (p.action === 'bakim_calistir') return outJson({ status: 'ok', durum: gunlukBakim() }, callback);
    var d = null; try { d = JSON.parse(PropertiesService.getScriptProperties().getProperty(BAKIM_OZELLIK) || 'null'); } catch (e) { d = null; }
    var kurulu = null; try { kurulu = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'gunlukBakim'; }); } catch (e2) { kurulu = null; }
    return outJson({ status: 'ok', durum: d, kurulu: kurulu, arsivSinir: arsivSinir() }, callback);
  } catch (err) {
    return outJson({ status: 'error', message: String(err && err.message || err) + ' — Apps Script\'te "kurulum" işlevini bir kez çalıştırıp izin ver' }, callback);
  }
}


// ============================================================
// KENDİ SUNUCUMUZA TAŞIMA (build189)
// sunucu/tasi.js (sunucuda çalışır) şu sırayla çağırır:
//  1) ne=kilit deger=1  → bu Google sunucusu YAZMAYI durdurur (telefonlar kayıtları saklar, sonra yine gönderir)
//  2) ne=liste / ne=sekme → tüm sekmeler ve ayarlar (kullanıcılar, oturum anahtarı sırrı, ERP anahtarı dahil) okunur
//  3) ne=bitir adres=…  → bundan sonra buraya gelen HER istek kendi sunucumuza aktarılır (eski adres de çalışmaya devam eder);
//     telefonlar "resetcheck" cevabındaki sunucuAdresi ile doğrudan yeni adrese geçer.
//  Geri dönüş: ne=geri (yönlendirme kalkar, Google sunucusu eskisi gibi çalışır).
// Yalnız YÖNETİCİ rolü (ayarlar yetkisiyle) kullanabilir; işlemler Sistem Günlüğü'ne yazılır.
// ============================================================
function tasimaKapisi(e, post) {
  var P = (e && e.parameter) || {};
  if (!post && P.action === 'tasima') return tasimaIslem(P);
  var props = PropertiesService.getScriptProperties();
  var yeni = props.getProperty('YENI_SUNUCU');
  if (yeni) return tasimaYonlendir(e, post, yeni);
  if (props.getProperty('TASIMA_KILIDI') === '1' && !(P.action === 'resetcheck')) {
    var m = { status: 'error', tasiniyor: true, message: 'Sunucu taşınıyor — 2-3 dakika sonra tekrar dene. Kayıtların telefonda saklı, kaybolmaz.' };
    return post ? jsonCikti(m) : outJson(m, P.callback);
  }
  return null;
}
function tasimaYonlendir(e, post, yeni) {
  var P = (e && e.parameter) || {};
  var url = String(yeni).replace(/\/+$/, '') + '/exec';
  var qs = e && e.queryString ? String(e.queryString) : Object.keys(P).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(P[k]); }).join('&');
  try {
    var r = post
      ? UrlFetchApp.fetch(url + (qs ? '?' + qs : ''), { method: 'post', contentType: (e.postData && e.postData.type) || 'text/plain', payload: e.postData ? e.postData.contents : '', muteHttpExceptions: true })
      : UrlFetchApp.fetch(url + (qs ? '?' + qs : ''), { muteHttpExceptions: true });
    var h = r.getHeaders ? r.getHeaders() : {}, tur = String(h['Content-Type'] || h['content-type'] || '');
    return ContentService.createTextOutput(r.getContentText()).setMimeType(/javascript/.test(tur) ? ContentService.MimeType.JAVASCRIPT : ContentService.MimeType.JSON);
  } catch (err) {
    var m = { status: 'error', message: 'Kendi sunucumuza ulaşılamadı — birazdan tekrar dene (' + String(err && err.message || err).substring(0, 120) + ')' };
    return post ? jsonCikti(m) : outJson(m, P.callback);
  }
}
function tasimaHucre(v) { return v instanceof Date ? { $d: v.getTime() } : v; }
function tasimaIslem(P) {
  var a = requirePermission(P.user, P.pass, 'ayarlar');
  if (!a.ok || a.role !== 'yonetici') return outJson({ status: 'error', message: a.ok ? 'Taşımayı yalnızca yönetici yapar' : a.message }, P.callback);
  var props = PropertiesService.getScriptProperties(), ss = SpreadsheetApp.getActiveSpreadsheet(), ne = String(P.ne || '');
  if (ne === 'liste') {
    return outJson({ status: 'ok', surum: GS_VERSION, kilit: props.getProperty('TASIMA_KILIDI') === '1', yeni: props.getProperty('YENI_SUNUCU') || '',
      sekmeler: ss.getSheets().map(function (sh, i) { return { ad: sh.getName(), sira: i, satir: sh.getLastRow(), sutun: sh.getLastColumn(), gizli: sh.isSheetHidden(),
        donmus: sh.getFrozenRows(), maxSatir: sh.getMaxRows(), maxSutun: sh.getMaxColumns() }; }),
      ozellikler: props.getProperties() }, P.callback);
  }
  if (ne === 'sekme') {
    var sh = ss.getSheetByName(String(P.ad || '')); if (!sh) return outJson({ status: 'error', message: 'Sekme yok: ' + P.ad }, P.callback);
    var bas = Math.max(1, parseInt(P.bas, 10) || 1), son = sh.getLastRow(), sut = Math.max(1, sh.getLastColumn());
    var adet = Math.min(Math.max(1, parseInt(P.adet, 10) || 3000), 5000, Math.max(0, son - bas + 1));
    var satirlar = adet > 0 ? sh.getRange(bas, 1, adet, sut).getValues().map(function (r) { return r.map(tasimaHucre); }) : [];
    return outJson({ status: 'ok', ad: sh.getName(), bas: bas, satirlar: satirlar, son: son }, P.callback);
  }
  if (ne === 'kilit') {
    if (String(P.deger) === '1') props.setProperty('TASIMA_KILIDI', '1'); else props.deleteProperty('TASIMA_KILIDI');
    gunlukYaz('tasima', String(P.user), String(P.deger) === '1' ? 'Taşıma başladı: yazma durduruldu' : 'Taşıma kilidi kaldırıldı', false);
    return outJson({ status: 'ok' }, P.callback);
  }
  if (ne === 'bitir') {
    var adres = String(P.adres || '').trim();
    if (!/^https:\/\/[^\s/]+/.test(adres)) return outJson({ status: 'error', message: 'Yeni sunucu adresi https:// ile başlamalı' }, P.callback);
    props.setProperty('YENI_SUNUCU', adres.replace(/\/+$/, '')); props.setProperty('SUNUCU_ADRESI', adres.replace(/\/+$/, '') + '/exec'); props.deleteProperty('TASIMA_KILIDI');
    gunlukYaz('tasima', String(P.user), 'Taşındı: tüm istekler ' + adres + ' adresine aktarılıyor', false);
    return outJson({ status: 'ok' }, P.callback);
  }
  if (ne === 'geri') {
    props.deleteProperty('YENI_SUNUCU'); props.deleteProperty('SUNUCU_ADRESI'); props.deleteProperty('TASIMA_KILIDI');
    gunlukYaz('tasima', String(P.user), 'Taşıma GERİ ALINDI: Google sunucusu yeniden çalışıyor', true);
    return outJson({ status: 'ok' }, P.callback);
  }
  return outJson({ status: 'error', message: 'Bilinmeyen taşıma işlemi' }, P.callback);
}

// ============================================================
// 💵 KASA TAHSİLAT: kasadan veresiye alan (ay sonu ödeyen) carilerin tahsilatı.
// Kasiyer tahsilatı ELLE girer (uygulama kendiliğinden tahsilat oluşturmaz), makbuz basılır.
// ERP'ye YAZILMAZ: muhasebe e-postayla haber alır, ERP'ye kendisi işler. ERP'de aynı tutarda
// tahsilat görününce kayıt kendiliğinden "ERP'de" olur (bakiye iki kez düşülmesin).
// Yetki: 'kasa_tahsilat'. Yönetici dışındakiler yalnız kendilerine atanmış carileri görür.
// "rapor" yetkisi (muhasebe) bütün tahsilatları görür, "ERP'ye işlendi" işaretler.
//   ne: cariler · cari (cariKod) · kaydet · liste · isle · iptal · yetki · yetki_kaydet
// ============================================================
var KASA_TAH_BASLIK = ['Id', 'Makbuz No', 'Zaman', 'Tarih', 'Düzenleyen', 'Cari Kodu', 'Cari Adı', 'Tutar', 'Ödeme Şekli', 'Teslim Eden', 'Açıklama',
  'ERP Bakiyesi', 'Önceki Bakiye', 'Kalan Bakiye', 'Durum', 'ERP Durumu', 'ERP İşleyen', 'ERP Zamanı', 'İptal Eden', 'İptal Nedeni', 'İptal Zamanı', 'Kasa', 'Kasa Seri No', 'Virman'];
// Her kasanın KENDİ sıra numarası (KASA2-000015): kasadan çıkan makbuz destesinde arada eksik numara olmadığı
// kontrol edilebilir. İptal edilen makbuz silinmez, numarası listede "iptal" olarak durur.
var KASA_ADLAR = ['Kasa 1', 'Kasa 2', 'Kasa 3', 'Kasa 4', 'Ofis', 'Saha'];
var KASA_YETKI_BASLIK = ['Personel', 'Cari Kodu', 'Cari Adı', 'Ekleyen', 'Zaman'];
var KASA_YONTEM = ['Nakit', 'Kredi kartı', 'Yemek çeki', 'Havale / EFT', 'Virman', 'Çek / Senet', 'Diğer'];
// Yemek çeki seçilince hangi firma olduğu da seçilir; kayıtta "Yemek çeki - Multinet" gibi yazılır.
var KASA_YEMEK_CEKI = ['Sodexo', 'Multinet', 'Ticket', 'Setcard', 'iWallet', 'Metropol', 'Token Flex'];
function kasaYontemGecerli(y) {
  if (KASA_YONTEM.indexOf(y) !== -1) return y !== 'Yemek çeki';   // Virman'ın carileri kaydette ayrıca denetlenir
  var m = /^Yemek çeki - (.+)$/.exec(String(y || ''));
  return !!m && KASA_YEMEK_CEKI.indexOf(m[1]) !== -1;
}
// Her makbuz 2 nüsha basılır (müşteri + firma); her basılan nüshanın kendi BASKI NO'su olur (B-000123).
// Muhasebe bir makbuzun kaç kez, kim tarafından, nereden basıldığını görür. İlk baskıdan sonrakiler "KOPYA" yazar.
var KASA_BASKI_BASLIK = ['Baskı No', 'Makbuz Id', 'Makbuz No', 'Zaman', 'Yazdıran', 'Nüsha', 'Yol', 'Tür'];
var KASA_NUSHALAR = ['MÜŞTERİ NÜSHASI', 'FİRMA NÜSHASI'];
function kasaBaskiAyir(mt, ben, yol) {
  var lock = LockService.getScriptLock();
  try { lock.waitLock(20000); } catch (le) { throw new Error('Sunucu meşgul, tekrar dene'); }
  try {
    var onceki = kasaSatirlar('KasaBaski', KASA_BASKI_BASLIK).filter(function (r) { return String(r[1]) === mt.id; }).length;
    var kopya = onceki > 0, props = PropertiesService.getScriptProperties(), no = parseInt(props.getProperty('KASA_BASKI_NO') || '0', 10) || 0, z = simdiMetin();
    var satirlar = KASA_NUSHALAR.map(function (n) { no++; return ['B-' + ('000000' + no).slice(-6), mt.id, mt.no, z, String(ben).substring(0, 60), n, String(yol).substring(0, 80), kopya ? 'kopya' : 'ilk']; });
    props.setProperty('KASA_BASKI_NO', String(no));
    var sh = kasaSayfa('KasaBaski', KASA_BASKI_BASLIK), h = sh.getLastRow() + 1;
    sh.getRange(h, 1, satirlar.length, KASA_BASKI_BASLIK.length).setNumberFormat('@').setValues(satirlar);
    return { kopya: kopya, onceki: onceki, baskilar: satirlar.map(function (r) { return { no: r[0], nusha: r[5] }; }), kayit: satirlar.map(kasaBaskiSatir) };
  } finally { lock.releaseLock(); }
}
function kasaBaskiSatir(r) { return [String(r[0]), String(r[3]), String(r[4]), String(r[5]), String(r[6]), String(r[7])]; }   // no, zaman, kim, nüsha, yol, tür
function kasaBaskiHarita() {
  var m = {};
  kasaSatirlar('KasaBaski', KASA_BASKI_BASLIK).forEach(function (r) { var k = String(r[1]); (m[k] = m[k] || []).push(kasaBaskiSatir(r)); });
  return m;
}
function kasaSayfa(ad, baslik) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName(ad);
  if (!sh) { sh = ss.insertSheet(ad); sh.getRange(1, 1, 1, baslik.length).setValues([baslik]); sh.setFrozenRows(1); }
  else if (String(sh.getRange(1, baslik.length).getValue()) !== baslik[baslik.length - 1]) sh.getRange(1, 1, 1, baslik.length).setValues([baslik]);   // yeni sütunlar
  return sh;
}
function kasaSatirlar(ad, baslik) {
  var sh = kasaSayfa(ad, baslik);
  return sh.getLastRow() < 2 ? [] : sh.getRange(2, 1, sh.getLastRow() - 1, baslik.length).getValues();
}
function kasaPara(n) { return Math.round((Number(n) || 0) * 100) / 100; }
// Bu kişinin girebileceği cariler: { kod: ad }; null = hepsi (yönetici).
// Saha tahsilatında hangi cariler: yöneticinin atadıkları + plasiyerin kendi müşterileri + şoförün sevkiyattaki siparişlerinin carileri.
// Plasiyer yönetimi yetkisi olan bütün carilere girebilir (plasiyer ekranındaki gibi).
function kasaSahaIzin(auth, ben, izin) {
  var pY = auth.permissions, b = String(ben || '').toLowerCase();
  if (pY.indexOf('plasiyer_yonetim') !== -1) return null;
  var m = {}; Object.keys(izin || {}).forEach(function (k) { m[k] = izin[k]; });
  try {
    if (pY.indexOf('plasiyer') !== -1) { var at = plsAtamalar(); Object.keys(at).forEach(function (k) { if (at[k].plasiyer.toLowerCase() === b) m[k] = at[k].ad; }); }
    if (pY.indexOf('sevkiyat') !== -1 || pY.indexOf('siparis_hazirla') !== -1) {
      var bugun = ekipBugun(), sinir = ekipGunEkle(bugun, -3), hz = hzHarita();
      plsOkuDan('PlasiyerBelge', 3, function (v) { return plsTarih(v) >= ekipGunEkle(bugun, -30); }).forEach(function (r) {
        var h = hz[String(r[0])]; if (!h || h.durum !== 'teslim') return;
        var sv = (h.ek && h.ek.sevk) || {};
        if (sv.durum === 'edildi' && String(sv.zaman || '').slice(0, 10) < sinir) return;   // teslimden sonra 3 gün tahsilat alınabilir
        var bn = plsBelgeNesne(r, false); if (bn.cariKod) m[bn.cariKod] = bn.cariAd || m[bn.cariKod] || '';
      });
    }
  } catch (e) { gunlukYaz('kasa', ben, 'Saha cari listesi: ' + e, true); }
  return m;
}
function kasaIzinli(auth, ben) {
  if (auth.role === 'yonetici') return null;
  var m = {}, b = String(ben || '').trim().toLowerCase();
  kasaSatirlar('KasaCariYetki', KASA_YETKI_BASLIK).forEach(function (r) { if (String(r[0]).trim().toLowerCase() === b && r[1]) m[String(r[1])] = String(r[2] || ''); });
  return m;
}
function kasaCariHarita() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Cari'), m = {};
  if (sh && sh.getLastRow() >= 2) sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues().forEach(function (r) { if (r[1]) m[String(r[1]).trim()] = { ad: String(r[0] || ''), bakiye: r[2] === '' ? null : Number(r[2]) }; });
  return m;
}
function kasaNesne(r) {
  return { id: String(r[0]), no: String(r[1]), zaman: String(r[2]), tarih: String(r[3]), personel: String(r[4]), cariKod: String(r[5]), cariAd: String(r[6]), tutar: Number(r[7]) || 0,
    yontem: String(r[8]), teslimEden: String(r[9]), aciklama: String(r[10]), erpBakiye: r[11] === '' ? null : Number(r[11]), onceki: r[12] === '' ? null : Number(r[12]),
    virman: (function () { try { return r[23] ? JSON.parse(String(r[23])) : null; } catch (e) { return null; } })(),
    kalan: r[13] === '' ? null : Number(r[13]), durum: String(r[14] || 'aktif'), erpDurum: String(r[15] || 'bekliyor'), erpIsleyen: String(r[16] || ''), erpZaman: String(r[17] || ''),
    iptalEden: String(r[18] || ''), iptalNeden: String(r[19] || ''), iptalZaman: String(r[20] || ''), kasa: String(r[21] || ''), seri: String(r[22] || '') };
}
// ERP ekstresi (saatte bir gelir) + eşleştirme: ERP'de aynı carinin, aynı tutarda ALACAK satırı (tahsilat) tahsilattan
// sonra görünmüşse o tahsilat "ERP'de" sayılır. Her ERP satırı tek bir tahsilatla eşleşir.
function kasaEkstre(cariKod) {
  var ayar = dbAyar(); if (!ayar) return null;
  try { var r = dbCagir(ayar, 'cari_hareket', { p_cari_kod: cariKod, p_gun: 90, p_limit: 300 }); return r && r.status === 'ok' ? r : null; } catch (e) { return null; }
}
function kasaEslestir(cariKod, ekstre) {
  if (!ekstre) return 0;
  var sh = kasaSayfa('KasaTahsilat', KASA_TAH_BASLIK), satir = kasaSatirlar('KasaTahsilat', KASA_TAH_BASLIK), kullanilan = {}, isaret = 0;
  var erp = (ekstre.satirlar || []).filter(function (x) { return Number(x[5]) > 0 && !/fatura|iade|irsaliye/i.test(String(x[1] || '')) && (!x[7] || x[7] === 'TRY' || x[7] === 'TL'); })
    .map(function (x, i) { var t = String(x[0]).split('.'); return { i: i, gun: t.length === 3 ? t[2] + '-' + t[1] + '-' + t[0] : '', tutar: kasaPara(x[5]), aciklama: String(x[1] || '') + ' ' + String(x[2] || '') }; });
  // Daha önce bir tahsilatla eşleşmiş ERP satırları tekrar kullanılmaz (aynı gün aynı tutar iki tahsilat olabilir).
  var anahtar = function (x) { return x.gun + '|' + x.tutar.toFixed(2) + '|' + x.aciklama; }, eskiSay = {};
  satir.forEach(function (r) { var m = /\[\[(.+)\]\]$/.exec(String(r[16] || '')); if (String(r[5]) === cariKod && String(r[15]) === 'erp_otomatik' && m) eskiSay[m[1]] = (eskiSay[m[1]] || 0) + 1; });
  erp.forEach(function (x) { var k = anahtar(x); if (eskiSay[k] > 0) { eskiSay[k]--; kullanilan[x.i] = 1; } });
  satir.forEach(function (r, i) {
    if (String(r[5]) !== cariKod) return;
    if (String(r[14] || 'aktif') !== 'aktif' || String(r[15] || 'bekliyor') !== 'bekliyor') return;
    var tarih = String(r[3]), tutar = kasaPara(r[7]);
    var e = erp.filter(function (x) { return !kullanilan[x.i] && Math.abs(x.tutar - tutar) < 0.01 && x.gun >= tarih; })
      .sort(function (a, b) { return a.gun < b.gun ? -1 : 1; })[0];
    if (!e) return;
    kullanilan[e.i] = 1; isaret++;
    sh.getRange(i + 2, 16, 1, 3).setValues([['erp_otomatik', 'ERP: ' + e.gun + ' ' + e.aciklama.substring(0, 50) + ' [[' + anahtar(e) + ']]', simdiMetin()]]);
  });
  return isaret;
}
function kasaCariOzet(cariKod, ekstre) {
  var bekleyen = kasaSatirlar('KasaTahsilat', KASA_TAH_BASLIK).map(kasaNesne).filter(function (t) { return t.cariKod === cariKod && t.durum === 'aktif' && t.erpDurum === 'bekliyor'; });
  var erpB = null;
  if (ekstre && ekstre.bakiye) {   // TL bakiyesi (ERP'de döviz alanı 'TL', 'TRY' ya da boş gelebilir)
    var tlKeys = ['TL', 'TRY', ''].filter(function (d) { return ekstre.bakiye[d] !== undefined; });
    if (tlKeys.length) erpB = kasaPara(tlKeys.reduce(function (t, d) { return t + Number(ekstre.bakiye[d] || 0); }, 0));
  }
  if (erpB === null) { var c = kasaCariHarita()[cariKod]; if (c && c.bakiye !== null && !isNaN(c.bakiye)) erpB = kasaPara(c.bakiye); }
  var bekToplam = kasaPara(bekleyen.reduce(function (t, x) { return t + x.tutar; }, 0));
  return { erpBakiye: erpB, bekleyen: bekleyen, bekleyenToplam: bekToplam, guncel: erpB === null ? null : kasaPara(erpB - bekToplam), sonVeri: ekstre ? ekstre.sonVeri : '' };
}
function kasaTahsilat(p, callback) {
  var auth = kimlikOnbellek(p.user, p.pass);
  if (!auth.ok) return outJson({ status: 'error', kimlik: true, message: 'Giriş gerekli — çıkış yapıp tekrar giriş yap' }, callback);
  var ben = String(p.user || '').trim(), yon = auth.role === 'yonetici', muhasebe = yon || auth.permissions.indexOf('rapor') !== -1;
  var kasaYetki = yon || auth.permissions.indexOf('kasa_tahsilat') !== -1;
  // SAHA tahsilatı: plasiyer ve sevkiyat (şoför) müşteride makbuzla tahsilat alır; kasa makbuzuyla aynı kayıt, "Saha" sıra numarası.
  var pY = auth.permissions, saha = !kasaYetki && (pY.indexOf('plasiyer') !== -1 || pY.indexOf('plasiyer_yonetim') !== -1 || pY.indexOf('sevkiyat') !== -1);
  var kasa = kasaYetki || saha;
  var ne = String(p.ne || 'cariler');
  if (!kasa && !(muhasebe && (ne === 'liste' || ne === 'isle'))) return outJson({ status: 'error', message: 'Kasa Tahsilat yetkin yok — yöneticinden iste' }, callback);
  var izin = kasa ? kasaIzinli(auth, ben) : {};
  if (izin !== null && saha) izin = kasaSahaIzin(auth, ben, izin);
  var izinVar = function (kod) { return izin === null || Object.prototype.hasOwnProperty.call(izin, kod); };
  var cariKod = String(p.cariKod || '').trim().substring(0, 80);
  if (ne === 'cariler') {
    var cari = kasaCariHarita(), l = [];
    if (izin === null) Object.keys(cari).forEach(function (k) { l.push([k, cari[k].ad, cari[k].bakiye]); });
    else Object.keys(izin).forEach(function (k) { l.push([k, (cari[k] && cari[k].ad) || izin[k], cari[k] ? cari[k].bakiye : null]); });
    return outJson({ status: 'ok', hepsi: izin === null, cariler: l, yontemler: KASA_YONTEM, yemekCeki: KASA_YEMEK_CEKI, kasalar: KASA_ADLAR, muhasebe: muhasebe }, callback);
  }
  if (ne === 'virman_cariler') {
    // Virman: POS'u kullanılan cari (genelde toptancı) bütün cari listesinden seçilir; bakiye yönüyle (borçlu/alacaklı olduğumuz).
    var vc = kasaCariHarita(), vl = [];
    Object.keys(vc).forEach(function (k) { vl.push([k, vc[k].ad, vc[k].bakiye]); });
    return outJson({ status: 'ok', cariler: vl }, callback);
  }
  if (ne === 'cari') {
    if (!cariKod || !izinVar(cariKod)) return outJson({ status: 'error', message: 'Bu cariye giriş yetkin yok' }, callback);
    var ek = kasaEkstre(cariKod);
    kasaEslestir(cariKod, ek);
    var oz = kasaCariOzet(cariKod, ek);
    var son = kasaSatirlar('KasaTahsilat', KASA_TAH_BASLIK).map(kasaNesne).filter(function (t) { return t.cariKod === cariKod; }).slice(-30).reverse();
    var bh = kasaBaskiHarita(); son.forEach(function (t) { t.baskilar = bh[t.id] || []; });
    return outJson({ status: 'ok', cariKod: cariKod, cariAd: (ek && ek.cariAd) || ((kasaCariHarita()[cariKod] || {}).ad) || (izin && izin[cariKod]) || cariKod,
      ozet: oz, tahsilatlar: son, ekstre: ek ? (ek.satirlar || []).slice(0, 60) : null, ekstreYok: !ek }, callback);
  }
  if (ne === 'kaydet') {
    if (!cariKod || !izinVar(cariKod)) return outJson({ status: 'error', message: 'Bu cariye giriş yetkin yok' }, callback);
    var id = String(p.id || '').replace(/[^A-Za-z0-9_-]/g, '').substring(0, 60);
    var tutar = kasaPara(String(p.tutar || '').replace(',', '.'));
    var yontem = String(p.yontem || ''), teslim = String(p.teslimEden || '').trim().substring(0, 80), acik = String(p.aciklama || '').trim().substring(0, 200);
    if (!id) return outJson({ status: 'error', message: 'Kayıt kimliği yok' }, callback);
    if (!(tutar > 0) || tutar > 10000000) return outJson({ status: 'error', message: 'Tutar geçersiz' }, callback);
    if (!kasaYontemGecerli(yontem)) return outJson({ status: 'error', message: yontem === 'Yemek çeki' ? 'Yemek çekinin firmasını seç' : 'Ödeme şeklini seç' }, callback);
    if (teslim.length < 2) return outJson({ status: 'error', message: 'Ödeme yapanın adını yaz' }, callback);
    // Virman: borçlu olduğumuz cari (POS'u kullanılan, ör. toptancı) ↔ alacaklı olduğumuz cari (genelde bu makbuzun carisi)
    var virman = '';
    if (yontem === 'Virman') {
      var vp; try { vp = JSON.parse(String(p.virman || '{}')); } catch (ve) { vp = {}; }
      var vch = kasaCariHarita(), vb = String(vp.b || '').trim(), va = String(vp.a || '').trim();
      if (!vch[vb]) return outJson({ status: 'error', message: 'Virman: borçlu olduğumuz cariyi seç' }, callback);
      if (!vch[va]) return outJson({ status: 'error', message: 'Virman: alacaklı olduğumuz cariyi seç' }, callback);
      if (vb === va) return outJson({ status: 'error', message: 'Virman: iki cari aynı olamaz' }, callback);
      virman = JSON.stringify({ borclu: { kod: vb, ad: vch[vb].ad }, alacakli: { kod: va, ad: vch[va].ad }, aciklama: String(vp.ac || '').trim().substring(0, 200) });
    }
    var kasaAd = saha ? 'Saha' : String(p.kasa || '').trim();
    if (KASA_ADLAR.indexOf(kasaAd) === -1) return outJson({ status: 'error', message: 'Bu cihazın kasasını seç (Kasa 1, Kasa 2…)' }, callback);
    var lock = LockService.getScriptLock();
    try { lock.waitLock(20000); } catch (le) { return outJson({ status: 'error', message: 'Sunucu meşgul, tekrar dene' }, callback); }
    try {
      var onceki_ = kasaSatirlar('KasaTahsilat', KASA_TAH_BASLIK).map(kasaNesne).filter(function (t) { return t.id === id; })[0];
      if (onceki_) return outJson({ status: 'ok', tahsilat: onceki_, tekrar: true }, callback);   // aynı kayıt ikinci kez gelirse (internet kopması) çift olmaz
      var ek2 = kasaEkstre(cariKod);
      kasaEslestir(cariKod, ek2);
      var oz2 = kasaCariOzet(cariKod, ek2);
      var props = PropertiesService.getScriptProperties(), no = (parseInt(props.getProperty('KASA_MAKBUZ_NO') || '0', 10) || 0) + 1;
      props.setProperty('KASA_MAKBUZ_NO', String(no));
      var makbuz = 'KT-' + ('000000' + no).slice(-6), zaman = simdiMetin(), tarih = Utilities.formatDate(new Date(), 'Europe/Istanbul', 'yyyy-MM-dd');
      var kAnahtar = 'KASA_SERI_' + kasaAd.toUpperCase().replace(/[^A-Z0-9]/g, ''), kNo = (parseInt(props.getProperty(kAnahtar) || '0', 10) || 0) + 1;
      props.setProperty(kAnahtar, String(kNo));
      var seri = kasaAd.toUpperCase().replace(/[^A-Z0-9]/g, '') + '-' + ('000000' + kNo).slice(-6);
      var cariAd = (ek2 && ek2.cariAd) || ((kasaCariHarita()[cariKod] || {}).ad) || (izin && izin[cariKod]) || cariKod;
      var onceki = oz2.guncel, kalan = onceki === null ? '' : kasaPara(onceki - tutar);
      var satir = [id, makbuz, zaman, tarih, ben, cariKod, cariAd, tutar, yontem, teslim, acik, oz2.erpBakiye === null ? '' : oz2.erpBakiye, onceki === null ? '' : onceki, kalan,
        'aktif', 'bekliyor', '', '', '', '', '', kasaAd, seri, virman];
      var sh = kasaSayfa('KasaTahsilat', KASA_TAH_BASLIK), hedef = sh.getLastRow() + 1;
      sh.getRange(hedef, 1, 1, 6).setNumberFormat('@');
      sh.getRange(hedef, 1, 1, satir.length).setValues([satir]);
      var t = kasaNesne(satir);
      gunlukYaz('kasa', ben, 'Tahsilat ' + makbuz + ' (' + seri + '): ' + cariAd + ' ' + trSayi(tutar, 2) + ' TL (' + yontem + ')', false);
      try { kasaMail(t, 'YENİ'); } catch (me) { /* mail gitmese de kayıt güvende */ }
      return outJson({ status: 'ok', tahsilat: t }, callback);
    } finally { lock.releaseLock(); }
  }
  if (ne === 'liste') {
    var gun = Math.min(400, Math.max(1, parseInt(p.gun, 10) || 7)), sinir = Utilities.formatDate(new Date(Date.now() - (gun - 1) * 86400000), 'Europe/Istanbul', 'yyyy-MM-dd');
    var hepsi = kasaSatirlar('KasaTahsilat', KASA_TAH_BASLIK).map(kasaNesne);
    if (p.eslestir === '1' && muhasebe) {   // ERP'ye işlenmemişleri ERP ekstresiyle karşılaştır (en çok 15 cari)
      var kodlar = {}; hepsi.forEach(function (t) { if (t.durum === 'aktif' && t.erpDurum === 'bekliyor') kodlar[t.cariKod] = 1; });
      Object.keys(kodlar).slice(0, 15).forEach(function (k) { kasaEslestir(k, kasaEkstre(k)); });
      hepsi = kasaSatirlar('KasaTahsilat', KASA_TAH_BASLIK).map(kasaNesne);
    }
    var l2 = hepsi.filter(function (t) {
      if (!muhasebe && t.personel.toLowerCase() !== ben.toLowerCase()) return false;
      if (p.bekleyen === '1') return t.durum === 'aktif' && t.erpDurum === 'bekliyor';
      return t.tarih >= sinir;
    }).reverse();
    var bh2 = kasaBaskiHarita(); l2 = l2.slice(0, 1000); l2.forEach(function (t) { t.baskilar = bh2[t.id] || []; });
    return outJson({ status: 'ok', tahsilatlar: l2, muhasebe: muhasebe, kasalar: KASA_ADLAR }, callback);
  }
  if (ne === 'isle' || ne === 'iptal') {
    var tid = String(p.id || '').substring(0, 60), sh2 = kasaSayfa('KasaTahsilat', KASA_TAH_BASLIK), rows = kasaSatirlar('KasaTahsilat', KASA_TAH_BASLIK);
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i][0]) !== tid) continue;
      var t2 = kasaNesne(rows[i]);
      if (ne === 'isle') {
        if (!muhasebe) return outJson({ status: 'error', message: 'Yalnız muhasebe / yönetici işaretler' }, callback);
        var geri = String(p.geri) === '1';
        sh2.getRange(i + 2, 16, 1, 3).setValues([[geri ? 'bekliyor' : 'erp_elle', geri ? '' : ben, geri ? '' : simdiMetin()]]);
        gunlukYaz('kasa', ben, 'Tahsilat ' + t2.no + (geri ? ' ERP işareti geri alındı' : ' ERP\'ye işlendi olarak işaretlendi'), false);
      } else {
        var bugun = Utilities.formatDate(new Date(), 'Europe/Istanbul', 'yyyy-MM-dd');
        if (t2.durum !== 'aktif') return outJson({ status: 'error', message: 'Bu makbuz zaten iptal' }, callback);
        if (!yon && !(t2.personel.toLowerCase() === ben.toLowerCase() && t2.tarih === bugun)) return outJson({ status: 'error', message: 'Yalnız aynı gün, makbuzu düzenleyen iptal edebilir; sonrası yöneticide' }, callback);
        var neden = String(p.neden || '').trim().substring(0, 150);
        if (neden.length < 3) return outJson({ status: 'error', message: 'İptal nedenini yaz' }, callback);
        sh2.getRange(i + 2, 15, 1, 1).setValue('iptal');
        sh2.getRange(i + 2, 19, 1, 3).setValues([[ben, neden, simdiMetin()]]);
        t2.durum = 'iptal'; t2.iptalEden = ben; t2.iptalNeden = neden;
        gunlukYaz('kasa', ben, 'Tahsilat ' + t2.no + ' İPTAL: ' + neden, true);
        try { kasaMail(t2, 'İPTAL'); } catch (me2) { /* önemli değil */ }
      }
      return outJson({ status: 'ok' }, callback);
    }
    return outJson({ status: 'error', message: 'Makbuz bulunamadı' }, callback);
  }
  if (ne === 'yazicilar') {
    // Baskı programının bildirdiği yazıcılar: "Makbuz" biçimi işaretli olanlar önce.
    var yl = baskiYazicilar().filter(function (y) { return !y.gizli; }).map(function (y) { return [y.kimlik, y.ad, y.konum, y.cevrimici, y.bicimler.indexOf('makbuz') !== -1]; });
    yl.sort(function (a, b) { return (b[4] - a[4]) || (b[3] - a[3]); });
    return outJson({ status: 'ok', yazicilar: yl }, callback);
  }
  if (ne === 'baski' || ne === 'yazdir') {
    var mid = String(p.id || '').substring(0, 60), tum = kasaSatirlar('KasaTahsilat', KASA_TAH_BASLIK).map(kasaNesne);
    var mt = tum.filter(function (t) { return t.id === mid; })[0];
    if (!mt) return outJson({ status: 'error', message: 'Makbuz bulunamadı' }, callback);
    if (!muhasebe && mt.personel.toLowerCase() !== ben.toLowerCase() && !izinVar(mt.cariKod)) return outJson({ status: 'error', message: 'Bu makbuzu yazdırma yetkin yok' }, callback);
  }
  if (ne === 'baski') {
    // Telefondan (Bluetooth) ya da tarayıcıdan basılacak makbuz için 2 nüshanın baskı numaraları.
    var yolA = { bt: 'Mobil yazıcı (Bluetooth)', tarayici: 'Tarayıcıdan yazdır' }[String(p.yol || '')] || 'Diğer';
    try { var ba = kasaBaskiAyir(mt, ben, yolA); } catch (be) { return outJson({ status: 'error', message: String(be.message || be) }, callback); }
    gunlukYaz('kasa', ben, 'Makbuz ' + mt.no + ' basıldı (' + yolA + '): ' + ba.baskilar.map(function (b) { return b.no; }).join(', ') + (ba.kopya ? ' — KOPYA' : ''), false);
    return outJson({ status: 'ok', kopya: ba.kopya, baskilar: ba.baskilar, kayit: ba.kayit }, callback);
  }
  if (ne === 'yazdir') {
    // Makbuzu kasadaki (ağdaki) termal yazıcıya gönderir: baskı programı alıp basar.
    var yz = baskiYazicilar().filter(function (y) { return y.kimlik === String(p.yazici || ''); })[0];
    if (!yz) return outJson({ status: 'error', message: 'Yazıcı bulunamadı' }, callback);
    try { var bk = kasaBaskiAyir(mt, ben, 'Kasa yazıcısı: ' + yz.ad); } catch (be2) { return outJson({ status: 'error', message: String(be2.message || be2) }, callback); }
    var isId = 'KT' + Utilities.getUuid().replace(/-/g, '').substring(0, 20), z = baskiZaman();
    var veriM = JSON.stringify({ liste: [], ayar: { bicim: 'makbuz' }, makbuz: { t: mt, kopya: bk.kopya, baskilar: bk.baskilar, unvan: (typeof FIRMA_UNVAN_SUNUCU !== 'undefined' ? FIRMA_UNVAN_SUNUCU : 'Murat Pastane Bakliyat Ltd. Şti.') } });
    var bsh = baskiSayfa(BASKI_IS_SEKME, BASKI_IS_BASLIK);
    bsh.getRange(bsh.getLastRow() + 1, 1, 1, 10).setNumberFormat('@').setValues([[isId, z, ben.substring(0, 60), yz.kimlik, 'makbuz', '1', yz.mod === 'manuel' ? 'onay_bekliyor' : 'bekliyor', '', z, veriM]]);
    var fazla = bsh.getLastRow() - 1 - BASKI_IS_SAKLA; if (fazla > 0) bsh.deleteRows(2, fazla);
    gunlukYaz('kasa', ben, 'Makbuz ' + mt.no + ' yazıcıya gönderildi: ' + yz.ad, false);
    return outJson({ status: 'ok', isId: isId, cevrimici: yz.cevrimici, yazici: yz.ad, kayit: bk.kayit }, callback);
  }
  if (ne === 'yetki' || ne === 'yetki_kaydet') {
    if (!yon) return outJson({ status: 'error', message: 'Cari yetkisini yalnız yönetici verir' }, callback);
    if (ne === 'yetki_kaydet') {
      var kisi = String(p.personel || '').trim().substring(0, 60);
      var kodlar2; try { kodlar2 = JSON.parse(String(p.kodlar || '[]')); } catch (je) { kodlar2 = null; }
      if (!kisi || !Array.isArray(kodlar2)) return outJson({ status: 'error', message: 'Eksik bilgi' }, callback);
      var cariH = kasaCariHarita(), shy = kasaSayfa('KasaCariYetki', KASA_YETKI_BASLIK);
      var kalanlar = kasaSatirlar('KasaCariYetki', KASA_YETKI_BASLIK).filter(function (r) { return String(r[0]).trim().toLowerCase() !== kisi.toLowerCase(); });
      kodlar2.slice(0, 500).forEach(function (k) { k = String(k).trim().substring(0, 80); if (k) kalanlar.push([kisi, k, (cariH[k] && cariH[k].ad) || '', ben, simdiMetin()]); });
      if (shy.getLastRow() > 1) shy.getRange(2, 1, shy.getLastRow() - 1, KASA_YETKI_BASLIK.length).clearContent();
      if (kalanlar.length) shy.getRange(2, 1, kalanlar.length, KASA_YETKI_BASLIK.length).setValues(kalanlar);
      gunlukYaz('kasa', ben, kisi + ' için kasa tahsilat carileri: ' + kodlar2.length + ' cari', false);
    }
    var kl = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Kullanicilar'), kisiler = [];
    if (kl && kl.getLastRow() >= 2) kl.getRange(2, 1, kl.getLastRow() - 1, 5).getValues().forEach(function (r) {
      var yk = String(r[3] || '').split(',').map(function (s) { return s.trim(); });
      if (r[0] && String(r[2]).toLowerCase() !== 'yonetici' && yk.indexOf('kasa_tahsilat') !== -1 && String(r[4] || 'evet').toLowerCase() !== 'hayir') kisiler.push(String(r[0]).trim());
    });
    var atama = {};
    kasaSatirlar('KasaCariYetki', KASA_YETKI_BASLIK).forEach(function (r) { var k2 = String(r[0]).trim(); if (!k2) return; (atama[k2] = atama[k2] || []).push([String(r[1]), String(r[2])]); });
    return outJson({ status: 'ok', kisiler: kisiler, atama: atama }, callback);
  }
  return outJson({ status: 'error', message: 'Bilinmeyen işlem' }, callback);
}
function kasaMail(t, tur) {
  var props = PropertiesService.getScriptProperties();
  var raw = props.getProperty('TAHSILAT_EMAIL'); if (raw === null) raw = props.getProperty('MAL_EMAIL');
  var to = (raw === null) ? VARSAYILAN_MAL_EMAIL : raw;
  if (!to) return false;
  var tl = function (n) { return n === null || n === '' || isNaN(n) ? '—' : trSayi(n, 2) + ' TL' + (Number(n) > 0 ? ' (borç)' : Number(n) < 0 ? ' (alacak)' : ''); };
  MailApp.sendEmail({ to: to,
    subject: (tur === 'İPTAL' ? '❌ İPTAL — ' : '💵 ') + 'Kasa tahsilatı ' + t.no + ': ' + t.cariAd + ' ' + trSayi(t.tutar, 2) + ' TL',
    body: (tur === 'İPTAL' ? 'AŞAĞIDAKİ TAHSİLAT İPTAL EDİLDİ (' + t.iptalEden + ': ' + t.iptalNeden + '). ERP\'ye işlendiyse ERP\'den de geri alın.\n\n' :
      'Kasada tahsilat alındı. ERP\'ye OTOMATİK YAZILMADI — muhasebe ERP\'ye kasa tahsilatı olarak işlemeli.\n' +
      'ERP\'ye işlenince uygulama aynı tutarı ERP\'de görüp kendiliğinden "ERP\'de" yapar (saatte bir).\n\n') +
      'Makbuz no: ' + t.no + (t.seri ? '\nKasa: ' + t.kasa + ' — seri no ' + t.seri : '') + '\nTarih: ' + t.zaman + '\nCari: ' + t.cariAd + ' (' + t.cariKod + ')\nTutar: ' + trSayi(t.tutar, 2) + ' TL\nÖdeme şekli: ' + t.yontem +
      (t.virman ? '\nVİRMAN — Borçlu olduğumuz cari: ' + t.virman.borclu.ad + ' (' + t.virman.borclu.kod + ')\n          Alacaklı olduğumuz cari: ' + t.virman.alacakli.ad + ' (' + t.virman.alacakli.kod + ')' + (t.virman.aciklama ? '\n          Virman açıklaması: ' + t.virman.aciklama : '') : '') +
      '\nÖdeme yapan: ' + t.teslimEden + '\nDüzenleyen (kasiyer): ' + t.personel + (t.aciklama ? '\nAçıklama: ' + t.aciklama : '') +
      '\n\nÖnceki bakiye: ' + tl(t.onceki) + '\nKalan bakiye: ' + tl(t.kalan) + '\n(ERP bakiyesi: ' + tl(t.erpBakiye) + ')' });
  return true;
}


// ============================================================
// 💰 KÂRLILIK RAPORU — hangi ürün para kazandırıyor, hangisi sadece sürüm yapıyor, fiyatlar enflasyona yetişiyor mu.
// Yetki: yönetici ya da 'karlilik'. Maliyet bilgisi içerdiği için başka hiçbir yetki göremez. ERP'ye yazmaz.
// Veri: karlilik_veri (035_karlilik.sql) + Katalog (stok, güncel satış fiyatı, KDV) + aylık TÜFE (yönetici düzenler).
// ============================================================
var TUFE_OZELLIK = 'TUFE_AYLIK';
// TÜİK aylık TÜFE değişimi (%). Yönetici Kârlılık → Enflasyon'dan düzeltir / yeni ayı ekler.
var TUFE_VARSAYILAN = {
  '2025-01': 5.03, '2025-02': 2.27, '2025-03': 2.46, '2025-04': 3.00, '2025-05': 1.53, '2025-06': 1.37,
  '2025-07': 2.06, '2025-08': 2.04, '2025-09': 3.23, '2025-10': 2.55, '2025-11': 0.87, '2025-12': 0.89,
  '2026-01': 4.84, '2026-02': 2.96, '2026-03': 1.94, '2026-04': 4.18, '2026-05': 1.71, '2026-06': 0.99,
  '2026-07': 1.78, '2026-08': 1.84, '2026-09': 1.84
};
function tufeOku() {
  var v = null; try { v = JSON.parse(PropertiesService.getScriptProperties().getProperty(TUFE_OZELLIK) || 'null'); } catch (e) { v = null; }
  var m = {}; Object.keys(TUFE_VARSAYILAN).forEach(function (k) { m[k] = TUFE_VARSAYILAN[k]; });
  if (v && typeof v === 'object') Object.keys(v).forEach(function (k) { if (/^\d{4}-\d{2}$/.test(k)) { if (v[k] === null) delete m[k]; else m[k] = Number(v[k]); } });
  return m;
}
function karlilik(p, callback) {
  var auth = kimlikOnbellek(p.user, p.pass);
  if (!auth.ok) return outJson({ status: 'error', kimlik: true, message: 'Giriş gerekli — çıkış yapıp tekrar giriş yap' }, callback);
  var yon = auth.role === 'yonetici';
  if (!yon && auth.permissions.indexOf('karlilik') === -1) return outJson({ status: 'error', message: 'Kârlılık raporu yetkin yok — yöneticinden iste' }, callback);
  var ne = String(p.ne || 'rapor');
  if (ne === 'tufe_kaydet') {
    if (!yon) return outJson({ status: 'error', message: 'Enflasyon oranlarını yalnız yönetici değiştirir' }, callback);
    var gelen = {}; try { gelen = JSON.parse(String(p.tufe || '{}')) || {}; } catch (e) { return outJson({ status: 'error', message: 'Bozuk veri' }, callback); }
    var kayit = {};
    Object.keys(gelen).slice(0, 120).forEach(function (k) {
      if (!/^\d{4}-\d{2}$/.test(k)) return;
      var v = gelen[k]; if (v === null || v === '') { kayit[k] = null; return; }
      v = Number(String(v).replace(',', '.')); if (isFinite(v) && v > -20 && v < 50) kayit[k] = Math.round(v * 100) / 100;
    });
    PropertiesService.getScriptProperties().setProperty(TUFE_OZELLIK, JSON.stringify(kayit));
    return outJson({ status: 'ok', tufe: tufeOku() }, callback);
  }
  var ayar = dbAyar();
  if (!ayar) return outJson({ status: 'error', message: 'Veri tabanı bağlantısı kapalı' }, callback);
  // 🩺 Mağaza Sağlık Raporu (038): ERP bilgisayarı hazırlayıp bırakır; burada yalnız okunur / yeniden istenir.
  if (ne === 'saglik' || ne === 'saglik_iste') {
    var sr;
    try {
      if (ne === 'saglik_iste') dbCagir(ayar, 'saglik_istek_yaz', { p_kim: String(p.user || '').substring(0, 60) });
      sr = dbCagir(ayar, 'saglik_rapor_oku', { p_id: p.id ? Number(p.id) : null });
    } catch (e) {
      var em = String(e.message || e);
      return outJson({ status: 'error', message: /saglik_rapor_oku|saglik_istek_yaz|PGRST202/.test(em) ? 'Sağlık raporu veri tabanında kurulu değil — 038_saglik_raporu.sql çalıştırılmalı' : 'Veri tabanına ulaşılamadı: ' + em.substring(0, 150) }, callback);
    }
    return outJson(sr || { status: 'error', message: 'Boş cevap' }, callback);
  }
  var gun = Math.min(Math.max(parseInt(p.gun, 10) || 90, 7), 400);
  // Katalog: stok kodu → KDV, toplam stok, güncel satış fiyatı (KDV dahil), son net alış
  var kat = {}, sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Katalog');
  if (sh && sh.getLastRow() > 1) {
    var gen = Math.min(Math.max(sh.getLastColumn(), 6), KATALOG_BASLIK.length);
    sh.getRange(2, 1, sh.getLastRow() - 1, gen).getValues().forEach(function (r) {
      var kod = String(r[2] || '').trim(); if (!kod) return;
      var k = kat[kod] || (kat[kod] = { ad: String(r[0] || ''), stok: null, fiyat: null, kdv: null, net: null, koli: false });
      var koli = Number(r[6]) > 1;
      if (!koli) {   // koli barkodu aynı stoğu ikinci kez saymasın, fiyatı koli fiyatıdır
        if (k.stok === null && r[3] !== '' && !isNaN(Number(r[3]))) k.stok = Number(r[3]);
        if (k.fiyat === null && Number(r[4]) > 0) k.fiyat = Number(r[4]);
      }
      if (k.kdv === null && r[5] !== '' && !isNaN(Number(r[5]))) k.kdv = Number(r[5]);
      if (k.net === null && gen > 13 && Number(r[13]) > 0) k.net = Number(r[13]);
    });
  }
  var kdv = {}; Object.keys(kat).forEach(function (k) { if (kat[k].kdv !== null) kdv[k] = kat[k].kdv; });
  var v;
  try { v = dbCagir(ayar, 'karlilik_veri', { p_gun: gun, p_kdv: kdv }); }
  catch (e) { return outJson({ status: 'error', message: 'Veri tabanına ulaşılamadı: ' + String(e.message || e).substring(0, 150) }, callback); }
  // 037: aylık önbellek ilk kez dolduruluyorsa rapor parça parça hazırlanır; uygulama kendiliğinden tekrar sorar.
  if (v && v.status === 'hazirlaniyor') return outJson({ status: 'hazirlaniyor', kalan: v.kalan, toplam: v.toplam, message: v.message }, callback);
  if (!v || v.status !== 'ok') return outJson({ status: 'error', message: (v && v.message) || 'Rapor hazırlanamadı (035_karlilik.sql çalıştırıldı mı?)' }, callback);
  // Ürünlere katalogdan: [17 stok, 18 güncel satış fiyatı (KDV hariç), 19 katalogda var mı]
  (v.urunler || []).forEach(function (r) {
    var k = kat[r[0]], oran = 1 + ((k && k.kdv) || r[14] || 0) / 100;
    r.push(k ? k.stok : null, k && k.fiyat ? Math.round(k.fiyat / oran * 10000) / 10000 : null, !!k);
    if (k && !r[1]) r[1] = k.ad;
  });
  // Dönemde hiç satılmamış ama stokta duran ürünlerin toplam değeri (son net alıştan)
  var satilan = {}; (v.urunler || []).forEach(function (r) { satilan[r[0]] = 1; });
  var olu = { adet: 0, deger: 0 };
  Object.keys(kat).forEach(function (kod) { var k = kat[kod]; if (!satilan[kod] && k.stok > 0 && k.net > 0) { olu.adet++; olu.deger += k.stok * k.net / (1 + (k.kdv || 0) / 100); } });
  olu.deger = Math.round(olu.deger);
  v.olu = olu; v.tufe = tufeOku(); v.yonetici = yon;
  return outJson(v, callback);
}
