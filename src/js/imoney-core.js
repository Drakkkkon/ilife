'use strict';
// =====================================================================================================
// iLife 3.0 — iMoney: РАСЧЁТЫ (без интерфейса, проверяются тестами server/test/imoney.test.mjs).
// Деньги — целые тиыны (1 ₸ = 100). Количество — целые тысячные доли (0,525 кг = 525). Умножение — через BigInt,
// поэтому суммы не теряют копейки. Данные — записи списка extra: finance_tx (операции, как в 2.21+),
// fin_account, fin_cat, fin_product, fin_sub, fin_budget, fin_goal.
// Личная инфляция — это расчёт по покупкам владельца, а не официальный показатель.
// =====================================================================================================
(function (root) {
    const TYPES = { expense: 'Расход', income: 'Доход', transfer: 'Перевод между своими счетами', refund: 'Возврат покупки' };
    const ACCOUNT_TYPES = { cash: 'Наличные', card: 'Банковская карта', wallet: 'Электронный кошелёк', deposit: 'Депозит / копилка' };
    const CATS = { 'Продукты': [], 'Бытовые товары': [], 'Транспорт': ['Такси', 'Автобус', 'Топливо'], 'Одежда и обувь': [], 'Подписки': [], 'Жильё': ['Аренда', 'Коммунальные', 'Интернет и связь'], 'Здоровье': ['Лекарства', 'Врачи'], 'Кафе и рестораны': [], 'Развлечения': [], 'Техника': [], 'Образование': [], 'Подарки': [], 'Прочее': [] };
    const clean = (s, n) => String(s == null ? '' : s).trim().slice(0, n);
    const norm = s => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[«»"'`„“”]/g, '').replace(/\s+/g, ' ').trim();
    const validDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
    const validTime = s => !s || /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

    // --- точные числа ---
    // «1 234,56» → 123456; digits — сколько знаков после запятой хранится. Лишние знаки округляются от половины вверх.
    function scaled(v, digits, what) {
        let s = String(v == null ? '' : v).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
        if (/e/i.test(s) && Number.isFinite(Number(s))) s = Number(s).toFixed(digits + 2);
        const m = s.match(/^(-?)(\d*)(?:\.(\d*))?$/);
        if (!m || !(m[2] || m[3])) throw Error('Проверьте число: ' + (what || 'значение'));
        const frac = (m[3] || '').padEnd(digits + 1, '0');
        let n = BigInt(m[2] || '0') * 10n ** BigInt(digits) + BigInt(frac.slice(0, digits) || '0');
        if (frac.charCodeAt(digits) >= 53) n += 1n;
        if (n > 1000000000000n) throw Error('Слишком большое число: ' + (what || 'значение'));
        return Number(m[1] ? -n : n);
    }
    const minor = v => scaled(v, 2, 'сумма');
    const milli = v => scaled(v, 3, 'количество');
    const divRound = (a, b) => { const neg = (a < 0n) !== (b < 0n); a = a < 0n ? -a : a; b = b < 0n ? -b : b; const q = (a * 2n + b) / (b * 2n); return neg ? -q : q; };
    const mulQty = (priceMinor, qtyMilli) => Number(divRound(BigInt(priceMinor) * BigInt(qtyMilli), 1000n));

    // --- единицы и упаковка ---
    const UNITS = { 'г': ['кг', 1], 'гр': ['кг', 1], 'g': ['кг', 1], 'кг': ['кг', 1000], 'kg': ['кг', 1000], 'мл': ['л', 1], 'ml': ['л', 1], 'л': ['л', 1000], 'l': ['л', 1000], 'м': ['м', 1000], 'шт': ['шт', 1000], 'уп': ['шт', 1000] };
    const unitOf = u => UNITS[norm(u).replace(/\.$/, '')] || null;
    // «Молоко 3,2% 900 мл» → { q: 900 (тысячные литра), u: 'л' }; «6х0,5 л» → 3000
    function packOf(text) {
        const s = norm(text).replace(/,/g, '.');
        const e = '(?![a-zа-я0-9])', re = new RegExp('(?:(\\d{1,3})\\s*[xх*×]\\s*)?(\\d+(?:\\.\\d+)?)\\s*(кг|гр|г|мл|л|kg|ml|g|l)' + e + '\\.?(?:\\s*[xх*×]\\s*(\\d{1,3})' + e + ')?', 'g');
        let m, best = null; while ((m = re.exec(s))) best = m;
        if (!best) return null;
        const u = UNITS[best[3]], q = Math.round(Number(best[2]) * u[1] * Number(best[1] || best[4] || 1));
        return q > 0 && q < 1e8 ? { q, u: u[0], raw: best[0].trim() } : null;
    }
    const packText = p => !p ? '' : (p.u === 'кг' && p.q < 1000 ? p.q + ' г' : p.u === 'л' && p.q < 1000 ? p.q + ' мл' : String(p.q / 1000).replace('.', ',') + ' ' + p.u);

    // --- операции ---
    function item(d) {
        const name = clean(d.name, 200); if (!name) throw Error('Укажите название товара');
        const qty = d.qtyMilli !== undefined ? d.qtyMilli : milli(d.qty === undefined || d.qty === '' ? 1 : d.qty);
        const unit = clean(d.unit, 10) || 'шт';
        const discount = d.discountMinor !== undefined ? d.discountMinor : d.discount ? minor(d.discount) : 0;
        let price = d.priceMinor !== undefined ? d.priceMinor : d.price !== undefined && d.price !== '' ? minor(d.price) : null;
        let total = d.totalMinor !== undefined ? d.totalMinor : d.total !== undefined && d.total !== '' ? minor(d.total) : null;
        if (price == null && total == null) throw Error('Укажите цену или сумму: ' + name);
        if (total == null) total = mulQty(price, qty) - discount;
        if (price == null) price = qty ? Number(divRound(BigInt(total + discount) * 1000n, BigInt(qty))) : 0;
        if (![qty, price, total, discount].every(Number.isSafeInteger) || qty <= 0 || price < 0 || total < 0 || discount < 0) throw Error('Проверьте количество и цену: ' + name);
        const r = { name, qtyMilli: qty, unit, priceMinor: price, totalMinor: total };
        if (discount) r.discountMinor = discount;
        if (d.productId) r.productId = String(d.productId);
        if (d.category) r.category = clean(d.category, 160);
        return r;
    }
    const itemsTotal = items => (items || []).reduce((n, i) => n + i.totalMinor, 0);
    function tx(d) {
        const type = d.type; if (!TYPES[type]) throw Error('Неизвестный тип операции');
        if (!validDate(d.date) || !validTime(d.time)) throw Error('Проверьте дату и время');
        const items = (d.items || []).map(item);
        const amountMinor = d.amountMinor !== undefined ? d.amountMinor : d.amount === '' || d.amount === undefined ? itemsTotal(items) - (d.discountMinor || 0) - (d.bonusMinor || 0) : minor(d.amount);
        if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) throw Error('Сумма должна быть больше нуля');
        const r = { kind: 'finance_tx', type, date: d.date, time: d.time || '', amountMinor, currency: 'KZT', category: type === 'transfer' ? 'Перевод' : clean(d.category, 160), note: clean(d.note, 2000) };
        if (!r.category) throw Error('Укажите категорию');
        if (type === 'transfer') {
            if (!d.accountId || !d.toAccountId || d.accountId === d.toAccountId) throw Error('Для перевода выберите два разных счёта');
            r.toAccountId = String(d.toAccountId);
        }
        for (const [k, n] of [['subcategory', 160], ['shop', 200], ['pay', 60], ['accountId', 150], ['refundOf', 150], ['receiptKey', 300], ['subId', 150]]) if (d[k]) r[k] = clean(d[k], n);
        for (const k of ['discountMinor', 'bonusMinor']) if (d[k]) { if (!Number.isSafeInteger(d[k]) || d[k] < 0) throw Error('Проверьте скидку и бонусы'); r[k] = d[k]; }
        if (items.length) r.items = items;
        if (Array.isArray(d.files) && d.files.length) r.files = d.files.filter(f => f && f.id).map(f => ({ id: String(f.id), name: clean(f.name, 200), type: clean(f.type, 80), size: Number(f.size) || 0, role: ['receipt', 'product', 'pack', 'price', 'doc'].includes(f.role) ? f.role : 'doc' }));
        return r;
    }
    // Чек сходится, если позиции минус общая скидка и бонусы дают оплаченную сумму
    function checkSum(t) { const sum = itemsTotal(t.items) - (t.discountMinor || 0) - (t.bonusMinor || 0); return { sum, diff: sum - t.amountMinor, ok: !(t.items || []).length || sum === t.amountMinor }; }
    const live = list => list.filter(x => x && x.kind === 'finance_tx' && !x.deletedAt);
    // Возвращено больше, чем куплено, быть не может
    function refundLeft(orig, list) { return orig.amountMinor - live(list).filter(x => x.type === 'refund' && x.refundOf === orig.id).reduce((n, x) => n + x.amountMinor, 0); }

    // --- итоги ---
    function totals(list) {
        let income = 0, expense = 0, refund = 0;
        for (const r of live(list)) { if (r.isSystem || r.type === 'transfer') continue; if (r.type === 'income') income += r.amountMinor; else if (r.type === 'expense') expense += r.amountMinor; else if (r.type === 'refund') refund += r.amountMinor; }
        return { income, expense: expense - refund, gross: expense, refund, net: income - expense + refund };
    }
    function balances(accounts, list) {
        const b = new Map(accounts.map(a => [a.id, a.openingMinor || 0]));
        const add = (id, n) => { if (b.has(id)) b.set(id, b.get(id) + n); };
        for (const r of live(list)) { if (r.type === 'transfer') { add(r.accountId, -r.amountMinor); add(r.toAccountId, r.amountMinor); } else add(r.accountId, r.type === 'expense' ? -r.amountMinor : r.amountMinor); }
        return b;
    }
    const inRange = (r, a, b) => r.date >= a && r.date <= b;
    // Расходы по категориям: если у позиций чека есть свои категории, сумма делится по ним
    function parts(r) {
        const sign = r.type === 'refund' ? -1 : 1, its = r.items || [];
        if (!its.some(i => i.category && i.category !== r.category)) return [[r.category, sign * r.amountMinor]];
        const m = new Map(); let sum = 0;
        its.forEach(i => { const c = i.category || r.category; m.set(c, (m.get(c) || 0) + i.totalMinor); sum += i.totalMinor; });
        m.set(r.category, (m.get(r.category) || 0) + r.amountMinor - sum);   // общая скидка чека остаётся в его основной категории
        return [...m].filter(x => x[1]).map(([c, n]) => [c, sign * n]);
    }
    function byCategory(list) {
        const m = new Map();
        live(list).filter(r => ['expense', 'refund'].includes(r.type) && !r.isSystem).forEach(r => parts(r).forEach(([c, n]) => m.set(c, (m.get(c) || 0) + n)));
        return [...m].map(([category, sum]) => ({ category, sum })).sort((a, b) => b.sum - a.sum);
    }
    const dayAdd = (d, n) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10);
    function monthAdd(d, n, dayWanted) { const [y, m, dd] = d.split('-').map(Number), last = new Date(Date.UTC(y, m - 1 + n + 1, 0)); return new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), Math.min(dayWanted || dd, last.getUTCDate()))).toISOString().slice(0, 10); }
    function range(kind, day) {
        if (kind === 'day') return [day, day];
        if (kind === 'week') { const a = dayAdd(day, -((new Date(day).getUTCDay() + 6) % 7)); return [a, dayAdd(a, 6)]; }
        if (kind === 'month') return [day.slice(0, 8) + '01', dayAdd(monthAdd(day.slice(0, 8) + '01', 1), -1)];
        if (kind === 'year') return [day.slice(0, 4) + '-01-01', day.slice(0, 4) + '-12-31'];
        return ['0000-01-01', '9999-12-31'];
    }
    function prevRange(kind, a) { return kind === 'all' ? null : range(kind, dayAdd(a, -1)); }
    // Ряд для графика: по дням внутри недели и месяца, по месяцам внутри года, по годам за всё время
    function series(list, kind, a, b) {
        const rows = live(list).filter(r => !r.isSystem && r.type !== 'transfer' && inRange(r, a, b)), keys = [];
        let cut = 10;
        if (kind === 'year') { cut = 7; for (let i = 0; i < 12; i++) keys.push(monthAdd(a, i).slice(0, 7)); }
        else if (kind === 'all') { const ys = rows.map(r => r.date.slice(0, 7)).sort(); cut = 7; if (ys.length) { let k = ys[0] + '-01'; const end = ys[ys.length - 1]; while (k.slice(0, 7) <= end && keys.length < 600) { keys.push(k.slice(0, 7)); k = monthAdd(k, 1); } if (keys.length > 36) { cut = 4; const y = [...new Set(keys.map(x => x.slice(0, 4)))]; keys.length = 0; keys.push(...y); } } }
        else for (let d = a; d <= b; d = dayAdd(d, 1)) keys.push(d);
        const m = new Map(keys.map(k => [k, { key: k, income: 0, expense: 0 }]));
        rows.forEach(r => { const e = m.get(r.date.slice(0, cut)); if (!e) return; if (r.type === 'income') e.income += r.amountMinor; else e.expense += r.type === 'refund' ? -r.amountMinor : r.amountMinor; });
        return keys.map(k => m.get(k));
    }
    // Похоже на регулярный платёж: одинаковое описание и близкая сумма не меньше чем в трёх разных месяцах
    function regular(list) {
        const g = new Map();
        live(list).filter(r => r.type === 'expense' && !r.isSystem && !r.subId).forEach(r => { const k = norm(r.shop || r.note); if (!k) return; const key = r.category + '|' + k; if (!g.has(key)) g.set(key, []); g.get(key).push(r); });
        const out = [];
        g.forEach(rs => { const months = new Map(rs.map(r => [r.date.slice(0, 7), r])); if (months.size < 3 || rs.length > months.size * 1.5) return; const s = rs.map(r => r.amountMinor).sort((a, b) => a - b), mid = s[s.length >> 1]; if (s.filter(x => Math.abs(x - mid) <= mid * .15).length < rs.length * .8) return; const lastR = rs.slice().sort((a, b) => b.date.localeCompare(a.date))[0]; out.push({ name: lastR.shop || lastR.note, category: lastR.category, months: months.size, amountMinor: mid, last: lastR.date }); });
        return out.sort((a, b) => b.amountMinor - a.amountMinor);
    }

    // --- каталог товаров ---
    const prodKey = name => { const p = packOf(name); let s = norm(name).replace(/,/g, '.'); if (p) s = s.replace(p.raw, ' '); return s.replace(/[^\p{L}\p{N}.%]+/gu, ' ').replace(/(^|\s)\.+|\.+(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim() + '|' + (p ? p.q + p.u : ''); };
    function resolver(products) {
        const by = new Map(products.map(p => [p.id, p])), keys = new Map();
        const root = id => { let p = by.get(id), n = 0; while (p && p.mergedInto && by.has(p.mergedInto) && n++ < 20) p = by.get(p.mergedInto); return p || null; };
        products.forEach(p => { const r = root(p.id); if (r) (p.aliases || []).concat(prodKey(p.name)).forEach(k => { if (!keys.has(k)) keys.set(k, r.id); }); });
        return { root, find: name => root(keys.get(prodKey(name))) };
    }
    // Похожие товары — только подсказка. Само ничего не объединяется.
    function similar(name, products, limit) {
        const [ka, pa] = prodKey(name).split('|'), ta = new Set(ka.split(' ').filter(x => x.length > 1)), nums = s => [...s].filter(x => /\d/.test(x)).sort().join();
        return products.filter(p => !p.mergedInto).map(p => {
            const [kb, pb] = prodKey(p.name).split('|'), tb = new Set(kb.split(' ').filter(x => x.length > 1));
            let hit = 0; ta.forEach(x => { if (tb.has(x) || [...tb].some(y => x.length > 4 && y.length > 4 && (x.startsWith(y) || y.startsWith(x)))) hit++; });
            let score = hit / Math.max(1, ta.size + tb.size - hit); if (nums(ta) !== nums(tb)) score *= .5; if (pa !== pb) score *= .7;
            return { product: p, score };
        }).filter(x => x.score >= .45).sort((a, b) => b.score - a.score).slice(0, limit || 5);
    }
    // Цена за сопоставимую единицу: килограмм, литр или штуку
    function unitPrice(it, product) {
        const u = unitOf(it.unit), pack = product && product.packQ ? { q: product.packQ, u: product.packU } : packOf(it.name);
        let base = null, amount = 0;                          // amount — тысячные доли базовой единицы
        if (u && u[0] !== 'шт') { base = u[0]; amount = it.qtyMilli * u[1] / 1000; }
        else if (pack) { base = pack.u; amount = it.qtyMilli * pack.q / 1000; }
        else { base = 'шт'; amount = it.qtyMilli; }
        amount = Math.round(amount); if (amount <= 0) return null;
        return { unit: base, amountMilli: amount, minor: Number(divRound(BigInt(it.totalMinor) * 1000n, BigInt(amount))) };
    }
    function history(productId, list, products) {
        const R = resolver(products), out = [], target = R.root(productId); if (!target) return out;
        live(list).filter(r => r.type === 'expense').forEach(r => (r.items || []).forEach(it => {
            if (!it.productId) return; const p = R.root(it.productId); if (!p || p.id !== target.id) return;
            const own = products.find(x => x.id === it.productId), up = unitPrice(it, own || p); if (!up) return;
            out.push({ txId: r.id, date: r.date, shop: r.shop || '', name: it.name, qtyMilli: it.qtyMilli, unit: it.unit, totalMinor: it.totalMinor, packPrice: Number(divRound(BigInt(it.totalMinor) * 1000n, BigInt(it.qtyMilli))), per: up.unit, perMinor: up.minor, baseMilli: up.amountMilli });
        }));
        return out.sort((a, b) => a.date.localeCompare(b.date));
    }
    function priceStats(h) {
        if (!h.length) return null;
        const per = h[h.length - 1].per, s = h.filter(x => x.per === per), v = s.map(x => x.perMinor), sum = v.reduce((a, b) => a + BigInt(b), 0n);
        const first = v[0], last = v[v.length - 1];
        return { per, count: s.length, skipped: h.length - s.length, first, last, min: Math.min(...v), max: Math.max(...v), avg: Number(divRound(sum, BigInt(v.length))), changePct: first ? (last - first) / first * 100 : null, firstDate: s[0].date, lastDate: s[s.length - 1].date, shops: [...new Set(s.map(x => x.shop).filter(Boolean))] };
    }

    // --- личная инфляция ---
    // Сравниваются два периода. В индекс входят только товары, купленные в обоих; единица — кг, л или штука.
    // Индекс Фишера — среднее геометрическое индексов Ласпейреса (старая корзина) и Пааше (новая корзина).
    function inflation(list, products, A, B, minMatched) {
        minMatched = minMatched || 3; const R = resolver(products), goods = new Map(), cat = new Map();
        const c = n => { if (!cat.has(n)) cat.set(n, { category: n, a: 0, b: 0, pa: 0, qa: 0, qb: 0, pb: 0, matched: 0 }); return cat.get(n); };
        live(list).filter(r => ['expense', 'refund'].includes(r.type) && !r.isSystem).forEach(r => {
            const side = inRange(r, A[0], A[1]) ? 'a' : inRange(r, B[0], B[1]) ? 'b' : ''; if (!side) return;
            parts(r).forEach(([n, v]) => { c(n)[side] += v; });
            if (r.type !== 'expense') return;
            (r.items || []).forEach(it => {
                const p = it.productId && R.root(it.productId); if (!p) return;
                const u = unitPrice(it, products.find(x => x.id === it.productId) || p); if (!u) return;
                const k = p.id + '|' + u.unit; if (!goods.has(k)) goods.set(k, { id: p.id, name: p.name, per: u.unit, category: it.category || r.category, a: 0, qa: 0, b: 0, qb: 0 });
                const g = goods.get(k); g[side] += it.totalMinor; g['q' + side] += u.amountMilli;
            });
        });
        const both = [...goods.values()].filter(g => g.qa > 0 && g.qb > 0 && g.a > 0 && g.b > 0).map(g => ({ ...g, was: g.a / g.qa * 1000, now: g.b / g.qb * 1000, pct: (g.b / g.qb) / (g.a / g.qa) * 100 - 100 }));
        const index = gs => {
            let a = 0, b = 0, las = 0, paa = 0; gs.forEach(g => { a += g.a; b += g.b; las += g.b / g.qb * g.qa; paa += g.a / g.qa * g.qb; });
            if (!a || !paa) return null; const L = las / a, P = b / paa, F = Math.sqrt(L * P);
            return { pricePct: F * 100 - 100, laspeyresPct: L * 100 - 100, paaschePct: P * 100 - 100, spendPct: b / a * 100 - 100, volumePct: b / a / F * 100 - 100, matched: gs.length, spendA: a, spendB: b };
        };
        const total = [...cat.values()].reduce((s, x) => ({ a: s.a + x.a, b: s.b + x.b }), { a: 0, b: 0 });
        const cats = [...cat.values()].map(x => { const gs = both.filter(g => g.category === x.category); return { category: x.category, spendA: x.a, spendB: x.b, spendPct: x.a > 0 ? x.b / x.a * 100 - 100 : null, index: gs.length >= minMatched ? index(gs) : null, matched: gs.length }; }).sort((p, q) => q.spendB - p.spendB);
        const enough = both.length >= minMatched;
        return { enough, matched: both.length, need: minMatched, index: enough ? index(both) : null, coveragePct: total.b > 0 ? both.reduce((s, g) => s + g.b, 0) / total.b * 100 : 0, total: { ...total, pct: total.a > 0 ? total.b / total.a * 100 - 100 : null }, categories: cats, goods: both.sort((p, q) => Math.abs(q.pct) - Math.abs(p.pct)) };
    }

    // --- подписки ---
    const PERIODS = { week: 'раз в неделю', month: 'раз в месяц', quarter: 'раз в 3 месяца', year: 'раз в год' };
    function nextPay(sub) { const wanted = Number(String(sub.anchor || sub.next).slice(8)); return sub.period === 'week' ? dayAdd(sub.next, 7) : monthAdd(sub.next, { month: 1, quarter: 3, year: 12 }[sub.period] || 1, wanted); }
    // Суммы за месяц и год по каждой валюте отдельно (в минимальных единицах валюты)
    function subsTotal(subs) {
        const out = {};
        subs.filter(s => s.status === 'active').forEach(s => { const y = s.amountMinor * ({ week: 52, month: 12, quarter: 4, year: 1 }[s.period] || 12); const o = out[s.currency] || (out[s.currency] = { year: 0, month: 0 }); o.year += y; });
        Object.values(out).forEach(o => { o.month = Math.round(o.year / 12); });
        return out;
    }

    // --- чек: разбор распознанного текста ---
    const AMT = '\\d{1,3}(?:[ \\u00a0]\\d{3})+(?:[.,]\\d{2})?|\\d+(?:[.,]\\d{2})?';
    const num = s => { try { return minor(String(s).replace(/[^\d.,]/g, '')); } catch (e) { return null; } };
    // Мусор распознавания по краям строки и внутри чисел: «| 3 х 1 013,00 = 2 026, 00 №» → «3 х 1 013,00 = 2 026,00»
    function tidy(l) {
        l = l.replace(/[|_‚]+/g, ' ').replace(/\s+/g, ' ').trim();
        l = l.replace(/[©Ө]/g, (c, i) => /[\d.,\s]/.test(l[i + 1] || ' ') && /[\d.,\s]/.test(l[i - 1] || ' ') ? '0' : c);
        l = l.replace(/(\d)\s*([.,])\s*(\d{2,3})(?!\d)/g, '$1$2$3').replace(/(,\d{2})\d(?=\s*(?:=|$))/g, '$1');
        l = l.replace(/^(?:[^\p{L}\d"«]+)/u, '').replace(/^(?:\d|\p{L})\s+(?=\d{1,3}\s*[.)]\s)|^(?:\p{L}|1)\s+(?=[\d.,]+\s*(?:кг|л|г)?\s*[xх×]\s)/u, '');
        return l.replace(/(\d[.,]\d{2})\s*(?:[^\d\s]{1,2}\s*)?$/u, (m, a) => /₸|тг/i.test(m) ? m : a).replace(/[\s\-;:'!$]+$/, '').trim();
    }
    function parseReceipt(text) {
        const lines = String(text || '').split(/\r?\n/).map(tidy).filter(Boolean);
        const r = { shop: '', bin: '', date: '', time: '', items: [], totalMinor: null, discountMinor: 0, pay: '', fiscal: '', number: '', warnings: [] };
        const all = lines.join('\n'); let m;
        if ((m = all.match(/(\d{2})[.\/-](\d{2})[.\/-](\d{4}|\d{2})(?!\d)/))) { const y = m[3].length === 2 ? '20' + m[3] : m[3], d = y + '-' + m[2] + '-' + m[1]; if (validDate(d)) r.date = d; }
        if ((m = all.match(/(?:^|[^\d:])([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?(?!\d)/m))) r.time = m[1].padStart(2, '0') + ':' + m[2];
        if ((m = all.match(/(?:БИН|ИИН|ЖСН|БСН)[^\d]{0,12}(\d{12})/i))) r.bin = m[1];
        if ((m = all.match(/(?:ФП|ФПД|ФБ|фиск[а-я.]*\s*(?:признак|белг[іi]))[^\d]{0,12}(\d{6,20})/i))) r.fiscal = m[1];
        if ((m = all.match(/(?:чек|№ чека|чек №|чек n)[^\d\n]{0,6}(\d{1,12})/i))) r.number = m[1];
        const shopLine = lines.slice(0, 7).find(l => /(?:^|\s)(ТОО|ИП|АО|ЖШС|ЖК|магазин|супермаркет|аптека|дүкен)(?=\s|["«]|$)/i.test(l)) || lines.find(l => /\p{L}{4,}/u.test(l) && !/чек|касс|бин|иин|добро/i.test(l)) || '';
        r.shop = shopLine.replace(/["«»“”„]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 120);
        if (/kaspi/i.test(all)) r.pay = 'Kaspi'; else if (/карт|безнал|visa|mastercard|картамен/i.test(all)) r.pay = 'Карта'; else if (/налич|қолма/i.test(all)) r.pay = 'Наличные';
        const TOTAL = /^(?:[иu][тt][оo0][гrт][оo0]?|всег[оo0]|к оплате|барл\S{2,4}|жиыны|итог к оплате|сумма к оплате)(?![а-яёa-z])/i, SKIP = /^(?:ндс|ққс|в т\.?ч|сдача|қайтарым|получено|внесено|принято|налич|безнал|банк|карта|картой|kaspi|бин|иин|кассир|касса|смена|чек|адрес|тел|рнм|знм|фп|фпд|дата|время|спасибо|добро|ккм|код|порядк)/i;
        const DISC = /^(?:скидк|же[ңн]ілдік|акция|дисконт)/i;
        const QP = new RegExp('(\\d+(?:[.,]\\d{1,3})?)\\s*(кг|шт|л|уп|г|м)?\\.?\\s*[xх×*]\\s*(' + AMT + ')(?:\\s*(?:₸|тг|kzt)\\.?)?(?:\\s*(?:=|≈|-)?\\s*(' + AMT + '))?\\s*(?:₸|тг|kzt)?\\.?\\s*[a-zа-я]?$', 'i');
        const TAIL = new RegExp('^(.*?\\p{L}.*?)\\s+(?:=\\s*)?(' + AMT + ')\\s*(?:₸|тг|kzt)?\\.?$', 'iu');
        let pending = '', done = false;
        for (let line of lines) {
            const lastAmt = line.match(new RegExp('(' + AMT + ')\\s*(?:₸|тг|kzt|т)?\\.?$', 'i'));
            if (TOTAL.test(line)) { const v = lastAmt && num(lastAmt[1]); if (v && (r.totalMinor == null || /оплат/i.test(line))) r.totalMinor = v; done = true; pending = ''; continue; }
            if (done) continue;
            if (DISC.test(line)) { const v = lastAmt && num(lastAmt[1]); if (v) { const it = r.items[r.items.length - 1]; if (it && !/общ|на чек|итог/i.test(line)) { it.discountMinor = (it.discountMinor || 0) + v; it.totalMinor -= v; } else r.discountMinor += v; } continue; }
            if (SKIP.test(line)) { pending = ''; continue; }
            line = line.replace(/^\d{1,3}\s*[.)]\s+/, '');
            const q = line.match(QP);
            if (q) {
                const name = (line.slice(0, q.index).trim().replace(/[-–:=]+$/, '').trim() || pending), price = num(q[3]); pending = '';
                if (!name || !/\p{L}{2,}/u.test(name) || price == null) continue;
                let qty; try { qty = milli(q[1]); } catch (e) { continue; } if (!qty) continue;
                const it = { name: name.slice(0, 200), qtyMilli: qty, unit: (q[2] || 'шт').toLowerCase(), priceMinor: price, totalMinor: q[4] ? num(q[4]) : mulQty(price, qty) };
                if (Math.abs(it.totalMinor - mulQty(price, qty)) > 100) it.suspect = true;
                r.items.push(it); continue;
            }
            const t = line.match(TAIL);
            if (t && num(t[2]) >= 100 && !/(?:^|\s)(?:ул|пр|д|мкр|г)\.\s/i.test(line) && !/\d{2}[.:]\d{2}[.:]\d{2,4}/.test(line) && !packOf(t[2] + line.slice(line.lastIndexOf(t[2]) + t[2].length))) { const v = num(t[2]); r.items.push({ name: (pending ? pending + ' ' : '') + t[1].trim(), qtyMilli: 1000, unit: 'шт', priceMinor: v, totalMinor: v }); pending = ''; continue; }
            pending = /\p{L}{3,}/u.test(line) && !/(?:ТОО|ИП|ЖШС)\s/i.test(line) && line !== shopLine ? line : '';
        }
        const sum = itemsTotal(r.items) - r.discountMinor;
        r.sumMinor = sum; r.matches = r.totalMinor != null && r.items.length > 0 && sum === r.totalMinor;
        if (!r.date) r.warnings.push('Дата не найдена'); if (r.totalMinor == null) r.warnings.push('Итог не найден'); if (!r.items.length) r.warnings.push('Товары не найдены');
        if (r.totalMinor != null && r.items.length && !r.matches) r.warnings.push('Сумма позиций не совпадает с итогом');
        if (r.items.some(i => i.suspect)) r.warnings.push('В отмеченных строках количество × цена не равно сумме');
        return r;
    }
    // Один и тот же чек: фискальный признак, а без него магазин + дата + время + сумма
    function receiptKey(r) { const total = r.totalMinor != null ? r.totalMinor : r.amountMinor; if (r.fiscal) return 'fp:' + r.fiscal + ':' + total; if (!r.date || !r.time || !total) return ''; return 'rc:' + norm(r.shop).replace(/[^\p{L}\p{N}]/gu, '') + ':' + r.date + ':' + r.time + ':' + total; }
    function findDuplicate(t, list) {
        const rows = live(list).filter(x => x.id !== t.id);
        const exact = t.receiptKey && rows.find(x => x.receiptKey === t.receiptKey); if (exact) return { level: 'exact', tx: exact };
        const like = rows.find(x => x.type === t.type && x.date === t.date && x.amountMinor === t.amountMinor && (!t.time || !x.time || t.time === x.time) && (!t.shop || !x.shop || norm(t.shop) === norm(x.shop)));
        return like ? { level: 'similar', tx: like } : null;
    }

    // --- выгрузка ---
    const csvCell = v => { let s = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = "'" + s; return /[";\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const csv = rows => '\ufeff' + rows.map(r => r.map(c => csvCell(typeof c === 'number' ? String(c).replace('.', ',') : c)).join(';')).join('\r\n');
    const EXPORT_HEAD = ['Дата', 'Время', 'Тип', 'Категория', 'Подкатегория', 'Магазин', 'Товар', 'Количество', 'Единица', 'Цена, ₸', 'Скидка, ₸', 'Сумма, ₸', 'Счёт', 'Комментарий', 'Номер операции', 'Перевод между счетами, ₸'];
    function exportRows(list, accounts) {
        const acc = new Map(accounts.map(a => [a.id, a.name])), out = [];
        live(list).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).forEach(r => {
            const sign = r.type === 'expense' ? -1 : 1, base = [r.date, r.time || '', TYPES[r.type] || r.type, r.category, r.subcategory || '', r.shop || ''], name = (acc.get(r.accountId) || '') + (r.type === 'transfer' ? ' → ' + (acc.get(r.toAccountId) || '') : ''), v = sign * r.amountMinor / 100;
            // перевод — отдельная колонка: иначе сумма колонки «Сумма» посчитала бы свои же деньги второй раз
            if (r.type === 'transfer') { out.push([...base, '', '', '', '', '', '', name, r.note || '', r.id, r.amountMinor / 100]); return; }
            if (!(r.items || []).length) { out.push([...base, '', '', '', '', '', v, name, r.note || '', r.id, '']); return; }
            r.items.forEach(i => out.push([...base.slice(0, 3), i.category || r.category, ...base.slice(4), i.name, i.qtyMilli / 1000, i.unit, i.priceMinor / 100, (i.discountMinor || 0) / 100, sign * i.totalMinor / 100, name, r.note || '', r.id, '']));
            const rest = r.amountMinor - itemsTotal(r.items); if (rest) out.push([...base, 'Скидка, бонусы или округление', '', '', '', '', sign * rest / 100, name, '', r.id, '']);
        });
        return out;
    }
    const xmlEsc = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const colName = n => { let s = ''; for (n++; n; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
    // Книга XLSX: sheets = [{ name, rows, widths }]; первая строка — заголовок. Возвращает файлы для ZIP.
    function xlsxFiles(sheets) {
        const cell = (v, r, c, head) => { const ref = colName(c) + (r + 1); if (typeof v === 'number' && Number.isFinite(v)) return '<c r="' + ref + '" s="2"><v>' + v + '</v></c>'; if (v === '' || v == null) return ''; return '<c r="' + ref + '" t="inlineStr"' + (head ? ' s="1"' : '') + '><is><t xml:space="preserve">' + xmlEsc(v) + '</t></is></c>'; };
        const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', files = [];
        files.push(['[Content_Types].xml', H + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + sheets.map((s, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('') + '</Types>']);
        files.push(['_rels/.rels', H + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>']);
        files.push(['xl/workbook.xml', H + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + sheets.map((s, i) => '<sheet name="' + xmlEsc(s.name.replace(/[\[\]:*?\/\\]/g, ' ').slice(0, 31)) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets></workbook>']);
        files.push(['xl/_rels/workbook.xml.rels', H + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + sheets.map((s, i) => '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') + '<Relationship Id="rIdS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>']);
        files.push(['xl/styles.xml', H + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.##"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/><xf xfId="0" numFmtId="164" applyNumberFormat="1"/></cellXfs></styleSheet>']);
        sheets.forEach((s, i) => files.push(['xl/worksheets/sheet' + (i + 1) + '.xml', H + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' + (s.widths ? '<cols>' + s.widths.map((w, c) => '<col min="' + (c + 1) + '" max="' + (c + 1) + '" width="' + w + '" customWidth="1"/>').join('') + '</cols>' : '') + '<sheetData>' + s.rows.map((r, y) => '<row r="' + (y + 1) + '">' + r.map((v, x) => cell(v, y, x, y === 0)).join('') + '</row>').join('') + '</sheetData></worksheet>']));
        return files;
    }
    const api = { TYPES, ACCOUNT_TYPES, CATS, PERIODS, norm, validDate, minor, milli, mulQty, divRound, packOf, packText, item, itemsTotal, tx, checkSum, live, refundLeft, totals, balances, inRange, parts, byCategory, dayAdd, monthAdd, range, prevRange, series, regular, prodKey, resolver, similar, unitPrice, history, priceStats, inflation, nextPay, subsTotal, parseReceipt, receiptKey, findDuplicate, csv, exportRows, EXPORT_HEAD, xlsxFiles };
    if (typeof module === 'object' && module.exports) module.exports = api; else root.ILMoney = api;
})(typeof globalThis === 'object' ? globalThis : this);
