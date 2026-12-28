#!/bin/sh
# Комплект обновления моста: sh tools/make-mcp-kit.sh <папка>. Нужны git (метка v2.23.2) и установленные server/node_modules.
set -e
cd "$(dirname "$0")/.."; O="$1"; rm -rf "$O"; mkdir -p "$O/diff" "$O/compat/2.23.2/server" "$O/compat/2.23.2/src/js" "$O/src/js" "$O/server"
cp server/index.mjs server/store.mjs server/oauth.mjs server/keys.mjs server/tools-list.mjs server/rollback-prepare.mjs server/package.json server/package-lock.json server/Dockerfile server/README.md "$O/server/"; cp server/.env.example "$O/server/" 2>/dev/null || true
cp -r server/test server/demo "$O/server/"
for f in bridge-schema bridge-adapter bridge life-core day-summary finance imoney-core unified-nav voice money-import subs-core gdrive mm-account; do cp "src/js/$f.js" "$O/src/js/"; done; cp index.html "$O/"
for f in server/index.mjs server/store.mjs server/oauth.mjs server/package.json server/package-lock.json src/js/bridge-schema.js src/js/bridge-adapter.js; do git show "v2.23.2:$f" > "$O/compat/2.23.2/$f"; done
P="server src/js/bridge-schema.js src/js/bridge-adapter.js src/js/bridge.js"
git diff v2.23.2 HEAD -- $P > "$O/diff/2.23.2_to_3.0.0.diff"; git diff ef67d5f HEAD -- $P > "$O/diff/kandidat3_to_kandidat4.diff"; node tools/most-matrica.cjs > "$O/MATRICA_OPERACIY.md"
node server/tools-list.mjs > "$O/tools.json"
{ echo "# Инструменты моста 3.0.0"; echo; echo "Список получен с живого сервера запросом tools/list. Полные схемы JSON — в tools.json."; echo; node server/tools-list.mjs --md; } > "$O/TOOLS.md"
cp tools/mcp-kit-README.md "$O/ПРОЧТИ_СНАЧАЛА.md"
(cd "$O" && find . -type f ! -name SHA256SUMS.txt | sort | xargs -d '\n' sha256sum > SHA256SUMS.txt)
