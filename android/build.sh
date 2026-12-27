#!/bin/sh
# Сборка APK без Gradle. Нужны: JDK, Android SDK (build-tools 35, platform android-35) и ключ подписи.
# Без KEYSTORE получается неподписанный APK: его нельзя установить, пока он не подписан прежним ключом (alias ilife).
# SDK_BT=…/build-tools SDK_JAR=…/android.jar KEYSTORE=…/key.jks KEYPASS=… sh build.sh out.apk
set -e
# Возврат на прежнюю версию: SITE=<папка сайта 2.23.5> VCODE=29990 VNAME=2.23.5-otkat. Android не ставит меньший versionCode поверх большего,
# поэтому прежний сайт кладётся в оболочку с большим номером: он встаёт поверх 3.0, записи остаются.
SITE=$(realpath "${SITE:-$(dirname "$0")/..}")
OUT=$(realpath -m "$1")
cd "$(dirname "$0")"
T=$(mktemp -d)
# 3.0: файлы сайта внутри приложения
W="$T/assets/www"; mkdir -p "$W"
(cd "$SITE" && cp -r index.html manifest.webmanifest favicon.ico sw.js js css images comics assets "$W/")
"$SDK_BT/aapt2" compile --dir res -o "$T/res.zip"
"$SDK_BT/aapt2" link -o "$T/base.apk" -I "$SDK_JAR" --manifest AndroidManifest.xml ${VCODE:+--replace-version --version-code "$VCODE" --version-name "$VNAME"} --java "$T/gen" -A "$T/assets" -0 .gz "$T/res.zip"
mkdir "$T/classes" "$T/dex"
javac -encoding utf-8 --release 11 -classpath "$SDK_JAR" -d "$T/classes" src/kz/drakkkkon/ilife/*.java "$T/gen/kz/drakkkkon/ilife/R.java"
"$SDK_BT/d8" --release --min-api 26 --lib "$SDK_JAR" --output "$T/dex" $(find "$T/classes" -name '*.class')
(cd "$T/dex" && zip -q "$T/base.apk" classes.dex)
"$SDK_BT/zipalign" -f -p 4 "$T/base.apk" "$T/aligned.apk"
if [ -z "$KEYSTORE" ]; then cp "$T/aligned.apk" "$OUT"; echo "Неподписанный APK: $OUT"; rm -rf "$T"; exit 0; fi
"$SDK_BT/apksigner" sign --ks "$KEYSTORE" --ks-pass env:KEYPASS --out "$OUT" "$T/aligned.apk"
"$SDK_BT/apksigner" verify "$OUT"
rm -rf "$T" "$OUT.idsig"
