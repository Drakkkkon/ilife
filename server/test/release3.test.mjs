// 3.0.0: перенос из My Money и «Мое_подписки», таблицы, выписка банка, подписки, цели, работа
import test from 'node:test'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import { deflateRawSync } from 'node:zlib';
const require = createRequire(import.meta.url), I = require('../../src/js/money-import.js'), M = require('../../src/js/imoney-core.js'), S = require('../../src/js/subs-core.js');
const T = '2026-12-27', NOW = Date.parse(T);
const mm = () => ({ tx: [
  { id: '1', type: 'income', amount: 350000, category: 'Зарплата', date: '2026-12-05T10:00' }, { id: '2', type: 'expense', amount: 4990, category: 'Подписка: Netflix', date: '2026-12-10T10:00' },
  { id: '3', type: 'expense', amount: 1200.5, category: 'Еда: Кофе', date: '2026-12-11T09:30', comment: 'латте' }, { id: 'gs1', type: 'expense', amount: 10000, category: 'Цель: Ноутбук', goalId: 'g1', date: '2026-12-12T09:00' },
  { id: '5', type: 'expense', amount: 48.5, origAmount: .1, currency: 'USD', category: 'Прочее', date: '2026-12-13' }, { id: '6', type: 'expense', amount: -5, category: 'x', date: '2026-12-13' }],
  subs: [{ id: 's1', name: 'Netflix', amount: 4990, day: 31, time: '10:00', remind: [1440] }, { id: 's2', name: '', amount: 5, day: 1 }],
  goals: [{ id: 'g1', title: 'Ноутбук', price: 400000, url: 'https://kaspi.kz/x', plan: { period: 'month', amount: 10000, active: true, start: '2026-01-12', lastRun: '2026-12-12' } }],
  cats: [{ id: 'c1', name: 'Кот' }, { id: 'c2', name: 'Корм', parent: 'c1' }, { id: 'c3', name: 'Продукты' }], shop: [{ id: 'p1', name: 'Молоко', price: 450, done: false }], prices: [{ id: 'r1', product: 'Молоко', price: 450, currency: 'KZT', store: 'Магнум', qty: 1, unit: 'л', date: '2026-12-01', source: 'receipt' }], limit: 15000, savings: 32000.4 });
const st = (extra = [], todos = [], prices = []) => ({ extra, todos, prices });
test('My Money: переносится всё, повтор ничего не добавляет', () => {
  const r = I.fromMyMoney(mm(), st(), T, NOW), of = k => r.extra.filter(x => x.kind === k);
  assert.deepEqual(r.count, { tx: 5, subs: 1, goals: 1, saves: 1, cats: 2, limit: 1, savings: 1, todos: 1, prices: 1 }); assert.equal(r.bad, 1);
  const sub = of('fin_sub')[0]; assert.equal(sub.next, '2026-12-31'); assert.equal(sub.catalogId, 'netflix'); assert.equal(sub.remind, 1); assert.equal(M.nextPay(sub), '2027-01-31');
  const tx = of('finance_tx'); assert.equal(tx.find(x => x.note === 'Netflix').subId, sub.id); const cof = tx.find(x => x.note === 'латте'); assert.deepEqual([cof.category, cof.subcategory, cof.amountMinor], ['Еда', 'Кофе', 120050]);
  assert.equal(M.totals(tx).expense, 499000 + 120050 + 4850, 'накопление не считается расходом'); assert.equal(I.goalSaved(of('fin_goal')[0], of('fin_save')), 1000000);
  assert.deepEqual([of('fin_budget')[0].period, of('fin_budget')[0].limitMinor], ['day', 1500000]); assert.equal(of('fin_account')[0].openingMinor, 3200040);
  const again = I.fromMyMoney(mm(), st(r.extra, r.todos, r.prices), T, NOW + 5); assert.equal(again.extra.length + again.todos.length + again.prices.length, 0);
  const other = I.fromMyMoney(mm(), st(), T, NOW + 9); assert.deepEqual(other.extra.map(x => x.id), r.extra.map(x => x.id), 'на втором устройстве те же номера');
});
test('My Money: чужой файл отклоняется, данные в виде объекта читаются', () => { assert.throws(() => I.fromMyMoney({ a: 1 }, st(), T, NOW)); const d = mm(); d.tx = Object.fromEntries(d.tx.map((t, i) => [i, t])); assert.equal(I.fromMyMoney(d, st(), T, NOW).count.tx, 5); });
test('«Мое_подписки»: отмена, цена до изменения, ссылка, повтор', () => {
  const d = { subs: [{ id: 'a', name: 'Spotify', price: 2490, currency: 'KZT', period: 'month', anchor: '2025-01-31', start: '2025-01-31', priceChanged: 1990, catalogId: 'spotify' }, { id: 'b', name: 'Старое', price: 5, currency: 'USD', period: 'year', anchor: '2024-02-29', cancelled: '2025-03-01', cancel: 'javascript:alert(1)' }, { id: 'c', name: 'Плохая', price: 'x' }] };
  const r = I.fromPodpiski(d, [], T, NOW), [a, b] = r.extra; assert.equal(a.next, '2026-12-31'); assert.deepEqual(a.prices.map(x => x.n), [199000, 249000]); assert.equal(b.status, 'cancelled'); assert.equal(b.cancelUrl, undefined); assert.equal(b.next, '2027-02-28'); assert.equal(r.bad, 1); assert.equal(I.fromPodpiski(d, r.extra, T, NOW).extra.length, 0);
});
test('числа и даты', () => {
  for (const [v, n] of [['1 234,56 ₸', 123456], ['-1,234.50', -123450], ['(500)', -50000], ['1.234,5', 123450], ['', null], ['абв', null], [12.345, 1235], ['12 000 тг', 1200000]]) assert.equal(I.money(v), n, String(v));
  assert.deepEqual(I.when('05.12.26 14:03'), { date: '2026-12-05', time: '14:03' }); assert.equal(I.when('12/27/2026').date, '2026-12-27'); assert.equal(I.when('7 мая 2026').date, '2026-05-07'); assert.equal(I.when('31.02.2026'), null); assert.equal(I.when(46383).date, '2026-12-27');
});
test('CSV: столбцы, знаки, итоги, повтор и похожие', () => {
  const rows = I.csv('\ufeffДата;Сумма;Категория;Комментарий\r\n05.12.2026;-1500;"Еда: Обед";"кафе ""Арай"""\r\n06.12.2026;300000;Зарплата;\r\n06.12.2026;-500;Такси;\r\n06.12.2026;-500;Такси;\r\nИтого;1;;\r\n31.12.2027;-5;x;\r\n;-5;x;'), g = I.guess(rows);
  assert.deepEqual(g.map, { date: 0, amount: 1, category: 2, note: 3 }); const r = I.table(rows, g, [], T); assert.deepEqual(r.map(x => x.state), ['new', 'new', 'new', 'new', 'bad', 'bad']); assert.equal(r[0].rec.subcategory, 'Обед'); assert.equal(r[0].rec.note, 'кафе "Арай"'); assert.equal(r[1].rec.type, 'income'); assert.notEqual(r[2].rec.id, r[3].rec.id);
  const saved = r.filter(x => x.rec).map(x => x.rec); assert.ok(I.table(rows, g, saved, T).filter(x => x.rec).every(x => x.state === 'same'));
  const hand = [{ id: 'h', kind: 'finance_tx', type: 'expense', date: '2026-12-04', amountMinor: 150000, currency: 'KZT', category: 'Кафе', note: '' }]; assert.equal(I.table(rows, g, hand, T)[0].state, 'like');
});
function zip(files) { const parts = [], cen = []; let at = 0; for (const [name, text] of files) { const n = Buffer.from(name), raw = Buffer.from(text), z = deflateRawSync(raw), h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(8, 8); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26); parts.push(h, n, z); const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(z.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42); cen.push(c, n); at += 30 + n.length + z.length; } const cd = Buffer.concat(cen), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(at, 16); return Buffer.concat([...parts, cd, e]); }
test('XLSX: собственная выгрузка iMoney читается обратно без потерь', async () => {
  const tx = [M.tx({ type: 'expense', date: '2026-12-01', time: '10:05', amount: '1234,56', category: 'Продукты', subcategory: 'Хлеб & <соль>', shop: 'Магнум "А"', note: 'ё' }), M.tx({ type: 'income', date: '2026-12-02', amount: '300000', category: 'Зарплата' })], book = zip(M.xlsxFiles([{ name: 'Операции', rows: [M.EXPORT_HEAD, ...M.exportRows(tx, [])], widths: [] }]));
  const [sh] = await I.xlsx(new Uint8Array(book)), r = I.table(sh.rows, I.guess(sh.rows), [], T).filter(x => x.rec).map(x => x.rec); assert.equal(r.length, 2); const e = r.find(x => x.type === 'expense'); assert.deepEqual([e.date, e.time, e.amountMinor, e.category, e.subcategory, e.shop], ['2026-12-01', '10:05', 123456, 'Продукты', 'Хлеб & <соль>', 'Магнум "А"']); assert.equal(r.find(x => x.type === 'income').amountMinor, 30000000);
});
test('XLSX: не книга, обрезанный файл', async () => { await assert.rejects(I.xlsx(new Uint8Array(100)), /xlsx/); await assert.rejects(I.xlsx(new Uint8Array(zip([['a.txt', 'x']]))), /листов/); });
test('выписка банка и сообщения', () => {
  const r = I.bank('Краткое содержание операций\n05.12.26 - 1 500,00 ₸ Покупка MAGNUM ASTANA\n06.12.26 + 20 000,00 ₸ Пополнение Иван И.\n07.12.26 - 3 000,00 ₸ Перевод Анна С.\nДоступно на 07.12.26 +45 100,50 ₸\nПокупка 4 990 ₸ NETFLIX.COM. Доступно: 40 110,50 ₸\nПокупка 900 ₸ отклонена', [], T);
  assert.equal(r.items.length, 4); assert.deepEqual(r.items.map(x => [x.rec.type, x.rec.amountMinor]), [['expense', 150000], ['income', 2000000], ['expense', 300000], ['expense', 499000]]); assert.equal(r.items[0].rec.shop, 'MAGNUM ASTANA'); assert.equal(r.items[2].own, true); assert.equal(r.items[3].rec.date, T); assert.match(r.items[3].rec.shop, /NETFLIX/); assert.equal(r.balance, 4011050);
  const known = [{ id: 'k', kind: 'finance_tx', type: 'expense', date: '2026-11-01', amountMinor: 1, currency: 'KZT', category: 'Продукты', shop: 'Magnum Astana', note: '' }]; assert.equal(I.bank('05.12.26 - 1 500,00 ₸ Покупка MAGNUM ASTANA', known, T).items[0].rec.category, 'Продукты');
});
test('подписка: уже записанное списание находится, чужое нет', () => {
  const s = { id: 's', name: 'Netflix', catalogId: 'netflix', amountMinor: 499000 }, tx = o => ({ id: Math.random() + '', kind: 'finance_tx', type: 'expense', date: '2026-12-26', amountMinor: 499000, currency: 'KZT', category: 'Подписки', shop: 'NETFLIX.COM', note: '', ...o });
  assert.ok(I.paidAlready(s, T, 499000, [tx()])); assert.equal(I.paidAlready(s, T, 499000, [tx({ subId: 'x' })]), null); assert.equal(I.paidAlready(s, T, 499000, [tx({ date: '2026-12-01' })]), null); assert.equal(I.paidAlready(s, T, 499000, [tx({ shop: 'Магнум', category: 'Еда' })]), null); assert.ok(I.paidAlready(s, T, 499000, [tx({ shop: 'Kaspi', category: 'Еда', date: T })]));
});
test('подписки: статистика, прогноз, история цены', () => {
  const subs = [{ id: 'a', status: 'active', currency: 'KZT', amountMinor: 1000, period: 'week', next: '2026-12-01', anchor: '2026-12-01' }, { id: 'b', status: 'active', flow: 'bill', currency: 'KZT', amountMinor: 9e6, period: 'month', next: '2026-12-28' }, { id: 'c', status: 'active', currency: 'USD', amountMinor: 1000, period: 'month', next: '2026-12-30' }];
  const tx = [{ kind: 'finance_tx', id: '1', type: 'expense', date: '2026-12-02', amountMinor: 700, subId: 'a' }, { kind: 'finance_tx', id: '2', type: 'expense', date: '2026-01-02', amountMinor: 300, subId: 'a' }, { kind: 'finance_tx', id: '3', type: 'expense', date: '2026-12-02', amountMinor: 9e6, subId: 'b' }], r = I.subStats(subs, tx, T, c => c === 'USD' ? 500 : null);
  assert.equal(r.year, 1000); assert.equal(r.paid.at(-1), 700); assert.equal(r.left, 1000 + 500000, 'один вторник и доллары по курсу, регулярный платёж не входит'); const p = I.withPrice({ id: 'a', amountMinor: 1000, start: '2026-01-01' }, 1500, T); assert.deepEqual(p.prices, [{ d: '2026-01-01', n: 1000 }, { d: T, n: 1500 }]); assert.equal(I.withPrice(p, 1500, T).prices.length, 2);
});
test('цели: план не съезжает с 31-го', () => { assert.equal(I.planNext({ period: 'month', next: '2027-01-31', anchor: '2026-12-31' }, '2027-01-31'), '2027-02-28'); assert.equal(I.planNext({ period: 'month', next: '2027-02-28', anchor: '2026-12-31' }, '2027-02-28'), '2027-03-31'); });
test('работа: итоги по видам', () => { const r = I.workStats([{ id: 'r', name: 'Сканирование' }], [{ rateId: 'r', date: '2026-12-26', qty: 10, price: 5 }, { rateId: 'r', date: '2026-12-26', qty: 5, price: 5 }, { rateId: 'r', date: '2026-12-01', qty: 99 }, { rateId: 'нет', date: '2026-12-26', qty: 1 }], '2026-12-21', T); assert.deepEqual([r.days.length, r.rows[0].qty, r.rows[0].sum, r.rows[0].avg, r.rows[0].series[5]], [7, 15, 75, 15, 15]); });
test('каталог и поиск подписок в сообщениях', () => { const d = n => Date.parse('2026-0' + n + '-10T10:00'), f = S.find([7, 8, 9].map(n => ({ t: 'Покупка 4 990 ₸ NETFLIX.COM Доступно 10 ₸', d: d(n) })), { today: NOW }); assert.equal(f[0].catalogId, 'netflix'); assert.equal(f[0].period, 'month'); assert.equal(f[0].next, '2027-01-10'); assert.ok(S.CATALOG.every(c => !c.icon && (!c.cancel || c.cancel.startsWith('https://')))); });
