'use strict';
// =====================================================================================================
// iLife — ОБЩИЙ АККАУНТ (2.8.0). Вход по почте и паролю (Firebase, проект money99774), один аккаунт на все мои сайты:
// My Money, iLife, Геометрия Полки, Мое_коровы, My_topsecret, Мое_наклейки. Сам модуль — src/js/mm-account.js.
// В аккаунт уходит тот же снимок данных, что и в файл iLife/ilife_data.json на Google Диске (идеи, дела, кино, песни,
// ДНД, лекарства, дневник, план на день, настройки и — если включено «Ключи тоже на Диск» — ключи), и сливается так же:
// поштучно, удаления — «надгробиями» (gLocalSnapshot, gMerge, gApply, gKey из src/js/gdrive.js).
// Файлы (картинки, музыка, голосовые, песни, фото и видео Мое_совсек) остаются только на Google Диске.
// Аккаунт и Google Диск работают вместе: правка с телефона доходит до ПК и через аккаунт, и через Диск.
// =====================================================================================================
let acctSyncAt = 0;
// Проверочная сборка (Windows Test) синхронизируется со своей веткой: в настоящие записи она попасть не может
const IL_TEST = !!window.__ILIFE_TEST__;
const ACCT_APP = IL_TEST ? 'ilife-test' : 'ilife', ACCT_GUARD = IL_TEST ? 'ilife3-test' : 'ilife3';
// 2.23.4 — первая версия, которая не затирает чужие записи. Если общий снимок записала более старая, владельцу нужно об этом знать
const verNum = v => { const m = String(v || '').match(/^(\d+)\.(\d+)\.(\d+)/); return m ? +m[1] * 1e6 + +m[2] * 1e3 + +m[3] : 0; };
function oldClientSeen(remote, where) {
    const n = verNum(remote && remote.appVersion); if (!n) return;
    if (n < verNum('2.23.4')) { const was = LS.get('old_client', null); LS.set('old_client', { v: remote.appVersion, at: Number(remote.savedAt) || Date.now(), where }); if (!was || was.v !== remote.appVersion) toast('На одном из устройств старая iLife ' + remote.appVersion + '. Обновите её', { ms: 8000 }); }
    renderSyncGuard();
}
function renderSyncGuard() {
    const box = $('#sync-guard'); if (!box) return; const o = LS.get('old_client', null), fresh = o && Date.now() - o.at < 14 * 86400000, unsure = LS.get('drive_unsure', 0), on = MMAccount.user(), g = MMAccount.guard ? MMAccount.guard() : '';
    box.innerHTML = (IL_TEST ? '<div class="im-warn">' + ic('info') + '<div>Проверочная сборка: в аккаунте и на Google Диске у неё отдельное место, настоящие записи она не видит и не меняет.</div></div>' : '') +
        (fresh ? '<div class="im-warn">' + ic('warning') + '<div>Устройство со старой iLife ' + esc(o.v) + ' записывало общие данные ' + esc(fmtDateTime(o.at)) + '. Записи целы: у версии 3.0 есть защищённая копия. Обновите то устройство, чтобы оно не прятало новые записи от других старых версий.</div></div>' : '') +
        (ilCloudHold ? '<div class="im-warn">' + ic('warning') + '<div>' + esc(ilCloudHold) + ' <a href="#" data-card="data-card">Открыть «Данные и корзина»</a></div></div>' : '') +
        (unsure && Date.now() - unsure < 14 * 86400000 ? '<div class="im-warn">' + ic('warning') + '<div>Google Диск ' + esc(fmtDateTime(unsure)) + ' не показал историю версий файла, и проверить, не перезаписана ли чья-то правка, не удалось. На устройствах записи целы. Откройте iLife на остальных устройствах: они сами дошлют то, чего не хватает.</div></div>' : '') +
        (on && g === 'off' ? '<div class="im-warn">' + ic('warning') + '<div>Защищённое место «' + esc(ACCT_GUARD) + '» в аккаунте закрыто правилами базы. Записи этого устройства в аккаунт не отправляются, чтобы ничего там не затереть. Правки с других устройств сюда приходят. Обмен возобновится сам, когда правило будет добавлено. <a href="#" data-instr="instr-firebase">Как добавить правило</a></div></div>' : on && g === 'on' ? '<p class="hint">Защищённая копия включена: старые версии iLife не могут её изменить.</p>' : '');
}
let acctGuardTold = false;
function initAccount() {
    if (!window.MMAccount) return;
    MMAccount.setup({
        app: ACCT_APP,
        title: 'iLife',
        mount: '#acct-box',
        toast: t => toast(t),
        note: 'Файлы (картинки, музыка, голосовые, песни, фото и видео) остаются на Google Диске — в аккаунт идут записи и настройки.',
        snapshot: {
            get: () => gLocalSnapshot(),
            guard: ACCT_GUARD,
            // у каждой копии своё время последней удачной записи: иначе своя же прежняя правка выглядела бы чужой
            merge: (local, remote, app) => { if (app !== ACCT_GUARD) oldClientSeen(remote, 'account'); gKeepConflicts(local, remote, app === ACCT_GUARD ? 'sync_guard_at' : 'sync_ok_at'); return gMerge(local, remote); },
            synced: (app, begun) => { if (app === ACCT_GUARD) LS.set('sync_guard_at', begun); },
            apply: merged => gApply(merged),
            key: s => gKey(s),
            valid: gSnapshotOk,
            // ключи на этом устройстве не синхронизируются — чужие ключи в облаке не теряем
            carry: (s, remote) => { if (remote && !s.keys && remote.keys) { s.keys = remote.keys; s.keysAt = remote.keysAt; } }
        },
        onStatus: st => {
            if (st.state === 'syncing') acctSyncAt = Date.now();
            if (st.state === 'ok' && acctSyncAt) LS.set('sync_ok_at', acctSyncAt);   // начало обмена: правка, сделанная во время него, ещё не отправлена
            if(st.state==='ok'&&typeof ilBridgeSchedulePublish==='function')ilBridgeSchedulePublish();
            renderSyncGuard();
            if (st.state === 'error' && MMAccount.guard() === 'off') { if (!acctGuardTold) { acctGuardTold = true; toast('Записи не отправляются в аккаунт: закрыто защищённое место', { action: 'Подробнее', ms: 12000, onAction: () => { showTab('settings'); setTimeout(() => gotoCard('sync-card'), 140); } }); } } else if (st.state === 'ok') acctGuardTold = false;
            const b = $('#acct-badge');
            if (!b) return;
            const u = MMAccount.user();
            b.textContent = !u ? 'Не выполнен' : st.state === 'error' ? 'Ошибка' : st.state === 'syncing' ? 'Синхронизация…' : 'Вход выполнен';
        }
    });
}
