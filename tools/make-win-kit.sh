#!/bin/sh
# Папка для проверки на настоящей Windows: sh tools/make-win-kit.sh <новая папка>. Нужны готовые windows-lite/dist/*.exe (выпуск и --qa).
set -e
cd "$(dirname "$0")/.."
O="${1:?укажите новую папку}"
if [ -e "$O" ]; then echo "Папка $O уже есть: укажите новую"; exit 1; fi
mkdir -p "$O"
cp windows-lite/dist/iLife_Desktop_Setup_v3.0.0.exe windows-lite/dist/QA_ne_dlya_vypuska.exe windows-lite/dist/iLife_3.0_Test_Setup_*.exe "$O/"
curl -fsSL -o "$O/iLife_Desktop_Setup_v2.23.2.exe" https://github.com/Drakkkkon/ilife/releases/download/v2.23.2/iLife_Desktop_Setup_v2.23.2.exe
echo "2fbaef80d04b7b5abdbc37d7203eae1467909a61781c0e3e774e63245a38d2a7  $O/iLife_Desktop_Setup_v2.23.2.exe" | sha256sum -c --quiet
cp windows-lite/qa/*.ps1 windows-lite/qa/*.cmd windows-lite/qa/*.md "$O/"
(cd "$O" && sha256sum *.exe *.ps1 *.cmd > SHA256SUMS.txt)
