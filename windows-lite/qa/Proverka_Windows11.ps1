# Все проверки iLife 3.0.0 на настоящей Windows одним запуском: ZAPUSTIT_PROVERKU.cmd.
# Проверка идёт в отдельной временной учётной записи Windows с вымышленными записями. Настоящие установщики 2.23.2 и 3.0.0
# ставятся туда, а не к вам: у другой учётной записи свои папки, свой реестр и свой профиль WebView2.
# Ваша iLife не запускается и не меняется: до и после сравниваются суммы её файлов и записей. Содержимое записей не читается и в отчёт не попадает.
#   Stage: '' — вы (запуск и сравнение) → 'Admin' — создать учётную запись и диск 48 МБ → 'Test' — сами проверки → убрать всё созданное.
param([string]$Stage = '', [string]$Work = '', [string]$Small = '', [string]$Out = '', [switch]$Auto, [int]$KillStep = 6, [int]$Runs = 5, [int]$Long = 0)
. (Join-Path $PSScriptRoot 'Obshchee.ps1')
$me = $MyInvocation.MyCommand.Path; $here = $PSScriptRoot; $user = 'ilife_proverka'; $root = Join-Path $env:SystemDrive 'iLife_proverka'
$key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\kz.drakkkkon.ilifelite'
function Kit { $k = @{}; foreach ($l in Get-Content (Join-Path $here 'SHA256SUMS.txt') -Encoding UTF8) { if ($l -match '^([0-9a-f]{64})\s+\*?(.+)$') { $k[$Matches[2]] = $Matches[1] } }; $k }
function Owner { $p = Join-Path $env:LOCALAPPDATA 'Programs\iLife Lite'; $d = Join-Path $env:LOCALAPPDATA 'iLife Lite'; $w = Join-Path $d 'WebView2\EBWebView\Default'; $v = if (Test-Path $key) { (Get-ItemProperty $key).DisplayVersion } else { 'не установлена' }; [ordered]@{ version = $v; program = Tree $p; records = (Tree (Join-Path $w 'Local Storage')) + (Tree (Join-Path $w 'IndexedDB')); copies = Tree (Join-Path $d 'previous') } }

# ======================================================= 1. вы ========================================================
if ($Stage -eq '') {
  $out = Join-Path $here ('Otchet_Windows11_' + (Get-Date -Format 'yyyy-MM-dd_HHmm') + '.txt'); $script:ReportFile = $out
  $os = Get-CimInstance Win32_OperatingSystem; $cs = Get-CimInstance Win32_ComputerSystem
  Say "iLife 3.0.0, проверка на настоящей Windows. $(Get-Date -Format 'dd.MM.yyyy HH:mm')"; Say "$($os.Caption), сборка $($os.BuildNumber), $($os.OSArchitecture), память $([math]::Round($cs.TotalPhysicalMemory / 1GB)) ГБ, $((Get-CimInstance Win32_Processor | Select-Object -First 1).Name)"
  $wv = $null; foreach ($k in 'HKLM:\SOFTWARE\WOW6432Node', 'HKLM:\SOFTWARE', 'HKCU:\Software') { if (-not $wv) { $wv = (Get-ItemProperty "$k\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" -ErrorAction SilentlyContinue).pv } }; Say "WebView2: $wv"
  function Finish($text) { Say $text; if (-not $Auto) { Read-Host 'Enter — закрыть' | Out-Null }; exit 1 }
  foreach ($e in (Kit).GetEnumerator()) { $f = Join-Path $here $e.Key; if (-not (Test-Path $f)) { Finish "СТОП: в папке нет файла $($e.Key). Распакуйте архив целиком." }; if ((FileSum $f) -ne $e.Value) { Finish "СТОП: файл $($e.Key) повреждён, сумма не совпала." } }; Check 'все файлы комплекта совпали с SHA-256' $true
  if (-not $wv) { Finish 'СТОП: нет компонента Microsoft Edge WebView2.' }
  while (Get-Process iLifeLite -ErrorAction SilentlyContinue) { if ($Auto) { Finish 'СТОП: iLife открыта.' }; Read-Host 'Закройте свою iLife: значок в трее → «Выйти». Затем нажмите Enter' | Out-Null }
  $before = Owner; Say "Ваша iLife: $($before.version). Её файлы и записи не меняются, запомнены только суммы."
  if (-not $Auto) { Write-Host "`nДальше Windows спросит разрешение администратора: нужно создать временную учётную запись «$user».`nПроверка займёт 40–70 минут. Окна iLife будут открываться и закрываться сами, не трогайте их.`n" }
  $a = "-NoProfile -ExecutionPolicy Bypass -File `"$me`" -Stage Admin -Out `"$out`" -KillStep $KillStep -Runs $Runs -Long $Long$(if ($Auto) { ' -Auto' })"
  try { if ($Auto) { Start-Process powershell -ArgumentList $a -Wait -NoNewWindow } else { Start-Process powershell -ArgumentList $a -Wait -Verb RunAs } } catch { Finish "Проверка не начата: $($_.Exception.Message)" }
  Say ''; Say 'Ваша iLife после проверки'; $after = Owner
  foreach ($k in $before.Keys) { Check "не изменилось: $(@{ version = 'версия'; program = 'файлы программы'; records = 'записи'; copies = 'прежние копии' }[$k])" ($before[$k] -eq $after[$k]) }
  $all = Get-Content $out -Encoding UTF8; $n = @($all | Where-Object { $_ -match '^СБОЙ' }).Count; $g = @($all | Where-Object { $_ -match '^ok ' }).Count; $done = [bool]($all | Where-Object { $_ -match 'Проверки закончены' }); if (-not $done) { Say 'СБОЙ  проверки не дошли до конца' ; $n++ }
  Say ''; Say "Итого: прошло $g, не прошло $n"; Write-Host "`nОтчёт: $out"; if (-not $Auto) { Read-Host 'Пришлите этот файл. Enter — закрыть' | Out-Null }; exit $(if ($n) { 1 } else { 0 })
}

# ======================================================= 2. администратор ========================================================
if ($Stage -eq 'Admin') {
  $script:ReportFile = $Out; $made = $false; $vhd = Join-Path $root 'small.vhd'; $drive = ''
  try {
    if (Get-LocalUser $user -ErrorAction SilentlyContinue) { throw "учётная запись $user уже есть. Удалите её в «Параметры → Учётные записи» и повторите" }
    if (Test-Path $root) { throw "папка $root осталась от прошлой проверки. Удалите её и повторите" }
    $pw = -join (1..28 | ForEach-Object { [char[]]'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!#%+=' | Get-Random }) + 'aA1!'; $sec = ConvertTo-SecureString $pw -AsPlainText -Force; $pw = $null   # пароль живёт только в памяти этого окна
    New-LocalUser $user -Password $sec -Description 'Временная: проверка iLife 3.0.0' -AccountNeverExpires | Out-Null; $made = $true; Add-LocalGroupMember -SID 'S-1-5-32-545' -Member $user
    New-Item $root -ItemType Directory | Out-Null; Copy-Item (Join-Path $here '*') $root -Recurse -Exclude 'Otchet_*'; New-Item (Join-Path $root 'out') -ItemType Directory | Out-Null; icacls $root /grant "${user}:(OI)(CI)M" | Out-Null
    $drive = (67..90 | ForEach-Object { [char]$_ } | Where-Object { -not (Test-Path "${_}:\") -and "$_" -notin 'A', 'B' } | Select-Object -Last 1)
    "create vdisk file=`"$vhd`" maximum=48 type=expandable`nselect vdisk file=`"$vhd`"`nattach vdisk`ncreate partition primary`nformat fs=ntfs quick label=ILIFETEST`nassign letter=$drive" | Set-Content "$root\d1.txt" -Encoding ascii; diskpart /s "$root\d1.txt" | Out-Null
    if (Test-Path "${drive}:\") { icacls "${drive}:\" /grant "${user}:(OI)(CI)F" | Out-Null } else { $drive = ''; Say '      маленький диск создать не удалось: проверка нехватки места будет пропущена' }
    $log = Join-Path $root 'out\test.txt'; $cred = New-Object Management.Automation.PSCredential("$env:COMPUTERNAME\$user", $sec)
    $a = "-NoProfile -ExecutionPolicy Bypass -File `"$root\Proverka_Windows11.ps1`" -Stage Test -Work `"$root`" -Small `"$drive`" -Out `"$log`" -KillStep $KillStep -Runs $Runs"
    if ($Long) { $a = "-NoProfile -ExecutionPolicy Bypass -File `"$root\Proverka_Dlitelnaya.ps1`" -Auto -Minutes $Long -Out `"$log`"" }
    $p = Start-Process powershell -ArgumentList $a -Credential $cred -LoadUserProfile -WorkingDirectory $root -PassThru; $h = $p.Handle; if (-not $p.WaitForExit((130 + $Long) * 60000)) { Say 'СБОЙ  проверка не уложилась в отведённое время' }; $code = $p.ExitCode
    if (Test-Path $log) { [IO.File]::AppendAllText($Out, [IO.File]::ReadAllText($log, [Text.Encoding]::UTF8), [Text.Encoding]::UTF8); if ($code) { Say "СБОЙ  проверка в отдельной учётной записи прервана, код $code" } } else { Say "СБОЙ  проверка в отдельной учётной записи не запустилась (код $($p.ExitCode))" }
    Copy-Item (Join-Path $root 'out\*') (Split-Path $Out) -Exclude 'test.txt' -ErrorAction SilentlyContinue
  } catch { Say "СБОЙ  подготовка: $($_.Exception.Message)" }
  finally {
    # убирается только созданное этой проверкой
    Say ''; Say 'Уборка'
    if ($made) {
      function Quiet([scriptblock]$do) { try { & $do } catch { Say "      при уборке: $($_.Exception.Message)" } }   # сбой одного шага не мешает остальным
      $sid = (Get-LocalUser $user).SID.Value
      Quiet { Get-CimInstance Win32_Process | Where-Object { try { (Invoke-CimMethod -InputObject $_ -MethodName GetOwnerSid -ErrorAction Stop).Sid -eq $sid } catch { $false } } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }; Start-Sleep 3 }
      Quiet { if ($drive) { "select vdisk file=`"$vhd`"`ndetach vdisk" | Set-Content "$root\d2.txt" -Encoding ascii; diskpart /s "$root\d2.txt" | Out-Null } }
      Quiet { Remove-LocalUser $user }; for ($i = 0; $i -lt 10; $i++) { $pr = Get-CimInstance Win32_UserProfile | Where-Object SID -eq $sid; if (-not $pr) { break }; try { Remove-CimInstance $pr -ErrorAction Stop } catch { Start-Sleep 3 } }
      Remove-Item $root -Recurse -Force -ErrorAction SilentlyContinue
      Check 'временная учётная запись, её папка и диск убраны' (-not (Get-LocalUser $user -ErrorAction SilentlyContinue) -and -not (Test-Path $root) -and -not (Get-CimInstance Win32_UserProfile | Where-Object SID -eq $sid))
    }
  }
  exit 0
}

# ======================================================= 3. проверки в отдельной учётной записи ========================================================
if ($Stage -ne 'Test') { throw 'неизвестный этап' }
$script:ReportFile = $Out; $env:TEMP = $env:TMP = (New-Item (Join-Path $env:LOCALAPPDATA 'Temp') -ItemType Directory -Force).FullName
$new = Join-Path $Work 'iLife_Desktop_Setup_v3.0.0.exe'; $old = Join-Path $Work 'iLife_Desktop_Setup_v2.23.2.exe'; $qa = Join-Path $Work 'QA_ne_dlya_vypuska.exe'
$dir = Join-Path $env:LOCALAPPDATA 'Programs\iLife Lite'; $data = Join-Path $env:LOCALAPPDATA 'iLife Lite'; $exe = Join-Path $dir 'iLifeLite.exe'; $web = Join-Path $data 'WebView2'; $rec = Join-Path $web 'EBWebView\Default'; $prev = Join-Path $data 'previous'; $re = Join-Path $data 'reinstall'; $ini = Join-Path $data 'update-diagnostics.ini'
function Ver { if (Test-Path $key) { (Get-ItemProperty $key).DisplayVersion } else { '' } }
function Records { (Tree (Join-Path $rec 'Local Storage')) + (Tree (Join-Path $rec 'IndexedDB')) }
function Leftovers { @(Get-ChildItem $data -Filter 'update-state*' -Force -ErrorAction SilentlyContinue) + @(Get-ChildItem $dir -Filter 'update-*' -Force -ErrorAction SilentlyContinue) + @(foreach ($s in $prev, $re) { Get-ChildItem $s -Force -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '(^new|\.new|\.old$|\.none$)' } }) | Where-Object { $_ } }
function Sums($slot, $part) { $f = Join-Path $slot "$part.sha256"; if (-not (Test-Path $f)) { return 'нет списка' }; $n = 0; $end = ''; foreach ($l in [IO.File]::ReadAllLines($f, [Text.Encoding]::Unicode)) { if ($l -match '^#end (\d+)') { $end = $Matches[1] } elseif ($l -match '^([0-9a-f]{64}) \*(.+)$') { $n++; if ((FileSum (Join-Path $slot $Matches[2])) -ne $Matches[1]) { return "не совпал $($Matches[2])" } } }; $have = @(Get-ChildItem (Join-Path $slot $part) -Recurse -File -Force).Count; if ("$n" -ne $end -or $n -ne $have) { return "в списке $n, в конце $end, файлов $have" }; 'сошлось' }
function Diag($k) { if (Test-Path $ini) { foreach ($l in [IO.File]::ReadAllLines($ini, [Text.Encoding]::Unicode)) { if ($l -match "^$k=(.*)$") { return $Matches[1] } } }; '' }
function Snap { $script:s = @{ prog = Tree $dir; ver = Ver; rec = Records; prev = Tree $prev } }
function Kept($what, $code, $want) { $bad = @(); if ($code -ne $want) { $bad += "код $code, нужен $want" }; if ((Tree $dir) -ne $s.prog) { $bad += 'программа изменилась' }; if ((Ver) -ne $s.ver) { $bad += "номер $(Ver)" }; if ((Records) -ne $s.rec) { $bad += 'записи изменились' }; if ((Tree $prev) -ne $s.prev) { $bad += 'прежние копии изменились' }; $l = Leftovers; if ($l) { $bad += "остатки: $($l.Name -join ', ')" }; Check "${what}: код $want, прежнее на месте побайтно" (-not $bad) ($bad -join '; ') }
function Hold($file, $share, [scriptblock]$do) { $f = [IO.File]::Open($file, 'Open', 'Read', $share); try { & $do } finally { $f.Dispose() } }
Say ''; Say "Отдельная учётная запись: $env:USERNAME, папка записей пуста: $(-not (Test-Path $data))"
Check 'это не ваша учётная запись' ($env:USERNAME -eq $user -and $env:LOCALAPPDATA -like "*$user*") $env:LOCALAPPDATA

Part '1. Чистая установка 3.0.0' {
  Check 'код 0' (($c = Setup $new '/S') -eq 0) "код $c"; Check 'номер в «Приложениях» 3.0.0' ((Ver) -eq '3.0.0') (Ver); Check 'номер в самом файле 3.0.0' ([Diagnostics.FileVersionInfo]::GetVersionInfo($exe).FileVersion -like '3.0.0*'); Check 'установщик не создал записей' (-not (Test-Path $web))
  $script:fresh = Tree $dir 'Uninstall\.exe'
  foreach ($t in 'updater', 'rollback', 'hub-sdk', 'hub-look') { $p = Start-Process $exe -ArgumentList "--self-test-$t" -PassThru; $h = $p.Handle; [void]$p.WaitForExit(120000); Check "самопроверка $t" ($p.ExitCode -eq 0) "код $($p.ExitCode)" }
  Check 'удаление, код 0' ((Setup (Join-Path $dir 'Uninstall.exe') "/S _?=$dir") -eq 0); Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue; Check 'из «Приложений» убрана' ((Ver) -eq '')
}

Part '2. Настоящая 2.23.2 с вымышленными записями' {
  Check 'установка 2.23.2, код 0' ((Setup $old '/S') -eq 0); Check 'номер 2.23.2' ((Ver) -eq '2.23.2') (Ver); AppStart $exe 9331; $p = PageReady 9331 120
  $v = Js $p @'
const n=Date.now();for(let i=0;i<40;i++)ideas.push({id:'pw'+i,text:'Вымышленная идея '+i,tags:[],createdAt:n+i,updatedAt:n+i,author:'Проверка',files:[],track:null});saveIdeas();
for(let i=0;i<60;i++)extra.push({id:'pt'+i,kind:'finance_tx',type:'expense',date:'2026-12-01',time:'',amountMinor:1000+i,currency:'KZT',category:'Еда',note:'вымышленная',createdAt:n,updatedAt:n});LS.set('extra',extra);
localStorage.setItem('proverka_metka','localStorage цел');document.cookie='proverka_vhod=cookie; max-age=864000; path=/; secure';
await new Promise((ok,no)=>{const r=indexedDB.open('proverka',1);r.onupgradeneeded=()=>r.result.createObjectStore('s');r.onsuccess=()=>{const t=r.result.transaction('s','readwrite');t.objectStore('s').put('IndexedDB цел','k');t.oncomplete=()=>{r.result.close();ok()};t.onerror=no};r.onerror=no});
if(typeof ILStore!=='undefined'&&ILStore.flush)await ILStore.flush();return APP_VERSION
'@
  # браузер пишет localStorage на диск с задержкой в секунды, cookie — до 30 секунд, а у 2.23.2 нет команды «закройся»
  Check 'открыта версия 2.x, записи созданы' ("$v" -like '2.*') "внутри $v"; PageClose $p; Start-Sleep 45; AppStop $exe -Hard; $script:oldProg = Tree $dir
}
$look = "const db=await new Promise((ok,no)=>{const r=indexedDB.open('proverka',1);r.onsuccess=()=>{const g=r.result.transaction('s').objectStore('s').get('k');g.onsuccess=()=>{ok(g.result);r.result.close()}};r.onerror=no}).catch(()=>'нет');return JSON.stringify({v:APP_VERSION,i:ideas.filter(x=>/^pw\d+`$/.test(x.id)&&x.text.startsWith('Вымышленная идея')).length,t:extra.filter(x=>/^pt\d+`$/.test(x.id)).reduce((a,x)=>a+x.amountMinor,0),l:localStorage.getItem('proverka_metka'),c:document.cookie.includes('proverka_vhod=cookie'),db})"
function Whole($what, $want) { AppStart $exe 9332; $p = PageReady 9332; $r = Js $p $look | ConvertFrom-Json; PageClose $p; AppStop $exe; Check "${what}: внутри версия $want" ($r.v -like $want) $r.v; Check "${what}: 40 идей и 60 операций на месте" ($r.i -eq 40 -and $r.t -eq 61770) "идей $($r.i), сумма $($r.t)"; Check "${what}: профиль и данные входа на месте" ($r.l -eq 'localStorage цел' -and $r.db -eq 'IndexedDB цел' -and $r.c) "localStorage: $($r.l); IndexedDB: $($r.db); cookie: $($r.c)" }

Part '3. Обновление 2.23.2 → 3.0.0 настоящим установщиком' {
  Whole 'до обновления' '2.*'; Snap; $t = Get-Date; Check 'код 0' (($c = Setup $new '/S') -eq 0) "код $c"; Say "      обновление заняло $([math]::Round(((Get-Date) - $t).TotalSeconds, 1)) с"; Check 'номер 3.0.0' ((Ver) -eq '3.0.0') (Ver); Check 'файлы программы как при чистой установке' ((Tree $dir 'Uninstall\.exe') -eq $fresh); Check 'записи не изменились побайтно' ((Records) -eq $s.rec)
  Check '2.23.2 сохранена побайтно' ((Tree "$prev\program") -eq $oldProg -and (Get-Content "$prev\version.txt") -eq '2.23.2'); Check 'копия программы: SHA-256 каждого файла' (($x = Sums $prev 'program') -eq 'сошлось') $x; Check 'копия записей: SHA-256 каждого файла' (($x = Sums $prev 'data') -eq 'сошлось') $x; Check 'остатков нет' (-not (Leftovers))
  Whole 'после обновления' '3.0.0'
}

Part '4. Переустановка 3.0.0 при открытой программе' {
  $before = Tree $prev; AppStart $exe 9333; $p = PageReady 9333; PageClose $p; Check 'код 0, программа закрыта сама' (($c = Setup $new '/S') -eq 0 -and -not (AppProcs $exe)) "код $c"; Check 'копия 2.23.2 не затёрта' ((Tree $prev) -eq $before); Check 'копия 3.0.0 отдельно' ((Get-Content "$re\version.txt") -eq '3.0.0' -and (Sums $re 'program') -eq 'сошлось'); Whole 'после переустановки' '3.0.0'
  [IO.File]::WriteAllText("$dir\site\ilife\index.html", 'порча'); Check 'переустановка чинит испорченный файл' ((Setup $new '/S') -eq 0 -and (Tree $dir 'Uninstall\.exe') -eq $fresh)
}

Part '4а. Без интернета, повторный запуск, масштаб экрана, нет WebView2' {
  $script:WebArgs = '--host-resolver-rules="MAP * ~NOTFOUND"'; try { Whole 'без интернета' '3.0.0' } finally { $script:WebArgs = '' }
  AppStart $exe 9351; $p = PageReady 9351; PageClose $p; Start-Process $exe; Start-Sleep 5; $n = @(Get-Process iLifeLite -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe }).Count; Check 'второй запуск показывает то же окно, второй программы нет' ($n -eq 1) "программ: $n"; AppStop $exe
  foreach ($k in '1', '1.25', '1.5', '1.75', '2') { $script:WebArgs = "--force-device-scale-factor=$k"; try { AppStart $exe 9352; $p = PageReady 9352; $o = Js $p "const o=[];for(const t of TABS){showTab(t);await new Promise(r=>setTimeout(r,50));if(document.documentElement.scrollWidth>innerWidth+1)o.push(t)}showTab('today');return JSON.stringify([TABS.length,devicePixelRatio,o])" | ConvertFrom-Json; PageClose $p; Check "масштаб $([double]::Parse($k, [Globalization.CultureInfo]::InvariantCulture) * 100) %: страниц $($o[0]), за экран не вылезает ни одна" (@($o[2]).Count -eq 0) (@($o[2]) -join ', ') } finally { $script:WebArgs = ''; AppStop $exe } }
  Add-Type -Namespace Win -Name Dlg -MemberDefinition '[DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr p, IntPtr a, string c, string t); [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);'
  $r0 = Records; $env:WEBVIEW2_BROWSER_EXECUTABLE_FOLDER = Join-Path $env:TEMP 'net-takoy-papki'; try { $q = Start-Process $exe -PassThru } finally { Remove-Item Env:WEBVIEW2_BROWSER_EXECUTABLE_FOLDER }; $seen = $false; for ($i = 0; $i -lt 40 -and -not $seen; $i++) { Start-Sleep -Milliseconds 500; $h = [IntPtr]::Zero; while (($h = [Win.Dlg]::FindWindowEx([IntPtr]::Zero, $h, '#32770', [NullString]::Value)) -ne [IntPtr]::Zero) { $id = 0; [void][Win.Dlg]::GetWindowThreadProcessId($h, [ref]$id); if ($id -eq $q.Id) { $seen = $true; break } } }
  Check 'WebView2 не найден: программа показывает сообщение, а не пропадает молча' $seen; Stop-Process -Id $q.Id -Force -ErrorAction SilentlyContinue; Start-Sleep 1; Check 'записи при этом не изменились' ((Records) -eq $r0)
}

Part '5. Возврат на 2.23.2 из меню iLife и снова 3.0.0' {
  function Back { $tmp = Join-Path $env:TEMP 'iLifeRollback.exe'; Copy-Item $exe $tmp -Force; $p = Start-Process $tmp -ArgumentList "--rollback-apply `"$dir`" `"$data`" main" -PassThru; $h = $p.Handle; if (-not $p.WaitForExit(90000)) { $p.Kill(); return 'окно с ошибкой' }; Start-Sleep 3; AppStop $exe -Hard; $p.ExitCode }
  Check 'возврат, код 0' (($c = Back) -eq 0) "код $c"; Check 'номер 2.23.2' ((Ver) -eq '2.23.2') (Ver); Check 'файлы 2.23.2 побайтно' ((Tree $dir) -eq $oldProg); Check '3.0.0 отложена, список сумм верный' (($x = Sums $prev 'program') -eq 'сошлось') $x; Whole 'после возврата' '2.*'
  Check 'снова 3.0.0, код 0' ((Setup $new '/S') -eq 0); Whole 'после повторного обновления' '3.0.0'
}

Part '6. Занятые файлы, отказ записи' {
  Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue; [void](Setup $old '/S'); Get-Process msedgewebview2 -ErrorAction SilentlyContinue | Out-Null; Snap; $log = (Get-ChildItem (Join-Path $rec 'Local Storage') -Recurse -File | Where-Object Name -like '*.log' | Select-Object -First 1).FullName
  Kept 'записи заняты другой программой' (Hold $log 'None' { Setup $new '/S' }) 3; Kept 'файл программы занят наглухо' (Hold "$dir\Microsoft.Web.WebView2.Core.dll" 'None' { Setup $new '/S' }) 3; Kept 'файл программы открыт на чтение, отодвинуть нельзя' (Hold "$dir\Microsoft.Web.WebView2.Core.dll" 'Read' { Setup $new '/S' }) 4
  icacls $dir /deny "${env:USERNAME}:(AD,WD)" | Out-Null; $c = Setup $new '/S'; icacls $dir /remove:d $env:USERNAME | Out-Null; Kept 'нет права записи в папку программы' $c 4
  New-Item $prev -ItemType Directory -Force | Out-Null; icacls $prev /deny "${env:USERNAME}:(AD,WD)" | Out-Null; $c = Setup $new '/S'; icacls $prev /remove:d $env:USERNAME | Out-Null; Kept 'нет права записи в папку копий' $c 3
  $kid = Join-Path $env:TEMP 'webview.ps1'; Set-Content $kid "`$f=[IO.File]::Open('$log','Open','ReadWrite','ReadWrite');Start-Sleep 5;`$f.Dispose()" -Encoding UTF8; $h = Start-Process powershell -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$kid`"" -PassThru -WindowStyle Hidden; Start-Sleep 2; Check 'записи заняты на 5 секунд, установщик дождался' ((Setup $new '/S') -eq 0); Check 'копия записей верна' ((Sums $prev 'data') -eq 'сошлось')
}

Part '7. Порча с сохранением размера' {
  Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue; [void](Setup $old '/S'); Remove-Item "$prev\*" -Recurse -Force -ErrorAction SilentlyContinue; Snap
  foreach ($x in @('badcopy', 'испорчена копия программы', 3), @('badlist', 'список сумм обрезан', 3), @('nosha', 'SHA-256 недоступна', 3), @('badnew', 'испорчен распакованный файл', 4), @('badplaced', 'испорчен файл уже на месте', 4), @('late /QAbadold', 'испорчен отодвинутый файл, взят из копии', 4), @('swap', 'посторонний файл на месте папки', 4)) { Kept $x[1] (Setup $qa "/S /QA$($x[0])") $x[2] }
  Check 'испорчены и файл, и копия: код 5' (($c = Setup $qa '/S /QAlate /QAbadboth') -eq 5) "код $c"; Check 'диагностика записана' ((Diag 'code') -eq '5' -and (Diag 'copyProgram') -eq 'damaged' -and (Diag 'next') -eq 'repair') (Diag 'reason'); Check 'записи не изменены' ((Records) -eq $s.rec)
  $b = Tree $dir; Check 'тихий повтор после кода 5 запрещён' (($c = Setup $new '/S') -eq 5 -and (Tree $dir) -eq $b) "код $c"; Check 'починка с ключом /REPAIR, код 0' (($c = Setup $new '/S /REPAIR') -eq 0) "код $c"; Check 'программа целая, диагностика убрана' ((Tree $dir 'Uninstall\.exe') -eq $fresh -and -not (Test-Path $ini)); Check 'записи после починки' ((Records) -eq $s.rec)
}

Part '8. Нехватка места на настоящем маленьком диске' {
  if (-not $Small) { Say '      пропущено: диск не создан'; return }; $q = "${Small}:\iLife Lite"; [void](Setup $old "/S /D=$q"); Check '2.23.2 на маленьком диске' (Test-Path "$q\iLifeLite.exe"); $free = (Get-PSDrive $Small).Free; $f = [IO.File]::Create("${Small}:\filler.bin"); $f.SetLength([math]::Max(1, $free - 9MB)); $f.Dispose(); $b = Tree $q; $r = Records
  Check 'мало места, проверка до начала: код 3' (($c = Setup $new "/S /D=$q") -eq 3 -and (Tree $q) -eq $b) "код $c"; Check 'место кончилось посреди распаковки: код 4, программа цела' (($c = Setup $qa "/S /QAnospace /D=$q") -eq 4 -and (Tree $q) -eq $b) "код $c"; Check 'записи не изменились' ((Records) -eq $r)
  Remove-Item "${Small}:\filler.bin"; [void](Setup (Join-Path $q 'Uninstall.exe') "/S _?=$q"); Remove-Item $q -Recurse -Force -ErrorAction SilentlyContinue
}

Part '9. Обрыв установки: процесс исчезает без уборки' {
  # эталон: 2.23.2, записи, копия более старой версии
  Remove-Item $dir, $prev, $re -Recurse -Force -ErrorAction SilentlyContinue; [void](Setup $old '/S'); New-Item "$prev\program" -ItemType Directory -Force | Out-Null; Set-Content "$prev\program\iLifeLite.exe" 'старее'; Set-Content "$prev\version.txt" '2.22.0'; $keep = Join-Path $env:TEMP 'keep'; Remove-Item $keep -Recurse -Force -ErrorAction SilentlyContinue; New-Item $keep -ItemType Directory | Out-Null; Copy-Item $dir "$keep\P" -Recurse; Copy-Item $prev "$keep\V" -Recurse; Snap
  function Reset { Remove-Item $dir, $prev, $re, $ini -Recurse -Force -ErrorAction SilentlyContinue; Copy-Item "$keep\P" $dir -Recurse; Copy-Item "$keep\V" $prev -Recurse; Set-ItemProperty $key DisplayVersion '2.23.2' }
  $n = 1; $steps = 0; $bad = @()
  while ($true) {
    Reset; $c = Setup $qa "/S /QAkill=$n"; if ($c -ne 99) { if ($c -ne 0) { $bad += "шаг ${n}: код $c" }; break }; $steps++; if ((Records) -ne $s.rec) { $bad += "шаг ${n}: записи" }
    $c = Setup $new '/S'; if ($c -ne 0 -or (Ver) -ne '3.0.0' -or (Tree $dir 'Uninstall\.exe') -ne $fresh -or (Records) -ne $s.rec -or (Leftovers) -or (Get-Content "$prev\version.txt") -ne '2.23.2' -or (Tree "$prev\program") -ne $s.prog -or (Sums $prev 'program') -ne 'сошлось') { $bad += "шаг ${n}, затем установка: код $c, $(Ver)" }
    Reset; [void](Setup $qa "/S /QAkill=$n"); $c = Setup $qa '/S /QAlate'; if ((Ver) -eq '2.23.2') { if ($c -ne 4 -or (Tree $dir) -ne $s.prog -or (Records) -ne $s.rec -or (Tree $prev) -ne $s.prev) { $bad += "шаг ${n}, затем отказ: код $c" } } elseif ($c -ne 4 -or (Tree $dir 'Uninstall\.exe') -ne $fresh) { $bad += "шаг ${n}, затем отказ после завершения: код $c" }
    $n += $KillStep; if ($n -gt 400) { break }
  }
  Check "обрывов проверено $steps, последний шаг $n; после каждого — и установка, и возврат" (-not $bad -and $steps -gt 5) ($bad -join '; '); Reset
}

Part '9а. Аварии: пропажа служебных файлов, запрет чтения, ссылки, два установщика' {
  $keep = Join-Path $env:TEMP 'keep'; if (-not (Test-Path "$keep\P")) { throw 'нет эталона из части 9' }; $jr = Join-Path $data 'update-state'; $dropped = Join-Path $env:LOCALAPPDATA 'qa-dropped'
  # эталон записей: после каждого сценария они обязаны совпасть побайтно
  # только что закончивший работу Uninstall.exe ещё секунду занят: недоудалённая папка превратила бы копирование в «папку внутри папки»
  function Start-Over { for ($i = 0; $i -lt 20; $i++) { Remove-Item $dir, $prev, $re, $ini, $jr, "$jr.tmp", $dropped -Recurse -Force -ErrorAction SilentlyContinue; if (-not (Test-Path $dir) -and -not (Test-Path $prev)) { break }; Start-Sleep -Milliseconds 500 }; if ((Test-Path $dir) -or (Test-Path $prev)) { throw "папка прошлой проверки не удаляется: $((Get-ChildItem $dir, $prev -Recurse -Force -ErrorAction SilentlyContinue | Select-Object -First 3).FullName -join ', ')" }; Copy-Item "$keep\P" $dir -Recurse; Copy-Item "$keep\V" $prev -Recurse; if (-not (Test-Path $key)) { New-Item $key -Force | Out-Null }; Set-ItemProperty $key DisplayVersion '2.23.2' }
  # правда ли то, что сказал установщик. Возвращает пустую строку или описание лжи
  function Lie($code, [switch]$Done) {
    $e = @(); if ((Records) -ne $s.rec) { $e += 'ЗАПИСИ ИЗМЕНИЛИСЬ' }; $p = Tree $dir '^(Uninstall\.exe|update-.*|had-old|kept|placing)$'; $isNew = $p -eq $script:freshAll; $isOld = (Tree $dir) -eq $s.prog; $v = Ver
    if ($code -eq 0) { if (-not $isNew -or $v -ne '3.0.0') { $e += "код 0, а на диске не 3.0.0 (номер $v)" } }
    elseif ($code -in 3, 4) { if (-not ($isOld -and $v -eq '2.23.2') -and -not ($Done -and $isNew -and $v -eq '3.0.0')) { $e += "код ${code} «прежняя на месте», а она изменена (номер $v)" } }
    elseif ($code -eq 5) { if ($isOld -and $v -eq '2.23.2') { $e += 'лишний код 5: прежняя цела' }; if ((Diag 'code') -ne '5') { $e += 'код 5 без диагностики' } }
    else { $e += "код $code" }; $e -join ', '
  }
  Start-Over; [void](Setup $new '/S'); $script:freshAll = Tree $dir '^(Uninstall\.exe|update-.*|had-old|kept|placing)$'
  $bad = @(); $n = 1; $k = 0; while ($n -lt 400) { Start-Over; $c = Setup $qa "/S /QAdrop=$n"; $l = Lie $c; if ($l) { $bad += "шаг ${n}: $l" }; $k++; if (-not (Test-Path $dropped)) { break }; $n += $KillStep }; Check "update-old пропадает во время установки: $k шагов, ни одного ложного сообщения" (-not $bad -and $k -gt 5) ($bad -join '; ')
  foreach ($w in @('пропала update-old', { Remove-Item "$dir\update-old" -Recurse -Force -ErrorAction SilentlyContinue }), @('пропали update-old и состояние', { Remove-Item "$dir\update-old", $jr -Recurse -Force -ErrorAction SilentlyContinue }), @('состояние испорчено', { if (Test-Path $jr) { $b = [IO.File]::ReadAllBytes($jr); $b[60] = $b[60] -bxor 1; [IO.File]::WriteAllBytes($jr, $b) } })) {
    $bad = @(); $n = 1; $k = 0; while ($n -lt 400) { Start-Over; if ((Setup $qa "/S /QAkill=$n") -ne 99) { break }; & $w[1]; $k++; $l = Lie (Setup $qa '/S /QAlate') -Done; if ($l) { $bad += "шаг ${n}, отказ: $l" }; $c = Setup $new '/S'; $l = Lie $c -Done; if ($l -or $c -ne 0) { $bad += "шаг ${n}, установка: код $c $l" }; $n += 3 * $KillStep }
    Check "обрыв, затем $($w[0]): $k обрывов, сообщения верны, повторный запуск ставит 3.0.0" (-not $bad -and $k -gt 2) ($bad -join '; ')
  }
  foreach ($j in 'PREPARING', 'REPLACEMENT_STARTED', 'COMMITTED') { Start-Over; $c = Setup $qa "/S /QAjournal=$j"; $l = Lie $c; Check "состояние $j записать нельзя: замена не остаётся незаконченной" (-not $l -and $c -in 3, 4) "код $c $l" }
  # запрет чтения: непрочитанная папка — не «записей нет»
  $db = Join-Path $rec 'IndexedDB'; $ls = Join-Path $rec 'Local Storage'; $sub = (Get-ChildItem $db -Directory | Select-Object -First 1).FullName
  foreach ($x in @('папка IndexedDB не читается', $db), @('папка Local Storage не читается', $ls), @('вложенная папка IndexedDB не читается', $sub), @('вложенная папка программы не читается', "$dir\runtimes")) { Start-Over; icacls $x[1] /deny "${env:USERNAME}:(RD)" | Out-Null; try { $c = Setup $new '/S'; $d = Diag 'detail'; $r = Diag 'records' } finally { icacls $x[1] /remove:d $env:USERNAME | Out-Null }; $l = Lie $c; Check "$($x[0]): код 3, обновление не начато" ($c -eq 3 -and -not $l -and ($x[1] -like "$dir*" -or $r -ne 'verified')) "код $c, $d $l" }
  $bad = @(); $k = 0; foreach ($n in 2, 9, 40, 80, 120) { Start-Over; $c = Setup $qa "/S /QAwalk=$n"; $l = Lie $c; if ($l -or ($c -eq 0 -and (Sums $prev 'program') -ne 'сошлось')) { $bad += "запись ${n}: код $c $l" }; if ($c -ne 0) { $k++ } }; Check "чтение папки прервано ошибкой диска посреди обхода: неполная копия не принята ни разу, отказов $k" (-not $bad -and $k -gt 0) ($bad -join '; ')
  # junction: чужая папка за ссылкой не копируется и не удаляется
  $alien = Join-Path $env:TEMP 'chuzhaya'; New-Item "$alien\вложенная" -ItemType Directory -Force | Out-Null; Set-Content "$alien\вложенная\важное.txt" 'чужие данные'; $as = Tree $alien
  Start-Over; cmd /c mklink /J "$dir\ссылка" "$alien" | Out-Null; $c = Setup $new '/S'; $d = Diag 'detail'; [IO.Directory]::Delete("$dir\ссылка"); $l = Lie $c; Check 'ссылка внутри папки программы: код 3, причина названа' ($c -eq 3 -and -not $l -and $d -match 'ссылка') "код $c, $d $l"; Check 'чужая папка цела' ((Tree $alien) -eq $as)
  Start-Over; New-Item "$dir\update-new" -ItemType Directory | Out-Null; cmd /c mklink /J "$dir\update-new\ссылка" "$alien" | Out-Null; cmd /c mklink /J "$dir\update-trash" "$alien" | Out-Null; $c = Setup $new '/S'; $l = Lie $c; Check 'ссылки в служебных папках: установка идёт, чужая папка цела' ($c -eq 0 -and -not $l -and (Tree $alien) -eq $as) "код $c $l"
  cmd /c mklink /J "$dir\site\ссылка" "$alien" | Out-Null; [void](Setup (Join-Path $dir 'Uninstall.exe') "/S _?=$dir"); Check 'удаление программы не заходит по ссылке' ((Tree $alien) -eq $as)
  # длинный путь, пробелы, кириллица, пустой файл
  Start-Over; $lp = Join-Path $db ('папка с пробелом ' + ('д' * 40)); New-Item $lp -ItemType Directory -Force | Out-Null; [IO.File]::WriteAllText("$lp\пустой файл.log", ''); [IO.File]::WriteAllText("$lp\данные №1.log", 'x'); $r0 = Records; $was = Tree $dir; $c = Setup $new '/S'; $x = Sums $prev 'data'; $e = @(); if ($was -ne $s.prog) { $e += 'перед проверкой стояла не 2.23.2' }; if ($c) { $e += "код $c" }; if ((Records) -ne $r0) { $e += 'записи изменились' }; if ($x -ne 'сошлось') { $e += $x }; if (-not (Test-Path -LiteralPath "$prev\data\IndexedDB\$(Split-Path $lp -Leaf)\пустой файл.log")) { $e += 'пустого файла в копии нет' }; Check 'кириллица, пробелы, пустой файл: копия полная' (-not $e) ($e -join '; '); Remove-Item $lp -Recurse -Force
  # номер в реестре не тот, что в файле
  foreach ($v in '9.9.9', '3.0.0') { Start-Over; Set-ItemProperty $key DisplayVersion $v; $c = Setup $qa '/S /QAlate'; $l = Lie $c; Check "в реестре $v, а файл 2.23.2: после отказа номер верный" ($c -eq 4 -and -not $l) "код $c, номер $(Ver) $l" }
  # два установщика сразу
  $bad = @(); foreach ($ms in 0, 400, 1500) { Start-Over; $a = Start-Process $new '/S' -PassThru; $h = $a.Handle; Start-Sleep -Milliseconds $ms; $c2 = Setup $new '/S'; [void]$a.WaitForExit(240000); $codes = @($a.ExitCode, $c2) | Sort-Object; $l = Lie $codes[0]; if ($l -or "$codes" -notin '0 1', '0 0' -or (Leftovers)) { $bad += "пауза ${ms}: коды $codes $l" } }; Check 'два установщика сразу: второй уходит с кодом 1, итог целый' (-not $bad) ($bad -join '; ')
  # программу открывают посреди обновления
  # запущенный файл Windows удалить не даёт: он может остаться в служебной папке update-*. Программа рядом обязана совпасть побайтно, а следующая установка — убрать остаток
  function Files($skipService) { @(Get-ChildItem $dir -Recurse -File -Force | ForEach-Object { $r = $_.FullName.Substring($dir.Length + 1); if (-not $skipService -or $r -notlike 'update-*') { "$r=$(FileSum $_.FullName)" } } | Sort-Object) }
  Start-Over; $f0 = Files; $bad = @(); $seen = @(); $rest = @()
  foreach ($ms in 300, 900, 1600, 2400) {
    Start-Over; $a = Start-Process $new '/S' -PassThru; $h = $a.Handle; Start-Sleep -Milliseconds $ms; try { Start-Process $exe -ErrorAction Stop } catch { }; [void]$a.WaitForExit(240000); $c = $a.ExitCode; Start-Sleep 2; AppStop $exe -Hard; Get-Process msedgewebview2, iLifeLite -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$dir*" } | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep 1; $seen += $c
    if ($c -eq 0) { if ((Tree $dir '^(Uninstall\.exe|update-.*|had-old|kept|placing)$') -ne $freshAll -or (Ver) -ne '3.0.0') { $bad += "через ${ms} мс: код 0, а на диске не 3.0.0" } }
    elseif ($c -in 2, 3, 4) { $df = Compare-Object $f0 @(Files $true); if ($df -or (Ver) -ne '2.23.2') { $bad += "через ${ms} мс: код $c, номер $(Ver), отличия: $(@($df | ForEach-Object { $_.SideIndicator + ($_.InputObject -split '=')[0] }) -join ', ')" }; $rest += @(Files | Where-Object { $_ -like 'update-*' } | ForEach-Object { ($_ -split '=')[0] }) }
    else { $bad += "через ${ms} мс: код $c" }
    $c2 = Setup $new '/S'; if ($c2 -ne 0 -or (Leftovers) -or (Tree $dir '^(Uninstall\.exe|update-.*|had-old|kept|placing)$') -ne $freshAll) { $bad += "через ${ms} мс, следующая установка: код $c2, остатки $(@(Leftovers).Name -join ', ')" }
  }
  Check "программу открыли во время обновления: сообщения верны (коды $($seen -join ', ')), следующая установка доводит до 3.0.0" (-not $bad) ($bad -join '; '); if ($rest) { Say "      занятое программой осталось в служебной папке до следующей установки: $($rest -join ', ')" }
  Whole 'после всех аварий' '*'
  # эту iLife только что открывали: записи менялись самой программой, дальше сравнивать не с чем
  $bad = @(); $r1 = Records; $n = 1; $k = 0; Start-Over; [void](Setup $qa '/S /QAlate /QAbadboth'); Remove-Item "$keep\5" -Recurse -Force -ErrorAction SilentlyContinue; New-Item "$keep\5" -ItemType Directory | Out-Null; Copy-Item $dir "$keep\5\P" -Recurse; Copy-Item $prev "$keep\5\V" -Recurse; Copy-Item $ini, $jr "$keep\5"
  while ($n -lt 400) { Remove-Item $dir, $prev, $re, $ini, $jr -Recurse -Force -ErrorAction SilentlyContinue; Copy-Item "$keep\5\P" $dir -Recurse; Copy-Item "$keep\5\V" $prev -Recurse; Copy-Item "$keep\5\update-diagnostics.ini", "$keep\5\update-state" $data; Set-ItemProperty $key DisplayVersion '2.23.2'; if ((Setup $qa "/S /REPAIR /QAkill=$n") -ne 99) { break }; $k++; $c = Setup $new '/S'; if ($c -eq 5) { $c = Setup $new '/S /REPAIR' }; if ($c -ne 0 -or (Tree $dir '^(Uninstall\.exe|update-.*|had-old|kept|placing)$') -ne $freshAll -or (Records) -ne $r1) { $bad += "шаг ${n}: код $c" }; $n += 4 * $KillStep }; Check "починка прервана ($k шагов): повторная починка доводит до конца, записи целы" (-not $bad -and $k -gt 1) ($bad -join '; ')
  Start-Over; Remove-Item $alien -Recurse -Force
}

Part '10. Память, процессор, запуск, 100 000 операций' {
  # крестик окна — это команда SC_CLOSE. CloseMainWindow шлёт другую команду, на неё программа закрывается совсем, как при завершении работы Windows
  Add-Type -Namespace Win -Name Api -MemberDefinition '[DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);'
  function Press-Cross($exe) { $m = Get-Process iLifeLite | Where-Object { $_.Path -eq $exe -and $_.MainWindowHandle -ne 0 } | Select-Object -First 1; if (-not $m) { throw 'окно iLife не найдено' }; [void][Win.Api]::PostMessage($m.MainWindowHandle, 0x112, [IntPtr]0xF060, [IntPtr]::Zero) }
  Remove-Item $dir, $prev, $re, $ini -Recurse -Force -ErrorAction SilentlyContinue; Check '3.0.0 для замеров' ((Setup $new '/S') -eq 0)
  $start = @(); $win = @(); $tray = @(); $cw = @(); $ct = @()
  for ($i = 0; $i -lt $Runs; $i++) { $w = [Diagnostics.Stopwatch]::StartNew(); AppStart $exe 9334; $p = PageReady 9334; $start += [int]$w.ElapsedMilliseconds; PageClose $p; Start-Sleep 20; $u = AppUse $exe 10; $win += $u.MB; $cw += $u.CPU
    Press-Cross $exe; Start-Sleep 25; if ($i -eq 0) { Check 'крестик убирает iLife в трей, программа работает' ([bool](AppProcs $exe)) }; $u = AppUse $exe 10; $tray += $u.MB; $ct += $u.CPU; AppStop $exe; if ($i -eq 0) { Check 'закрывается по просьбе установщика' (-not (AppProcs $exe)) } }
  Keep 'Запуск до готовой страницы' $start 'мс'; Keep 'Память в окне' $win 'МБ'; Keep 'Память в трее' $tray 'МБ'; Keep 'Процессор в окне, покой' $cw '%'; Keep 'Процессор в трее' $ct '%'
  AppStart $exe 9335; $p = PageReady 9335
  $r = Js $p @'
let q=5;const R=n=>(q=(q*48271)%2147483647)%n,T=todayKey(),cats=['Продукты','Транспорт','Жильё','Здоровье'],add=[];for(let i=0;i<5;i++)add.push({id:'a'+i,kind:'fin_account',name:'Счёт '+i,type:'card',openingMinor:0});for(let i=0;i<100000;i++)add.push({id:'x'+i,kind:'finance_tx',type:i%25?'expense':'income',date:ILLife.dayAdd(T,-R(2900)),time:'12:00',amountMinor:100+R(5e6),currency:'KZT',category:cats[R(4)],note:'вымышленная '+i,accountId:'a'+R(5),createdAt:1});const a=performance.now();imSave(add);await ILStore.flush();return JSON.stringify({ms:Math.round(performance.now()-a),n:imTx().length,sum:ILMoney.totals(imTx())})
'@ | ConvertFrom-Json
  Say "      100 000 операций записаны за $($r.ms) мс"; $o = @(); $d = @(); $one = @()
  for ($i = 0; $i -lt $Runs; $i++) { $x = Js $p "const fr=()=>new Promise(r=>requestAnimationFrame(()=>setTimeout(r,0))),t=async f=>{const a=performance.now();await f();await fr();return Math.round(performance.now()-a)};showTab('ideas');await fr();const o=await t(()=>showTab('fin-overview'));showTab('ideas');await fr();const d=await t(()=>showTab('today'));const s=await t(async()=>{imSave([{id:'one$i',kind:'finance_tx',type:'expense',date:todayKey(),time:'',amountMinor:500,currency:'KZT',category:'Продукты',note:''}]);await ILStore.flush()});return JSON.stringify([o,d,s])" | ConvertFrom-Json; $o += $x[0]; $d += $x[1]; $one += $x[2] }
  Keep 'iMoney 100 000: открыть обзор' $o 'мс'; Keep 'iMoney 100 000: открыть «Мой день»' $d 'мс'; Keep 'iMoney 100 000: сохранить одну операцию' $one 'мс'; PageClose $p; $rs = @()
  for ($i = 0; $i -lt [math]::Min(3, $Runs); $i++) { AppStop $exe; $w = [Diagnostics.Stopwatch]::StartNew(); AppStart $exe 9336; $p = PageReady 9336 180; $rs += [int]$w.ElapsedMilliseconds; $n = Js $p 'return imTx().length'; PageClose $p }
  Keep 'iMoney 100 000: запуск' $rs 'мс'; Check 'после перезапусков все операции на месте' ($n -eq $r.n + $Runs) "$n из $($r.n + $Runs)"; $u = AppUse $exe 10; Keep 'Память в окне со 100 000 операций' @($u.MB) 'МБ'; AppStop $exe
}
Part '11. Проверочная «iLife 3.0 Test»: два отдельных устройства для проверки облака' {
  $ts = Get-ChildItem $Work -Filter 'iLife_3.0_Test_Setup_*.exe' | Select-Object -First 1; if (-not $ts) { Say '      пропущено: нет установщика'; return }; $main = Tree $dir; Check 'установка, код 0' ((Setup $ts.FullName '/S') -eq 0); $td = Join-Path $env:LOCALAPPDATA 'Programs\iLife 3.0 Test'; $te = Join-Path $td 'iLifeLite.exe'
  AppStart $te 9341; $a = PageReady 9341; $env:ILIFE_TEST_DEVICE = '2'; try { AppStart $te 9342 } finally { Remove-Item Env:ILIFE_TEST_DEVICE }; $b = PageReady 9342
  $q = "return IL_TEST+' '+ACCT_APP+' '+ACCT_GUARD+' '+G_FOLDER_NAME"; Check 'облако отдельное: ilife-test, ilife3-test, «iLife Test»' ((Js $a $q) -eq 'true ilife-test ilife3-test iLife Test' -and (Js $b $q) -eq 'true ilife-test ilife3-test iLife Test') (Js $a $q)
  [void](Js $a "ideas.push({id:'только1',text:'x',createdAt:1,files:[]});saveIdeas()"); Check 'записи двух устройств не смешиваются' (-not (Js $b "return ideas.some(i=>i.id==='только1')")); PageClose $a; PageClose $b; AppStop $te -Hard; Check 'рабочая программа рядом не изменилась' ((Tree $dir) -eq $main); Check 'удаление, код 0' ((Setup (Join-Path $td 'Uninstall.exe') "/S _?=$td") -eq 0)
}
ConvertTo-Json ([ordered]@{ os = (Get-CimInstance Win32_OperatingSystem).Caption; build = [Environment]::OSVersion.Version.ToString(); passed = $script:Good; failed = $script:Bad; measures = $script:Num }) -Depth 6 | Set-Content (Join-Path (Split-Path $Out) 'Otchet_Windows11_zamery.json') -Encoding UTF8
Say ''; Say 'Проверки закончены'; exit 0
