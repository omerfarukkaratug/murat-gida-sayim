# =====================================================================
#  Murat Gida - ERP12 KESIF: alis belgelerinde ISKONTO nasil tutuluyor?
#  ERP12'ye HICBIR SEY YAZMAZ, sadece okur. Internete hicbir sey gondermez.
#  Sonuc: C:\Scripts\kesif-iskonto.txt  (bu dosyayi Claude'a gonder)
#  Amac: alis irsaliyesine "son gelen BRUT fiyat + o seferki iskontolar"
#  yazabilmek icin ERP'nin iskontoyu hangi sutunlarda, hangi bicimde tuttugunu gormek.
# =====================================================================
$SqlServer = "SERVER\ERP12"
$Cikti     = "C:\Scripts\kesif-iskonto.txt"
Import-Module SqlServer -ErrorAction SilentlyContinue
$sb = New-Object System.Text.StringBuilder
function Yaz($m) { [void]$sb.AppendLine([string]$m); Write-Host $m }
function Sor($db, $q) { try { return @(Invoke-Sqlcmd -ServerInstance $SqlServer -Database $db -Query $q -QueryTimeout 120 -ErrorAction Stop) } catch { Yaz "  HATA: $($_.Exception.Message)"; return @() } }
function Dok($satirlar) {
    foreach ($r in $satirlar) {
        $p = @(); foreach ($c in $r.Table.Columns) { $v = $r[$c.ColumnName]; if ($v -isnot [DBNull] -and [string]$v -ne '') { $p += "$($c.ColumnName)=[$v]" } }
        Yaz ("  " + ($p -join " | "))
    }
}
$dbler = @(Sor "master" "SELECT name FROM sys.databases WHERE name LIKE 'ERP12[0-9][0-9][0-9][0-9]' AND state = 0 ORDER BY name DESC")
if ($dbler.Count -eq 0) { Write-Host "ERP12 veri tabani bulunamadi."; Read-Host "Enter"; exit 1 }
$db = [string]$dbler[0].name
Yaz "KESIF-ISKONTO $(Get-Date -Format 'yyyy-MM-dd HH:mm')  veri tabani: $db"

Yaz ""; Yaz "== 1) FIS ve FIS_DETAY'daki iskonto/indirim/fiyat sutunlari =="
foreach ($t in @('FIS', 'FIS_DETAY')) {
    $k = @(Sor $db "SELECT COLUMN_NAME AS c, DATA_TYPE AS d, CHARACTER_MAXIMUM_LENGTH AS l FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = '$t' AND (COLUMN_NAME LIKE '%ISKONTO%' OR COLUMN_NAME LIKE '%INDIRIM%' OR COLUMN_NAME LIKE '%FIYAT%' OR COLUMN_NAME LIKE '%TUTAR%' OR COLUMN_NAME LIKE '%TOPLAM%' OR COLUMN_NAME LIKE '%MATRAH%') ORDER BY ORDINAL_POSITION")
    Yaz ("  $t : " + (($k | ForEach-Object { "$($_.c):$($_.d)$(if ($_.l -isnot [DBNull]) { '(' + $_.l + ')' })" }) -join ", "))
}

Yaz ""; Yaz "== 2) Adinda ISKONTO / INDIRIM gecen tablolar =="
$tl = @(Sor $db "SELECT t.name AS ad, SUM(p.rows) AS satir FROM sys.tables t JOIN sys.partitions p ON p.object_id = t.object_id AND p.index_id IN (0,1) WHERE t.name LIKE '%ISKONTO%' OR t.name LIKE '%INDIRIM%' GROUP BY t.name ORDER BY t.name")
foreach ($t in $tl) {
    $kol = @(Sor $db "SELECT COLUMN_NAME AS c FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = '$($t.ad)' ORDER BY ORDINAL_POSITION")
    Yaz ("  $($t.ad)  [$($t.satir) satir]: " + (($kol | ForEach-Object { [string]$_.c }) -join ", "))
    if ([long]$t.satir -gt 0) { Dok (@(Sor $db "SELECT TOP 5 * FROM dbo.[$($t.ad)] ORDER BY 1 DESC")) }
}

$dk = @((Sor $db "SELECT COLUMN_NAME AS c FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = 'FIS_DETAY' AND (COLUMN_NAME LIKE '%ISKONTO%' OR COLUMN_NAME LIKE '%INDIRIM%' OR COLUMN_NAME LIKE '%FIYAT%' OR COLUMN_NAME LIKE '%TUTAR%' OR COLUMN_NAME LIKE '%MATRAH%' OR COLUMN_NAME IN ('MIKTAR_FIS','KDV_TOPTAN','TOPLAM_KDV','CARPAN')) ORDER BY ORDINAL_POSITION") | ForEach-Object { "d.[" + [string]$_.c + "]" })
$fk = @((Sor $db "SELECT COLUMN_NAME AS c FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = 'FIS' AND (COLUMN_NAME LIKE '%ISKONTO%' OR COLUMN_NAME LIKE '%INDIRIM%' OR COLUMN_NAME IN ('SATIR_TOPLAM','KDV_TOPLAM','GENELTOPLAM','YUVARLAMA')) ORDER BY ORDINAL_POSITION") | ForEach-Object { "f.[" + [string]$_.c + "] AS [F_" + [string]$_.c + "]" })
$sec = ($dk + $fk) -join ", "

foreach ($tur in @(1, 5)) {
    $ad = if ($tur -eq 1) { "ALIS FATURASI" } else { "ALIS IRSALIYESI" }
    Yaz ""; Yaz "== 3) $ad (FIS_TURU $tur): SATIR iskontolu son 12 satir =="
    Dok (@(Sor $db "SELECT TOP 12 f.FIS_TARIHI AS F_TARIH, f.BELGENO AS F_NO, c.AD AS CARI, s.AD AS URUN, $sec FROM dbo.FIS_DETAY d JOIN dbo.FIS f ON f.ID = d.FIS LEFT JOIN dbo.CARI c ON c.ID = f.CARI LEFT JOIN dbo.STOK s ON s.ID = d.STOK WHERE f.FIS_TURU = $tur AND f.AKTIF = 1 AND ISNULL(d.TOPLAM_SATIR_ISKONTOSU, 0) <> 0 ORDER BY f.FIS_TARIHI DESC, d.ID DESC"))
    Yaz ""; Yaz "== 4) $ad (FIS_TURU $tur): FIS (dip) iskontolu son 6 satir =="
    Dok (@(Sor $db "SELECT TOP 6 f.FIS_TARIHI AS F_TARIH, f.BELGENO AS F_NO, c.AD AS CARI, s.AD AS URUN, $sec FROM dbo.FIS_DETAY d JOIN dbo.FIS f ON f.ID = d.FIS LEFT JOIN dbo.CARI c ON c.ID = f.CARI LEFT JOIN dbo.STOK s ON s.ID = d.STOK WHERE f.FIS_TURU = $tur AND f.AKTIF = 1 AND ISNULL(d.TOPLAM_FIS_ISKONTOSU, 0) <> 0 ORDER BY f.FIS_TARIHI DESC, d.ID DESC"))
    Yaz ""; Yaz "== 5) $ad (FIS_TURU $tur): iskontosuz son 3 satir (karsilastirma) =="
    Dok (@(Sor $db "SELECT TOP 3 f.FIS_TARIHI AS F_TARIH, f.BELGENO AS F_NO, s.AD AS URUN, $sec FROM dbo.FIS_DETAY d JOIN dbo.FIS f ON f.ID = d.FIS LEFT JOIN dbo.STOK s ON s.ID = d.STOK WHERE f.FIS_TURU = $tur AND f.AKTIF = 1 AND ISNULL(d.TOPLAM_SATIR_ISKONTOSU, 0) = 0 AND ISNULL(d.TOPLAM_FIS_ISKONTOSU, 0) = 0 AND d.FIYAT > 0 ORDER BY f.FIS_TARIHI DESC, d.ID DESC"))
    Yaz ""; Yaz "== 6) $ad (FIS_TURU $tur): son 1 yilda ISKONTO sutununda gecen en sik 15 deger =="
    Dok (@(Sor $db "SELECT TOP 15 '[' + CAST(d.ISKONTO AS nvarchar(100)) + ']' AS DEGER, COUNT(*) AS ADET FROM dbo.FIS_DETAY d JOIN dbo.FIS f ON f.ID = d.FIS WHERE f.FIS_TURU = $tur AND f.FIS_TARIHI >= DATEADD(day, -365, GETDATE()) GROUP BY d.ISKONTO ORDER BY COUNT(*) DESC"))
}

[System.IO.File]::WriteAllText($Cikti, $sb.ToString(), [System.Text.Encoding]::UTF8)
Write-Host ""; Write-Host "Bitti. Dosya: $Cikti"
Read-Host "Kapatmak icin Enter"
