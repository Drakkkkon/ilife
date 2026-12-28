# iLife — памятка для разработки

- Сайт — GitHub Pages из корня ветки `main`. Личное некоммерческое приложение, язык интерфейса и комментариев — русский.
- **Код правится только в `src/`** (`src/js`, `src/css`, `src/sw.js`). Файлы `js/`, `css/`, `sw.js` в корне — сжатые, их создаёт сборка; руками не править.
- После правок: `node build.cjs` (нужен esbuild: `npm install`; в облачной среде без сети — `NODE_PATH=/opt/npm-tools/node_modules node build.cjs`). Проверка: `node build.cjs --check`.
- `index.html`, `manifest.webmanifest`, `images/`, `README_RU.txt` лежат в корне и не сжимаются.
- `js/config.js` — файл владельца сайта: не трогать, не удалять, в архивы версий не класть. `js/config.example.js` — образец, тоже вне сборки.
- Все файлы — обычные скрипты без модулей, функции и переменные общие; порядок подключения задан в `index.html`. Сборка сжимает файлы по одному и имена верхнего уровня не меняет.
- Новая версия: `APP_VERSION` в `src/js/core.js`, `CACHE` в `src/sw.js`, запись в журнале изменений в `index.html` (блок `#changelog`), «История версий» и номер в `README_RU.txt`. Новый файл — ещё и в список `CORE` в `src/sw.js` и в `index.html`.
- `assets/3d/` (движок three.js, модели `town.bin`/`town.json`, тексты лицензий) и `tools/` (сборка этих ресурсов) лежат в корне и сборкой не сжимаются; файлы из `assets/3d/` грузятся лениво при открытии 3D-режима (`?v=APP_VERSION`), в `CORE` в `src/sw.js` их нет. Скрипты 3D — `src/js/dnd-city3d-world.js` и `src/js/dnd-city3d.js`.
- Генератор карт ДНД — `src/js/dnd-citygen.js` (чистые функции, без интерфейса; `dndCityGenerate`, `DND_GEN_PRESETS`); окно генератора и `applyGen` — в `src/js/dnd-city.js`. Местность рисуется из живого массива `this.tiles` (не из строки `city.tiles`, она обновляется только при `save()`/`snap()`).
- Инструкции и ссылки на сайты — только в блоке «Сайты и инструкции» внизу «Настроек» (свёрнуты); в блоках ключей — одна ссылка на инструкцию.
- Архивы версий (`iLife_vX.Y.Z.zip`) в этот репозиторий не кладутся — они лежат в ветке `archives` репозитория Drakkkkon/maymani (папка `ilife/`).
- 2.14.0: «Сегодня», меню «Ещё»/скрытие, корзина, недельная копия и перенос дел — `src/js/today.js`. Удаляя запись, вложения сразу не стирать: это делает корзина. Дела живут только в `dayplan` (todos — только покупки).
- «Комиксы» (2.9.0): `comics/index.html` — копия index.html из Drakkkkon/topsecret (встроенный режим `?embed=ilife`), не сжимается; правки — сначала в topsecret, затем копия сюда. Связь — `src/js/comics.js`.
- Приложение Android (с 2.11.0) — `android/` (оболочка сайта + системные напоминания). Сборка: `SDK_BT=… SDK_JAR=… KEYSTORE=… KEYPASS=… sh android/build.sh iLife_vX.Y.Z.apk` (SDK качается с dl.google.com). Ключ подписи (alias `ilife`) хранится у владельца, в репозиторий не кладётся; без него обновление поверх не установить. Менять `versionCode`/`versionName` — только когда меняется само приложение. APK-архив `iLife_vX.Y.Z_Android.zip` — в ветку `archives` maymani.
- Обновление APK изнутри: новый `iLife_vX.Y.Z.apk` — в ветку `archives` maymani (`ilife/`), затем `android/update.json` (versionCode, version, url, sha256, notes). Сначала файл, потом update.json.
- Вход Google в приложении — `GoogleAuth.java` (аккаунт телефона); нужен клиент OAuth типа Android с SHA-1 ключа подписи в проекте владельца.
- Владелец разрешил выгружать в GitHub и в МайМани без отдельных вопросов.
- Программа для Windows — только `windows-lite/` (iLife Lite: WinForms на .NET Framework 4.8 + Edge WebView2, установщик ~0,4 МБ; Electron убран в 2.16.x, исходники — в истории git). Свой номер версии (2.16.0), не совпадает с номером сайта. Сборка: `dotnet publish -c Release -o out` (нужен .NET SDK 8; на Linux работает, `EnableWindowsTargeting`), затем `node make-installer.cjs out` (makensis из кеша electron-builder или установленный NSIS). Установщик — в ветку `archives` maymani (папка `ilife/`, Git LFS), потом `windows-lite/update.json` (version, url, sha256, size, notes): по нему программа сама предлагает обновление (Ctrl+Shift+U — проверить сразу). Сначала файл, потом update.json. Программа не подписана платным сертификатом; запускалась только на Windows у владельца.
- Оформление «Проектор»: тонкие линейные иконки — `src/js/icons-line.js` (Lucide, ISC; у каждого значка рядом с залитым Material-вариантом линейный, видимый только при `html[data-skin="projector"]`); форма компонентов — разделы 2 и 5 в `src/css/projector.css`.

## Ветка ilife-3.0-dev (декабрь 2026)
- **Эту ветку и её сборки в публичный GitHub и в МайМани не выгружать**, пока владелец не разрешит. Место хранения — приватный GitLab владельца (`drakkkkon-mycloud/ilife`) или архив в чат. Общее разрешение на выгрузку выше к ней не относится.
- Предварительная 3.0.0 от 20.12.2026 (архив `iLife_3.0.0_Release_Candidate.zip`) ещё не найдена. Когда появится, объединять с этой веткой, а не заменять. Поэтому здесь номер `3.0.0-dev.N`, а оболочки имеют номера ниже 3.0.0 (Windows 2.99.x, Android versionCode 299xx).
- `store.js` — хранение: список `extra` до 1,5 млн символов целиком в localStorage, дальше старые `finance_tx` в IndexedDB `ilife-store`. В `bootstrap` сначала `ILStore.hydrate`, потом всё остальное; порядок не менять. Там же снимки и формат копий (`ILBackup`).
- `imoney-core.js` — все расчёты денег (целые тиыны, тысячные доли количества), без интерфейса; тесты `server/test/imoney.test.mjs`. Запись — только через `imSave`.
- `ocr.js` + `assets/ocr/` — Tesseract rus+kaz на устройстве; стенд `tools/ocr-bench/`. Меняя разбор чека, прогонять стенд.
- `gApply` сливает облачный снимок с текущим состоянием ещё раз: без этого терялись записи, сделанные во время синхронизации. Не убирать.
- MCP: `permOf(kind)` — право операции (write/edit/delete); новые поля отправлять в снимок только если сервер прислал `caps`, иначе старый мост отклонит весь снимок. Облачный мост `*.chatgpt.site` обновляется отдельно, его исходников здесь нет.
- `android/build.sh` кладёт сайт внутрь APK; без `KEYSTORE` собирает неподписанный файл. Windows: папка `site/ilife` рядом с exe включает проверочный режим с отдельными данными.

## 3.0.0-dev.2
- Новые записи — виды внутри списка `extra` (`food, wellness, wellness_param, med_stock, med_skip, idea_rev, link, book, mappos, folder_gone`): 2.23.x передаёт незнакомые виды без изменений, поэтому обе версии можно держать одновременно. Новый вид = добавить в `GS`-поиск, корзину, `full-backup.js` и, если нужен ChatGPT, в `bridge-schema.js`.
- `life-core.js` — расчёты без интерфейса (остатки, пропуски, дерево папок, ZIP); `life3.js`, `ideas-plus.js`, `imoney-more.js`, `ai-tools.js`, `full-backup.js` — интерфейс.
- Синхронизация: `tools/sync-test/run.cjs <новая> <2.23.4> <2.23.5>` (эмулятор Firebase на порту 9000, поддельный Диск с историей) — прогонять при любой правке `gdrive.js`, `mm-account.js`, `store.js`.
- Откат с 3.0: только на 2.23.5 (ветка `fix/2.23.5-rollback-storage`). 2.23.4 и старше не читают IndexedDB, в них не видно старых операций (данные при этом не удаляются).
- Локальные модели ошибаются: ответ всегда показывать владельцу до записи, направления сумм считает iLife, а не модель (`aiShortBad`, анализ финансов).
- Мост: `caps` = `perms4, finance3, ttl, health2`; `health2` отделяет `meds_docs` от `meds`. Комплект обновления собирает `tools/make-mcp-kit.sh`.
- Windows: установщик перед заменой сохраняет прежнюю программу и записи в `<данные>\previous`, откат — `Rollback.cs` (меню в трее). Проверочная 3.0 — `make-installer.cjs <папка> --test <версия>`: своя папка, реестр и данные.

## 3.0.0-rc.1
- Облако: 3.0 ведёт защищённую копию в соседнем месте — `apps/ilife3` в аккаунте и `iLife/ilife3_data.json` на Диске (`cfg.snapshot.guard`, `gGuardSync`). Прежние `apps/ilife` и `ilife_data.json` — зеркало для 2.23.x, не убирать до конца поддержки отката. У каждой копии своё время последней записи (`sync_guard_at`, `g_sync3_at`), иначе появляются ложные «две версии».
- Проверочная сборка Windows объявляет `window.__ILIFE_TEST__`: ветки `ilife-test`, `ilife3-test` и папка Диска `iLife Test`.
- Восстановление (`restoreObject`): снимок → отметка `restore_pending` → замена → проверка `ILBackup.stored()` → снятие отметки. Отметка при запуске = вернуть снимок (`ILBackup.recover`). Новый ключ настроек, который должен попасть в копию, — в `PREFS` (`store.js`); секреты туда не добавлять.
- Android: решения о показе — в `Plan.java`, тест `android/test/run.sh`. Расписание передаётся из `cloudLocalChanged` (`nativeChanged`), не таймером.
- `health2` выключена по умолчанию: `ILIFE_HEALTH2=on` на сервере и `bridge_health2` в приложении.
- 2.23.5 — сборка 2 (`fix/2.23.5-rollback-storage`), показывает `#il3-note`; прежняя под меткой `v2.23.5-build1`.
- Проверки: `tools/ui-test/safety.cjs`, `audit.cjs`, `export.cjs`, `tools/sync-test/upgrade.cjs`, `server/test/attack.test.mjs`, `tools/ai-bench/Zamer_II.ps1`, `windows-lite/qa/Proverka_Windows11.ps1`.

## 3.0.0-rc.2
- Облако закрывается наглухо: нет доступа к `apps/ilife3` или не обновился `ilife3_data.json` — в общие `apps/ilife` и `ilife_data.json` тоже ничего не пишется, чужое только читается (`readOnlyStep`, порядок в `runCloudSync`). Не возвращать прежнее «работаем как раньше».
- Google Диск: пробел в истории версий = `lost.unsure` → `drive_unsure`, предупреждение и повторное чтение. Запись на Диск не атомарна, не называть её так.
- `ilCloudHold` / `ILBackup.holdCheck` — обмен стоит, пока нет снимка перед обновлением или не закончено восстановление.
- `ILBackup.compare` — сверка снимка с нынешними записями.
- Правило базы: `firebase/ilife3.rules.json`, проверка `tools/sync-test/rules.cjs`. Печать: `tools/ui-test/print.cjs`.
- Откат Android: `android/build.sh` с `SITE`, `VCODE=29990`. Стабильная 3.0.0 должна получить versionCode 30000, новый откат — больше неё.
- Оболочка Windows не менялась: 2.99.3.

## 3.0.0-rc.3 — оформление Hub Tree (ветка ilife-3.0-hubtree)
- `src/js/design.js` — копия файла из Hub (Classic Studio b22): правила цветов и размеров. Не править здесь, брать новую из Hub.
- `src/js/theme.js`: тема `hubtree` в `PALETTES` (`hub:true`), выбор владельца — `ilife_look`, готовые значения — переменные `--ht-*` и `html[data-look=hub]`. Прежние темы не меняются: всё новое в `src/css/hubtree.css` под этим признаком.
- `src/js/nav-tree.js` — дерево слева (компьютер), `src/js/look.js` — страница `#look`. Новую страницу добавлять и в `NT_GROUPS`.
- Акцентный текст — `var(--md-accent, var(--md-primary))`: на светлом фоне он темнее кнопок. Мелкие размеры в px множатся на `--ht-fs`, скругления — `var(--ht-r, прежнее)`.
- Один раз при первом запуске включается Neon Tangerine (`settings.v3hub`), прежний выбор лежит в `theme_before`, `font_before`.
- Windows: `windows-lite/HubLook.cs` читает `%LOCALAPPDATA%\HubTree` и передаёт странице `window.__HUBTREE__`; страница отвечает `look:{…}`. Оболочка 2.99.4.
- `comics/index.html`: добавлены стили встроенного режима для Hub Tree; их же перенести в topsecret.
- Обход в другом оформлении: `LOOK='{"theme":"light","size":{"font":130}}' node tools/ui-test/audit.cjs ПК_100`.

## 3.0.0 — рабочий выпуск
- Номер версии меняется только в `package.json`, затем `node tools/release.cjs sync`, `node build.cjs`, `node tools/release.cjs check`. Описание — в `CHANGELOG.md` (из него берётся `notes`). `windows-lite/update.json` больше нет: манифест делает `release.cjs manifest`.
- Новые файлы: `src/js/subs-core.js`, `money-import.js` (чистые функции), `imoney-plus.js`, `projects.js`, `work.js`, `src/css/release3.css`. Новые виды в `extra`: `project`, `fin_save`; настройки `im_wall`, `im_color`, `work_ui`, `proj_ui`. Единственный путь записи в `extra` — `imSave`.
- Номера перенесённых записей считаются из исходных данных: не менять `hash`, иначе повторный перенос создаст копии. Оплата подписки — `sp_<подписка>_<срок>`, одна на срок.
- `__ILIFE_LOCAL__` — страница открыта из файлов программы: служебный воркер не включать. Воркер 2.x убирает `MainForm.cs`.
- Виджет Android: `docs/release/VIDZHET.md`; ветка чисел `ilife-widget/1`.
- Проверки: `server/test/release3.test.mjs`, `tools/ui-test/release3.cjs`, `measure.cjs`, `idle.cjs`, `shots-release.cjs`, `ZAMER=1 tools/sync-test/run.cjs`, `tools/shell-test/`.
- `.github/workflows/windows-desktop.yml` только собирает и по ручному запуску делает черновик (`tools/draft-release.sh`: существующие черновик, выпуск и метку не трогает; проверка — `tools/release-test/draft.sh`). Публикует владелец.
- Установщик меняет программу только переименованием из `update-new`, любой сбой обратим. Коды и порядок — `docs/release/KODY_USTANOVSHCHIKA.md`; после правки `installer.nsi` обязательно `tools/shell-test/setup.sh` с третьим файлом (`--qa`).
- Документы выпуска — `docs/release/`. Android после 3.0.0: возврат 30010, следующая версия 30100.
- Мост ChatGPT, plan5 (проекты, подписки, изменение дел и идей): контракт и предпросмотр — `src/js/bridge-schema.js` (`plan5Kinds`, `needs`, `preview`), запись — `bridge-adapter.js`, сервер — `server/index.mjs`, тесты — `server/test/plan5.test.mjs`, `tools/ui-test/plan5.cjs`. Новые операции всегда ждут владельца.
- Установщик: суммы SHA-256 — `windows-lite/sums.nsh` (Windows CNG через модуль System из NSIS). Список NewItems и шаги с `Tick` проверяются `tools/shell-test/kill.sh`.

## 3.0.0, кандидат 4 (28 декабря 2026)
- Номер кандидата — `candidate` в `package.json`, устаревшие установщики — `superseded`. Манифест и утверждение: `tools/candidate.cjs`; без суммы, введённой владельцем, `draft-release.sh` черновик не создаёт.
- Установщик: состояние — `windows-lite/journal.nsh` (`<данные>\update-state`), пишется до каждого необратимого шага. Возврат удачен только по SHA-256, наличие папки ничего не доказывает. Код 3 — проверенной копии не было, 4 — прежняя сверена, 5 — подтвердить нельзя, 1 — уже идёт другая установка.
- `sums.nsh`: `PathKind` отличает «нет» от «не вижу»; обход папок — прямыми вызовами Windows; перед `RMDir /r` всегда `Wipe`/`DropLinks`.
- Аварии: `tools/shell-test/avarii.cjs` (сверяет код с тем, что на диске), стенд Hub: `tools/hub-test/stand.cjs`, час работы: `Proverka_Windows11.ps1 -Long 60`, `SOAK=60 tools/sync-test/run.cjs`, наборы данных: `DATA=…`.
- Мост: новая операция = `fields`, `preview`, `apply`, строка в `tools/most-matrica.cjs` и случай в `server/test/preview.test.mjs`. Адаптер ничего не обрезает: пределы — `limits` в `bridge-schema.js`. Проекты для ChatGPT — `bridge_projects`.
- `financeCommit` передаёт в `LS.set('extra', …)` память первой записи; изменённые `gStamp` записи — в `gTouched`. Проверка — `tools/ui-test/save.cjs`. Между двумя записями ничего не менять.
- `ILWal` в `store.js` (база `ilife-wal`): браузер пишет localStorage на диск с задержкой до часа, поэтому каждое `LS.set`/`LS.del` сразу дублируется в IndexedDB, а `bootstrap` сначала вызывает `ILWal.recover()`. Писать записи мимо `LS` нельзя. Проверка — `tools/ui-test/obryv.cjs` (процессы убиваются сигналом 9).
- Ветка `proverka-3.0.0` — разрешённая проверочная: её workflow только читает и ничего не публикует.
