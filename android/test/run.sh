#!/bin/sh
# Проверка логики напоминаний без телефона. ORG_JSON — путь к org.json (Maven Central, org.json:json:20240303)
set -e
cd "$(dirname "$0")"; T=$(mktemp -d)
javac -encoding utf-8 -cp "$ORG_JSON" -d "$T" ../src/kz/drakkkkon/ilife/Plan.java ../src/kz/drakkkkon/ilife/MoneyText.java PlanTest.java MoneyTextTest.java
for t in PlanTest MoneyTextTest; do java -Dfile.encoding=UTF-8 -Dstdout.encoding=UTF-8 -cp "$T:$ORG_JSON" kz.drakkkkon.ilife.$t; done
