#!/usr/bin/env bash
# Черновик выпуска: bash tools/draft-release.sh <номер> <папка с установщиком, update.json, SHA256SUMS.txt, notes.md, CANDIDATE_MANIFEST.json>, сумма утверждённого файла — в APPROVED_SHA256
# Ничего не удаляет и не заменяет. Черновик или выпуск с этим номером уже есть — останавливается, оставив его как был.
# Публикует черновик только владелец. Проверка без GitHub: bash tools/release-test/draft.sh
set -euo pipefail
TOOLS=$(cd "$(dirname "$0")" && pwd)
V=$1; cd "$2"; TAG="v$V"; EXE="iLife_Desktop_Setup_v$V.exe"
stop() { echo "::error::$1"; [ -n "${GITHUB_STEP_SUMMARY:-}" ] && echo "$1" >> "$GITHUB_STEP_SUMMARY"; exit 1; }
sha256sum -c SHA256SUMS.txt
grep -q " $EXE\$" SHA256SUMS.txt || stop "В SHA256SUMS.txt нет $EXE"
# Старый установщик со своим старым манифестом тоже «совпадает сам с собой». Поэтому владелец называет сумму того файла, который проверил.
why=$(node "$TOOLS/candidate.cjs" approve CANDIDATE_MANIFEST.json "$EXE" "${APPROVED_SHA256:-}" 2>&1) || stop "Черновик не создан. $why"
echo "$why"
# Список целиком. Ошибка запроса останавливает сценарий: «не удалось спросить» — не то же, что «черновика нет».
found=$(gh api --paginate "repos/$GH_REPO/releases?per_page=100" --jq ".[]|select(.tag_name==\"$TAG\")|if .draft then \"draft\" else \"release\" end")
case "$found" in
    *release*) stop "Версия $V уже выпущена и не меняется. Увеличьте version в package.json." ;;
    *draft*) stop "Черновик $TAG уже есть. Он оставлен без изменений, новая сборка в него не попала. Нужен новый — удалите черновик сами на странице Releases и запустите сценарий ещё раз." ;;
esac
tags=$(gh api "repos/$GH_REPO/git/matching-refs/tags/$TAG" --jq ".[]|select(.ref==\"refs/tags/$TAG\")|.ref")
[ -z "$tags" ] || stop "Метка $TAG уже есть без выпуска. Проверьте, к какому коду она относится: сценарий её не меняет."
gh release create "$TAG" --draft --latest --target "$GITHUB_SHA" --title "iLife $V" --notes-file notes.md "$EXE" update.json SHA256SUMS.txt CANDIDATE_MANIFEST.json
echo "Черновик iLife $V готов. Проверьте файлы и нажмите Publish release." >> "${GITHUB_STEP_SUMMARY:-/dev/stdout}"
