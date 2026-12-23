'use strict';
// =====================================================================================================
// iLife 2.23.5 — ХРАНИЛИЩЕ, СОВМЕСТИМОЕ С 3.0. Когда список extra (финансы, привычки, даты) большой, iLife 3.0 переносит
// старые операции в IndexedDB («ilife-store»). Эта часть — точная копия ILStore из 3.0: после отката с 3.0 все операции
// остаются видны и изменяемы. Пока список небольшой, всё лежит в localStorage, как раньше.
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
    function split(list) {
        const json = list.map(x => JSON.stringify(x)); let total = json.reduce((n, s) => n + (s ? s.length + 1 : 0), 0);
        const cold = [];
        if (total > LIMIT) {
            const order = list.map((x, i) => i).filter(i => movable(list[i])).sort((a, b) => String(list[a].date).localeCompare(String(list[b].date)));
            for (const i of order) { if (total <= LIMIT) break; cold.push(i); total -= json[i].length + 1; }
        }
        return { json, cold };
    }
    function writeMark() { const m = { n: known.size, del: [...dels] }; if (m.n || m.del.length) rawSet.call(LS, 'extra_cold', m); else LS.del('extra_cold'); }
    function setExtra(list) {
        if (!Array.isArray(list)) return rawSet.call(LS, 'extra', list);
        last = list; const my = ++gen, { json, cold } = split(list), coldSet = new Set(cold), put = [], hot = [], alive = new Set();
        for (let i = 0; i < list.length; i++) {
            if (!list[i]) continue;
            if (!coldSet.has(i)) { hot.push(json[i]); continue; }
            const id = String(list[i].id), h = hash(json[i]); alive.add(id);
            if (known.get(id) !== h) { put.push([id, h, list[i]]); hot.push(json[i]); }   // ещё не подтверждена — держим и здесь
        }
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
    LS.set = function (key, val) { return key === 'extra' ? setExtra(val) : rawSet.call(LS, key, val); };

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
    const flush = async () => { let c; do { c = chain; await c; } while (c !== chain); };
    return { hydrate, flush, tx, split, info: () => ({ cold: known.size, failed, limit: LIMIT }) };
})();

// ---------- Откат с 3.0: что сохранено, но здесь не показывается ----------
// Записи новых разделов 2.23.5 хранит и передаёт без изменений, но страниц для них в ней нет. Молчать об этом нельзя.
const IL3_KINDS = { food: 'питание', wellness: 'самочувствие', wellness_param: 'самочувствие', med_stock: 'остатки лекарств', med_skip: 'пропуски приёма', book: 'книги', link: 'связи', mappos: 'карта связей', idea_rev: 'история идей', daycard: 'карточки дня', fin_account: 'счета', fin_product: 'товары и цены', fin_sub: 'подписки', fin_budget: 'бюджеты', fin_goal: 'цели', fin_cat: 'категории' };
function il3Hidden() {
    const m = new Map(); let odd = 0;
    extra.forEach(x => { if (!x || x.deletedAt) return; const n = IL3_KINDS[x.kind]; if (n) m.set(n, (m.get(n) || 0) + 1); else if (x.kind === 'finance_tx' && (x.type === 'refund' || x.type === 'transfer')) odd++; });
    return { list: [...m], n: [...m.values()].reduce((a, b) => a + b, 0), odd };
}
function il3Notice() {
    const h = il3Hidden(), key = h.n + '/' + h.odd; if (!h.n && !h.odd || LS.get('il3_seen', '') === key || $('#il3-note')) return;
    const box = document.createElement('div'); box.id = 'il3-note'; box.setAttribute('role', 'status'); box.style.cssText = 'margin:0 0 1rem;padding:1rem;border-radius:.75rem;border:1px solid var(--md-outline-variant);background:var(--md-container);color:var(--md-on-surface);font-size:.92rem;line-height:1.45';
    box.innerHTML = '<b>Здесь видны не все записи iLife 3.0</b><p style="margin:.35rem 0">' + (h.n ? 'Сохранены, но в версии ' + esc(APP_VERSION) + ' для них нет страниц: ' + h.list.map(x => esc(x[0]) + ' — ' + x[1]).join(', ') + '. ' : '') + (h.odd ? 'Возвратов и переводов: ' + h.odd + '. Они есть в журнале финансов, но в итоги этой версии не входят, поэтому суммы отличаются от iLife 3.0. ' : '') + 'Ничего не удалено: после возвращения на 3.0 всё появится снова.</p><button type="button" class="btn">Понятно</button>';
    box.querySelector('button').onclick = () => { LS.set('il3_seen', key); box.remove(); }; const main = $('main'); if (main) main.prepend(box);
}
