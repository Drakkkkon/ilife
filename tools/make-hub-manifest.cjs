'use strict';
// Манифест обновления для Hub: node tools/make-hub-manifest.cjs <куда.json> <папка с готовыми файлами>
// Ничего не публикует. Пока owner_approved = false, запись в рабочий каталог Hub вносить нельзя.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), cp = require('child_process');
const [, , out, dir] = process.argv, git = a => cp.execFileSync('git', a, { cwd: path.join(__dirname, '..') }).toString().trim();
const find = re => { const w = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? w(path.join(d, e.name)) : [path.join(d, e.name)]); const f = w(dir).find(x => re.test(path.basename(x))); if (!f) throw Error('Нет файла ' + re); return f; };
const info = (id, re, extra) => { const f = find(re), b = fs.readFileSync(f); return { id, file: path.basename(f), size: b.length, sha256: crypto.createHash('sha256').update(b).digest('hex'), ...extra }; };
const m = {
    schema: 'hub-update/1', app: 'ilife', name: 'iLife', version: '3.0.0', released: null, prepared: new Date().toISOString().slice(0, 10),
    channel: 'testing', published: false, owner_approved: false,
    source: { branch: 'ilife-3.0-hubtree', commit: git(['rev-parse', 'HEAD']), public: false },
    builds: [
        info('windows-test', /^iLife_3\.0_Test_Setup_v3\.0\.0-rc\.3\.exe$/, { platform: 'windows', arch: 'x64', shell_version: '2.99.4', signed: false, side_by_side: true, data_dir: '%LOCALAPPDATA%\\iLife 3.0 Test', silent_args: '/S', requires: ['Windows 10 1903+ или Windows 11', '.NET Framework 4.8', 'Microsoft Edge WebView2'] }),
        info('windows-main', /^iLife_Desktop_Setup_v.*\.exe$/, { platform: 'windows', arch: 'x64', shell_version: '2.99.4', signed: false, side_by_side: false, replaces: '2.23.2–2.99.2', data_dir: '%LOCALAPPDATA%\\iLife Lite', silent_args: '/S', hold: 'Не ставить до проверки тестовой сборки' }),
        info('android', /^iLife_v3\.0\.0-rc\.3(_unsigned)?\.apk$/, { platform: 'android', package: 'kz.drakkkkon.ilife', version_code: 29904, min_sdk: 26, target_sdk: 35, signed: false, installable: false, signer_sha1_required: '93:A0:DE:F0:0A:EF:41:37:DE:68:3C:89:40:BE:6D:B9:49:E7:55:FA', hold: 'Подписать прежним ключом владельца' })
    ],
    changelog: ['Без защищённой копии iLife ничего не отправляет в облако и объясняет почему.', 'Обмен с облаком ждёт, пока на устройстве нет снимка перед обновлением.', 'Сверка записей до и после обновления.', 'Защищённая копия записей в аккаунте и на Google Диске, недоступная старым версиям.', 'Восстановление из копии: всё или ничего.', 'Предупреждение о записях, которые не видны после возврата на 2.23.5.', 'Android: напоминания после перезагрузки, точные будильники, меньше расход батареи.', 'Windows: масштаб окна, автозапуск, восстановление после сбоя WebView2.', 'ChatGPT: разделы здоровья закрыты по умолчанию.', 'iMoney: переводы не входят в сумму выгрузки.'],
    compatibility: { upgrade_from: ['2.23.2', '2.23.4', '2.23.5', '3.0.0-dev.1', '3.0.0-dev.2', '3.0.0-rc.1', '3.0.0-rc.2'], works_beside: ['2.23.4', '2.23.5'], beside_with_risk: { '2.23.3 и старше': 'затирает прежний общий снимок; записи 3.0 сохраняются в защищённой копии, но другие старые версии их временно не видят' }, bridge: { min: '2.23.2', full: '3.0.0-rc.2' }, data_format: 1 },
    backup: { required: true, automatic: ['снимок записей перед первым запуском новой версии', 'Windows: прежняя программа и записи в <data_dir>\\previous'], manual: 'Настройки → Данные и корзина → Полная копия с файлами → Сохранить всё' },
    integrity: { algorithm: 'SHA-256', check_size: true, on_mismatch: 'не запускать, удалить файл', exit_codes: { 0: 'установлено', 2: 'iLife открыта', 3: 'не удалось сохранить прежнюю версию, обновление не начато', 4: 'файлы не заменены, прежние возвращены' } },
    rollback: { target: '2.23.5', build: 2, only_target: true, package: info('rollback', /^iLife_v2\.23\.5_.*\.zip$/, {}), windows: 'меню в трее → «Вернуть версию …»; записи не меняются', android: 'iLife_v2.23.5_otkat (versionCode 29990) ставится поверх 3.0 после подписи тем же ключом, записи остаются; удалять iLife нельзя', android_package: info('android-rollback', /^iLife_v2\.23\.5_otkat.*\.apk$/, { package: 'kz.drakkkkon.ilife', version_code: 29990, signed: false }), hidden_after: 'питание, самочувствие, остатки, книги, карточки дня, счета, товары, подписки, бюджеты; данные сохраняются, 2.23.5 об этом сообщает' },
    verification: { automated: 'пройдены, см. отчёт', windows_11_device: 'не проводилась', huawei_android_12: 'не проводилась', redmi_pad_pro: 'не проводилась', real_firebase: 'не проводилась', real_google_drive: 'не проводилась' }
};
fs.writeFileSync(out, JSON.stringify(m, null, 1) + '\n'); console.log(out, m.builds.map(b => b.file + ' ' + b.size).join(', '));
