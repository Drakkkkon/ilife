# iLife для Windows

## 3.0.0
- Номер программы = номер iLife, источник один: `package.json` (`node tools/release.cjs sync`).
- Файлы iLife лежат внутри (`site/ilife`) и открываются без сети на прежнем адресе `https://drakkkkon.github.io/ilife/`, поэтому записи и вход 2.x остаются. При первом запуске один раз убирается служебный воркер 2.x (`Storage.clearDataForOrigin`, только `service_workers`): иначе открывается старый сайт. Записи эта команда не трогает.
- Проверочная сборка отличается файлом `test.flag`, у рабочей его нет.
- Установщик: копии (`previous`, для той же версии `reinstall`) → новая версия в `update-new` → замена переименованием → готово. Коды 0, 2, 3, 4, 5 — `docs/release/KODY_USTANOVSHCHIKA.md`. Новый файл верхнего уровня добавить в `NewItems` в `installer.nsi`: иначе сборка остановится.
- Сборка: `dotnet publish windows-lite/ILifeLite.csproj -c Release -o windows-lite/out` → `node tools/release.cjs stage windows-lite/out` → `node windows-lite/make-installer.cjs windows-lite/out` → `node tools/release.cjs manifest windows-lite/dist/iLife_Desktop_Setup_v3.0.0.exe`.
- Проверочный установщик с вызываемыми отказами: `make-installer.cjs <папка> --qa`, никому не передавать.
- Проверки: `tools/shell-test/setup.sh`, `kill.sh` (обрыв на каждом шаге), `worker.cjs`; на GitHub и у владельца — `qa/Proverka_Windows11.ps1`.

## 2.19.0 — Windows 11 x64

- WinForms/.NET Framework 4.8 and WebView2; same WebView2 user profile and origin as iLife Lite.
- Existing localStorage and IndexedDB data, attachments and existing Firebase synchronization are retained. No destructive migration. A browser profile is separate; use existing iLife account sync or export/import before switching.
- Tray: close hides the app; Exit closes it. Autostart is selectable in the installer and tray.
- The private relay is opened in a separate WebView2 sharing the app's profile. Connect once explicitly and keep the relay alive in tray; the app reopens only a previously authorized relay for the same iLife account. Cloud session expiry or explicit consent may require sign-in/confirmation again. It never bypasses cloud authorization.
- Cloud updates: GitHub Releases manifest + exact SHA-256 and size, confirmation before installation. Not Authenticode signed.
- SQLite is intentionally not substituted for the existing data engine in this release: migration without production-device testing could lose data.
- Before upgrades, use iLife Settings → export a backup; quit the previous Lite version first.
- Build via GitHub Actions or locally with .NET SDK 8 and NSIS:
  `dotnet publish windows-lite/ILifeLite.csproj -c Release -o windows-lite/out`
  `node windows-lite/make-installer.cjs windows-lite/out`

## 2.20.0
Windows 11 DWM dark caption, rounded corners and Mica (Acrylic on relay). Existing WebView2 profile retained.

## 2.22.1
Settings → Updates: installed/latest Windows version, cloud download and manual EXE selection. Manual installation requires the official current release manifest online; SHA-256 and size are checked before launch. Data directory is unchanged.

## 2.99.2
- Перед обновлением установщик закрывает iLife, копирует прежнюю программу в `%LOCALAPPDATA%\iLife Lite\previous\program`, а записи (Local Storage, IndexedDB) в `previous\data`. Если копия не удалась, обновление не начинается. Если файлы не заменились, прежние возвращаются.
- Меню в трее → «Вернуть версию …»: программа и прежняя версия меняются местами, записи не трогаются.
- Коды тихой установки (`/S`): 2 — iLife открыта, 3 — не удалось сохранить прежнюю версию, 4 — файлы не заменены.
- Проверочная 3.0: `node make-installer.cjs <папка с site/ilife> --test 3.0.0-rc.1` ставится рядом с обычной, данные в `%LOCALAPPDATA%\iLife 3.0 Test`.
- Самопроверки: `--self-test-updater`, `--self-test-hub-sdk`, `--self-test-rollback`, `--self-test-hub-look`.

## 2.99.4
Общая тема Hub Tree: `HubLook.cs` читает `%LOCALAPPDATA%\HubTree` и передаёт её странице, заголовок окна Windows 11 получает цвет страницы. Без Hub ничего не создаётся.

## 2.99.3
- Автозапуск: в 2.99.2 имя записи в реестре было неверным (`${RUNNAME}`), при обновлении автозапуск выключался. Исправлено, лишняя запись убирается.
- Размер окна учитывает масштаб экрана. После сбоя WebView2 страница открывается заново. В трее iLife просит Edge вернуть лишнюю память.
- Проверочная сборка объявляет `window.__ILIFE_TEST__`: её записи в аккаунте и на Google Диске лежат отдельно от настоящих. При удалении можно стереть и её записи.
- `qa/ZAPUSTIT_PROVERKU.cmd` — все проверки на настоящей Windows во временной учётной записи; `qa/PROVERKA_OBLAKA.cmd` — Firebase и Google Диск на тестовом аккаунте.
