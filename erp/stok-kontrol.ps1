# =====================================================================
#  MK Saha - STOK KONTROL: uygulamadaki stok ERP'deki gercek stokla ayni mi?
#  ERP12'ye HICBIR SEY YAZMAZ, sadece okur. Sonuc: C:\Scripts\stok-kontrol.txt (+ .csv)
#
#  Uygulamaya giden stok (stok-otomatik-gonder.ps1): ERP'nin STOK_MIKTAR_BARKODLU / STOK_BARKOD tablolarindaki miktar.
#  Gercek stok (sayim-aktar.ps1 ve ERP raporlari): FIS_DETAY hareketlerinin toplami (giris - cikis), bu lokasyonda.
#  Ikisi farkliysa uygulama "eski" stok gosterir (mini sayim, etiket, stok hareketleri).
# =====================================================================
$SqlServer = "SERVER\ERP12"
$Cikti     = "C:\Scripts\stok-kontrol.txt"
$CiktiCsv  = "C:\Scripts\stok-kontrol-farklar.csv"
Import-Module SqlServer -ErrorAction SilentlyContinue
$sb = New-Object System.Text.StringBuilder
function Yaz($m) { [void]$sb.AppendLine([string]$m); Write-Host $m }
function Sor($db, $q) { try { return @(Invoke-Sqlcmd -ServerInstance $SqlServer -Database $db -Query $q -QueryTimeout 600 -ErrorAction Stop) } catch { Yaz "  HATA: $($_.Exception.Message)"; return @() } }
function Sayi($v) { if ($v -is [DBNull] -or $v -eq $null) { return $null }; return [double]$v }
function Fmt($v) { if ($v -eq $null) { return "(bos)" }; return ([double]$v).ToString("0.###", [Globalization.CultureInfo]::GetCultureInfo("tr-TR")) }

$dbler = @(Sor "master" "SELECT name FROM sys.databases WHERE name LIKE 'ERP12[0-9][0-9][0-9][0-9]' AND state = 0 ORDER BY name DESC")
$db = $null
foreach ($d in $dbler) { $n = @(Sor ([string]$d.name) "SELECT COUNT(*) AS n FROM dbo.FIS WHERE FIS_TARIHI >= DATEADD(day, -7, GETDATE())"); if ($n.Count -and [int]$n[0].n -gt 0) { $db = [string]$d.name; break } }
if (-not $db) { $db = [string]$dbler[0].name }
$lok = @(Sor $db "SELECT TOP 1 LOKASYON FROM dbo.FIS WITH (NOLOCK) WHERE FIS_TURU = 17 ORDER BY ID DESC")
$L = if ($lok.Count) { [long]$lok[0].LOKASYON } else { 0 }
Yaz "STOK KONTROL $(Get-Date -Format 'dd.MM.yyyy HH:mm')   veri tabani: $db   lokasyon: $L"
Yaz ""

Yaz "== 1) Stok gonderimi (uygulamaya) en son ne zaman calisti? =="
try {
    $gorevler = @(Get-ScheduledTask -ErrorAction Stop | Where-Object { ($_.Actions | ForEach-Object { "$($_.Execute) $($_.Arguments)" }) -match 'stok-otomatik' })
    if (-not $gorevler.Count) { Yaz "  !! stok-otomatik-gonder.ps1'i calistiran zamanlanmis gorev BULUNAMADI" }
    foreach ($g in $gorevler) {
        $i = $g | Get-ScheduledTaskInfo
        $tek = @($g.Triggers | ForEach-Object { if ($_.Repetition -and $_.Repetition.Interval) { $_.Repetition.Interval } }) -join ', '
        Yaz "  Gorev: $($g.TaskName)  durum: $($g.State)  son calisma: $($i.LastRunTime)  sonuc: $($i.LastTaskResult)  sonraki: $($i.NextRunTime)  tekrar: $tek"
    }
} catch { Yaz "  (gorev listesi okunamadi: $($_.Exception.Message))" }
$log = "C:\Scripts\stok-gonderim-log.txt"
if (Test-Path $log) { Yaz "  Gunlugun son satirlari:"; Get-Content $log -Tail 8 | ForEach-Object { Yaz "    $_" } } else { Yaz "  !! $log yok" }
Yaz ""

Yaz "== 2) Miktar tablolarinin yapisi (lokasyon / depo ayrimi var mi?) =="
foreach ($t in @("STOK_MIKTAR_BARKODLU", "STOK_BARKOD")) {
    $k = @(Sor $db "SELECT c.name AS K FROM sys.columns c WHERE c.object_id = OBJECT_ID('dbo.$t') ORDER BY c.column_id")
    Yaz "  $t : $(($k | ForEach-Object { $_.K }) -join ', ')"
}
Yaz ""

Yaz "== 3) Urun urun karsilastirma: uygulamaya giden stok  <->  gercek hareket toplami =="
$q = @"
SELECT s.ID, s.KOD, s.AD, a.UYG, h.GERCEK, h.SON
FROM dbo.STOK s WITH (NOLOCK)
LEFT JOIN (
  SELECT ub.STOK, SUM(COALESCE(um.MIKTAR, ubar.MIKTAR)) AS UYG
  FROM dbo.STOK_BARKOD_BIRIM ub WITH (NOLOCK)
  LEFT JOIN dbo.STOK_BARKOD ubar WITH (NOLOCK) ON ubar.BARKOD = ub.BARKOD
  LEFT JOIN dbo.STOK_MIKTAR_BARKODLU um WITH (NOLOCK) ON um.BARKOD = ub.BARKOD
  GROUP BY ub.STOK
) a ON a.STOK = s.ID
LEFT JOIN (
  SELECT d.STOK, SUM(d.MIKTAR_GIRIS - d.MIKTAR_CIKIS) AS GERCEK, MAX(d.FIS_TARIHI) AS SON
  FROM dbo.FIS_DETAY d WITH (NOLOCK)
  WHERE d.FATRALANDIRILMIS_IRSALIYEMI = 0 AND d.LOKASYON = $L
  GROUP BY d.STOK
) h ON h.STOK = s.ID
WHERE a.UYG IS NOT NULL OR h.GERCEK IS NOT NULL
"@
$rows = Sor $db $q
$farklar = @(); $toplam = 0; $uygEksi = 0; $gerEksi = 0; $ikisiEksi = 0; $donmus = 0
foreach ($r in $rows) {
    $toplam++
    $u = Sayi $r.UYG; $g = Sayi $r.GERCEK
    $u0 = if ($u -eq $null) { 0 } else { $u }; $g0 = if ($g -eq $null) { 0 } else { $g }
    if ($u0 -lt 0) { $uygEksi++ }; if ($g0 -lt 0) { $gerEksi++ }; if ($u0 -lt 0 -and $g0 -lt 0) { $ikisiEksi++ }
    if ([math]::Abs($u0 - $g0) -gt 0.001) {
        if ($u0 -lt 0) { $donmus++ }
        $farklar += [pscustomobject]@{ StokKodu = [string]$r.KOD; Urun = [string]$r.AD; Uygulamada = $u; Gercek = $g; Fark = [math]::Round($g0 - $u0, 3);
            SonHareket = $(if ($r.SON -is [DBNull]) { "" } else { ([datetime]$r.SON).ToString('dd.MM.yyyy HH:mm') }) }
    }
}
Yaz "  Karsilastirilan urun: $toplam"
Yaz "  Stogu FARKLI olan urun: $($farklar.Count)"
Yaz "  Eksi stok -> uygulamada: $uygEksi   gercekte: $gerEksi   ikisinde de: $ikisiEksi"
Yaz "  Uygulamada eksi gorunup gercek stogu FARKLI olan: $donmus"
Yaz ""
if ($farklar.Count) {
    Yaz "  En buyuk 40 fark (uygulamada / gercek / son hareket):"
    $farklar | Sort-Object { [math]::Abs($_.Fark) } -Descending | Select-Object -First 40 | ForEach-Object {
        Yaz ("    {0,-14} {1,-40} uyg {2,8}  gercek {3,8}  son {4}" -f $_.StokKodu, ($(if ($_.Urun.Length -gt 40) { $_.Urun.Substring(0, 40) } else { $_.Urun })), (Fmt $_.Uygulamada), (Fmt $_.Gercek), $_.SonHareket)
    }
    Yaz ""
    Yaz "  Uygulamada EKSI gorunen ama gercegi farkli olan ilk 25:"
    $farklar | Where-Object { $_.Uygulamada -ne $null -and $_.Uygulamada -lt 0 } | Select-Object -First 25 | ForEach-Object {
        Yaz ("    {0,-14} {1,-40} uyg {2,8}  gercek {3,8}  son {4}" -f $_.StokKodu, ($(if ($_.Urun.Length -gt 40) { $_.Urun.Substring(0, 40) } else { $_.Urun })), (Fmt $_.Uygulamada), (Fmt $_.Gercek), $_.SonHareket)
    }
    $farklar | Export-Csv -Path $CiktiCsv -NoTypeInformation -Encoding UTF8 -Delimiter ';'
    Yaz ""; Yaz "  Tum farkli urunler: $CiktiCsv"
}
[System.IO.File]::WriteAllText($Cikti, $sb.ToString(), [System.Text.Encoding]::UTF8)
Write-Host ""; Write-Host "Bitti. Sonuc: $Cikti  -> bu ekranin / dosyanin fotografini gonder."
Read-Host "Kapatmak icin Enter"
