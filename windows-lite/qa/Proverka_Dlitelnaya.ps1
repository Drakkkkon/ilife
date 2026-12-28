# Длительная работа iLife 3.0.0 на настоящей Windows: записи, поиск, копии, обрывы связи, сворачивание, перезапуски. Записи вымышленные.
# Сама по себе не запускается: Proverka_Windows11.ps1 -Long 60 создаёт временную учётную запись и работает в ней, ваша iLife не затрагивается.
param([switch]$Auto, [int]$Minutes = 60, [int]$Every = 5, [string]$Out = '')
. (Join-Path $PSScriptRoot 'Obshchee.ps1'); $script:ReportFile = $Out; $env:TEMP = $env:TMP = (New-Item (Join-Path $env:LOCALAPPDATA 'Temp') -ItemType Directory -Force).FullName
$dir = Join-Path $env:LOCALAPPDATA 'Programs\iLife Lite'; $data = Join-Path $env:LOCALAPPDATA 'iLife Lite'; $exe = Join-Path $dir 'iLifeLite.exe'
if (-not $Auto -or -not $Out -or (Test-Path $dir) -or (Test-Path $data)) { Say 'СТОП: запускается только на отдельной машине, где iLife ещё не стоит.'; exit 2 }
Add-Type -Namespace Win -Name Show -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);'
function Win([int]$n) { $m = Get-Process iLifeLite -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1; if ($m) { [void][Win.Show]::ShowWindow($m.MainWindowHandle, $n) } }
Check 'установка, код 0' ((Setup (Join-Path $PSScriptRoot 'iLife_Desktop_Setup_v3.0.0.exe') '/S') -eq 0)
$port = 9400; function Open-App { $script:port++; AppStart $exe $script:port; $script:p = PageReady $script:port 120; Start-Sleep 3; PageClose $script:p; $script:p = PageReady $script:port 120; [void](Js $script:p "window.__e=[];addEventListener('error',e=>__e.push(e.message));addEventListener('unhandledrejection',e=>__e.push(String(e.reason&&e.reason.message||e.reason)));const o=console.error;console.error=(...a)=>{__e.push(a.map(String).join(' '));o(...a)};return 1") }
Open-App; [void](Js $p "const a=[];for(let i=0;i<10000;i++)a.push({id:'base'+i,kind:'finance_tx',type:'expense',date:ILLife.dayAdd(todayKey(),-(i%900)),time:'',amountMinor:100+i,currency:'KZT',category:'Продукты',note:'начальная '+i});imSave(a);await ILStore.flush();return 1")
$rnd = New-Object Random 7; $want = @{}; $dead = @{}; $n = 0; $acts = 0; $restarts = 0; $cuts = 0; $kills = 0; $snaps = 0; $errs = 0; $off = $false; $ms = New-Object System.Collections.Generic.List[int]; $rows = @(); $bad = 0; $t0 = Get-Date; $next = $t0.AddMinutes($Every)
function Row {
  $j = Js $p "await ILStore.flush();const s=ideas.map(x=>[x.id,x.text]).concat(extra.filter(x=>x&&x.kind==='finance_tx').map(x=>[x.id,x.note])),m=new Map(s);let base=0;for(let i=0;i<10000;i++)if(!m.has('base'+i))base++;const e=__e.splice(0);return JSON.stringify({n:s.length,dup:s.length-m.size,base,ok:await ILStore.verify(extra),e:e.length,why:e.slice(0,3).join(' | ').slice(0,300),soak:s.filter(x=>/^soak/.test(x[0]))})" | ConvertFrom-Json
  $have = @{}; foreach ($x in $j.soak) { $have[$x[0]] = $x[1] }; $lost = $j.base; $wrong = 0; foreach ($k in @($want.Keys)) { if (-not $have.ContainsKey($k)) { $lost++ } elseif ($have[$k] -ne $want[$k]) { $wrong++ } }; $back = @($dead.Keys | Where-Object { $have.ContainsKey($_) }).Count; $script:errs += $j.e
  $u = AppUse $exe 5; $ids = AppProcs $exe; $h = 0; $ws = 0; foreach ($i in $ids) { $q = Get-Process -Id $i -ErrorAction SilentlyContinue; if ($q) { $h += $q.HandleCount; $ws += $q.WorkingSet64 } }
  $sorted = @($ms | Sort-Object); $r = [ordered]@{ minute = [int]((Get-Date) - $t0).TotalMinutes; actions = $acts; records = $j.n; lost = $lost; duplicates = $j.dup; wrong = $wrong; returned = $back; storageOk = $j.ok; errors = $j.e; ramMB = $u.MB; workingSetMB = [int]($ws / 1MB); cpuPct = $u.CPU; processes = @($ids).Count; handles = $h; sectionMs = $(if ($sorted.Count) { $sorted[[int][math]::Floor($sorted.Count / 2)] } else { 0 }); sectionMaxMs = $(if ($sorted.Count) { $sorted[-1] } else { 0 }); restarts = $restarts; hardKills = $kills; netCuts = $cuts; snapshots = $snaps }; $ms.Clear(); $script:rows += $r
  Say ('      ' + (ConvertTo-Json $r -Compress) + $(if ($j.why) { ' ' + $j.why })); if ($lost -or $j.dup -or $wrong -or $back -or -not $j.ok -or $j.e) { $script:bad++ }
}
Row
while (((Get-Date) - $t0).TotalMinutes -lt $Minutes) {
  $k = $rnd.Next(100); $acts++
  try {
    if ($k -lt 22) { $n++; $id = "soak$n"; $want[$id] = "идея $n ёлка Ә"; [void](Js $p "ideas.unshift({id:'$id',text:'$($want[$id])',tags:[],createdAt:Date.now(),files:[]});saveIdeas();return 1") }
    elseif ($k -lt 42) { $n++; $id = "soak$n"; $want[$id] = "операция $n"; [void](Js $p "imSave([{id:'$id',kind:'finance_tx',type:'expense',date:todayKey(),time:'',amountMinor:500,currency:'KZT',category:'Продукты',note:'$($want[$id])'}]);return 1") }
    elseif ($k -lt 54 -and $want.Count) { $id = @($want.Keys)[$rnd.Next($want.Count)]; $want[$id] = "правка $acts"; [void](Js $p "const i=ideas.find(x=>x.id==='$id');if(i){i.text='$($want[$id])';saveIdeas()}else imSave([{...extra.find(x=>x.id==='$id'),note:'$($want[$id])'}]);return 1") }
    elseif ($k -lt 58 -and $want.Count -gt 40) { $id = @($want.Keys)[$rnd.Next($want.Count)]; $want.Remove($id); $dead[$id] = 1; [void](Js $p "if(ideas.some(x=>x.id==='$id')){ideas=ideas.filter(x=>x.id!=='$id');saveIdeas()}else imSave([],['$id']);return 1") }
    elseif ($k -lt 80) { $t = Js $p "const fr=()=>new Promise(r=>{let d=0;const f=()=>{if(!d){d=1;r()}};requestAnimationFrame(()=>setTimeout(f,0));setTimeout(f,400)}),o=[];for(const s of ['today','fin-overview','ideas','timeline','finance','settings']){const a=performance.now();showTab(s);await fr();o.push(Math.round(performance.now()-a))}return JSON.stringify(o)" | ConvertFrom-Json; foreach ($x in $t) { $ms.Add([int]$x) } }
    elseif ($k -lt 86) { [void](Js $p "gsFind('начальная 77',gsItems());return 1") }
    elseif ($k -lt 90) { $snaps++; [void](Js $p "await ILBackup.snapshot('auto');return 1") }
    elseif ($k -lt 94) { Win 6; Start-Sleep 2; Win 9 }
    elseif ($k -lt 98) { $off = -not $off; if ($off) { $cuts++ }; [void](Cdp $p 'Network.enable' @{}); [void](Cdp $p 'Network.emulateNetworkConditions' @{ offline = $off; latency = 0; downloadThroughput = -1; uploadThroughput = -1 }) }
    else { [void](Js $p 'await ILStore.flush();return 1'); $e = [int](Js $p 'return __e.length'); if ($e) { $errs += $e; Say ('      ошибка: ' + (Js $p "return __e.slice(0,3).join(' | ').slice(0,300)")) }
      # каждый второй раз — без просьбы закрыться: все процессы исчезают, как при выключении питания. Сохранённое обязано остаться
      PageClose $p; if ($restarts % 2) { Start-Sleep 1; AppStop $exe -Hard; $kills++ } else { Start-Sleep 4; AppStop $exe }; $off = $false; $restarts++; Open-App }
  } catch { $errs++; $bad++; Say "      ошибка действия: $($_.Exception.Message)"; try { PageClose $p } catch { }; AppStop $exe; Open-App }
  Start-Sleep -Milliseconds $rnd.Next(100, 500); if ((Get-Date) -gt $next) { Row; $next = (Get-Date).AddMinutes($Every) }
}
Row; PageClose $p; AppStop $exe; $a = $rows[1]; $z = $rows[-1]
Check "$Minutes минут, действий ${acts}: потерь, дублей и неверных записей нет" (-not $bad) "ошибок $errs"
Check 'память не растёт без предела: в конце не больше чем в 1,5 раза от первых пяти минут' ($z.ramMB -le 1.5 * $a.ramMB + 40) "$($a.ramMB) → $($z.ramMB) МБ, дескрипторов $($a.handles) → $($z.handles)"
ConvertTo-Json ([ordered]@{ os = (Get-CimInstance Win32_OperatingSystem).Caption; minutes = $z.minute; ok = -not $script:Bad; rows = $rows }) -Depth 5 | Set-Content (Join-Path (Split-Path $Out) 'Otchet_Dlitelno.json') -Encoding UTF8
Say ''; Say 'Проверки закончены'; exit 0
