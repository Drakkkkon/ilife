'use strict';
// =====================================================================================================
// iLife 3.0 — iMoney: ПЕРЕНОС И РАСЧЁТЫ ПОДПИСОК, ЦЕЛЕЙ И РАБОТЫ (без интерфейса; тесты server/test/release3.test.mjs).
//   • My Money: операции, подписки, цели с историей накоплений, категории, покупки, цены, лимит, копилка.
//   • «Мое_подписки»: подписки с датами, ценой до изменения и отменой.
//   • Таблица Excel (.xlsx) или CSV, выписка банка текстом или строками из PDF.
// Номера новых записей зависят только от исходных данных, поэтому повторный перенос и перенос на двух устройствах
// дают те же записи, а не копии. Существующие записи перенос не меняет и не удаляет.
// =====================================================================================================
(function (root) {
    const M = root.ILMoney || (typeof require === 'function' ? require('./imoney-core.js') : null);
    const S = root.ILSubs || (typeof require === 'function' ? require('./subs-core.js') : null);
    const clean = (s, n) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);
    const arr = v => Array.isArray(v) ? v.filter(Boolean) : v && typeof v === 'object' ? Object.values(v).filter(Boolean) : [];
    function hash(raw) { raw = String(raw); let a = 2166136261, b = 5381; for (let i = 0; i < raw.length; i++) { a = Math.imul(a ^ raw.charCodeAt(i), 16777619); b = Math.imul(b, 33) ^ raw.charCodeAt(i); } return (a >>> 0).toString(16) + '_' + (b >>> 0).toString(36); }
    const goodTime = s => !s || /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
    const pad = n => String(n).padStart(2, '0');
    const ymd = (y, m, d) => { y = +y; if (y < 100) y += 2000; const s = y + '-' + pad(m) + '-' + pad(d); return y >= 1990 && y <= 2100 && M.validDate(s) ? s : ''; };

    // ---------- числа, даты, тип ----------
    const MONTHS = ['янв', 'фев', 'мар', 'апр', 'ма', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
    function when(v) {
        if (typeof v === 'number') { if (v <= 20000 || v >= 80000) return null; const d = new Date(Math.round((v - 25569) * 86400000)); return { date: d.toISOString().slice(0, 10), time: v % 1 ? d.toISOString().slice(11, 16) : '' }; }
        const s = clean(v, 80).toLowerCase(); let m, date = '';
        const tail = i => m[i] ? pad(m[i]) + ':' + m[i + 1] : '';
        if ((m = s.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?:[ t,]+(\d{1,2})[:.](\d{2}))?/))) date = ymd(m[1], m[2], m[3]);
        else if ((m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})(?:[ t,г.]+(\d{1,2})[:.](\d{2}))?/))) date = +m[2] > 12 && +m[1] <= 12 ? ymd(m[3], m[1], m[2]) : ymd(m[3], m[2], m[1]);
        else if ((m = s.match(/^(\d{1,2})\s+([а-я]+)\.?\s+(\d{4})(?:[^\d]+(\d{1,2})[:.](\d{2}))?/))) { const i = MONTHS.findIndex(p => m[2].startsWith(p)); date = i < 0 ? '' : ymd(m[3], i + 1, m[1]); }
        if (!date) return null; const time = tail(4); return { date, time: goodTime(time) ? time : '' };
    }
    // «−1 234,56 ₸» → −123456 (тиыны); пусто или не число → null
    function money(v) {
        if (typeof v === 'number') return Number.isFinite(v) && Math.abs(v) < 1e10 ? Math.round(v * 100) : null;
        let s = clean(v, 60); if (!s) return null; let neg = /^\(.*\)$/.test(s); if (neg) s = s.slice(1, -1);
        s = s.replace(/[\s\u00a0\u202f']/g, '').replace(/₸|[$€₽]|тенге|тг\.?|kzt|руб\.?|usd|eur|т$/gi, ''); if (/^[−–-]/.test(s)) { neg = true; s = s.slice(1); } s = s.replace(/^\+/, '');
        if (s.includes(',') && s.includes('.')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
        else if (s.includes(',')) s = (s.match(/,/g).length > 1) ? s.replace(/,/g, '') : s.replace(',', '.');
        if (!/^\d+(\.\d+)?$/.test(s)) return null; try { const n = M.minor(s); return neg ? -n : n; } catch (e) { return null; }
    }
    function flow(v) { const s = clean(v, 60).toLowerCase(); if (!s) return ''; if (/доход|приход|поступ|зачисл|пополн|income|credit|^\+$|^плюс/.test(s)) return 'income'; if (/расход|трат|списан|покуп|оплат|снят|expense|debit|дебет|^[-−]$|^минус/.test(s)) return 'expense'; return ''; }

    // ---------- таблицы ----------
    function csv(text) {
        text = String(text).replace(/^\ufeff/, ''); const first = text.split(/\r?\n/).find(l => l.trim()) || '', d = [';', '\t', ','].map(x => [x, first.split(x).length]).sort((a, b) => b[1] - a[1])[0][0];
        const rows = []; let row = [], cell = '', q = false;
        for (let i = 0; i < text.length && rows.length <= 60000; i++) { const c = text[i]; if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; } else if (c === '"' && !cell) q = true; else if (c === d) { row.push(cell.trim()); cell = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell.trim()); rows.push(row); row = []; cell = ''; } else cell += c; }
        if (cell || row.length) { row.push(cell.trim()); rows.push(row); } return rows;
    }
    const XML = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#x([0-9a-f]{1,6});/gi, (m, h) => +('0x' + h) <= 0x10ffff ? String.fromCodePoint(parseInt(h, 16)) : '').replace(/&#(\d{1,7});/g, (m, n) => +n <= 0x10ffff ? String.fromCodePoint(+n) : '').replace(/&amp;/g, '&');
    const texts = s => (s.replace(/<rPh[\s\S]*?<\/rPh>/g, '').match(/<t(?:\s[^>]*)?>[\s\S]*?<\/t>/g) || []).map(t => XML(t.replace(/^<t[^>]*>|<\/t>$/g, ''))).join('');
    // Книга Excel: только значения первых листов. Формулы, макросы и внешние ссылки не выполняются и не читаются.
    async function xlsx(bytes) {
        const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), v = new DataView(u.buffer, u.byteOffset, u.byteLength), files = new Map(); let e = -1;
        for (let i = u.length - 22; i >= Math.max(0, u.length - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { e = i; break; } if (e < 0) throw Error('Это не файл .xlsx. Старый .xls сохраните в Excel как .xlsx или CSV');
        let p = v.getUint32(e + 16, true), n = v.getUint16(e + 10, true), room = 80e6;
        while (n-- > 0 && p + 46 <= u.length) { const method = v.getUint16(p + 10, true), zip = v.getUint32(p + 20, true), size = v.getUint32(p + 24, true), nl = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true); files.set(new TextDecoder().decode(u.subarray(p + 46, p + 46 + nl)), { method, zip, size, at }); p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true); }
        const read = async name => {
            const f = files.get(name); if (!f) return ''; const s = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true), raw = u.subarray(s, s + f.zip); if (f.method === 0) return new TextDecoder().decode(raw); if (f.method !== 8) throw Error('Такое сжатие книги не поддерживается');
            const r = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), parts = []; for (;;) { const x = await r.read(); if (x.done) break; if ((room -= x.value.length) < 0) { r.cancel().catch(() => {}); throw Error('Книга слишком большая'); } parts.push(x.value); } return new Blob(parts).text();
        };
        const wb = await read('xl/workbook.xml'); if (!wb) throw Error('В файле нет листов Excel');
        const rel = new Map((await read('xl/_rels/workbook.xml.rels')).match(/<Relationship\s[^>]*>/g)?.map(r => [(r.match(/\bId="([^"]+)"/) || [])[1], (r.match(/\bTarget="([^"]+)"/) || [])[1]]) || []), strings = ((await read('xl/sharedStrings.xml')).match(/<si>[\s\S]*?<\/si>|<si\/>/g) || []).map(texts), out = [];
        for (const sh of (wb.match(/<sheet\s[^>]*>/g) || []).slice(0, 12)) {
            const target = rel.get((sh.match(/\br:id="([^"]+)"/) || [])[1]) || ''; const xml = await read(target.startsWith('/') ? target.slice(1) : 'xl/' + target), rows = [];
            for (const m of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
                if (rows.length > 60000) break; const row = []; let next = 0;
                for (const c of m[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) { const ref = (c[1].match(/\br="([A-Z]{1,3})\d+"/) || [])[1], t = (c[1].match(/\bt="(\w+)"/) || [])[1], i = ref ? [...ref].reduce((a, x) => a * 26 + x.charCodeAt(0) - 64, 0) - 1 : next; next = i + 1; if (i > 200) continue; const val = (String(c[2] || '').match(/<v>([\s\S]*?)<\/v>/) || [])[1]; row[i] = t === 'inlineStr' ? texts(c[2] || '') : val === undefined ? '' : t === 's' ? strings[+val] || '' : t === 'str' || t === 'd' ? XML(val) : t === 'b' || t === 'e' ? '' : Number(val); }
                rows.push(Array.from(row, x => x === undefined ? '' : x));
            }
            if (rows.length) out.push({ name: XML((sh.match(/\bname="([^"]*)"/) || [])[1] || 'Лист'), rows });
        }
        if (!out.length) throw Error('В книге нет данных'); return out;
    }
    const COLS = [['date', 'Дата'], ['time', 'Время'], ['type', 'Тип'], ['amount', 'Сумма'], ['income', 'Доход (свой столбец)'], ['expense', 'Расход (свой столбец)'], ['category', 'Категория'], ['subcategory', 'Подкатегория'], ['shop', 'Магазин'], ['note', 'Комментарий']];
    const HINTS = {
        date: ['дата', 'date', 'дата операции', 'дата и время', 'день', 'число'], time: ['время', 'time'], type: ['тип', 'type', 'вид', 'операция', 'направление', 'вид операции'],
        amount: ['сумма', 'amount', 'sum', 'стоимость', 'тенге', 'kzt', 'сумма операции', 'сумма, ₸'], income: ['доход', 'доходы', 'приход', 'поступление', 'income', 'credit', 'кредит'], expense: ['расход', 'расходы', 'списание', 'траты', 'expense', 'debit', 'дебет'],
        category: ['категория', 'category', 'статья', 'назначение', 'на что', 'наименование'], subcategory: ['подкатегория', 'subcategory', 'подраздел'], shop: ['магазин', 'shop', 'продавец', 'получатель', 'merchant'], note: ['комментарий', 'comment', 'примечание', 'описание', 'note', 'заметка', 'детали']
    };
    function guess(rows) {
        const score = (cell, k) => { const s = clean(cell, 90).toLowerCase().replace(/ё/g, 'е'); if (!s || s.length > 60) return 0; let b = 0; HINTS[k].forEach((h, i) => { if (s === h) b = Math.max(b, i ? 3 : 4); else if (s.startsWith(h)) b = Math.max(b, 2); }); return /итого|всего|баланс|остаток/.test(s) ? Math.min(b, 1) : b; };
        let best = { head: -1, map: {}, n: 0 };
        rows.slice(0, 15).forEach((r, ri) => { const c = []; r.forEach((x, i) => { if (typeof x === 'string') COLS.forEach(([k]) => { const s = score(x, k); if (s > 1) c.push([s, k, i]); }); }); c.sort((a, b) => b[0] - a[0]); const map = {}, used = new Set(); c.forEach(([, k, i]) => { if (map[k] === undefined && !used.has(i)) { map[k] = i; used.add(i); } }); const n = Object.keys(map).length; if (n > best.n) best = { head: ri, map, n }; });
        if (best.n < 2) best = { head: -1, map: {}, n: 0 };
        const data = rows.slice(best.head + 1, best.head + 61), used = new Set(Object.values(best.map)), width = Math.max(0, ...data.map(r => r.length)), share = (i, f) => { const v = data.map(r => r[i]).filter(x => x !== '' && x != null); return v.length ? v.filter(f).length / v.length : 0; };
        const find = (k, f) => { if (best.map[k] !== undefined) return; for (let i = 0; i < width; i++) if (!used.has(i) && share(i, f) >= .6) { best.map[k] = i; used.add(i); return; } };
        find('date', x => !!when(x)); if (best.map.income === undefined && best.map.expense === undefined) find('amount', x => money(x) != null); find('type', x => !!flow(x));
        return best;
    }
    const near = (a, b, days) => Math.abs(Date.parse(a) - Date.parse(b)) <= days * 86400000;
    // Отметка для каждой строки: new — новая, same — уже есть, like — похожая есть в соседний день, bad — не прочитана
    function mark(items, existing) {
        const live = M.live(existing), ids = new Set(existing.map(x => x && x.id)), by = new Map(); live.forEach(r => { const k = r.type + '|' + r.amountMinor; if (!by.has(k)) by.set(k, []); by.get(k).push(r); }); const taken = new Set();
        items.forEach(i => { if (i.state === 'bad') return; if (ids.has(i.rec.id)) { i.state = 'same'; return; } const c = (by.get(i.rec.type + '|' + i.rec.amountMinor) || []).filter(r => !taken.has(r.id)), day = c.find(r => r.date === i.rec.date), close = day || c.find(r => near(r.date, i.rec.date, 2)); if (close) { taken.add(close.id); i.like = close.id; } i.state = close ? 'like' : 'new'; });
        return items;
    }
    // Категория по прошлым покупкам: то же описание → та же категория, что в последний раз
    function categoryOf(existing) { const m = new Map(); M.live(existing).slice().sort((a, b) => a.date.localeCompare(b.date)).forEach(r => { if (r.isSystem || r.type === 'transfer') return; [r.shop, r.note].forEach(t => { const k = M.norm(t); if (k) m.set(k, r.category); }); }); return t => m.get(M.norm(t)) || ''; }
    function finish(list, prefix, existing, today) {
        const seen = new Map(), known = categoryOf(existing);
        return mark(list.map(x => {
            const base = { src: x.src, state: 'new' };
            if (!x.date) return { ...base, state: 'bad', why: 'нет даты' }; if (!x.amount) return { ...base, state: 'bad', why: 'нет суммы' }; if (x.date > today) return { ...base, state: 'bad', why: 'дата в будущем' };
            const key = [x.date, x.time || '', x.type, x.amount, M.norm(x.category), M.norm(x.shop), M.norm(x.note)].join('|'), n = (seen.get(key) || 0) + 1; seen.set(key, n);
            try { const rec = M.tx({ type: x.type, date: x.date, time: x.time || '', amountMinor: x.amount, category: clean(x.category || known(x.shop) || known(x.note) || (x.type === 'income' ? 'Доход' : 'Без категории'), 160), subcategory: clean(x.subcategory, 160), shop: clean(x.shop, 200), note: clean(x.note, 2000) }); rec.id = prefix + hash(key + '|' + n); return { ...base, rec }; } catch (e) { return { ...base, state: 'bad', why: e.message }; }
        }), existing);
    }
    function table(rows, g, existing, today, def) {
        const at = (r, k) => g.map[k] === undefined || g.map[k] === '' ? '' : r[g.map[k]], data = rows.slice(g.head + 1).filter(r => r.some(c => clean(c, 9)) && !/^(итого|всего|total|баланс|остаток)/i.test(clean(r.find(c => clean(c, 9)), 40))), signed = g.map.amount !== undefined && data.some(r => (money(at(r, 'amount')) || 0) < 0);
        return finish(data.map(r => {
            const d = when(at(r, 'date')) || {}, tm = clean(at(r, 'time'), 8).match(/^(\d{1,2})[:.](\d{2})/), tn = at(r, 'time'), inc = money(at(r, 'income')), exp = money(at(r, 'expense')), sum = money(at(r, 'amount')); let type = flow(at(r, 'type')), amount = null;
            if (inc) { amount = Math.abs(inc); type = 'income'; } else if (exp) { amount = Math.abs(exp); type = 'expense'; } else if (sum) { amount = Math.abs(sum); type = type || (sum < 0 ? 'expense' : signed ? 'income' : def || 'expense'); }
            let category = clean(at(r, 'category'), 160), subcategory = clean(at(r, 'subcategory'), 160); if (!subcategory && /^[^:]{2,60}: \S/.test(category)) [category, subcategory] = [category.slice(0, category.indexOf(':')), category.slice(category.indexOf(':') + 1).trim()];
            const time = tm ? pad(tm[1]) + ':' + tm[2] : typeof tn === 'number' && tn > 0 && tn < 1 ? when(30000 + tn).time : d.time || '';
            return { src: r.map(c => clean(c, 60)).filter(Boolean).join(' · ').slice(0, 200), date: d.date, time: goodTime(time) ? time : '', type: type || 'expense', amount, category, subcategory, shop: at(r, 'shop'), note: at(r, 'note') };
        }), 'fimp_', existing, today);
    }
    // ---------- банк ----------
    const KIND = '(Покупк[а-яё]*|Пополнени[а-яё]*|Перевод[а-яё]*|Сняти[а-яё]*|Разное|Плат[её]ж[а-яё]*|Оплат[а-яё]*|Списани[а-яё]*|Зачислени[а-яё]*|Поступлени[а-яё]*)';
    function bank(text, existing, today) {
        const lines = String(text || '').split(/\r?\n/).map(l => l.replace(/[\u00a0\u202f\u0000]/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean), out = []; let balance = null;
        for (const l of lines) {
            const b = l.match(/(доступно|остаток|баланс|на конец периода)[^\d+\-−]{0,40}(?:\d{2}\.\d{2}\.\d{2,4}[^\d+\-−]{0,10})?([+\-−]?\s*\d[\d ]*(?:[.,]\d{1,2})?)/i), body = l.replace(/(?:доступно|остаток|баланс).*$/i, '');
            if (b) { const v = money(b[2]); if (v != null) balance = v; }
            let m = body.match(/(\d{2}\.\d{2}\.\d{2,4})\s+([+\-−–])\s*(\d[\d ]*[.,]\d{2})\s*(?:₸|т|kzt|тг)?\s*(.*)$/i);
            if (m) { const k = (m[4].match(new RegExp('^' + KIND, 'i')) || [])[1] || '', d = when(m[1]); out.push({ src: l.slice(0, 200), date: d && d.date, type: m[2] === '+' ? 'income' : 'expense', amount: money(m[3]), shop: /^(?:перевод|пополн|снят)/i.test(k) ? '' : m[4].slice(k.length).trim(), note: /^(?:перевод|пополн|снят)/i.test(k) ? m[4].trim() : '', own: /^(?:перевод|снят)/i.test(k) }); continue; }
            const re = new RegExp(KIND + '[^\\d]{0,30}?([+\\-−]?\\d[\\d ]*(?:[.,]\\d{1,2})?)\\s*(?:₸|тг|kzt|т(?![а-яё]))', 'gi'); if (/отклон|недостаточно|отмен[аеё]н/i.test(body)) continue;
            while ((m = re.exec(body))) { const inline = body.match(/(\d{1,2}[./]\d{1,2}[./]\d{2,4})/), d = inline && when(inline[1]), after = body.slice(re.lastIndex).replace(/^[\s.,:;—-]+/, '').split(/[.;]\s|\n/)[0].replace(/\d{1,2}[./]\d{1,2}[./]\d{2,4}.*$/, '').trim(), amount = money(m[2]); if (amount) out.push({ src: l.slice(0, 200), date: d ? d.date : today, type: /^(?:пополн|зачисл|поступ)/i.test(m[1]) ? 'income' : 'expense', amount: Math.abs(amount), shop: /^(?:перевод|пополн|снят)/i.test(m[1]) ? '' : after.slice(0, 120), note: /^(?:перевод|пополн|снят)/i.test(m[1]) ? (m[1] + ' ' + after).trim().slice(0, 160) : '', own: /^(?:перевод|снят)/i.test(m[1]) }); }
        }
        const items = finish(out, 'fbnk_', existing, today); items.forEach((i, k) => { if (i.rec && out[k].own) i.own = true; }); return { items, balance };
    }

    // ---------- подписки ----------
    const STEP = { week: 7, month: 1, quarter: 3, year: 12 };
    const perYear = s => s.amountMinor * ({ week: 52, month: 12, quarter: 4, year: 1 }[s.period] || 12);
    const isSub = s => !s.flow || s.flow === 'sub';                      // flow: sub (или пусто) — подписка, bill — регулярный платёж, income — регулярный доход
    // Дата ближайшей оплаты не раньше дня; шаги от якоря, чтобы 31-е число не «съезжало»
    function roll(s, day) { let x = { ...s }, n = 0; while (x.next < day && n++ < 800) x = { ...x, next: M.nextPay(x) }; return x.next; }
    function dates(s, from, to) { const out = []; let x = { ...s }, n = 0; while (x.next <= to && n++ < 800) { if (x.next >= from) out.push(x.next); x = { ...x, next: M.nextPay(x) }; } return out; }
    // Операция, которой эта оплата уже записана: та же сумма (±3 %) рядом с датой, ещё не привязанная к подписке
    function paidAlready(s, day, amountMinor, list) {
        const names = [s.name, ...((S && S.CATALOG.find(c => c.id === s.catalogId) || {}).aliases || [])].map(M.norm).filter(x => x.length > 2), want = s.flow === 'income' ? 'income' : 'expense';
        return M.live(list).filter(r => r.type === want && !r.subId && !r.isSystem && near(r.date, day, 5)).map(r => { const t = M.norm([r.shop, r.note, r.category].join(' ')), named = names.some(n => t.includes(n)), sum = Math.abs(r.amountMinor - amountMinor) <= amountMinor * .03; return { r, k: (named ? 2 : 0) + (sum ? 1 : 0) }; }).filter(x => x.k >= (names.length ? 2 : 1) || x.k === 1 && x.r.date === day && x.r.amountMinor === amountMinor).sort((a, b) => b.k - a.k).map(x => x.r)[0] || null;
    }
    function withPrice(s, amountMinor, day) { if (!s.id || s.amountMinor === amountMinor) return { ...s, amountMinor }; const p = (s.prices && s.prices.length ? s.prices : [{ d: s.start || '', n: s.amountMinor }]).filter(x => x.d !== day); return { ...s, amountMinor, prices: p.concat({ d: day, n: amountMinor }).slice(-40) }; }
    // Сколько уже списано по месяцам (по операциям) и сколько ещё предстоит до конца месяца
    function subStats(subs, list, today, rate) {
        const my = subs.filter(isSub), ids = new Set(my.map(s => s.id)), months = []; for (let i = 11; i >= 0; i--) months.push(M.monthAdd(today.slice(0, 7) + '-01', -i).slice(0, 7)); const paid = new Map(months.map(m => [m, 0])); let year = 0;
        M.live(list).forEach(r => { if (!ids.has(r.subId)) return; const sign = r.type === 'refund' ? -1 : 1, m = r.date.slice(0, 7); if (paid.has(m)) paid.set(m, paid.get(m) + sign * r.amountMinor); if (r.date.slice(0, 4) === today.slice(0, 4)) year += sign * r.amountMinor; });
        const end = M.range('month', today)[1]; let left = 0, full = true; my.filter(s => s.status === 'active').forEach(s => { const k = s.currency === 'KZT' ? 1 : rate(s.currency); if (k == null) { full = false; return; } dates({ ...s, next: roll(s, today) }, today, end).forEach(() => { left += Math.round(s.amountMinor * k); }); });
        return { months, paid: months.map(m => paid.get(m)), year, left, full };
    }

    // ---------- My Money ----------
    function fromMyMoney(data, state, today, now) {
        if (!data || typeof data !== 'object' || !(data.tx || data.subs || data.goals)) throw Error('Это не копия My Money');
        const ids = new Set(state.extra.map(x => x && x.id)), out = { extra: [], todos: [], prices: [], count: {}, skipped: 0 }, put = (kind, rec) => { if (ids.has(rec.id)) { out.skipped++; return false; } ids.add(rec.id); out.extra.push({ createdAt: now, updatedAt: now, ...rec }); out.count[kind] = (out.count[kind] || 0) + 1; return true; };
        const fin = typeof ILFinance === 'undefined' ? require('./finance.js') : ILFinance, tx = fin.importMyMoney({ tx: arr(data.tx) }, state.extra, now), src = new Map(arr(data.tx).map(t => ['my-money:' + String(t.id), t]));
        const subs = arr(data.subs), subId = s => 'sbmm_' + hash(s.id), byName = new Map(subs.map(s => [M.norm(s.name), s]));
        tx.added.forEach(r => {
            const t = src.get(r.sourceId) || {}, m = r.category.match(/^([^:]{1,80}):\s*(.+)$/);
            if (t.goalId) { r.isSystem = true; r.category = 'Накопления'; r.note = clean([m && m[2], r.note].filter(Boolean).join('. '), 2000); }
            else if (m && /^подписка$/i.test(m[1])) { const s = byName.get(M.norm(m[2])); r.category = 'Подписки'; r.note = r.note || m[2]; if (s) r.subId = subId(s); }
            else if (m) { r.category = m[1].trim(); r.subcategory = m[2].trim(); }
            ids.add(r.id); out.extra.push(r); out.count.tx = (out.count.tx || 0) + 1;
        });
        out.skipped += tx.duplicate; out.bad = tx.invalid;
        subs.forEach(s => { const n = money(s.amount), name = clean(s.name, 200); if (!name || !n || n < 0) return; const d = Math.min(31, Math.max(1, parseInt(s.day, 10) || 1)), first = today.slice(0, 8) + '01'; let next = M.monthAdd(first, 0, d); if (next < today) next = M.monthAdd(first, 1, d); const hit = S && S.match(name), days = arr(s.remind).map(Number).filter(Number.isFinite); put('subs', { id: subId(s), kind: 'fin_sub', name, amountMinor: n, currency: 'KZT', period: 'month', next, anchor: next.slice(0, 8) + pad(d), status: 'active', remind: days.length ? [0, 1, 3, 7].reduce((a, b) => Math.abs(b * 1440 - Math.max(...days)) < Math.abs(a * 1440 - Math.max(...days)) ? b : a) : 1, ...(hit ? { catalogId: hit.id } : {}) }); });
        arr(data.goals).forEach(g => { const n = money(g.price), name = clean(g.title, 200); if (!name || !n || n < 0) return; const id = 'glmm_' + hash(g.id), rec = { id, kind: 'fin_goal', name, targetMinor: n, savedMinor: 0, date: '' }; if (/^https?:\/\//i.test(g.url || '')) rec.url = clean(g.url, 1000); if (g.plan && g.plan.active && money(g.plan.amount) > 0) rec.plan = { period: ['day', 'week', 'month'].includes(g.plan.period) ? g.plan.period : 'month', amountMinor: money(g.plan.amount), next: M.validDate(g.plan.lastRun) && g.plan.lastRun >= today ? g.plan.lastRun : today }; put('goals', rec); });
        arr(data.tx).filter(t => t.goalId && money(t.amount)).forEach(t => { const d = when(t.date); if (d) put('saves', { id: 'svmm_' + hash(t.id), kind: 'fin_save', goal: 'glmm_' + hash(t.goalId), date: d.date, amountMinor: money(t.amount) * (t.type === 'income' ? -1 : 1), note: '' }); });
        const cats = arr(data.cats), have = new Set(state.extra.filter(x => x && x.kind === 'fin_cat').map(x => M.norm(x.parent) + '/' + M.norm(x.name)).concat(Object.keys(M.CATS).map(c => '/' + M.norm(c)))), nameOf = new Map(cats.map(c => [c.id, c.name]));
        cats.forEach(c => { const name = clean(typeof c === 'string' ? c : c.name, 160), parent = c.parent ? clean(nameOf.get(c.parent) || '', 160) : ''; if (!name || c.parent && !parent || have.has(M.norm(parent) + '/' + M.norm(name))) return; have.add(M.norm(parent) + '/' + M.norm(name)); put('cats', { id: 'ctmm_' + hash(parent + '/' + name), kind: 'fin_cat', name, parent }); });
        const lim = money(data.limit); if (lim > 0 && !state.extra.some(x => x && x.kind === 'fin_budget' && x.category === ALL)) put('limit', { id: 'bdmm_all', kind: 'fin_budget', category: ALL, period: 'day', limitMinor: lim })   /* в My Money предел дневной */;
        const pig = money(data.savings); if (pig > 0) put('savings', { id: 'acmm_savings', kind: 'fin_account', name: 'Копилка из My Money', type: 'deposit', openingMinor: pig });
        const tid = new Set(state.todos.map(x => x && x.id)), pid = new Set(state.prices.map(x => x && x.id));
        arr(data.shop).forEach(i => { const name = clean(i.name, 200), id = 'tdmm_' + hash(i.id); if (!name) return; if (tid.has(id)) { out.skipped++; return; } out.todos.push({ id, type: 'buy', name, qty: clean(i.qty, 40), price: Number(i.price) > 0 ? Number(i.price) : null, currency: clean(i.currency, 8) || 'KZT', store: clean(i.store, 60), done: !!i.done, addedAt: Number(i.addedAt || i.createdAt) || now, updatedAt: now }); });
        arr(data.prices).forEach(p => { const id = 'prmm_' + hash(p.id), d = when(p.date); if (!clean(p.product, 200) || !(Number(p.price) > 0) || !d) return; if (pid.has(id)) { out.skipped++; return; } out.prices.push({ id, product: clean(p.product, 200), price: Number(p.price), currency: clean(p.currency, 8) || 'KZT', store: clean(p.store, 60), qty: Number(p.qty) || null, unit: clean(p.unit, 10), date: d.date, source: ['shop', 'receipt', 'manual'].includes(p.source) ? p.source : 'manual', updatedAt: now }); });
        out.count.todos = out.todos.length; out.count.prices = out.prices.length; return out;
    }
    const ALL = 'Все расходы';                                           // общий предел: бюджет на все категории сразу

    // ---------- «Мое_подписки» ----------
    function fromPodpiski(data, extra, today, now) {
        const list = arr(data && data.subs); if (!data || !Array.isArray(data.subs)) throw Error('Это не данные «Мое_подписки»');
        const ids = new Set(extra.map(x => x && x.id)), names = new Set(extra.filter(x => x && x.kind === 'fin_sub' && x.status !== 'cancelled').map(x => M.norm(x.name))), out = { extra: [], skipped: 0, count: {} };
        list.forEach(x => {
            const id = 'sbpd_' + hash(x.id), name = clean(x.name, 200), n = money(x.price), anchor = M.validDate(x.anchor) ? x.anchor : today; if (!name || !n || n < 0 || !/^[A-Z]{3}$/.test(x.currency || 'KZT')) { out.bad = (out.bad || 0) + 1; return; }
            if (ids.has(id) || names.has(M.norm(name)) && !x.cancelled) { out.skipped++; return; }
            const period = x.period === 'year' ? 'year' : 'month', rec = { id, kind: 'fin_sub', name, amountMinor: n, currency: x.currency || 'KZT', period, anchor, status: x.cancelled ? 'cancelled' : 'active', remind: 1, createdAt: now, updatedAt: now }; rec.next = roll({ ...rec, next: anchor }, today);
            if (M.validDate(x.start)) rec.start = x.start; if (M.validDate(x.cancelled)) rec.cancelledAt = x.cancelled; if (x.catalogId && S && S.CATALOG.some(c => c.id === x.catalogId)) rec.catalogId = x.catalogId; if (/^https?:\/\/[^\s"'<>]+$/i.test(x.cancel || '')) rec.cancelUrl = String(x.cancel).slice(0, 1000); if (x.note) rec.note = clean(x.note, 1000);
            const was = money(x.priceChanged); if (was > 0 && was !== n) rec.prices = [{ d: rec.start || anchor, n: was }, { d: today, n }];
            ids.add(id); out.extra.push(rec);
        });
        out.count.subs = out.extra.length; return out;
    }

    // ---------- цели ----------
    const goalSaved = (g, saves) => (g.savedMinor || 0) + saves.filter(s => s.goal === g.id && !s.deletedAt).reduce((n, s) => n + s.amountMinor, 0);
    function planNext(p, day) { let d = p.next, n = 0; while (d <= day && n++ < 4000) d = p.period === 'day' ? M.dayAdd(d, 1) : p.period === 'week' ? M.dayAdd(d, 7) : M.monthAdd(d, 1, Number((p.anchor || p.next).slice(8))); return d; }

    // ---------- работа: план и факт ----------
    // rates — расценки «Учёта работы», logs — сделанное. Итоги по каждому виду за период и ряд по дням.
    function workStats(rates, logs, from, to) {
        const by = new Map(rates.map(r => [r.id, { rate: r, qty: 0, sum: 0, days: new Set() }])), days = []; for (let d = from; d <= to && days.length < 400; d = M.dayAdd(d, 1)) days.push(d); const series = new Map(rates.map(r => [r.id, new Map(days.map(d => [d, 0]))]));
        logs.forEach(l => { if (!l || l.date < from || l.date > to) return; const x = by.get(l.rateId); if (!x) return; const q = Number(l.qty) || 0; x.qty += q; x.sum += q * (Number(l.price) || 0); x.days.add(l.date); const s = series.get(l.rateId); if (s.has(l.date)) s.set(l.date, s.get(l.date) + q); });
        return { days, rows: [...by.values()].map(x => ({ rate: x.rate, qty: x.qty, sum: x.sum, days: x.days.size, avg: x.days.size ? x.qty / x.days.size : 0, series: days.map(d => series.get(x.rate.id).get(d)) })) };
    }

    const api = { ALL, COLS, STEP, hash, when, money, flow, csv, xlsx, guess, table, bank, mark, isSub, perYear, roll, dates, paidAlready, withPrice, subStats, fromMyMoney, fromPodpiski, goalSaved, planNext, workStats };
    if (typeof module === 'object' && module.exports) module.exports = api; else root.ILImport = api;
})(typeof globalThis === 'object' ? globalThis : this);
