'use strict';
// =====================================================================================================
// iLife — СТРАНИЦА «НАСТРОЙКИ»: Google Диск, Spotify, Кино (ключи — в js/movies.js), темы Android и шрифт, масштаб, профиль, копия данных.
// =====================================================================================================

// ---------- Google: вход и синхронизация с Google Диском (логика — js/gdrive.js) ----------
function renderGoogleCard() {
    if (!$('#google-card')) return;
    const g = googleInfo(), on = !!g.user, st = g.status.state;
    $('#g-out').hidden = on; $('#g-in').hidden = !on;

    // значок-статус
    const label = !on ? 'Не подключён' : st === 'syncing' ? 'Синхронизация…' : st === 'needs-auth' ? 'Нужен вход' : st === 'offline' ? 'Нет сети' : st === 'error' ? 'Ошибка' : 'Подключён';
    const bad = on && (st === 'needs-auth' || st === 'error'), good = on && (st === 'ok' || st === 'off');
    const badge = $('#g-badge'); badge.textContent = label;
    badge.style.background = good ? 'color-mix(in oklab, var(--md-income) 24%, var(--md-container))' : bad ? 'color-mix(in oklab, var(--md-error) 22%, var(--md-container))' : '';
    badge.style.color = good ? 'var(--md-income)' : bad ? 'var(--md-error)' : '';

    // аккаунт
    const av = $('#g-avatar');
    if (on && g.user.picture) av.innerHTML = '<img alt="" referrerpolicy="no-referrer" src="' + esc(g.user.picture) + '" style="width:100%;height:100%;border-radius:50%;object-fit:cover">';
    else av.innerHTML = ic('person');
    $('#g-state-text').innerHTML = on
        ? '<b>' + esc(g.user.name || g.user.email) + '</b><span class="hint">' + esc(g.user.email) + '</span>'
        : '<b>Аккаунт не подключён</b><span class="hint">Данные хранятся только на этом устройстве</span>';

    if (!on) {
        const inp = $('#g-client');
        if (document.activeElement !== inp) inp.value = g.source === 'config' ? '' : (g.cfg.clientId || '');
        inp.disabled = g.source === 'config';
        inp.placeholder = g.source === 'config' ? 'Взят из js/config.js' : '123456789012-abc….apps.googleusercontent.com';
        $('#g-client-src').textContent = g.source === 'config' ? 'Client ID взят из файла js/config.js — вводить его здесь не нужно.' : g.source === 'device' ? 'Client ID сохранён на этом устройстве.' : 'Client ID ещё не введён.';
        $('#g-origin').textContent = g.origin && g.origin !== 'null' ? g.origin : 'откройте iLife по адресу https://… — как файл вход Google не работает';
        const problem = g.problem || (g.clientId ? g.blocked : '');
        $('#g-problem').textContent = problem;
        $('#g-problem').style.color = problem ? 'var(--md-error)' : '';
        return;
    }

    // подключён
    const last = g.lastSync ? fmtDateTime(g.lastSync) : 'ещё не было';
    let text;
    if (st === 'syncing') text = g.status.message || 'Синхронизация…';
    else if (st === 'needs-auth') text = 'Вход устарел: нажмите «Продолжить синхронизацию» (Google просит подтверждать вход раз в час). Изменения сохранены на устройстве и уйдут на Диск после подтверждения.';
    else if (st === 'offline') text = 'Нет интернета. Изменения сохранены на устройстве и отправятся позже. Последняя синхронизация: ' + last + '.';
    else if (st === 'error') text = 'Ошибка синхронизации: ' + (g.status.message || 'неизвестная ошибка') + '. Последняя удачная: ' + last + '.';
    else if (st === 'ok') text = 'Синхронизировано. Последний раз: ' + last + '.' + (g.status.message ? ' ' + g.status.message + '.' : '');
    else text = (g.cfg.auto ? 'Готово к синхронизации.' : 'Автосинхронизация выключена — нажмите «Синхронизировать сейчас».') + ' Последний раз: ' + last + '.';
    if (g.dirty && st !== 'syncing' && st !== 'needs-auth') text += ' Есть изменения, которые ещё не ушли на Диск.';
    const el = $('#g-status'); el.textContent = text; el.style.color = st === 'error' ? 'var(--md-error)' : '';
    $('#g-reconnect').hidden = st !== 'needs-auth';
    $('#google-sync').hidden = st === 'needs-auth';
    $('#google-sync').disabled = st === 'syncing';
    const fl = $('#g-folder'); fl.hidden = !g.folderId; if (g.folderId) fl.href = 'https://drive.google.com/drive/folders/' + encodeURIComponent(g.folderId);
    const auto = $('#google-auto'); if (auto.checked !== !!g.cfg.auto) auto.checked = !!g.cfg.auto;
    const med = $('#google-media'); if (med.checked !== !!g.cfg.media) med.checked = !!g.cfg.media;
    const ky = $('#google-keys'); if (ky && ky.checked !== !!g.cfg.keys) ky.checked = !!g.cfg.keys;
    const ki = $('#google-keys-info'); if (ki) ki.textContent = keysInfoText(g);
    if (typeof renderSovStore === 'function') renderSovStore();
}
// Что сейчас с ключами на Диске — чтобы было видно, дошли ли они и какая версия приложения записала файл
function keysInfoText(g) {
    const ver = 'эта версия ' + APP_VERSION;
    if (!g.cfg.keys) return 'Синхронизация ключей на этом устройстве выключена (' + ver + ').';
    const i = g.keysInfo;
    if (!i) return 'Ключи: на Диске ещё не проверяли — нажмите «Синхронизировать сейчас» (' + ver + ').';
    const old = String(i.by).split('.').map(Number); const isOld = old[0] < 1 || (old[0] === 1 && (old[1] || 0) < 3);
    if (i.found) return 'Ключи на Диске есть' + (i.at ? ' (последняя правка ' + fmtDateTime(i.at) + ')' : '') + '. Файл записан версией ' + i.by + '; ' + ver + '. Проверено ' + fmtDateTime(i.seen) + '.';
    return 'На Диске ключей не было: файл записан версией ' + i.by + (isOld ? ', а она не умеет хранить ключи — обновите iLife на всех устройствах (закройте и откройте приложение)' : '') + '. Ключи уйдут на Диск с устройства, где они введены (' + ver + ').';
}
function initGoogleCard() {
    $('#g-client').addEventListener('change', e => {
        gCfgSave({ clientId: e.target.value.trim() });
        if (googleClientId() && !googleAuthBlockedReason()) loadGis();
        renderGoogleCard();
    });
    $('#g-copy').addEventListener('click', async () => toast((await copyText(location.origin)) ? 'Адрес скопирован' : 'Не удалось скопировать'));
    $('#google-signin').addEventListener('click', signInWithGoogle);
    $('#google-sync').addEventListener('click', syncNowButton);
    $('#g-reconnect').addEventListener('click', reconnectGoogle);
    $('#g-signout').addEventListener('click', signOutGoogle);
    $('#google-auto').addEventListener('change', e => {
        gCfgSave({ auto: e.target.checked });
        toast(e.target.checked ? 'Автосинхронизация включена' : 'Автосинхронизация выключена');
        if (e.target.checked) scheduleCloudSync(300);
        renderGoogleCard();
    });
    $('#google-media').addEventListener('change', e => {
        gCfgSave({ media: e.target.checked });
        toast(e.target.checked ? 'Вложения будут синхронизироваться' : 'Вложения не синхронизируются — только тексты');
        if (e.target.checked) { LS.del('g_media_try'); scheduleCloudSync(300); }
    });
    $('#google-keys').addEventListener('change', e => {
        gCfgSave({ keys: e.target.checked });
        toast(e.target.checked ? 'Ключи будут храниться на вашем Google Диске' : 'Ключи остаются только на этом устройстве (файл на Диске их больше не обновляет)');
        if (e.target.checked) { LS.set('g_dirty', true); scheduleCloudSync(300); }
    });
    // Мое_совсек: «Скачать все фото» и «Очистить кеш» (js/gallery.js)
    $('#sov-dl-all').addEventListener('click', () => { if (typeof GAL !== 'undefined') GAL.photo.downloadAll(); });
    $('#sov-clear').addEventListener('click', () => { if (typeof galClearCacheAll === 'function') galClearCacheAll(); });
    renderGoogleCard();
}

// ---------- Spotify ----------
function renderSpotifyCard() {
    const cfg = spCfg(), on = spotifyConnected();
    $('#sp-client').value = cfg.clientId || '';
    $('#sp-redirect').textContent = spotifyRedirectUri();
    const problem = spotifyRedirectProblem();
    $('#sp-problem').textContent = problem;
    $('#sp-problem').style.color = problem ? 'var(--md-error)' : '';
    $('#sp-badge').textContent = on ? 'Подключён' : 'Не подключён';
    $('#sp-badge').style.background = on ? 'color-mix(in oklab, var(--md-income) 24%, var(--md-container))' : '';
    $('#sp-badge').style.color = on ? 'var(--md-income)' : '';
    $('#sp-state-text').innerHTML = on ? '<b>' + esc(cfg.user ? 'Аккаунт: ' + cfg.user : 'Spotify подключён') + '</b><span class="hint">Кнопка Spotify на странице «Идеи» берёт трек из вашего аккаунта</span>'
        : '<b>Spotify не подключён</b><span class="hint">Вставьте Client ID и нажмите «Подключить»</span>';
    $('#sp-connect').hidden = on; $('#sp-disconnect').hidden = !on;
    $('#sp-connect').disabled = !!problem;
}
function initSpotifyCard() {
    $('#sp-client').addEventListener('change', e => { spSave({ clientId: e.target.value.trim() }); renderSpotifyCard(); });
    $('#sp-connect').addEventListener('click', () => { spSave({ clientId: $('#sp-client').value.trim() }); spotifyLogin(); });
    $('#sp-disconnect').addEventListener('click', async () => { if (await confirmSheet('Отключить Spotify?', 'Токены будут удалены с этого устройства. Сохранённые заметки с треками останутся.', 'Отключить', true)) { spotifyDisconnect(); renderSpotifyCard(); toast('Spotify отключён'); } });
    $('#sp-copy').addEventListener('click', async () => toast((await copyText(spotifyRedirectUri())) ? 'Адрес скопирован' : 'Не удалось скопировать'));
    renderSpotifyCard();
}

// ---------- Темы и шрифт ----------
function renderThemes() {
    $('#theme-grid').innerHTML = PALETTES.map(p => p.hub ? Object.assign(lkPalette(lkTokens()), { name: p.name }) : p).map(p =>
        '<button type="button" class="theme-swatch' + (p.id === settings.theme ? ' is-active' : '') + '" data-theme="' + p.id + '" aria-pressed="' + (p.id === settings.theme) + '">' +
        '<span class="sw-prev" style="background:' + p.surface + '"><span class="sw-pill" style="background:' + p.primary + '"></span>' +
        '<span class="sw-card" style="background:' + p.surfaceContainer + '"><i style="background:' + p.onSurface + '"></i><i style="background:' + p.onSurfaceVariant + '"></i></span>' +
        '<span class="sw-fab" style="background:' + p.tertiaryContainer + '"></span></span>' +
        '<span class="sw-check">' + ic('check') + '</span>' +
        '<span class="nm">' + esc(p.name) + (p.dark ? '<span class="dk">тёмная</span>' : '<span class="dk">светлая</span>') + '</span></button>').join('');
    $('#font-grid').innerHTML = FONTS.map(f => '<button type="button" class="font-card' + (f.id === settings.font ? ' is-active' : '') + '" data-font="' + f.id + '"><b>' + esc(f.name) + '</b><span style="font-family:' + f.stack.replace(/"/g, "'") + '">Аа Әә 123 ₸</span></button>').join('');
}
function initLook() {
    $('#theme-grid').addEventListener('click', e => { const b = e.target.closest('[data-theme]'); if (!b) return; applyTheme(b.dataset.theme); const pl = paletteById(b.dataset.theme); if (pl.font) applyFont(pl.font); else if (settings.font === 'onest') applyFont('google-sans-flex'); saveSettings(); renderThemes(); });
    $('#font-grid').addEventListener('click', e => { const b = e.target.closest('[data-font]'); if (!b) return; applyFont(b.dataset.font); saveSettings(); renderThemes(); });
    const seg = $('#menu-seg');
    if (seg) {
        const paint = () => $$('[data-menu]', seg).forEach(b => { const on = b.dataset.menu === (settings.menu === 'side' ? 'side' : 'bottom'); b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); });
        seg.addEventListener('click', e => { const b = e.target.closest('[data-menu]'); if (!b) return; settings.menu = b.dataset.menu; saveSettings(); applyLayout(); paint(); });
        paint();
    }
    renderThemes();
}

// ---------- Масштаб ----------
function refreshScaleUI() {
    const pct = currentScale();
    const rng = $('#zoom-range'); if (!rng) return;
    if (document.activeElement !== rng) rng.value = pct;
    $('#zoom-val').textContent = pct + '%';
    $('#zoom-mode').textContent = settings.scaleMode === 'auto' ? 'подбирается под экран' : 'задан вручную';
    $('#zoom-auto').classList.toggle('btn-primary', settings.scaleMode === 'auto');
}
function initZoom() {
    const rng = $('#zoom-range');
    rng.min = SCALE_MIN; rng.max = SCALE_MAX; rng.step = 5;
    rng.addEventListener('input', () => { $('#zoom-val').textContent = rng.value + '%'; });
    rng.addEventListener('change', () => setScale(+rng.value, 'manual')); // применяется, когда ползунок отпущен — иначе он «убегает» из-под пальца
    $('#zoom-minus').addEventListener('click', () => setScale(currentScale() - 5, 'manual'));
    $('#zoom-plus').addEventListener('click', () => setScale(currentScale() + 5, 'manual'));
    $('#zoom-100').addEventListener('click', () => setScale(100, 'manual'));
    $('#zoom-auto').addEventListener('click', () => { setScale(0, 'auto'); toast('Масштаб подобран под экран: ' + currentScale() + '%'); });
    refreshScaleUI();
}

// ---------- Профиль ----------
function initProfile() {
    const a = $('#profile-author'); a.value = authorName();
    a.addEventListener('change', () => { settings.author = a.value.trim().slice(0, 30) || 'Александр'; a.value = settings.author; saveSettings(); updateComposerMeta(); renderTodo(); toast('Имя автора: ' + settings.author); });
}

// ---------- Данные: копия и восстановление ----------
const BACKUP_OLD_MS = 30 * 86400000;
// Раз в неделю напоминаем о копии, если она старше месяца (или её не было) и синхронизация с Google не подключена
function backupRemind() {
    const now = Date.now(), at = LS.get('backup_at', 0);
    if (googleInfo().user || now - at < BACKUP_OLD_MS || now - LS.get('backup_nag', 0) < 7 * 86400000) return;
    if (ideas.length + diary.length + todos.length < 10) return;
    LS.set('backup_nag', now);
    toast('Давно не было резервной копии', { action: 'Сохранить', ms: 9000, onAction: backupData });
}
async function renderStorageInfo() {
    let text = 'Идей: ' + ideas.length + ' · дел и покупок: ' + todos.length + ' · фильмов: ' + movies.length + (gallery.length ? ' · фото и GIF: ' + gallery.length : '') + (videos.length ? ' · видео: ' + videos.length : '') + (songs.length ? ' · песен: ' + songs.length : '') + (scripts.length ? ' · сценариев: ' + scripts.length : '') + (dndGames.length ? ' · игр ДНД: ' + dndGames.length : '') + (meds.length ? ' · записей в «Лекарствах»: ' + meds.length : '') + (diary.length ? ' · дней в «Дневнике»: ' + diary.length : '') + (dayplan.length ? ' · дел в «Плане на день»: ' + dayplan.length : '') + (musicFavs.length ? ' · в избранной музыке: ' + musicFavs.length : '');
    try { if (navigator.storage && navigator.storage.estimate) { const e = await navigator.storage.estimate(); if (e && e.usage != null) text += ' · занято на устройстве: ' + fmtBytes(e.usage); } } catch (e) {}
    $('#data-info').textContent = text;
    const at = LS.get('backup_at', 0);
    const bk = LS.get('g_bk_at', 0);
    if ($('#week-bk-info')) $('#week-bk-info').textContent = bk ? 'Последняя недельная копия на Диске: ' + fmtDateTime(bk) + '.' : 'Недельных копий на Диске пока нет.';
    $('#data-last').textContent = at ? 'Последняя копия: ' + fmtDateTime(at) + (Date.now() - at > BACKUP_OLD_MS ? ' — пора сделать новую.' : '.') : 'Копию на этом устройстве ещё не сохраняли.';
}
async function backupData() {
    if (!(await lkAsk())) return;   // в копии есть дневник — при включённом замке спрашиваем код
    const btn = $('#data-backup'); btn.disabled = true;
    try {
        const media = [];
        const galIds = new Set(gallery.map(g => g.id).concat(videos.map(g => g.id), Array.from(gAllSongAudio())));   // фото, видео «Мое_совсек» и аудио песен в копию не входят: они большие и лежат на Google Диске
        for (const id of await BlobDB.ids()) { if (galIds.has(id)) continue; const rec = await BlobDB.get(id); if (rec && (rec.blob || rec.thumb)) media.push({ id: rec.id, name: rec.name, type: rec.type, size: rec.size, data: rec.blob ? await blobToBase64(rec.blob) : null, thumb: rec.thumb ? await blobToBase64(rec.thumb) : null, thumbType: rec.thumb ? rec.thumb.type : null }); }
        const data = await ILBackup.seal(Object.assign(ILBackup.collect(), { media })), pass = ($('#bk-pass') || {}).value || '';
        const text = pass ? await ILBackup.encrypt(JSON.stringify(data), pass) : JSON.stringify(data);
        const blob = new Blob([text], { type: 'application/json' });
        const name = stampName(pass ? 'копия_с_паролем' : 'копия', 'json');
        const res = await deliverFile(blob, name);
        if (res !== 'unsupported') { LS.set('backup_at', Date.now()); renderStorageInfo(); if (ilCloudHold) ILBackup.holdCheck(true); }
        toast(res === 'unsupported' ? 'В этом приложении сохранить файл нельзя — откройте iLife в браузере' : res === 'shared' ? 'Копия готова — выберите, куда её отправить' : 'Копия сохранена: ' + name);
    } catch (e) { console.error(e); toast('Не удалось собрать копию'); } finally { btn.disabled = false; }
}
function b64ToBlob(b64, type) { const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type: type || 'application/octet-stream' }); }
async function restoreData(file) {
    let data;
    try { data = JSON.parse(await file.text()); } catch (e) { toast('Это не файл копии iLife'); return; }
    if (data && data.app === 'iLife-enc') {
        const pass = await bkAskPass(); if (!pass) return;
        try { data = JSON.parse(await ILBackup.decrypt(data, pass)); } catch (e) { toast(e.message); return; }
    }
    return restoreObject(data);
}
// 3.0: сначала проверка, потом снимок нынешних данных, потом новые вложения, и только в конце — замена записей и уборка
let ilRestoring = false;
async function restoreObject(data) {
    const chk = await ILBackup.check(data);
    if (!chk.ok) { toast(chk.why, { ms: 7000 }); return; }
    let media = []; try { media = (data.media || []).map(m => ({ id: m.id, name: m.name, type: m.type, size: m.size, blob: m.data ? b64ToBlob(m.data, m.type) : null, thumb: m.thumb ? b64ToBlob(m.thumb, m.thumbType) : null })); } catch (e) { toast('Вложения в копии повреждены. Данные не изменены'); return; }
    const ok = data.confirmed || await confirmSheet('Заменить данные копией?', 'Идей в копии: ' + data.ideas.length + ', дел и покупок: ' + (data.todos || []).length + ', фильмов: ' + (data.movies || []).length + (data.songs ? ', песен: ' + data.songs.length : '') + (data.scripts ? ', сценариев: ' + data.scripts.length : '') + '. Текущие идеи, дела, фильмы, песни, сценарии и вложения на этом устройстве будут заменены. Файлы песен и фото останутся на месте.', 'Заменить', true);
    if (!ok) return;
    let snap = ''; if (window.MMAccount && MMAccount.hold) MMAccount.hold(true); ilRestoring = true;   // пока записи заменяются, в облако ничего не уходит
    try {
        snap = await ILBackup.snapshot('restore');   // если снимок не получился, восстановление не начинается
        const galIds = new Set(gallery.map(g => g.id).concat(videos.map(g => g.id), Array.from(gAllSongAudio()), (Array.isArray(data.songs) ? data.songs : []).map(x => x && x.audioId).filter(Boolean), Array.isArray(data.meds) ? [] : Array.from(mediaRefs(meds)), Array.isArray(data.diary) ? [] : Array.from(mediaRefs(diary)), Array.from(trashRefs())));   // фото, видео «Мое_совсек» и аудио песен (нынешних и из копии) остаются на месте
        for (const m of media) await BlobDB.put(m);
        const keepIds = new Set(media.map(m => m.id));
        if (!LS.set('restore_pending', { snap, at: Date.now() })) throw Error('нет места для записи');
        ideas = data.ideas; if(Array.isArray(data.ideaProjects)&&typeof ideaProjectsApply==='function')ideaProjectsApply(data.ideaProjects); todos = data.todos || []; prices = data.prices || []; movies = Array.isArray(data.movies) ? data.movies : [];
        for (const k of ['gallery', 'videos']) if (Array.isArray(data[k])) { data[k].forEach(g => galIds.add(g.id)); if (k === 'gallery') gallery = data[k]; else videos = data[k]; LS.set(k, data[k]); }   // 3.0: список фото и видео
        if (Array.isArray(data.songs)) { songs = data.songs; saveSongs(); }
        if (Array.isArray(data.scripts)) { scripts = data.scripts; saveScripts(); }
        if (Array.isArray(data.dnd)) { dndGames = data.dnd; if (!dndGame(dndActiveId)) dndActiveId = ''; saveDnd(); if (typeof dndAfterSync === 'function') dndAfterSync(); }
        if (Array.isArray(data.musicfav)) { musicFavs = data.musicfav; saveMusicFavs(); if (typeof muFavChanged === 'function') muFavChanged(); }
        if (Array.isArray(data.meds)) { meds = data.meds; saveMeds(); if (typeof medsAfterSync === 'function') medsAfterSync(); }   // раздел «Лекарства» (в копиях с 2.2.0)
        if (Array.isArray(data.dayplan)) { dayplan = data.dayplan; saveDayPlan(); renderDayPlan(); }   // «План на день» (с 2.7.0)
        if (Array.isArray(data.chat)) { chatLog = data.chat; saveChat(); renderChat(); }
        if (Array.isArray(data.diary)) { diary = data.diary; saveDiary(); dyAfterSync(); }   // «Дневник» (с 2.7.0)
        if (Array.isArray(data.extra)) { extra = data.extra; saveExtra(); extraAfterSync(); }   // привычки и даты (в копиях с 2.13.0)
        const st = data.settings || {};   // оформление и имя автора
        if (typeof st.author === 'string' && st.author) { settings.author = st.author.slice(0, 30); $('#profile-author').value = authorName(); }
        if (PALETTES.some(p => p.id === st.theme)) applyTheme(st.theme);
        if (FONTS.some(f => f.id === st.font)) applyFont(st.font);
        saveSettings(); renderThemes();
        saveIdeas(); saveTodos(); saveMovies(); IX.clear();
        if (Array.isArray(data.trash)) { trash = trash.concat(data.trash.filter(x => x && !trash.some(y => y.id === x.id))); cloudLocalChanged(); trashSave(); }
        ILBackup.prefsPut(data.prefs); look = lkRead(); applyTheme(settings.theme); applyScale(); cloudLocalChanged(); ILBackup.writeAll();   // время правки ставится после первой записи списка
        await ILStore.flush();
        if (!await ILBackup.stored()) throw Error('на устройстве не хватило места');
        LS.del('restore_pending');
        if (!data.noMedia && !data.local) for (const id of await BlobDB.ids()) if (!galIds.has(id) && !keepIds.has(id)) await BlobDB.del(id);   // старые вложения — только после успешной замены
        homeAfterData();
        renderIdeas(); renderTodo(); renderMovies(); renderSongs(); renderScripts(); renderDraft(); renderStorageInfo();
        toast('Данные восстановлены из копии'); renderBackupCenter(); if (typeof galRefreshIfOpen === 'function') galRefreshIfOpen(); lfRefresh(); return true;
    } catch (e) {
        console.error(e);
        if (!LS.get('restore_pending', null)) { toast('Восстановить не удалось: ' + e.message + '. Записи не изменены', { ms: 8000 }); return; }
        try { await ILBackup.putBack(snap); homeAfterData(); renderIdeas(); renderTodo(); renderMovies(); renderSongs(); renderScripts(); renderBackupCenter(); lfRefresh(); toast('Восстановить не удалось: ' + e.message + '. Прежние записи возвращены', { ms: 9000 }); }
        catch (x) { console.error(x); toast('Восстановить не удалось. Перезапустите iLife: прежние записи вернутся из снимка', { ms: 12000 }); }
    } finally { ilRestoring = false; if (!ILBackup.holdCheck() && window.MMAccount && MMAccount.hold) MMAccount.hold(false); }
}
function initData() {
    $('#data-backup').addEventListener('click', backupData);
    const inp = $('#data-file');
    $('#data-restore').addEventListener('click', () => { inp.value = ''; inp.click(); });
    inp.addEventListener('change', () => { if (inp.files[0]) restoreData(inp.files[0]); });
    renderStorageInfo();
    setTimeout(backupRemind, 6000); initFullBackup();
}

function initSettings() { initGoogleCard(); initSpotifyCard(); initLook(); initZoom(); initProfile(); initData(); }

// ---------- Центр резервных копий (3.0) ----------
function bkAskPass() { return new Promise(res => { const node = document.createElement('div'); node.innerHTML = '<label class="field-label" for="bk-open-pass">Пароль копии</label><input type="password" id="bk-open-pass" autocomplete="off">'; openSheet({ title: 'Копия с паролем', node, actions: [{ label: 'Отмена', value: '' }, { label: 'Открыть', kind: 'primary', onClick: s => { s.close($('#bk-open-pass', node).value); return false; } }], onClose: v => res(v || '') }); }); }
const BK_WHY = r => r === 'auto' ? 'по расписанию' : r === 'manual' ? 'вручную' : r === 'restore' ? 'перед восстановлением' : r.startsWith('update:') ? 'перед обновлением с версии ' + r.slice(7) : r;
async function renderBackupCenter() {
    const host = $('#bk-list'); if (!host) return;
    let list = []; try { list = await ILBackup.list(); } catch (e) { host.innerHTML = '<p class="hint">Снимки на этом устройстве недоступны.</p>'; return; }
    host.innerHTML = list.map(r => '<div class="im-line-btn"><span>' + esc(fmtDateTime(r.at)) + '<small>' + esc(BK_WHY(r.reason) + ' · записей: ' + Object.values(r.counts).reduce((a, b) => a + b, 0) + ' · ' + fmtBytes(r.size)) + '</small></span><span class="btn-group"><button type="button" class="btn" data-bk="check:' + r.id + '">Сверить</button><button type="button" class="btn" data-bk="back:' + r.id + '">Вернуть</button><button type="button" class="icon-btn" data-bk="del:' + r.id + '" aria-label="Удалить снимок">' + ic('close') + '</button></span></div>').join('') || '<p class="hint">Снимков пока нет.</p>';
    const cf = LS.get('conflicts', []), box = $('#bk-conflicts'); box.innerHTML = cf.length ? '<h4 class="data-sub">Разные версии одной записи</h4><p class="hint">Запись изменили на двух устройствах. Показана более новая, вторая сохранена здесь.</p>' + cf.map((c, i) => '<div class="im-line-btn"><span>' + esc(cfName(c.other)) + '<small>' + esc((TRASH_NAMES[c.list] || c.list) + ' · ' + fmtDateTime(c.other.updatedAt || c.at)) + '</small></span><span class="btn-group"><button type="button" class="btn" data-bk="see:' + i + '">Сравнить</button><button type="button" class="btn" data-bk="take:' + i + '">Взять эту</button><button type="button" class="btn" data-bk="drop:' + i + '">Оставить новую</button></span></div>').join('') : '';
}
// Перед откатом: сколько записей новых разделов сохранится, но не будет видно в 2.23.5
function bkRollbackInfo() {
    const N = { food: 'Питание', wellness: 'Самочувствие', wellness_param: 'Самочувствие', med_stock: 'Остатки лекарств', med_skip: 'Пропуски приёма', book: 'Книги', link: 'Связи', mappos: 'Карта связей', idea_rev: 'История идей', daycard: 'Карточки дня', fin_account: 'Счета', fin_product: 'Товары и цены', fin_sub: 'Подписки', fin_budget: 'Бюджеты', fin_goal: 'Цели', fin_save: 'Накопления', project: 'Проекты', fin_cat: 'Категории' }, m = new Map();
    extra.forEach(x => { if (x && !x.deletedAt && N[x.kind]) m.set(N[x.kind], (m.get(N[x.kind]) || 0) + 1); }); const odd = imTx().filter(x => x.type === 'refund' || x.type === 'transfer').length;
    openSheet({ title: 'После возврата на 2.23.5', html: '<p>Все записи останутся на устройстве и в облаке, 2.23.5 их не удаляет и передаёт дальше.</p>' + (m.size ? '<p>Не будут видны, пока вы не вернётесь на 3.0:</p><div class="im-table">' + [...m].map(x => '<div><span>' + esc(x[0]) + '</span><b>' + x[1] + '</b></div>').join('') + '</div>' : '<p>Записей новых разделов нет, видно будет всё.</p>') + (odd ? '<p class="hint">Возвратов и переводов: ' + odd + '. В 2.23.5 они есть в журнале, но в итоги не входят, суммы будут отличаться.</p>' : '') + '<p class="hint">Сначала сохраните полную копию.</p>', actions: [{ label: 'Закрыть' }] });
}
// Сверка после обновления: сколько записей было в снимке, сколько сейчас и всё ли на месте
const BK_LISTS = { gallery: 'Фото', videos: 'Видео', ideas: 'Идеи', todos: 'Покупки и дела', prices: 'Цены', movies: 'Кино', songs: 'Песни', scripts: 'Сценарии', dnd: 'ДНД', musicfav: 'Музыка', meds: 'Лекарства', dayplan: 'Мой день', diary: 'Дневник', extra: 'Финансы, привычки и другое', chat: 'Сообщения', trash: 'Корзина' };
function bkCompareSheet(c) {
    openSheet({ title: c.lost ? 'Не хватает записей: ' + c.lost : 'Все записи на месте', html: '<p>Снимок целый, контрольная сумма совпала.</p>' + (c.lost ? '<div class="im-warn">' + ic('warning') + '<div>Этих записей нет, и вы их не удаляли. Не продолжайте обновление других устройств. Нажмите у снимка «Вернуть».</div></div>' : '') +
        '<div class="im-table"><div><span>Раздел</span><b>было → сейчас</b></div>' + c.rows.map(r => '<div><span>' + esc(BK_LISTS[r.key] || r.key) + (r.removed ? '<small> · удалено вами: ' + r.removed + '</small>' : '') + (r.lost.length ? '<small> · пропало: ' + r.lost.length + '</small>' : '') + '</span><b>' + r.was + ' → ' + r.now + '</b></div>').join('') + '</div><p class="hint">Вложений в записях: ' + c.files + (c.noFile ? '. Не скачано на это устройство: ' + c.noFile + ', они лежат на Google Диске или на другом устройстве' : ', все файлы на месте') + '.</p>', actions: [{ label: 'Закрыть' }] });
}
const cfName = x => String(x.name || x.title || x.text || x.drug || x.category || x.date || 'Запись').slice(0, 90);
function initBackupCenter() {
    const root = $('#data-card'); if (!root) return; const sel = $('#bk-every'); sel.value = LS.get('snap_every', 'day'); sel.onchange = () => LS.set('snap_every', sel.value);
    root.addEventListener('click', async e => {
        const b = e.target.closest('[data-bk]'); if (!b) return; const [act, id] = b.dataset.bk.split(':');
        try {
            if (act === 'rollback') { bkRollbackInfo(); return; }
            if (act === 'new') { await ILBackup.snapshot('manual'); toast('Снимок сделан'); }
            else if (act === 'check') { const r = await ILBackup.check(await ILBackup.read(id)); if (!r.ok) { toast(r.why, { ms: 8000 }); return; } bkCompareSheet(await ILBackup.compare(await ILBackup.read(id))); return; }
            else if (act === 'back') { if (!(await lkAsk())) return; await restoreObject({ ...(await ILBackup.read(id)), local: true, noMedia: true, integrity: undefined }); }
            else if (act === 'del') { if (await confirmSheet('Удалить снимок?', 'Нынешние записи не изменятся.', 'Удалить', true)) await ILBackup.remove(id); }
            else { const cf = LS.get('conflicts', []), c = cf[+id], l = c && G_LISTS.find(x => x.key === c.list); if (!c) return;
                if (act === 'see') { const now = l && l.get().find(x => String(x.id) === String(c.other.id)), f = x => esc(JSON.stringify(x, (k, v) => ['updatedAt', 'html'].includes(k) ? undefined : v, 1) || 'записи уже нет'); openSheet({ title: 'Две версии', html: '<h4 class="opt-h">Сейчас в iLife</h4><pre class="vc-raw">' + f(now) + '</pre><h4 class="opt-h">Вторая версия</h4><pre class="vc-raw">' + f(c.other) + '</pre>', actions: [{ label: 'Закрыть' }] }); return; }
                if (act === 'take' && l) { const list = l.get(), i = list.findIndex(x => String(x.id) === String(c.other.id)), rec = { ...c.other }; l.set(i < 0 ? [...list, rec] : list.map((x, k) => k === i ? rec : x)); cloudLocalChanged(); LS.set(l.key === 'dnd' ? 'dnd_games' : l.key, l.get()); homeAfterData(); }
                LS.set('conflicts', cf.filter((x, i) => i !== +id)); }
        } catch (x) { console.error(x); toast(x.message || 'Не получилось'); } renderBackupCenter();
    });
    renderBackupCenter();
}
