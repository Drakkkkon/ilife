'use strict';
// =====================================================================================================
// iLife 3.0 — ОБЩЕЕ ЯДРО НОВЫХ РАЗДЕЛОВ (без интерфейса, проверяется server/test/life.test.mjs):
// остатки лекарств и пропуски, вложенные папки, сравнение версий текста, хронология, архив копии с вложениями.
// Записи лежат в списке extra под своими kind. 2.23.4 и новее передают незнакомые kind без изменений, поэтому старые
// устройства ничего не теряют: food, wellness, wellness_param, med_stock, med_skip, idea_rev, link, book, mappos.
// =====================================================================================================
(function (root) {
    const dayAdd = (d, n) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10);
    const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
    const norm = s => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();

    // ---------- Лекарства ----------
    function planOn(p, day) {   // то же правило, что в графике приёма (meds-schedule.js → medPlanActiveOn)
        if (!p.from || day < p.from || (p.to && day > p.to)) return false;
        if (p.mode === 'every') return daysBetween(p.from, day) % Math.max(2, +p.every || 2) === 0;
        if (p.mode === 'week') return (p.wd || []).includes((new Date(day).getUTCDay() + 6) % 7);
        return true;
    }
    const taken = (p, day, t) => !!(p.taken && p.taken[day] && p.taken[day].includes(t));
    const perDose = (stock, p) => { const v = stock.per && stock.per[p.id]; return Number.isSafeInteger(v) && v >= 0 ? v : 1000; };
    const samePlans = (stock, plans) => plans.filter(p => p && p.kind === 'plan' && norm(p.drug) === norm(stock.name));
    // Остаток не хранится, а считается: пересчитанное количество минус отмеченные приёмы после пересчёта. Поэтому отметки
    // с двух устройств не вычитаются дважды, а снятая отметка возвращает остаток.
    function stockLeft(stock, plans) {
        const since = stock.day + ' ' + (stock.time || '00:00'); let used = 0;
        samePlans(stock, plans).forEach(p => Object.entries(p.taken || {}).forEach(([d, ts]) => (ts || []).forEach(t => { if (d + ' ' + t > since) used += perDose(stock, p); })));
        return stock.qtyMilli - used;
    }
    // Последний день, на который хватит запаса по графику; null — график закончится раньше запаса или приёмов нет
    function stockUntil(stock, plans, today, limit) {
        let left = stockLeft(stock, plans); const list = samePlans(stock, plans); limit = limit || 400;
        if (left <= 0) return { left, until: '', days: 0, need: true };
        for (let i = 0; i < limit; i++) {
            const d = dayAdd(today, i);
            for (const p of list) if (planOn(p, d)) for (const t of p.times || []) { if (taken(p, d, t)) continue; left -= perDose(stock, p); if (left < 0) return { left: stockLeft(stock, plans), until: dayAdd(d, -1), days: i, need: true }; }
        }
        return { left: stockLeft(stock, plans), until: null, days: null, need: false };
    }
    const stockLow = (stock, plans, today) => { const u = stockUntil(stock, plans, today); return u.need && u.days <= (stock.warn == null ? 5 : stock.warn); };
    const skipId = (plan, day, time) => 'ms_' + plan + '_' + day + '_' + String(time).replace(':', '');
    // Приёмы, время которых прошло, а отметки нет. Окно ожидания — час: недавний приём ещё не «пропущен»
    function missed(plans, skips, today, now, days) {
        const by = new Map(skips.map(s => [s.id, s])), out = [], hh = Math.max(0, +now.slice(0, 2) - 1), edge = String(hh).padStart(2, '0') + now.slice(2);
        for (let i = days - 1; i >= 0; i--) { const d = dayAdd(today, -i); plans.forEach(p => { if (p.kind !== 'plan' || !planOn(p, d)) return; (p.times || []).forEach(t => { if (taken(p, d, t) || (d === today && (+now.slice(0, 2) === 0 || t > edge))) return; out.push({ plan: p, day: d, time: t, skip: by.get(skipId(p.id, d, t)) || null }); }); }); }
        return out.reverse();
    }

    // ---------- Папки: вложенность записана в имени папки через « / » ----------
    // Отдельной сущности нет: idea.project остаётся строкой, поэтому 2.23.x и ChatGPT видят те же папки.
    const SEP = ' / ', MAX_DEPTH = 6;
    const pathOf = name => String(name || '').split(SEP).map(x => x.trim()).filter(Boolean);
    const joinPath = parts => parts.map(x => String(x).trim().replace(/\s+\/\s+/g, '/')).filter(Boolean).join(SEP);
    const inFolder = (project, folder) => { const a = norm(project), b = norm(folder); return a === b || a.startsWith(b + SEP); };
    function tree(names, counts) {
        const rootNode = { name: '', path: '', kids: new Map(), own: 0, total: 0 };
        const put = (name, n) => { let at = rootNode; const parts = pathOf(name); parts.forEach((x, i) => { const k = norm(x); if (!at.kids.has(k)) at.kids.set(k, { name: x, path: joinPath(parts.slice(0, i + 1)), kids: new Map(), own: 0, total: 0 }); at = at.kids.get(k); }); if (at !== rootNode) at.own += n; };
        names.forEach(n => put(n, 0)); (counts || new Map()).forEach((n, name) => put(name, n));
        const sum = n => { n.total = n.own; n.list = [...n.kids.values()].sort((a, b) => a.name.localeCompare(b.name, 'ru')); n.list.forEach(k => { n.total += sum(k); }); return n.total; }; sum(rootNode); return rootNode.list;
    }
    // Новое имя для папки и всего, что внутри. Возвращает функцию «старое имя → новое»
    function moveFolder(names, from, to) {
        const a = pathOf(from), b = pathOf(to); if (!a.length) throw Error('Папка не выбрана'); if (!b.length) throw Error('Укажите название');
        if (norm(from) !== norm(to) && inFolder(to, from)) throw Error('Нельзя вложить папку саму в себя');
        const depth = Math.max(0, ...names.filter(n => inFolder(n, from)).map(n => pathOf(n).length - a.length)); if (b.length + depth > MAX_DEPTH) throw Error('Не больше ' + MAX_DEPTH + ' уровней');
        const map = n => inFolder(n, from) ? joinPath([...b, ...pathOf(n).slice(a.length)]) : n;
        if (names.some(n => inFolder(n, from) && map(n).length > 160)) throw Error('Слишком длинное имя: вместе с папками не больше 160 знаков'); return map;
    }

    // ---------- Сравнение двух текстов по словам ----------
    function diff(a, b) {
        const cut = s => String(s || '').match(/\s+|[^\s]+/g) || [], A = cut(a), B = cut(b);
        let s = 0; while (s < A.length && s < B.length && A[s] === B[s]) s++; let e = 0; while (e < A.length - s && e < B.length - s && A[A.length - 1 - e] === B[B.length - 1 - e]) e++;
        const x = A.slice(s, A.length - e), y = B.slice(s, B.length - e), out = []; const add = (t, v) => { if (!v) return; const l = out[out.length - 1]; if (l && l[0] === t) l[1] += v; else out.push([t, v]); };
        add('=', A.slice(0, s).join(''));
        if (x.length * y.length > 4e6) { add('-', x.join('')); add('+', y.join('')); }
        else {
            const w = y.length + 1, L = new Uint32Array((x.length + 1) * w); for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) L[i * w + j] = x[i] === y[j] ? L[(i + 1) * w + j + 1] + 1 : Math.max(L[(i + 1) * w + j], L[i * w + j + 1]);
            let i = 0, j = 0; while (i < x.length && j < y.length) { if (x[i] === y[j]) { add('=', x[i]); i++; j++; } else if (L[(i + 1) * w + j] >= L[i * w + j + 1]) add('-', x[i++]); else add('+', y[j++]); }
            add('-', x.slice(i).join('')); add('+', y.slice(j).join(''));
        }
        add('=', e ? A.slice(A.length - e).join('') : ''); return out;
    }

    // ---------- Связи ----------
    const refKey = r => [r.t, r.game || '', r.id].join(':');
    const linkId = (a, b) => 'ln_' + [refKey(a), refKey(b)].sort().join('__').replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 220);
    const linksOf = (links, ref) => { const k = refKey(ref); return links.filter(l => l.a && l.b && (refKey(l.a) === k || refKey(l.b) === k)).map(l => ({ link: l, other: refKey(l.a) === k ? l.b : l.a })); };

    // ---------- Сравнение цен между магазинами ----------
    // Берётся последняя цена в каждом магазине за выбранный срок, за сопоставимую единицу (кг, л, шт), поэтому разные упаковки сравнимы.
    function shopPrices(M, list, products, since) {
        const R = M.resolver(products), goods = new Map(), own = new Map(products.map(p => [p.id, p]));
        list.forEach(r => { if (r.type !== 'expense' || !r.shop || r.date < since) return; (r.items || []).forEach(i => { const p = i.productId && R.root(i.productId); if (!p) return; const u = M.unitPrice(i, own.get(i.productId) || p); if (!u || !u.minor) return; const k = p.id + '|' + u.unit; if (!goods.has(k)) goods.set(k, { id: p.id, name: p.name, per: u.unit, shops: new Map(), last: '' }); const g = goods.get(k), sk = M.norm(r.shop), was = g.shops.get(sk); if (!was || was.date <= r.date) g.shops.set(sk, { shop: r.shop, date: r.date, minor: u.minor, n: (was ? was.n : 0) + 1 }); else was.n++; if (r.date > g.last) g.last = r.date; }); });
        return [...goods.values()].map(g => { const s = [...g.shops.values()].sort((a, b) => a.minor - b.minor || b.date.localeCompare(a.date)); return { ...g, shops: s, best: s[0], worst: s[s.length - 1], spreadPct: s.length > 1 && s[0].minor ? (s[s.length - 1].minor - s[0].minor) / s[0].minor * 100 : 0 }; }).sort((a, b) => b.spreadPct - a.spreadPct || b.last.localeCompare(a.last));
    }
    // Корзина: сравниваются только товары, у которых известна цена во всех выбранных магазинах
    function basket(goods, shops, norm2) {
        const common = goods.filter(g => shops.every(s => g.shops.some(x => norm2(x.shop) === norm2(s))));
        return { count: common.length, goods: common, rows: shops.map(s => ({ shop: s, minor: common.reduce((n, g) => n + g.shops.find(x => norm2(x.shop) === norm2(s)).minor, 0) })).sort((a, b) => a.minor - b.minor) };
    }

    // ---------- ZIP без сжатия: части остаются ссылками на файлы, в память целиком ничего не читается ----------
    const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
    const crcStep = (crc, u) => { for (let i = 0; i < u.length; i++) crc = CRC[(crc ^ u[i]) & 255] ^ (crc >>> 8); return crc >>> 0; };
    const CHUNK = 4 * 1048576;
    async function scan(blob, onBytes) { let crc = 0xFFFFFFFF; for (let p = 0; p < blob.size; p += CHUNK) { const u = new Uint8Array(await blob.slice(p, p + CHUNK).arrayBuffer()); crc = crcStep(crc, u); if (onBytes) onBytes(u.length, u); } return (crc ^ 0xFFFFFFFF) >>> 0; }
    const LE = (n, v) => { const u = new Uint8Array(n); for (let i = 0; i < n; i++) { u[i] = v % 256; v = Math.floor(v / 256); } return u; };
    const ZIP_MAX = 4e9;
    async function zip(files, onBytes) {
        const enc = new TextEncoder(), parts = [], cen = []; let pos = 0;
        for (const f of files) {
            const name = enc.encode(f.name), crc = await scan(f.blob, onBytes); if (pos + f.blob.size > ZIP_MAX || files.length > 65000) throw Error('Архив больше 4 ГБ');
            const lh = [LE(4, 0x04034b50), LE(2, 20), LE(2, 0x0800), LE(2, 0), LE(2, 0), LE(2, 0x21), LE(4, crc), LE(4, f.blob.size), LE(4, f.blob.size), LE(2, name.length), LE(2, 0), name];
            parts.push(...lh, f.blob); cen.push([LE(4, 0x02014b50), LE(2, 20), LE(2, 20), LE(2, 0x0800), LE(2, 0), LE(2, 0), LE(2, 0x21), LE(4, crc), LE(4, f.blob.size), LE(4, f.blob.size), LE(2, name.length), LE(2, 0), LE(2, 0), LE(2, 0), LE(2, 0), LE(4, 0), LE(4, pos), name]); pos += 30 + name.length + f.blob.size;
        }
        const size = cen.reduce((n, c) => n + 46 + c[17].length, 0); cen.forEach(c => parts.push(...c));
        parts.push(LE(4, 0x06054b50), LE(2, 0), LE(2, 0), LE(2, cen.length), LE(2, cen.length), LE(4, size), LE(4, pos), LE(2, 0)); return new Blob(parts, { type: 'application/zip' });
    }
    async function unzip(blob) {
        const bad = () => Error('Архив повреждён или скачан не полностью'), at = async (p, n) => new DataView(await blob.slice(p, p + n).arrayBuffer());
        const tailLen = Math.min(blob.size, 65557), tail = await at(blob.size - tailLen, tailLen); let e = -1; for (let i = tailLen - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { e = i; break; } if (e < 0) throw bad();
        const n = tail.getUint16(e + 10, true), size = tail.getUint32(e + 12, true), off = tail.getUint32(e + 16, true); if (off + size > blob.size) throw bad();
        const c = await at(off, size), dec = new TextDecoder(), out = new Map(); let p = 0;
        for (let i = 0; i < n; i++) {
            if (p + 46 > size || c.getUint32(p, true) !== 0x02014b50) throw bad(); const method = c.getUint16(p + 10, true), crc = c.getUint32(p + 16, true), len = c.getUint32(p + 24, true), nl = c.getUint16(p + 28, true), xl = c.getUint16(p + 30, true), cl = c.getUint16(p + 32, true), lo = c.getUint32(p + 42, true), name = dec.decode(new Uint8Array(c.buffer, p + 46, nl)); if (method !== 0) throw Error('Архив пересжат другой программой. Нужен исходный файл копии');
            const l = await at(lo, 30); if (l.byteLength < 30 || l.getUint32(0, true) !== 0x04034b50) throw bad(); const start = lo + 30 + l.getUint16(26, true) + l.getUint16(28, true); if (start + len > off) throw bad();
            out.set(name, { name, crc, size: len, blob: type => blob.slice(start, start + len, type || '') }); p += 46 + nl + xl + cl;
        }
        return out;
    }
    const checkEntry = async (f, onBytes) => await scan(f.blob(), onBytes) === f.crc;

    // ---------- Близость смысла ----------
    function cosine(a, b) { let s = 0, x = 0, y = 0; const n = Math.min(a.length, b.length); for (let i = 0; i < n; i++) { s += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; } return x && y ? s / Math.sqrt(x * y) : 0; }

    const api = { dayAdd, daysBetween, norm, planOn, taken, stockLeft, stockUntil, stockLow, samePlans, skipId, missed, SEP, MAX_DEPTH, pathOf, joinPath, inFolder, tree, moveFolder, diff, refKey, linkId, linksOf, shopPrices, basket, zip, unzip, checkEntry, scan, cosine };
    if (typeof module === 'object' && module.exports) module.exports = api; else root.ILLife = api;
})(typeof globalThis === 'object' ? globalThis : this);
