# Подпись APK iLife прежним ключом на компьютере владельца. Интернет не нужен, наружу ничего не отправляется.
# Пароль спрашивает сама программа Android apksigner: он не показывается, не сохраняется и этому сценарию не известен.
# Ключ открывает только apksigner. Сценарий его содержимое не читает; если ключ лежит в архиве, файл на время подписи
# распаковывается во временную папку и сразу затирается. После подписи сертификат сравнивается с прежними версиями iLife.
param([string]$Key = '', [string]$Apk = '', [string]$Old = '', [string]$Expect = '3d2b17542367d84fc22d845a9ed89e937971b8062d95dd5d222f7140d71f2a6a', [string]$Alias = 'ilife', [switch]$Auto)
$ErrorActionPreference = 'Stop'; $here = $PSScriptRoot; $java = Join-Path $here 'java\bin\java.exe'; $jar = Join-Path $here 'apksigner.jar'; $tmp = $null
function Stop-With($t) { Write-Host "`nСТОП: $t" -ForegroundColor Yellow; if (-not $Auto) { Read-Host 'Enter — закрыть' | Out-Null }; exit 1 }
function Certs($f) { $ErrorActionPreference = 'Continue'; $o = & $java -jar $jar verify --print-certs $f 2>&1 | Out-String; $script:ok = $LASTEXITCODE -eq 0; @([regex]::Matches($o, 'certificate SHA-256 digest: ([0-9a-f]{64})') | ForEach-Object { $_.Groups[1].Value } | Select-Object -Unique) }
function Pick($title, $filter, $start) { Add-Type -AssemblyName System.Windows.Forms; $d = New-Object Windows.Forms.OpenFileDialog; $d.Title = $title; $d.Filter = $filter; if ($start -and (Test-Path $start)) { $d.InitialDirectory = $start }; $f = New-Object Windows.Forms.Form -Property @{ TopMost = $true }; if ($d.ShowDialog($f) -eq 'OK') { $d.FileName } }
Write-Host "`n  Подпись iLife для Android прежним ключом`n"
try {
  foreach ($l in Get-Content (Join-Path $here 'SHA256SUMS.txt') -Encoding UTF8) { if ($l -match '^([0-9a-f]{64})\s+\*?(.+)$') { $f = Join-Path $here $Matches[2]; if (-not (Test-Path $f) -or (Get-FileHash $f -Algorithm SHA256).Hash.ToLower() -ne $Matches[1]) { Stop-With "файл $($Matches[2]) отсутствует или повреждён. Распакуйте архив заново." } } }
  if (-not $Apk) { $Apk = (Get-ChildItem $here -Filter 'iLife_v*_unsigned.apk' | Sort-Object Name | Select-Object -Last 1).FullName }; if (-not $Apk) { Stop-With 'рядом нет неподписанного APK.' }
  $out = Join-Path $here ((Split-Path $Apk -Leaf) -replace '_unsigned', ''); if (Test-Path $out) { Stop-With "файл $(Split-Path $out -Leaf) уже есть. Уберите его, если хотите подписать заново." }
  Write-Host "  Подписываем: $(Split-Path $Apk -Leaf)"
  # прежний APK: сертификат сверяется и с ним, а не только с записанной суммой
  if (-not $Old -and -not $Auto) { Write-Host '  Выберите любой прежний APK iLife, который стоит на телефоне (например, iLife_v3.0.0-rc.2_29904.apk). «Отмена» — сверить только с записанным отпечатком.'; $Old = Pick 'Прежний подписанный APK iLife' 'APK (*.apk)|*.apk' (Join-Path $env:USERPROFILE 'Downloads') }
  if ($Old) { $was = @(Certs $Old); if (-not $ok -or $was.Count -ne 1) { Stop-With 'у выбранного прежнего APK нет верной подписи.' }; if ($was[0] -ne $Expect) { Stop-With "у выбранного APK другой сертификат: $($was[0]). Это не прежняя iLife." }; Write-Host '  Прежний APK: сертификат iLife подтверждён' }
  if (-not $Key) { Write-Host '  Выберите файл ключа (.jks, .keystore, .p12) или архив с ним (iLife_signing_key_PRIVATE.zip)'; $Key = Pick 'Ключ подписи iLife' 'Ключ или архив|*.jks;*.keystore;*.p12;*.pfx;*.zip|Все файлы|*.*' (Join-Path $env:USERPROFILE 'Downloads') }
  if (-not $Key) { Stop-With 'ключ не выбран.' }
  $use = $Key
  if ([IO.Path]::GetExtension($Key) -eq '.zip') {
    Add-Type -AssemblyName System.IO.Compression.FileSystem; $z = [IO.Compression.ZipFile]::OpenRead($Key)
    try { $e = @($z.Entries | Where-Object { $_.Name -match '\.(jks|keystore|p12|pfx)$' }); if ($e.Count -ne 1) { Stop-With "в архиве файлов ключа: $($e.Count), нужен один. Распакуйте архив сами и выберите файл." }
      $tmp = Join-Path $env:TEMP ('ilife-key-' + [guid]::NewGuid().ToString('N')); New-Item $tmp -ItemType Directory | Out-Null; icacls $tmp /inheritance:r /grant:r "${env:USERNAME}:(OI)(CI)F" | Out-Null; $use = Join-Path $tmp 'key'; [IO.Compression.ZipFileExtensions]::ExtractToFile($e[0], $use) } finally { $z.Dispose() }
  }
  Write-Host "`n  Сейчас apksigner спросит пароль ключа. Введите его и нажмите Enter: символы на экране не видны.`n" -ForegroundColor Cyan
  $ErrorActionPreference = 'Continue'; & $java -jar $jar sign --v4-signing-enabled false --ks $use --ks-key-alias $Alias --out $out $Apk; $code = $LASTEXITCODE; $ErrorActionPreference = 'Stop'
  if ($code -ne 0 -or -not (Test-Path $out)) { if (Test-Path $out) { Remove-Item -LiteralPath $out }; Stop-With 'подпись не поставлена: неверный пароль или не тот ключ. Файл не создан.' }
  $now = @(Certs $out)
  if (-not $ok -or $now.Count -ne 1 -or $now[0] -ne $Expect) { Move-Item -LiteralPath $out ($out + '.NE_USTANAVLIVAT'); Stop-With "сертификат НЕ совпал с прежними версиями: $($now -join ', '). Этот APK не встанет поверх вашей iLife. Файл переименован в .NE_USTANAVLIVAT, не ставьте его." }
  $sum = (Get-FileHash $out -Algorithm SHA256).Hash.ToLower(); $size = (Get-Item $out).Length
  "iLife для Android`r`nФайл: $(Split-Path $out -Leaf)`r`nРазмер: $size`r`nSHA-256: $sum`r`nСертификат SHA-256: $($now[0])`r`nСовпал с прежними версиями: да$(if ($Old) { ", сверено с $(Split-Path $Old -Leaf)" })`r`nНеподписанный исходник SHA-256: $((Get-FileHash $Apk -Algorithm SHA256).Hash.ToLower())`r`nДата: $(Get-Date -Format 'dd.MM.yyyy HH:mm')" | Set-Content (Join-Path $here 'Otchet_podpis.txt') -Encoding UTF8
  Write-Host "`n  Готово: $(Split-Path $out -Leaf)" -ForegroundColor Green; Write-Host "  Сертификат совпал с прежней iLife. Отчёт: Otchet_podpis.txt"
  if (-not $Auto) { Read-Host "`nEnter — закрыть" | Out-Null }; exit 0
} catch { Stop-With $_.Exception.Message }
finally { if ($tmp -and (Test-Path $tmp)) { $k = Join-Path $tmp 'key'; if (Test-Path $k) { $n = (Get-Item $k).Length; [IO.File]::WriteAllBytes($k, (New-Object byte[] $n)); Remove-Item -LiteralPath $k -Force }; Remove-Item -LiteralPath $tmp -Force } }
