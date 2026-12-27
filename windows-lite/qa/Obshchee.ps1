# Общие функции проверок iLife на Windows: отчёт, запуск установщика, управление страницей iLife через DevTools (CDP).
$ErrorActionPreference = 'Stop'
$script:Report = New-Object System.Collections.Generic.List[string]; $script:Bad = 0; $script:Good = 0; $script:Num = [ordered]@{}
$script:ReportFile = $null
function Say($t) { Write-Host $t; $script:Report.Add($t); if ($script:ReportFile) { [IO.File]::AppendAllText($script:ReportFile, "$t`r`n", [Text.Encoding]::UTF8) } }
function Check($name, $ok, $more) { if ($ok) { $script:Good++; Say "ok    $name$(if ($more) { ": $more" })" } else { $script:Bad++; Say "СБОЙ  $name$(if ($more) { ": $more" })" } }
function Part($name, [scriptblock]$body) { Say ''; Say $name; try { & $body } catch { $script:Bad++; Say "СБОЙ  ${name}: $($_.Exception.Message) (строка $($_.InvocationInfo.ScriptLineNumber))" } }
function Median($a) { $s = @($a | Sort-Object); if (-not $s.Count) { return $null }; $s[[int][math]::Floor($s.Count / 2)] }
function Keep($name, $values, $unit) { $m = Median $values; $script:Num[$name] = [ordered]@{ median = $m; unit = $unit; runs = @($values) }; Say "      $name, медиана: $m $unit (прогоны: $(@($values) -join ', '))" }
function FileSum($f) { (Get-FileHash -LiteralPath $f -Algorithm SHA256).Hash.ToLower() }
function Tree($p, $skip) { if (-not (Test-Path -LiteralPath $p)) { return 'нет' }; $n = $p.TrimEnd('\').Length; $t = @(Get-ChildItem -LiteralPath $p -Recurse -File -Force | Where-Object { -not $skip -or $_.Name -notmatch $skip } | Sort-Object FullName | ForEach-Object { $_.FullName.Substring($n) + '=' + (FileSum $_.FullName) }) -join "`n"; $h = [Security.Cryptography.SHA256]::Create(); [BitConverter]::ToString($h.ComputeHash([Text.Encoding]::UTF8.GetBytes($t))).Replace('-', '').Substring(0, 16).ToLower() }
function Setup($file, [string]$arg) { $p = Start-Process -FilePath $file -ArgumentList $arg -PassThru; $h = $p.Handle; if (-not $p.WaitForExit(240000)) { $p.Kill(); throw "установщик не закончил за 4 минуты: $arg" }; $p.ExitCode }

# ---------- процессы iLife ----------
# iLife и её WebView2. Берутся только процессы msedgewebview2, запущенные после своего родителя: Windows повторно выдаёт номера процессов,
# и без этой проверки в список мог попасть посторонний процесс, даже сама проверка
function AppProcs($exe) { $all = @(Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -eq $exe -or $_.Name -eq 'msedgewebview2.exe' }); $born = @{}; $ids = @(); foreach ($p in $all) { if ($p.ExecutablePath -eq $exe) { $ids += $p.ProcessId; $born[[int]$p.ProcessId] = $p.CreationDate } }; do { $n = $ids.Count; foreach ($p in $all) { if ($ids -notcontains $p.ProcessId -and $ids -contains $p.ParentProcessId -and $p.CreationDate -ge $born[[int]$p.ParentProcessId]) { $ids += $p.ProcessId; $born[[int]$p.ProcessId] = $p.CreationDate } } } while ($ids.Count -ne $n); @($ids | Where-Object { $_ -and $_ -ne $PID }) }
function AppStop($exe, [switch]$Hard) { if (-not (AppProcs $exe)) { return }; if (-not $Hard) { Start-Process $exe -ArgumentList '--shutdown'; for ($i = 0; $i -lt 40 -and (AppProcs $exe); $i++) { Start-Sleep -Milliseconds 250 } }; foreach ($i in (AppProcs $exe)) { Stop-Process -Id $i -Force -ErrorAction SilentlyContinue }; for ($i = 0; $i -lt 40 -and (AppProcs $exe); $i++) { Start-Sleep -Milliseconds 250 }; Start-Sleep -Milliseconds 700 }
function AppUse($exe, $sec) { $ids = AppProcs $exe; $cpu = { $s = 0.0; foreach ($i in $ids) { $q = Get-Process -Id $i -ErrorAction SilentlyContinue; if ($q) { $s += $q.TotalProcessorTime.TotalSeconds } }; $s }; $a = & $cpu; Start-Sleep $sec; $b = & $cpu; $m = 0; foreach ($i in $ids) { $q = Get-Process -Id $i -ErrorAction SilentlyContinue; if ($q) { $m += $q.PrivateMemorySize64 } }; [pscustomobject]@{ MB = [math]::Round($m / 1MB); CPU = [math]::Round(100 * [math]::Max(0, $b - $a) / $sec / [Environment]::ProcessorCount, 2) } }

# ---------- страница iLife: WebView2 сам открывает порт DevTools по переменной окружения, программа при этом обычная ----------
function AppStart($exe, $port, $arg) { $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=$port --remote-allow-origins=*"; try { if ($arg) { Start-Process $exe -ArgumentList $arg } else { Start-Process $exe } } finally { Remove-Item Env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS } }
function PageOpen($port, $sec = 60) {
  $end = (Get-Date).AddSeconds($sec); $why = 'нет ответа'
  while ((Get-Date) -lt $end) {
    try { $t = @((Invoke-RestMethod "http://127.0.0.1:$port/json/list" -TimeoutSec 3) | ForEach-Object { $_ } | Where-Object { $_.type -eq 'page' -and $_.url -like '*drakkkkon.github.io/ilife*' })[0]
      if ($t) { $ws = New-Object Net.WebSockets.ClientWebSocket; $ws.ConnectAsync([Uri]$t.webSocketDebuggerUrl, [Threading.CancellationToken]::None).Wait(); return [pscustomobject]@{ Ws = $ws; Id = 0 } }; $why = 'страница iLife ещё не открыта' } catch { $why = $_.Exception.Message }
    Start-Sleep -Milliseconds 100
  }; throw "не удалось подключиться к iLife: $why"
}
function Cdp($page, $method, $params) {
  $page.Id++; $id = $page.Id; $none = [Threading.CancellationToken]::None; $b = [Text.Encoding]::UTF8.GetBytes((ConvertTo-Json @{ id = $id; method = $method; params = $params } -Depth 12 -Compress)); $page.Ws.SendAsync((New-Object ArraySegment[byte](, $b)), 'Text', $true, $none).Wait()
  $buf = New-Object byte[] 262144
  while ($true) { $ms = New-Object IO.MemoryStream; do { $r = $page.Ws.ReceiveAsync((New-Object ArraySegment[byte](, $buf)), $none); if (-not $r.Wait(300000)) { throw "нет ответа на $method" }; $ms.Write($buf, 0, $r.Result.Count) } until ($r.Result.EndOfMessage); $j = [Text.Encoding]::UTF8.GetString($ms.ToArray()) | ConvertFrom-Json; if ($j.id -eq $id) { if ($j.error) { throw "${method}: $($j.error.message)" }; return $j.result } }
}
function Js($page, $code) { $r = Cdp $page 'Runtime.evaluate' @{ expression = "(async()=>{$code})()"; awaitPromise = $true; returnByValue = $true }; if ($r.exceptionDetails) { throw "страница: $($r.exceptionDetails.exception.description)$($r.exceptionDetails.text)" }; $r.result.value }
function PageReady($port, $sec = 90) {
  $end = (Get-Date).AddSeconds($sec); $page = PageOpen $port $sec
  while ((Get-Date) -lt $end) { try { if (Js $page "return document.readyState==='complete'&&typeof APP_VERSION==='string'&&typeof gBaseline!=='undefined'&&!!gBaseline") { return $page } } catch { try { $page.Ws.Dispose() } catch { }; Start-Sleep -Milliseconds 200; $page = PageOpen $port $sec }; Start-Sleep -Milliseconds 60 }
  throw 'iLife не открылась за отведённое время'
}
function PageClose($page) { try { $page.Ws.Dispose() } catch { } }
