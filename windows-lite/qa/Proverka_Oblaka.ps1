# Настоящие Firebase и Google Диск на ОТДЕЛЬНОМ ТЕСТОВОМ аккаунте. Два «устройства» — два окна проверочной программы «iLife 3.0 Test».
# Изоляция: проверочная сборка пишет только в users/<uid>/apps/ilife-test и ilife3-test и в папку Диска «iLife Test». Рабочие ветки ilife,
# ilife3 и папки «iLife» она не открывает. Если в аккаунте есть рабочая iLife, проверка останавливается. Входите вы сами: пароль сценарию не виден.
param([int]$Rounds = 5, [switch]$NoDrive)
. (Join-Path $PSScriptRoot 'Obshchee.ps1')
$here = $PSScriptRoot; $script:ReportFile = Join-Path $here ('Otchet_Oblako_' + (Get-Date -Format 'yyyy-MM-dd_HHmm') + '.txt')
$dir = Join-Path $env:LOCALAPPDATA 'Programs\iLife 3.0 Test'; $exe = Join-Path $dir 'iLifeLite.exe'; $data = @((Join-Path $env:LOCALAPPDATA 'iLife 3.0 Test'), (Join-Path $env:LOCALAPPDATA 'iLife 3.0 Test 2'))
$setup = Get-ChildItem $here -Filter 'iLife_3.0_Test_Setup_*.exe' | Select-Object -First 1; $run = 'П' + (Get-Date -Format 'HHmmss')
function Enough($t) { Say $t; AppStop $exe -Hard; Read-Host 'Enter — закрыть' | Out-Null; exit 1 }
function Device($n) { if ($n -eq 2) { $env:ILIFE_TEST_DEVICE = '2' }; try { AppStart $exe (9340 + $n) } finally { Remove-Item Env:ILIFE_TEST_DEVICE -ErrorAction SilentlyContinue }; PageReady (9340 + $n) }
function KillDevice($n) { $tag = "iLife 3.0 Test$(if ($n -eq 2) { ' 2' })\WebView2"; $all = Get-CimInstance Win32_Process; $w = $all | Where-Object { $_.Name -eq 'msedgewebview2.exe' -and $_.CommandLine -like "*$tag*" }; if ($n -eq 1) { $w = $w | Where-Object { $_.CommandLine -notlike '*Test 2\WebView2*' } }; $ids = @($w | ForEach-Object ParentProcessId | Select-Object -Unique); foreach ($i in $ids) { if (($all | Where-Object ProcessId -eq $i).ExecutablePath -eq $exe) { Stop-Process -Id $i -Force } }; Start-Sleep 3 }
$sync = "for(let i=0;i<200&&MMAccount.status().state==='syncing';i++)await new Promise(r=>setTimeout(r,100));const ok=await MMAccount.sync();"
function Sync($p) { [bool](Js $p "$sync return !!ok") }
function Add($p, $id) { [void](Js $p "ideas.unshift({id:'$id',text:'$id',createdAt:Date.now(),updatedAt:Date.now(),files:[],tags:[]});saveIdeas()") }
function Lost($p, $ids) { $have = Js $p "return JSON.stringify(ideas.map(i=>i.id))" | ConvertFrom-Json; @($ids | Where-Object { $have -notcontains $_ }) }
function Doubles($p) { [int](Js $p 'return ideas.length-new Set(ideas.map(i=>i.id)).size') }
function Net($p, $off) { [void](Cdp $p 'Network.enable' @{}); [void](Cdp $p 'Network.emulateNetworkConditions' @{ offline = $off; latency = 0; downloadThroughput = -1; uploadThroughput = -1 }) }
function Both($js) { $t = @($script:a, $script:b) | ForEach-Object { $_ }; foreach ($p in $t) { [void](Js $p "window.__go=(async()=>{$js})();return 1") }; foreach ($p in $t) { [void](Js $p 'await window.__go;return 1') } }   # оба окна работают одновременно

Say "iLife 3.0.0: настоящие Firebase и Google Диск, тестовый аккаунт. $(Get-Date -Format 'dd.MM.yyyy HH:mm')"
if (-not $setup) { Enough 'СТОП: рядом нет установщика iLife_3.0_Test_Setup.' }
$sum = (Get-Content (Join-Path $here 'SHA256SUMS.txt') -Encoding UTF8 | Where-Object { $_ -like "*$($setup.Name)" }) -split '\s+'; if (-not $sum -or $sum[0] -ne (FileSum $setup.FullName)) { Enough 'СТОП: установщик повреждён, сумма не совпала.' }
foreach ($d in $data) { if (Test-Path $d) { Enough "СТОП: осталась папка прошлой проверки $d. Переименуйте её и запустите снова: сценарий ничего не удаляет." } }
Check 'проверочная программа установлена отдельно от рабочей' ((Setup $setup.FullName '/S') -eq 0 -and (Test-Path (Join-Path $dir 'test.flag')))
$a = Device 1; $b = Device 2; Check 'обе программы — проверочные, облако у них отдельное' ((Js $a "return IL_TEST&&ACCT_APP+ACCT_GUARD+G_FOLDER_NAME") -eq 'ilife-testilife3-testiLife Test' -and (Js $b "return IL_TEST&&ACCT_APP") -eq 'ilife-test')
foreach ($p in $a, $b) { [void](Js $p "showTab('settings');if(typeof sgSet==='function')sgSet('account')") }

Write-Host "`nВойдите в ТЕСТОВЫЙ аккаунт iLife в обоих окнах: «Настройки → Аккаунт». Если его ещё нет — «Регистрация» с новой почтой.`nРабочий аккаунт не используйте. Пароль вводите только в окне iLife.`n" -ForegroundColor Cyan
$mail = (Read-Host 'Почта тестового аккаунта (для проверки, что вошли именно в него)').Trim().ToLower()
for ($i = 0; $i -lt 900; $i++) { $ua = Js $a "return MMAccount.user()?MMAccount.user().email:''"; $ub = Js $b "return MMAccount.user()?MMAccount.user().email:''"; if ($ua -and $ub) { break }; Start-Sleep 1 }
if (-not $ua -or -not $ub) { Enough 'СТОП: за 15 минут входа нет.' }
if ("$ua".ToLower() -ne $mail -or "$ub".ToLower() -ne $mail) { Enough 'СТОП: открыт другой аккаунт. Выйдите из него в обоих окнах. Проверка ничего не записала.' }
$db = "const A=firebase.apps.find(x=>x.name==='mm-account'),U=A.auth().currentUser.uid,R=p=>A.database().ref('users/'+U+'/apps/'+p);"
$work = Js $a "$db const o=[];for(const n of ['ilife','ilife3'])if((await R(n+'/updatedAt').once('value')).exists())o.push(n);return o.join(', ')"
if ($work) { Enough "СТОП: в этом аккаунте есть рабочие записи iLife ($work). Нужен отдельный тестовый аккаунт. Рабочие записи не тронуты." }
Check 'рабочих веток ilife и ilife3 в аккаунте нет: аккаунт тестовый' $true

Part '1. Firebase: доступ' { $r = Js $a "$db try{await A.database().ref('users/chuzhoj_polzovatel').once('value');return 'открыто'}catch(e){return 'закрыто'}"; Check 'чужая ветка закрыта правилами' ($r -eq 'закрыто') $r; $r = Js $a "$db try{await A.database().ref('users').once('value');return 'открыто'}catch(e){return 'закрыто'}"; Check 'общий список закрыт правилами' ($r -eq 'закрыто') $r; Check 'первая синхронизация обоих устройств' ((Sync $a) -and (Sync $b)); Check 'защищённая копия включена' ((Js $a 'return MMAccount.guard()') -ne 'off') (Js $a 'return MMAccount.guard()') }
Part '2. Firebase: одновременная запись' {
  $want = @(); for ($r = 0; $r -lt $Rounds; $r++) { $want += "${run}_1_$r", "${run}_2_$r"; Add $a "${run}_1_$r"; Add $b "${run}_2_$r"; Both $sync }; [void](Sync $a); [void](Sync $b); [void](Sync $a)
  $l = @(Lost $a $want) + @(Lost $b $want); Check "$Rounds раундов одновременно, на обоих устройствах все $($want.Count) записей" (-not $l) ($l -join ', '); Check 'повторов нет' ((Doubles $a) + (Doubles $b) -eq 0)
}
Part '3. Firebase: одну запись изменили на двух устройствах без связи' {
  $id = "${run}_общая"; Add $a $id; [void](Sync $a); [void](Sync $b); Net $a $true; Net $b $true; [void](Js $a "const i=ideas.find(i=>i.id==='$id');i.text='версия первого';i.updatedAt=Date.now();saveIdeas()"); Start-Sleep 2; [void](Js $b "const i=ideas.find(i=>i.id==='$id');i.text='версия второго';i.updatedAt=Date.now();saveIdeas()"); Net $a $false; Net $b $false; Start-Sleep 4; [void](Sync $a); [void](Sync $b); [void](Sync $a)
  $x = Js $a "return ideas.find(i=>i.id==='$id').text"; $y = Js $b "return ideas.find(i=>i.id==='$id').text"; Check 'на обоих осталась последняя правка' ($x -eq 'версия второго' -and $y -eq $x) "$x / $y"; $o = "$(Js $a "return LS.get('conflicts',[]).map(c=>c.other.text).join()")$(Js $b "return LS.get('conflicts',[]).map(c=>c.other.text).join()")"; Check 'вторая версия сохранена, её можно вернуть' ($o -like '*версия первого*') $o
}
Part '4. Firebase: обрывы связи' {
  Net $a $true; $w = 0..3 | ForEach-Object { "${run}_офлайн_$_" }; foreach ($i in $w) { Add $a $i }; Net $a $false; Start-Sleep 3; [void](Sync $a); [void](Sync $b); $l = Lost $b $w; Check 'записи без связи дошли после её возвращения' (-not $l) ($l -join ', ')
  $id = "${run}_обрыв"; Add $a $id; [void](Js $a "MMAccount.sync();return 1"); Start-Sleep -Milliseconds 120; Net $a $true; Start-Sleep 5; Net $a $false; Start-Sleep 3; [void](Sync $a); [void](Sync $b); Check 'обрыв посреди отправки: запись дошла один раз' (-not (Lost $b @($id)) -and (Doubles $b) -eq 0)
  $id = "${run}_сбой"; Add $a $id; [void](Js $a 'if(ILStore.flush)await ILStore.flush();MMAccount.sync();return 1'); PageClose $a; KillDevice 1; $script:a = Device 1; Start-Sleep 5; [void](Sync $script:a); [void](Sync $b); Check 'программу убили посреди обмена: запись на месте и дошла' (-not (Lost $script:a @($id)) -and -not (Lost $b @($id)))
}
$a = $script:a
Part '5. Firebase: защищённая копия, восстановление, повтор' {
  $n = [int](Js $a 'return ideas.length'); $g = Js $a "$db const x=JSON.parse((await R('ilife3-test/json').once('value')).val());return x.ideas.length"; Check 'защищённая копия полная' ([int]$g -ge $n) "$g из $n"
  [void](Js $a "$db const x=JSON.parse((await R('ilife-test/json').once('value')).val());x.ideas=x.ideas.slice(0,1);x.appVersion='2.23.2';x.savedAt=Date.now();await R('ilife-test').set({json:JSON.stringify(x),updatedAt:Date.now()+5000,v:1});return 1"); [void](Sync $b); [void](Sync $a); $m = Js $a "$db const x=JSON.parse((await R('ilife-test/json').once('value')).val());return x.ideas.length"
  Check 'старая версия затёрла общий снимок — 3.0.0 восстановила его' ([int]$m -ge $n) "$m из $n"; $t1 = Js $a "$db return (await R('ilife-test/updatedAt').once('value')).val()"; [void](Sync $a); [void](Sync $b); $t2 = Js $a "$db return (await R('ilife-test/updatedAt').once('value')).val()"; Check 'повторная синхронизация без изменений облако не переписывает' ($t1 -eq $t2)
  $same = @(); $one = @(); for ($i = 0; $i -lt 7; $i++) { $same += [int](Js $a "const t=performance.now();$sync return Math.round(performance.now()-t)"); Add $a "${run}_z$i"; $one += [int](Js $a "const t=performance.now();$sync return Math.round(performance.now()-t)") }; Keep 'Firebase: синхронизация без изменений' $same 'мс'; Keep 'Firebase: одна новая запись' $one 'мс'
}
if (-not $NoDrive) {
  Write-Host "`nТеперь Google Диск. В обоих окнах: «Настройки → Google Диск → Подключить», ТЕСТОВЫЙ аккаунт Google.`nЕсли Google пишет, что приложение не проверено и доступ закрыт, добавьте тестовую почту в Google Cloud: «OAuth consent screen → Test users».`nКогда подключите оба, нажмите Enter здесь. Пропустить Диск — введите «нет»." -ForegroundColor Cyan
  if ((Read-Host 'Enter или нет') -eq 'нет') { Say ''; Say 'Google Диск: пропущено владельцем' }
  else {
    $all = "for(let i=0;i<15;i++){const r=await runCloudSync();if(r&&!LS.get('g_dirty',false))return true;await new Promise(r=>setTimeout(r,700))}return false"
    $find = "const F=async q=>(await (await fetch(G_DRIVE_API+'/files?fields=files(id,name,mimeType,createdTime)&q='+encodeURIComponent(q),{headers:{Authorization:'Bearer '+gToken}})).json()).files||[];"
    Part '6. Google Диск' {
      Check 'вход Google в обоих окнах' ((Js $a 'return !!gToken&&!!gUser') -and (Js $b 'return !!gToken&&!!gUser')); $w = Js $a "$find return (await F(`"name='iLife' and trashed=false`")).length"; if ([int]$w) { throw 'в этом Google-аккаунте есть рабочая папка iLife. Проверка Диска остановлена, папка не тронута' }; Check 'рабочей папки iLife в аккаунте нет' $true
      foreach ($p in $a, $b) { [void](Js $p "LS.set('google',Object.assign(gCfg(),{media:false}))") }; Check 'первая синхронизация обоих' ((Js $a $all) -and (Js $b $all)); $want = @(); for ($r = 0; $r -lt $Rounds; $r++) { $want += "${run}_д1_$r", "${run}_д2_$r"; Add $a "${run}_д1_$r"; Add $b "${run}_д2_$r"; Both ($all -replace 'return true', 'return' -replace 'return false', 'return') }; [void](Js $a $all); [void](Js $b $all); [void](Js $a $all)
      $l = @(Lost $a $want) + @(Lost $b $want); Check "$Rounds раундов одновременно, все $($want.Count) записей на обоих" (-not $l) ($l -join ', '); $f = Js $a "$find return JSON.stringify([(await F(`"name='iLife Test' and trashed=false`")).length,(await F(`"name='ilife_data.json' and trashed=false`")).length,(await F(`"name='ilife3_data.json' and trashed=false`")).length])"; Check 'одна папка «iLife Test», один файл данных, одна защищённая копия' ($f -eq '[1,1,1]') $f
      Net $a $true; Add $a "${run}_доф"; Net $a $false; Start-Sleep 3; [void](Js $a $all); [void](Js $b $all); Check 'запись без связи дошла через Диск' (-not (Lost $b @("${run}_доф"))); $s = @(); for ($i = 0; $i -lt 5; $i++) { $s += [int](Js $a 'const t=performance.now();await runCloudSync();return Math.round(performance.now()-t)') }; Keep 'Google Диск: синхронизация без изменений' $s 'мс'
    }
  }
}
Part 'Итог' { foreach ($p in $a, $b) { PageClose $p }; AppStop $exe -Hard; $ideas = 'закрыты'; Check 'обе проверочные программы закрыты' (-not (AppProcs $exe)) $ideas }
ConvertTo-Json ([ordered]@{ passed = $script:Good; failed = $script:Bad; measures = $script:Num }) -Depth 6 | Set-Content (Join-Path $here 'Otchet_Oblako_zamery.json') -Encoding UTF8
Say ''; Say "Итого: прошло $($script:Good), не прошло $($script:Bad)"; Say 'Тестовые записи остались в тестовом аккаунте. Проверочную «iLife 3.0 Test» можно удалить через «Параметры → Приложения».'
Write-Host "`nОтчёт: $($script:ReportFile). Почты и записей в нём нет."; Read-Host 'Enter — закрыть' | Out-Null
