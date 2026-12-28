#!/bin/bash
# Пропажа питания на КАЖДОМ шаге установки: процесс исчезает без уборки (/QAkill=N), затем запускается обычный установщик.
# bash kill.sh <установщик 2.23.2> <установщик 3.0.0> <проверочный установщик --qa> [upgrade|same|clean|double]
# После каждого обрыва проверяется: записи целы побайтно; обычный запуск ставит 3.0.0 и сохраняет прежнюю версию;
# запуск с новым отказом возвращает прежнюю версию побайтно. double — второй обрыв во время самого восстановления.
OLD=$(realpath "$1"); NEW=$(realpath "$2"); QA=$(realpath "$3"); MODE=${4:-upgrade}; W=$(mktemp -d); bad=0; ok=0; steps=0
DN=$((100 + RANDOM % 400)); Xvfb :$DN -screen 0 800x600x16 >/dev/null 2>&1 & X=$!; sleep 1
run() { env -i HOME="$W" PATH="$PATH" WINEPREFIX="$W/p" WINEDEBUG=-all WINEDLLOVERRIDES="mscoree,mshtml=" DISPLAY=:$DN LANG=C.UTF-8 LC_ALL=C.UTF-8 timeout 120 wine "$@" 2>/dev/null; }
is() { if [ "$2" = "$3" ]; then ok=$((ok+1)); else bad=$((bad+1)); echo "СБОЙ $1: «$2», нужно «$3»"; fi; }
run wineboot -i; U="$W/p/drive_c/users/$(ls "$W/p/drive_c/users" | grep -v Public | head -1)"; L="$U/AppData/Local"; P="$L/Programs/iLife Lite"; D="$L/iLife Lite"; K='HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\kz.drakkkkon.ilifelite'; E="$D/WebView2/EBWebView/Default"
tree() { [ -d "$1" ] || return; (cd "$1" && find . -type f ! -name Uninstall.exe -exec sha256sum {} + | sort -k2 | sha256sum | cut -c1-16); }
ver() { run reg query "$K" /v DisplayVersion | tr -d '\r' | sed -n 's/.*REG_SZ *//p'; }
left() { ls -d "$D"/update-state* "$P"/update-* "$D"/{previous,reinstall}/{new,data.new,version.new,new.sha256,data.new.sha256,*.old,*.none} "$D/update-diagnostics.ini" 2>/dev/null; }
mkdir -p "$E/Local Storage/leveldb" "$E/IndexedDB/a.leveldb"; head -c 300000 /dev/urandom > "$E/Local Storage/leveldb/000003.log"; head -c 900000 /dev/urandom > "$E/IndexedDB/a.leveldb/000005.ldb"
FIRST=$OLD; WAS=2.23.2; [ $MODE = same ] && { FIRST=$NEW; WAS=3.0.0; }
if [ $MODE != clean ]; then run "$FIRST" /S; echo чужое > "$P/мой файл.txt"; mkdir -p "$D/previous/program" "$D/previous/data"; echo старее > "$D/previous/program/iLifeLite.exe"; echo 2.22.0 > "$D/previous/version.txt"; rm -rf "$D/reinstall"; else run "$NEW" /S; run "$P/Uninstall.exe" /S _?="C:\\users\\$(basename "$U")\\AppData\\Local\\Programs\\iLife Lite"; rm -rf "$P" "$D/previous" "$D/reinstall"; WAS=; fi
mkdir "$W/keep"; [ -d "$P" ] && cp -a "$P" "$W/keep/P"; cp -a "$D" "$W/keep/D"; before=$(tree "$P"); data=$(tree "$D/WebView2"); prev=$(tree "$D/previous")
reset() { rm -rf "$P" "$D"; [ -d "$W/keep/P" ] && cp -a "$W/keep/P" "$P"; cp -a "$W/keep/D" "$D"; if [ -n "$WAS" ]; then run reg add "$K" /v DisplayVersion /d $WAS /f >/dev/null; else run reg delete "$K" /f >/dev/null; fi; }
good() { is "$1: код" $c 0; is "$1: номер" "$(ver)" 3.0.0; is "$1: файлы 3.0.0" "$(rm -f "$P/мой файл.txt"; tree "$P")" "$fresh"; is "$1: записи" "$(tree "$D/WebView2")" "$data"; is "$1: остатков нет" "$(left)" ''
  if [ $MODE = same ]; then is "$1: копия программы" "$(tree "$D/reinstall/program")" "$before"; is "$1: старая копия цела" "$(tree "$D/previous")" "$prev"; elif [ $MODE != clean ]; then is "$1: прежняя сохранена" "$(cat "$D/previous/version.txt")/$(tree "$D/previous/program")" "2.23.2/$before"; fi; }
kept() { is "$1: код" $c 4; is "$1: прежняя программа" "$(tree "$P")" "$before"; is "$1: номер" "$(ver)" "$WAS"; is "$1: записи" "$(tree "$D/WebView2")" "$data"; is "$1: старые копии" "$(tree "$D/previous")" "$prev"; }
# после последнего переименования новая версия уже стоит и подтверждена: отказ повторной установки обязан оставить её целой, а 2.23.2 — в копии
outcome() { if [ $MODE != same ] && [ $c = 4 ] && [ "$(ver)" = 3.0.0 ]; then is "$1 после завершения: программа 3.0.0" "$(rm -f "$P/мой файл.txt"; tree "$P")" "$fresh"; is "$1 после завершения: записи" "$(tree "$D/WebView2")" "$data"; [ $MODE = clean ] || is "$1 после завершения: прежняя сохранена" "$(cat "$D/previous/version.txt")/$(tree "$D/previous/program")" "2.23.2/$before"; late=$((${late:-0}+1)); else kept "$1, затем отказ"; fi; }
reset; run "$NEW" /S; c=$?; rm -f "$P/мой файл.txt"; fresh=$(tree "$P"); good 'без обрыва'
if [ $MODE = double ]; then
  # первый обрыв — в нескольких местах замены, второй — на каждом шаге восстановления
  for n in ${POINTS:-30 45 60 75}; do m=0; while m=$((m+1)); do reset; run "$QA" /S /QAkill=$n; [ $? = 99 ] || break 2; rm -rf "$W/mid"; run "$QA" /S /QAkill=$m; c=$?; [ $c = 99 ] || break; [ $m -gt ${MAXM:-60} ] && break; steps=$((steps+1)); is "обрыв $n и $m: записи" "$(tree "$D/WebView2")" "$data"; run "$QA" /S /QAlate; c=$?; outcome "обрыв $n и $m"; run "$NEW" /S; c=$?; good "обрыв $n и $m, затем установка"; done; done
else
  n=0; while n=$((n+1)); do
    reset; run "$QA" /S /QAkill=$n; c=$?; [ $c = 99 ] || { is 'последний прогон без обрыва: код' $c 0; break; }; steps=$n
    is "обрыв $n: записи" "$(tree "$D/WebView2")" "$data"; run "$NEW" /S; c=$?; good "обрыв $n, затем установка"
    reset; run "$QA" /S /QAkill=$n; run "$QA" /S /QAlate; c=$?
    outcome "обрыв $n"
  done
fi
run wineboot -k; kill $X; rm -rf "$W"; echo "$MODE: шагов с обрывом $steps${late:+, из них после завершения замены $late}. Итого $ok из $((ok+bad))"; [ $bad = 0 ]
