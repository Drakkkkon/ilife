'use strict';
// =====================================================================================================
// iLife 3.0 — БЕЗОПАСНОЕ ХРАНИЛИЩЕ И РЕЗЕРВНЫЕ СНИМКИ.
// 1) Список extra (финансы, привычки, даты) раньше целиком лежал в localStorage, а там всего около 5 млн символов
//    на всё приложение. Пока список небольшой, он хранится как раньше — откат на 2.23 видит всё. Когда он больше
//    порога, самые старые финансовые операции переезжают в IndexedDB («ilife-store»). В памяти список всегда полный.
//    Правило: строка уходит из localStorage только после того, как IndexedDB подтвердила её запись.
// 2) Снимки записей: перед обновлением версии, перед восстановлением и по расписанию. Сжаты, с контрольной суммой.
// =====================================================================================================
const ILStore = (function () {
    const LIMIT = 1500000;                 // символов JSON, которые остаются в localStorage
    const rawGet = LS.get, rawSet = LS.set;
    let dbp = null, chain = Promise.resolve(), hydrated = false, gen = 0, last = null, failed = false;
    const known = new Map();               // id → отпечаток строки, подтверждённой в IndexedDB
    let dels = new Set();                  // удалённые, но ещё не убранные из IndexedDB
    const hash = s => { let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a, 33) ^ c; b = Math.imul(b, 31) + c | 0; } return (a >>> 0).toString(36) + (b >>> 0).toString(36) + s.length; };
    // finance_tx — операции; idea_rev — прежние тексты идей. Остальные виды записей всегда остаются в localStorage
    const movable = x => x && x.id && (x.kind === 'finance_tx' || x.kind === 'idea_rev');

    function open() {
        if (dbp) return dbp;
        dbp = new Promise((res, rej) => {
            const r = indexedDB.open('ilife-store', 1);
            r.onupgradeneeded = () => { r.result.createObjectStore('rows', { keyPath: 'id' }); r.result.createObjectStore('snapshots', { keyPath: 'id' }); };
            r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); r.onblocked = () => rej(Error('blocked'));
        });
        dbp.catch(() => { dbp = null; });
        return dbp;
    }
    function tx(store, mode, fn) {
        return open().then(db => new Promise((res, rej) => {
            const t = db.transaction(store, mode); let r;
            try { r = fn(t.objectStore(store)); } catch (e) { t.abort(); rej(e); return; }
            t.oncomplete = () => res(r && 'result' in r ? r.result : undefined);
            t.onerror = t.onabort = () => rej(t.error || Error('Запись отменена'));
        }));
    }
    // Что остаётся в localStorage, а что переезжает
    // memo — результат предыдущей записи того же списка внутри одного действия (financeCommit): строки, которые с тех пор не трогали, заново не собираются
    function split(list, memo, touched) {
        const same = i => memo && memo.items && memo.items[i] === list[i] && list[i] && !touched.has(list[i]);
        const json = list.map((x, i) => same(i) ? memo.json[i] : JSON.stringify(x)); let total = json.reduce((n, s) => n + (s ? s.length + 1 : 0), 0);
        const cold = [];
        if (total > LIMIT) {
            // даты вида 2026-12-28 сравниваются как строки: localeCompare даёт тот же порядок, но на 100 000 операций в десятки раз медленнее
            const key = list.map(x => x ? String(x.date) : ''), order = list.map((x, i) => i).filter(i => movable(list[i])).sort((a, b) => key[a] < key[b] ? -1 : key[a] > key[b] ? 1 : 0);
            for (const i of order) { if (total <= LIMIT) break; cold.push(i); total -= json[i].length + 1; }
        }
        return { json, cold, same };
    }
    function writeMark() { const m = { n: known.size, del: [...dels] }; if (m.n || m.del.length) rawSet.call(LS, 'extra_cold', m); else LS.del('extra_cold'); }
    function setExtra(list, memo, touched) {
        if (!Array.isArray(list)) return rawSet.call(LS, 'extra', list);
        last = list; const my = ++gen, { json, cold, same } = split(list, memo, touched || new Set()), hashes = new Array(list.length), coldSet = new Set(cold), put = [], hot = [], alive = new Set();
        for (let i = 0; i < list.length; i++) {
            if (!list[i]) continue;
            if (!coldSet.has(i)) { hot.push(json[i]); continue; }
            const id = String(list[i].id), h = hashes[i] = same(i) && memo.hashes[i] || hash(json[i]); alive.add(id);
            if (known.get(id) !== h) { put.push([id, h, list[i]]); hot.push(json[i]); }   // ещё не подтверждена — держим и здесь
        }
        if (memo) { memo.items = list.slice(); memo.json = json; memo.hashes = hashes; }
        // до загрузки старой части удалять из неё нельзя: мы ещё не знаем, что в ней есть
        const gone = hydrated ? [...known.keys()].filter(id => !alive.has(id)) : [];
        const ids = gone.length ? new Set(list.map(x => x && String(x.id))) : null;
        gone.forEach(id => { if (!ids.has(id)) dels.add(id); });
        let ok = true;
        try { localStorage.setItem('ilife_extra', '[' + hot.join(',') + ']'); } catch (e) { ok = false; }
        if (dels.size) writeMark();
        if (put.length || gone.length) {
            chain = chain.then(() => tx('rows', 'readwrite', s => { put.forEach(p => s.put(p[2])); gone.forEach(id => s.delete(id)); })).then(() => {
                put.forEach(p => known.set(p[0], p[1])); gone.forEach(id => { known.delete(id); dels.delete(id); });
                writeMark(); failed = false;
                if (put.length && my === gen) setExtra(last);   // теперь подтверждённое можно убрать из localStorage
            }).catch(e => { failed = true; console.warn('ilife-store', e); if (!ok) toast('Память устройства заполнена. Сохраните копию в «Настройках»'); });
        }
        if (!ok && !put.length) toast('Не хватило места в памяти браузера — сохранить не удалось');
        return ok || put.length > 0;
    }
    LS.set = function (key, val, memo, touched) { return key === 'extra' ? setExtra(val, memo, touched) : rawSet.call(LS, key, val); };

    // Вызывается один раз в начале запуска, до синхронизации
    async function hydrate(list) {
        const mark = rawGet.call(LS, 'extra_cold', null);
        if (!mark) { hydrated = true; return list; }
        try {
            const rows = await tx('rows', 'readonly', s => s.getAll());
            dels = new Set(mark.del || []);
            const map = new Map(list.filter(x => x && x.id).map(x => [String(x.id), x]));
            for (const r of rows) {
                const id = String(r.id); if (dels.has(id)) { known.set(id, ''); continue; }
                known.set(id, hash(JSON.stringify(r)));
                const cur = map.get(id); if (!cur || (Number(r.updatedAt) || 0) > (Number(cur.updatedAt) || 0)) map.set(id, r);
            }
            hydrated = true;
            if (rows.length - dels.size < (mark.n || 0) - dels.size) toast('Часть старых операций не прочиталась. Не очищайте данные, сделайте синхронизацию', { ms: 9000 });
            return [...map.values()];
        } catch (e) {
            failed = true; console.error('ilife-store', e);
            toast('Старые финансовые операции сейчас недоступны. Перезапустите iLife, ничего не удаляя', { ms: 9000 });
            return list;
        }
    }
    // Все ли записи действительно лежат на устройстве: hot — в localStorage, cold — в IndexedDB
    async function verify(list) {
        let hot; try { hot = JSON.parse(localStorage.getItem('ilife_extra') || '[]'); } catch (e) { return false; }
        const have = new Map(hot.filter(x => x && x.id).map(x => [String(x.id), JSON.stringify(x)]));
        if (known.size) for (const r of await tx('rows', 'readonly', s => s.getAll())) if (!dels.has(String(r.id)) && !have.has(String(r.id))) have.set(String(r.id), JSON.stringify(r));
        const want = list.filter(x => x && x.id);
        return want.every(x => have.get(String(x.id)) === JSON.stringify(x)) && new Set(want.map(x => String(x.id))).size === have.size;
    }
    const flush = async () => { let c; do { c = chain; await c; } while (c !== chain); };
    return { hydrate, flush, verify, tx, split, info: () => ({ cold: known.size, failed, limit: LIMIT }) };
})();

// ---------- Резервные копии: общий формат, контрольная сумма, шифрование ----------
let ilCloudHold = '';   // непустая строка — причина, по которой обмен с облаком остановлен
const ILBackup = (function () {
    const LISTS = ['gallery', 'videos', 'ideas', 'todos', 'prices', 'movies', 'songs', 'scripts', 'dnd', 'musicfav', 'meds', 'dayplan', 'diary', 'extra', 'chat', 'trash'];
    const enc = new TextEncoder(), dec = new TextDecoder();
    const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
    const sha = async s => hex(await crypto.subtle.digest('SHA-256', typeof s === 'string' ? enc.encode(s) : s));
    const pipe = async (blob, T) => new Response(blob.stream().pipeThrough(T)).blob();
    const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); };
    const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

    // Настройки разделов, которые входят в копию. Только из этого списка: пароли, ключи, токены и код замка в копию не попадают
    const PREFS = ['look', 'look_presets', 'nav_tree', 'idea_cats', 'menu', 'med_notify', 'dp_notify', 'sub_notify', 'snap_every', 'search_off', 'timeline_off', 'pm_show', 'cmp_shops', 'im_wall', 'im_color', 'work_ui', 'proj_ui', 'ideas_ui', 'movie_ui', 'sc_ui', 'mood_tab', 'mood_zoom', 'dnd_cfg', 'dnd_views', 'dnd_ui', 'sem_secs', 'unified_menu', 'unified_home', 'unified_project_map', 'dashboard_expanded', 'bridge_term', 'collapsed', 'wk_last_rate', 'yt_mode', 'conflicts'];
    const prefsGet = () => Object.fromEntries(PREFS.map(k => [k, LS.get(k, undefined)]).filter(x => x[1] !== undefined));
    const prefsPut = p => { if (p && typeof p === 'object') PREFS.forEach(k => { if (k in p) LS.set(k, p[k]); }); };
    // Записи без файлов и без ключей доступа
    function collect() {
        const safe = Object.assign({}, settings);
        return { app: 'iLife', version: APP_VERSION, exportedAt: new Date().toISOString(), settings: safe, gallery, videos, ideas, ideaProjects: typeof ideaProjectNames === 'function' ? ideaProjectNames() : [], todos, prices, movies, songs, scripts, dnd: dndGames, musicfav: musicFavs, meds, dayplan, diary, extra, chat: chatLog, trash, prefs: prefsGet() };
    }
    const counts = d => Object.fromEntries(LISTS.map(k => [k, Array.isArray(d[k]) ? d[k].length : 0]));
    // Контрольная сумма считается по самим данным, поэтому её можно проверить и после пересохранения файла
    async function seal(d) { const x = Object.assign({}, d); delete x.integrity; return Object.assign(x, { integrity: { alg: 'SHA-256', value: await sha(JSON.stringify(x)), counts: counts(x) } }); }
    async function check(d) {
        if (!d || d.app !== 'iLife' || !Array.isArray(d.ideas)) return { ok: false, why: 'Это не файл копии iLife' };
        for (const k of LISTS) if (d[k] !== undefined && !Array.isArray(d[k])) return { ok: false, why: 'Повреждён список «' + k + '»' };
        if (!d.integrity) return { ok: true, old: true, counts: counts(d) };
        const x = Object.assign({}, d); delete x.integrity;
        return await sha(JSON.stringify(x)) === d.integrity.value ? { ok: true, counts: counts(d) } : { ok: false, why: 'Файл копии повреждён: контрольная сумма не совпала' };
    }
    async function key(pass, salt) {
        const k = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']);
        return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 310000 }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    }
    async function encrypt(text, pass) {
        const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
        const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(pass, salt), enc.encode(text)));
        return JSON.stringify({ app: 'iLife-enc', v: 1, kdf: 'PBKDF2-SHA256-310000', salt: b64(salt), iv: b64(iv), data: b64(data) });
    }
    async function decrypt(o, pass) {
        try { return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(o.iv) }, await key(pass, unb64(o.salt)), unb64(o.data))); } catch (e) { throw Error('Неверный пароль или файл повреждён'); }
    }
    // Снимки на этом устройстве
    async function snapshot(reason) {
        const d = await seal(collect()), json = JSON.stringify(d), at = Date.now();
        const gz = await pipe(new Blob([json]), new CompressionStream('gzip'));
        await ILStore.tx('snapshots', 'readwrite', s => s.put({ id: 'sn' + at, at, reason, version: d.version, raw: json.length, size: gz.size, sha: d.integrity.value, counts: d.integrity.counts, blob: gz, gmeta: LS.get('g_meta', null) }));
        const back = await check(await read('sn' + at)); if (!back.ok) { await remove('sn' + at); throw Error('Снимок записан с ошибкой'); }   // снимок, который не читается, хуже, чем его отсутствие
        const all = await list(), pinned = r => /^(update|restore)/.test(r.reason);
        const old = all.filter(r => !pinned(r)).slice(10).concat(all.filter(pinned).slice(5));   // обычных храним 10, «перед обновлением» — 5
        for (const r of old) await remove(r.id);
        return 'sn' + at;
    }
    async function list() { return ((await ILStore.tx('snapshots', 'readonly', s => s.getAll())) || []).sort((a, b) => b.at - a.at); }
    async function read(id) {
        const r = await ILStore.tx('snapshots', 'readonly', s => s.get(id)); if (!r) throw Error('Снимок не найден');
        return JSON.parse(await (await pipe(r.blob, new DecompressionStream('gzip'))).text());
    }
    const remove = id => ILStore.tx('snapshots', 'readwrite', s => s.delete(id));
    // ---- Восстановление «всё или ничего» ----
    // Перед заменой записей ставится отметка со ссылкой на снимок прежних данных. Снимается она только после проверки, что новые
    // записи легли на устройство целиком. Если питание пропало или кончилось место, прежние записи возвращаются сами.
    const KEYS = { dnd: 'dnd_games' }, SETTERS = { gallery: v => { gallery = v; }, videos: v => { videos = v; }, ideas: v => { ideas = v; }, todos: v => { todos = v; }, prices: v => { prices = v; }, movies: v => { movies = v; }, songs: v => { songs = v; }, scripts: v => { scripts = v; }, dnd: v => { dndGames = v; }, musicfav: v => { musicFavs = v; }, meds: v => { meds = v; }, dayplan: v => { dayplan = v; }, diary: v => { diary = v; }, extra: v => { extra = v; }, chat: v => { chatLog = v; }, trash: v => { trash = v; } };
    const now = () => ({ gallery, videos, ideas, todos, prices, movies, songs, scripts, dnd: dndGames, musicfav: musicFavs, meds, dayplan, diary, extra, chat: chatLog, trash });
    const writeAll = () => { const c = now(); LISTS.forEach(k => LS.set(KEYS[k] || k, c[k])); };
    async function stored() {
        const c = now(); if (ILStore.info().failed) return false;
        for (const k of LISTS) if (k !== 'extra' && JSON.stringify(LS.get(KEYS[k] || k, [])) !== JSON.stringify(c[k])) return false;
        return ILStore.verify(extra);
    }
    async function putBack(id) {
        const d = await read(id), chk = await check(d); if (!chk.ok) throw Error(chk.why);
        const rec = await ILStore.tx('snapshots', 'readonly', s => s.get(id));
        LISTS.forEach(k => { if (k !== 'extra') LS.del(KEYS[k] || k); });   // сначала освободить место, потом записать
        const bad = []; for (const k of LISTS) { SETTERS[k](d[k] || []); if (LS.set(KEYS[k] || k, d[k] || []) === false) bad.push(k); }
        if (Array.isArray(d.ideaProjects)) LS.set('idea_projects', d.ideaProjects);
        if (d.settings) Object.assign(settings, d.settings); LS.set('settings', settings); prefsPut(d.prefs);
        if (rec && rec.gmeta) LS.set('g_meta', rec.gmeta); else LS.del('g_meta');
        await ILStore.flush(); if (bad.length || !await stored()) throw Error('Прежние записи вернулись не полностью');
        if (typeof gBaseline !== 'undefined' && gBaseline) gInitBaseline();
        LS.del('restore_pending');
    }
    // При запуске: прошлое восстановление оборвалось
    async function recover() {
        const p = LS.get('restore_pending', null); if (!p || !p.snap) return false;
        await putBack(p.snap); setTimeout(() => toast('Восстановление прервалось. Возвращены прежние записи, можно повторить', { ms: 9000 }), 2500); return true;
    }
    // Перед первым запуском новой версии и по расписанию
    async function onStart() {
        const seen = LS.get('version_seen', ''), had = ideas.length + todos.length + diary.length + dayplan.length + extra.length + meds.length + movies.length + scripts.length + dndGames.length + songs.length;
        if (seen !== APP_VERSION) {
            if (had) await snapshot('update:' + (seen || 'до 3.0'));   // если снимок не удался, версия не отмечается и попытка повторится
            LS.set('version_seen', APP_VERSION); LS.set('snap_at', Date.now()); return;
        }
        const every = { day: 1, week: 7 }[LS.get('snap_every', 'day')];
        if (every && had && Date.now() - LS.get('snap_at', 0) > every * 86400000) { await snapshot('auto'); LS.set('snap_at', Date.now()); }
    }
    // Облако ждёт, пока на устройстве нет надёжной точки возврата: снимок перед обновлением не удался или прошлое восстановление не закончено
    function holdCheck(saved) {
        if (saved && !LS.get('restore_pending', null)) LS.set('version_seen', APP_VERSION);
        const had = LISTS.some(k => (now()[k] || []).length), was = ilCloudHold;
        ilCloudHold = LS.get('restore_pending', null) ? 'Прошлое восстановление не закончилось, поэтому обмен с облаком остановлен. Верните снимок «перед восстановлением».'
            : had && !saved && LS.get('version_seen', '') !== APP_VERSION ? 'Снимок записей перед обновлением не получился, поэтому обмен с облаком остановлен. Сохраните полную копию, и он продолжится.' : '';
        if (window.MMAccount && MMAccount.hold && (was || ilCloudHold)) MMAccount.hold(!!ilCloudHold);
        if (was !== ilCloudHold && typeof renderSyncGuard === 'function') renderSyncGuard();
        return ilCloudHold;
    }
    // Сверка снимка с нынешними записями: чего не хватает, если вычесть удалённое владельцем и перенесённое из покупок в «Мой день»
    async function compare(d) {
        const cur = now(), dels = (LS.get('g_meta', {}) || {}).deleted || {}, everywhere = new Set(LISTS.flatMap(k => (cur[k] || []).map(x => x && String(x.id)))), rows = [];
        for (const k of LISTS) {
            const was = (d[k] || []).filter(x => x && x.id), have = new Set((cur[k] || []).map(x => x && String(x.id)));
            const gone = was.filter(x => !have.has(String(x.id))), removed = gone.filter(x => (dels[k] || {})[x.id] || k === 'trash'), lost = gone.filter(x => !removed.includes(x) && !everywhere.has(String(x.id)));
            if (was.length || have.size) rows.push({ key: k, was: was.length, now: have.size, removed: removed.length, lost: lost.map(x => String(x.id)) });
        }
        const refs = [...gAllMediaRefs()], ids = new Set(await BlobDB.ids());
        return { rows, lost: rows.reduce((n, r) => n + r.lost.length, 0), files: refs.length, noFile: refs.filter(id => !ids.has(id)).length };
    }
    return { holdCheck, compare, LISTS, collect, counts, seal, check, encrypt, decrypt, snapshot, list, read, remove, onStart, sha, prefsPut, writeAll, stored, putBack, recover };
})();
