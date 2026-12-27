#!/usr/bin/env bash
# Проверка tools/draft-release.sh с поддельной командой gh: в GitHub ничего не отправляется.
here=$(cd "$(dirname "$0")/.." && pwd); W=$(mktemp -d); mkdir "$W/bin" "$W/f"; ok=0; bad=0
cat > "$W/bin/gh" <<'G'
#!/usr/bin/env bash
echo "$*" >> "$LOG"
case "$*" in
    *"-X DELETE"*|"release delete"*|"release upload"*|"release edit"*) exit 9 ;;
    *"/releases?"*) [ "${API:-}" = сбой ] && exit 1; J=$RELEASES ;;
    *matching-refs*) J=${TAGS:-[]} ;;
    "release create"*) exit 0 ;;
    *) exit 8 ;;
esac
while [ $# -gt 0 ]; do [ "$1" = --jq ] && q=$2; shift; done; echo "$J" | jq -r "$q"
G
chmod +x "$W/bin/gh"; cd "$W/f"; echo x > iLife_Desktop_Setup_v3.0.0.exe; echo '{}' > update.json; echo n > notes.md; sha256sum iLife_Desktop_Setup_v3.0.0.exe update.json > SHA256SUMS.txt
t() { # название, ждём код, ждём «создан»
    local name=$1 want=$2 made=$3; shift 3; : > "$W/log"; env PATH="$W/bin:$PATH" LOG="$W/log" GH_REPO=o/r GITHUB_SHA=abc "$@" bash "$here/draft-release.sh" 3.0.0 "$W/f" > "$W/out" 2>&1; local c=$?
    local m=$(grep -c '^release create' "$W/log") d=$(grep -Eci 'delete|release edit|release upload|PATCH' "$W/log")
    if [ $c = "$want" ] && [ "$m" = "$made" ] && [ "$d" = 0 ]; then ok=$((ok+1)); echo "ok   $name"; else bad=$((bad+1)); echo "СБОЙ $name: код $c, создано $m, опасных команд $d"; cat "$W/out"; fi; }
t 'выпусков нет: черновик создаётся' 0 1 RELEASES='[]'
t 'есть другие версии: черновик создаётся' 0 1 RELEASES='[{"tag_name":"v2.23.2","draft":false},{"tag_name":"v3.0.01","draft":true}]'
t 'черновик уже есть: не тронут' 1 0 RELEASES='[{"tag_name":"v3.0.0","draft":true}]'
t 'версия уже выпущена: не тронута' 1 0 RELEASES='[{"tag_name":"v3.0.0","draft":false}]'
t 'черновик и выпуск вместе: не тронуты' 1 0 RELEASES='[{"tag_name":"v3.0.0","draft":true},{"tag_name":"v3.0.0","draft":false}]'
t 'GitHub не ответил: черновик не создаётся' 1 0 RELEASES='[]' API=сбой
t 'метка без выпуска: остановка' 1 0 RELEASES='[]' TAGS='[{"ref":"refs/tags/v3.0.0"}]'
echo порча >> iLife_Desktop_Setup_v3.0.0.exe; t 'файл не совпал с суммой: остановка' 1 0 RELEASES='[]'
rm -rf "$W"; echo "Итого $ok из $((ok+bad))"; [ $bad = 0 ]
