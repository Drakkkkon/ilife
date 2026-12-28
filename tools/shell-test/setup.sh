#!/bin/sh
# Настоящий запуск установщиков в Wine (это не Windows 11). Данные вымышленные, профиль Wine отдельный.
# sh setup.sh <iLife_Desktop_Setup_v2.23.2.exe> <iLife_Desktop_Setup_v3.0.0.exe> [установщик с вызываемыми отказами: make-installer.cjs --qa]
# Нехватка места и отказ записи настоящие: маленькие диски tmpfs (нужны права root).
OLD=$(realpath "$1"); NEW=$(realpath "$2"); QA=${3:+$(realpath "$3")}; W=$(mktemp -d); bad=0; ok=0
run() { env -i HOME="$W" PATH="$PATH" WINEPREFIX="$W/p" WINEDEBUG=-all WINEDLLOVERRIDES="mscoree,mshtml=" DISPLAY="$DISPLAY" LANG=C.UTF-8 LC_ALL=C.UTF-8 timeout 170 wine "$@" 2>/dev/null; }
is() { if [ "$2" = "$3" ]; then ok=$((ok+1)); echo "ok   $1"; else bad=$((bad+1)); echo "СБОЙ $1: «$2», нужно «$3»"; fi; }
reg() { run reg query "$1" /v "$2" 2>/dev/null | tr -d '\r' | sed -n "s/.*REG_[A-Z]*[ ]*//p" | tail -1; }
Xvfb :97 -screen 0 1280x900x24 >/dev/null 2>&1 & X=$!; DISPLAY=:97; sleep 1; run wineboot -i; U="$W/p/drive_c/users/$(ls "$W/p/drive_c/users" | grep -v Public | head -1)"; L="$U/AppData/Local"; P="$L/Programs/iLife Lite"; D="$L/iLife Lite"; K='HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\kz.drakkkkon.ilifelite'; R='HKCU\Software\Microsoft\Windows\CurrentVersion\Run'
tree() { (cd "$1" && find . -type f ! -name Uninstall.exe -exec sha256sum {} + | sort -k2 | sha256sum | cut -c1-16); }
sha() { sha256sum "$1" | cut -c1-16; }
echo '1. Чистая установка'; run "$NEW" /S; is 'код установщика' $? 0; is 'версия' "$(reg "$K" DisplayVersion)" 3.0.0; is 'название' "$(reg "$K" DisplayName)" 'iLife Desktop'; is 'папка' "$(basename "$(reg "$K" InstallLocation | tr '\\' /)")" 'iLife Lite'; is 'страница iLife внутри' "$(test -f "$P/site/ilife/index.html" && cat "$P/site/version.txt" | tr -d '\n')" 3.0.0; is 'нет признака проверочной сборки' "$(test -e "$P/test.flag" && echo есть)" ''; is 'записи не созданы установщиком' "$(ls "$D" 2>/dev/null)" ''; echo "     размер после установки: $(du -sb "$P" | cut -f1) байт"
run "$P/Uninstall.exe" /S _?="$(reg "$K" InstallLocation)"; sleep 2; is 'удаление убирает файлы' "$(ls "$P" 2>/dev/null | grep -v Uninstall)" ''; is 'и запись в «Приложениях»' "$(reg "$K" DisplayVersion)" ''
echo '2. Обновление с 2.23.2'; rm -rf "$P"; run "$OLD" /S; is 'стоит 2.23.2' "$(reg "$K" DisplayVersion)" 2.23.2; mkdir -p "$D/WebView2/EBWebView/Default/Local Storage/leveldb" "$D/WebView2/EBWebView/Default/IndexedDB/https_drakkkkon.github.io_0.indexeddb.leveldb"; head -c 300000 /dev/urandom > "$D/WebView2/EBWebView/Default/Local Storage/leveldb/000003.log"; head -c 900000 /dev/urandom > "$D/WebView2/EBWebView/Default/IndexedDB/https_drakkkkon.github.io_0.indexeddb.leveldb/000005.ldb"; echo '1;2;900;700;0' > "$D/window.txt"; echo вход > "$D/WebView2/EBWebView/Default/Cookies"
run reg delete "$R" /v iLifeDesktop /f >/dev/null; data=$(tree "$D/WebView2"); old=$(tree "$P"); run "$NEW" /S; is 'код установщика' $? 0; is 'версия' "$(reg "$K" DisplayVersion)" 3.0.0; is 'записи, вход и настройки побайтно' "$(tree "$D/WebView2")" "$data"; is 'положение окна' "$(cat "$D/window.txt")" '1;2;900;700;0'; is 'прежняя программа сохранена побайтно' "$(tree "$D/previous/program")" "$old"; is 'номер прежней' "$(cat "$D/previous/version.txt")" 2.23.2; is 'копия записей побайтно' "$(cd "$D/previous/data" && find . -type f -exec sha256sum {} + | sort -k2 | sha256sum)" "$(cd "$D/WebView2/EBWebView/Default" && find './Local Storage' ./IndexedDB -type f -exec sha256sum {} + | sort -k2 | sha256sum)"; is 'автозапуск не включился сам' "$(reg "$R" iLifeDesktop)" ''; is 'ярлык на месте' "$(find "$U" -name 'iLife Desktop.lnk' | grep -c '/Desktop/')" 1
echo '3. Повторная установка той же версии'; run "$NEW" /S; is 'код' $? 0; is 'прежней остаётся 2.23.2' "$(cat "$D/previous/version.txt")" 2.23.2; is 'записи целы' "$(tree "$D/WebView2")" "$data"
recs() { (cd "$1" && find './Local Storage' ./IndexedDB -type f -exec sha256sum {} + | sort -k2 | sha256sum); }
E="$D/WebView2/EBWebView/Default"
left() { ls -d "$D"/update-state* "$P"/update-* "$D"/previous/*new.sha256 "$D"/reinstall/*new.sha256 "$D"/previous/new "$D"/previous/data.new "$D"/previous/version.new "$D"/previous/*.old "$D"/previous/*.none "$D"/reinstall/new "$D"/reinstall/data.new "$D"/reinstall/version.new "$D"/reinstall/*.old "$D"/reinstall/*.none 2>/dev/null; }
disk() { mkdir -p "$1"; mount -t tmpfs -o size=$2 tmpfs "$1" || echo 'СБОЙ: диск не создан'; }
old_again() { rm -rf "$P" "$D/previous" "$D/reinstall"; run "$OLD" /S; echo чужое > "$P/my.txt"; mkdir -p "$D/previous/program" "$D/previous/data"; echo старее > "$D/previous/program/iLifeLite.exe"; echo 2.22.0 > "$D/previous/version.txt"; before=$(tree "$P"); prev=$(tree "$D/previous"); }
# прежняя версия на месте целиком: файлы, номер в Windows, записи, старая копия в previous, никаких остатков
kept() { is "$1: код" $c "$2"; is "$1: прежняя программа побайтно" "$(tree "$P")" "$before"; is "$1: номер в «Приложениях»" "$(reg "$K" DisplayVersion)" "${3:-2.23.2}"; is "$1: записи не изменены" "$(tree "$D/WebView2")" "$data"; is "$1: прежние копии целы" "$(tree "$D/previous")" "$prev"; is "$1: остатков нет" "$(left)" ''; }

echo '4. Переустановка той же версии: своя копия, прежняя не теряется'
prev=$(tree "$D/previous"); prog=$(tree "$P"); echo новая-запись >> "$E/Local Storage/leveldb/000003.log"; data=$(tree "$D/WebView2"); run "$NEW" /S; is 'код' $? 0; is 'программа та же' "$(tree "$P")" "$prog"; is 'записи целы' "$(tree "$D/WebView2")" "$data"; is 'копия программы' "$(tree "$D/reinstall/program")" "$prog"; is 'номер копии' "$(cat "$D/reinstall/version.txt")" 3.0.0; is 'копия свежих записей' "$(recs "$D/reinstall/data")" "$(recs "$E")"; is 'возврат на 2.23.2 сохранился' "$(tree "$D/previous")" "$prev"; is 'остатков нет' "$(left)" ''
echo порча > "$P/site/ilife/index.html"; rm "$P/Microsoft.Web.WebView2.Core.dll"; run "$NEW" /S; is 'переустановка чинит программу: код' $? 0; is 'программа как новая' "$(tree "$P")" "$prog"

echo '5. Повреждённый установщик'
half=$(mktemp); head -c 4000000 "$NEW" > "$half.exe"; before=$(tree "$P"); run "$half.exe" /S; c=$?; echo "     код $c"; is 'обрезанный установщик не проходит' "$([ $c -ne 0 ] && echo да)" да; is 'программа не изменилась' "$(tree "$P")" "$before"; rm -f "$half" "$half.exe"

echo '6. Нехватка места (настоящий маленький диск)'
old_again; cp -a "$P" "$W/keep"; disk "$P" 12m; cp -a "$W/keep/." "$P/"; run "$NEW" /S; c=$?; kept 'мало места, проверка до начала' 3
[ -n "$QA" ] && { run "$QA" /S /QAnospace; c=$?; kept 'место кончилось при распаковке' 4; }
umount "$P"; old_again; mkdir -p "$D/reinstall"
rm -rf "$D/previous"; disk "$D/previous" 600k; prev=$(tree "$D/previous"); run "$NEW" /S; c=$?; kept 'нет места для копии программы' 3; umount "$D/previous"
disk "$D/previous" 1900k; run "$NEW" /S; c=$?; kept 'нет места для копии записей' 3; umount "$D/previous"
run "$NEW" /S; is 'место освободилось: код' $? 0; is 'версия' "$(reg "$K" DisplayVersion)" 3.0.0; is 'чужой файл в папке цел' "$(cat "$P/my.txt")" чужое
before=$(tree "$P"); prev=$(tree "$D/previous"); rm -rf "$D/reinstall"; disk "$D/reinstall" 20000k; run "$NEW" /S; c=$?; kept 'та же версия, нет места для копии записей' 3 3.0.0; umount "$D/reinstall"

echo '7. Отказ записи и замены'
old_again; disk "$P/update-new" 1m; mount -o remount,ro "$P/update-new"; run "$NEW" /S; c=$?; umount "$P/update-new"; rmdir "$P/update-new" 2>/dev/null; kept 'временная папка только для чтения' 3
old_again; (trap '' XFSZ; ulimit -f 3000; run "$NEW" /S); c=$?; kept 'отказ записи большого файла' 4
old_again; cp -a "$P/runtimes" "$W/rt"; disk "$P/runtimes" 2m; cp -a "$W/rt/." "$P/runtimes/"; run "$NEW" /S; c=$?; kept 'папку программы нельзя отодвинуть' 4; umount "$P/runtimes"

if [ -n "$QA" ]; then
echo '8. Возврат прежней версии (установщик с вызываемыми отказами). Выключение питания на каждом шаге — kill.sh'
old_again; run "$QA" /S /QAlate; c=$?; kept 'отказ в конце замены' 4
run "$QA" /S /QAswap; c=$?; kept 'посторонний файл на месте папки, возврат из копии' 4
rm -rf "$P" "$D/previous" "$D/reinstall"; run reg delete "$K" /f >/dev/null; run "$QA" /S /QAlate; is 'чистая установка не удалась: код' $? 4; is 'папка не оставлена' "$(ls "$P" 2>/dev/null)" ''; is 'в «Приложениях» пусто' "$(reg "$K" DisplayVersion)" ''; is 'записи целы' "$(tree "$D/WebView2")" "$data"
old_again; run "$QA" /S /QAswap /QAlost; c=$?; is 'вернуть не удалось: код' $c 5; is 'записи не изменены' "$(tree "$D/WebView2")" "$data"; is 'копия записей оставлена' "$(recs "$D/previous/data.new")" "$(recs "$E")"
diag() { iconv -f UTF-16LE -t UTF-8 "$D/update-diagnostics.ini" | tr -d '\r' | sed -n "s/^$1=//p"; }
is 'диагностика: код' "$(diag code)" 5; is 'диагностика: копия программы испорчена' "$(diag copyProgram)" damaged; is 'диагностика: копия записей цела' "$(diag copyData)" ok; is 'диагностика: дальше только починка' "$(diag next)" repair; is 'диагностика: причина названа' "$(test -n "$(diag reason)" && echo да)" да
broken=$(tree "$P"); run "$NEW" /S; is 'после кода 5 тихий повтор ничего не ставит: код' $? 5; is 'и ничего не меняет' "$(tree "$P")" "$broken"; is 'записи и их копия на месте' "$(tree "$D/WebView2")/$(recs "$D/previous/data.new")" "$data/$(recs "$E")"
run "$QA" /S /REPAIR /QAlate; is 'починка с новым отказом не названа возвратом: код' $? 5
run "$NEW" /S /REPAIR; is 'починка по согласию ставит начисто: код' $? 0; is 'диагностика убрана' "$(ls "$D/update-diagnostics.ini" 2>/dev/null)" ''; is 'версия' "$(reg "$K" DisplayVersion)" 3.0.0; is 'программа как новая' "$(rm "$P/my.txt"; tree "$P")" "$prog"; is 'записи целы' "$(tree "$D/WebView2")" "$data"; is 'остатков нет' "$(left; ls "$P/update-broken" 2>/dev/null)" ''
fi
if [ -n "$QA" ]; then
echo '8а. Содержимое: порча с сохранением размера'
sums() { (cd "$D/$1" && iconv -f UTF-16LE -t UTF-8 "$2" | tr -d '\r\357\273\277' | grep -v '^#' | sed "s#\*$3\\\\#*$4\\\\#; s#\\\\#/#g" | sed 's# \*#  #' | sha256sum -c --quiet >/dev/null 2>&1 && echo сошлось); }
old_again; run "$NEW" /S; is 'список сумм программы сошёлся с копией (sha256sum)' "$(sums previous program.sha256 program program)" сошлось; is 'список сумм записей сошёлся с копией' "$(sums previous data.sha256 data data)" сошлось; is 'в списке все файлы копии' "$(iconv -f UTF-16LE -t UTF-8 "$D/previous/program.sha256" | tr -d '\r' | sed -n 's/^#end //p')" "$(find "$D/previous/program" -type f | wc -l)"
old_again; run "$QA" /S /QAbadcopy; c=$?; kept 'испорчена копия программы' 3; is 'в диагностике названа сумма' "$(diag detail | grep -c 'SHA-256 не совпал')" 1
run "$QA" /S /QAbadlist; c=$?; kept 'список сумм обрезан' 3
run "$QA" /S /QAbaddata; c=$?; kept 'испорчена копия записей' 3
run "$QA" /S /QAnosha; c=$?; kept 'SHA-256 недоступна' 3
run "$QA" /S /QAbadnew; c=$?; kept 'испорчен распакованный файл новой версии' 4
run "$QA" /S /QAbadplaced; c=$?; kept 'испорчен файл уже на месте' 4
run "$QA" /S /QAlate /QAbadold; c=$?; kept 'испорчен отодвинутый файл, взят из копии' 4
run "$QA" /S /QAbadonce; is 'разовая порча копии записей: вторая попытка, код' $? 0; is 'копия записей верна' "$(recs "$D/previous/data")" "$(recs "$E")"
old_again; run "$QA" /S /QAlate /QAbadboth; c=$?; is 'испорчены и файл, и копия: код' $c 5; is 'записи не изменены' "$(tree "$D/WebView2")" "$data"; run "$NEW" /S; is 'тихий повтор запрещён: код' $? 5; run "$NEW" /S /REPAIR; is 'починка: код' $? 0; is 'программа как новая' "$(rm "$P/my.txt"; tree "$P")" "$prog"; is 'остатков нет' "$(left; ls "$P/update-broken" 2>/dev/null)" ''
fi
is 'в выпуске нет проверочных ключей' "$(run "$NEW" /S /QAlate; echo $?)" 0
echo '9. Удаление с сохранением записей'; run "$P/Uninstall.exe" /S _?="$(reg "$K" InstallLocation)"; sleep 2; is 'записи после удаления на месте' "$(tree "$D/WebView2")" "$data"; is 'автозапуск убран' "$(reg "$R" iLifeDesktop)" ''
for m in $(mount | grep "$W" | awk '{print $3}'); do umount "$m"; done; run wineboot -k; sleep 2; kill $X; rm -rf "$W" 2>/dev/null; echo "Итого $ok из $((ok+bad))"; [ $bad = 0 ]
