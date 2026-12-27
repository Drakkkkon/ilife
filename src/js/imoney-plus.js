'use strict';
// =====================================================================================================
// iLife 3.0 — iMoney: ПОДПИСКИ И РЕГУЛЯРНЫЕ ПЛАТЕЖИ, ЦЕЛИ С НАКОПЛЕНИЯМИ, БЮДЖЕТЫ, ПЕРЕНОС ДАННЫХ, СТЕНА ОБЗОРА.
// Расчёты и разбор файлов — money-import.js и subs-core.js, запись — только через imSave.
// Запись fin_sub: flow — sub (или пусто) подписка, bill регулярный платёж, income регулярный доход; trialUntil, start,
// cancelledAt, cancelUrl, catalogId, category, prices [{ d, n }] — история цены. Накопления цели — записи fin_save.
// =====================================================================================================
const IP = { flow: 'sub', st: 'active' };
const IP_FLOW = { sub: 'Подписки', bill: 'Регулярные платежи', income: 'Зарплата и доходы' };
const ipFlow = s => s.flow || 'sub';
const ipService = s => ILSubs.CATALOG.find(c => c.id === s.catalogId) || ILSubs.match(String(s.name || '')) || null;
const ipCancelUrl = s => { const u = s.cancelUrl || (ipService(s) || {}).cancel || ''; return /^https?:\/\/[^\s"'<>]+$/i.test(u) ? u : ''; };
const ipKzt = (n, cur) => { const k = cur === 'KZT' ? 1 : currencyRate(cur); return k == null ? null : Math.round(n * k); };
const ipSaves = () => imList('fin_save');
const ipGoalSaved = g => ILImport.goalSaved(g, ipSaves());
const ipInk = hex => { const v = [1, 3, 5].map(i => { const x = parseInt(hex.slice(i, i + 2), 16) / 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2] > .179 ? '#14141a' : '#ffffff'; };
function ipAvatar(s) { const c = ipService(s); return '<span class="ip-av" aria-hidden="true"' + (c ? ' style="background:' + esc(c.color) + ';color:' + ipInk(c.color) + '"' : '') + '>' + esc((c && c.letter) || String(s.name || '?').charAt(0).toUpperCase()) + '</span>'; }

// ---------- Подписки ----------
function renderImSubs() {
    const host = $('#im-subs'); if (!host) return; const today = todayKey(), all = imList('fin_sub'), mine = all.filter(s => ipFlow(s) === IP.flow), subs = mine.filter(s => IP.st === 'all' || s.status === IP.st).sort((a, b) => (a.status !== 'active') - (b.status !== 'active') || String(a.next).localeCompare(String(b.next)));
    const act = mine.filter(s => s.status === 'active'); let year = 0, full = true; act.forEach(s => { const k = ipKzt(ILImport.perYear(s), s.currency); if (k == null) full = false; else year += k; });
    const st = ILImport.subStats(all.map(s => ipFlow(s) === IP.flow ? { ...s, flow: 'sub' } : { ...s, flow: 'bill' }), imTx(), today, c => currencyRate(c)), txBy = new Map(); imTx().forEach(r => { if (r.subId) { if (!txBy.has(r.subId)) txBy.set(r.subId, []); txBy.get(r.subId).push(r); } });
    const inc = IP.flow === 'income', cnt = f => all.filter(s => ipFlow(s) === f && s.status === 'active').length, part = full ? '' : 'без валют, для которых нет курса';
    const seg = (act2, list, cur, label) => '<div class="seg" role="group" aria-label="' + label + '">' + list.map(([k, n]) => '<button type="button" data-im="' + act2 + ':' + k + '" class="' + (k === cur ? 'is-on active' : '') + '" aria-pressed="' + (k === cur) + '">' + esc(n) + '</button>').join('') + '</div>';
    host.innerHTML = '<div class="im-bar">' + seg('subflow', Object.entries(IP_FLOW).map(([k, n]) => [k, n + (cnt(k) ? ' · ' + cnt(k) : '')]), IP.flow, 'Вид') + '<span class="im-grow"></span>' + imBtn('sub:', inc ? 'Доход' : IP.flow === 'bill' ? 'Платёж' : 'Подписка', 'add', 'btn-primary') + (IP.flow === 'sub' ? imBtn('subfind', 'Найти подписки', 'search') : '') + '</div>' +
        '<div class="im-metrics"><div><span>В месяц</span><b>' + imMoney(Math.round(year / 12)) + '</b><small>' + (part || 'в среднем') + '</small></div><div><span>В год</span><b>' + imMoney(year) + '</b></div><div><span>До конца месяца</span><b>' + imMoney(st.left) + '</b><small>' + (inc ? 'ожидается' : 'ещё спишется') + '</small></div><div><span>' + (inc ? 'Получено' : 'Оплачено') + ' в этом году</span><b>' + imMoney(Math.abs(st.year)) + '</b><small>по записанным операциям</small></div></div>' +
        (st.paid.some(Boolean) ? imCard(inc ? 'Получено по месяцам' : 'Оплачено по месяцам', '<div id="ip-chart"></div>') : '') +
        '<div class="im-bar ip-filter">' + seg('subst', [['active', 'Действуют'], ['paused', 'На паузе'], ['cancelled', 'Отменены'], ['all', 'Все']], IP.st, 'Состояние') + '</div>' +
        '<div class="im-subs">' + (subs.map(s => ipSubCard(s, (txBy.get(s.id) || []).sort((a, b) => b.date.localeCompare(a.date)), today)).join('') || '<p class="hint">' + (mine.length ? 'С таким состоянием записей нет.' : inc ? 'Добавьте зарплату или другой регулярный доход: iLife напомнит о дате и посчитает год.' : IP.flow === 'bill' ? 'Аренда, интернет, связь, кредит: всё, что платится по расписанию.' : 'Добавьте подписку вручную, найдите её по сообщениям банка или перенесите из «Мое_подписки» («Операции» → «Перенос данных»).') + '</p>') + '</div>';
    if ($('#ip-chart')) imChart($('#ip-chart'), { title: 'По месяцам', h: 170, labels: st.months.map(m => MONTHS_NOM[+m.slice(5) - 1].slice(0, 3)), full: st.months.map(m => medMonthTitle(+m.slice(0, 4), +m.slice(5) - 1)), ticks: 12, series: [{ name: inc ? 'Доходы' : 'Расходы', cls: inc ? 'im-c-in' : 'im-c-out', values: st.paid.map(Math.abs) }] });
}
function ipSubCard(s, pays, today) {
    const d = medDaysBetween(today, s.next), url = ipCancelUrl(s), inc = ipFlow(s) === 'income', trial = s.status === 'active' && s.trialUntil && s.trialUntil >= today, was = s.prices && s.prices.length > 1 ? s.prices[s.prices.length - 2] : null;
    return '<div class="card im-card ip-sub' + (s.status !== 'active' ? ' is-off' : '') + '"><h3 class="card-title">' + ipAvatar(s) + '<span class="ttl">' + esc(s.name) + '</span><button type="button" class="icon-btn" data-im="sub:' + esc(s.id) + '" aria-label="Изменить: ' + esc(s.name) + '">' + ic('edit') + '</button></h3><div class="card-body"><p class="un-value"><b>' + imCur(s.amountMinor, s.currency) + '</b> ' + esc(ILMoney.PERIODS[s.period]) + '</p>' +
        '<p>' + (s.status === 'paused' ? 'На паузе' : s.status === 'cancelled' ? 'Отменена' + (s.cancelledAt ? ' ' + imDate(s.cancelledAt) : '') : (d < 0 ? 'Дата прошла: ' : inc ? 'Следующий доход: ' : 'Следующая оплата: ') + imDate(s.next) + (d >= 0 && d <= 7 ? ' (' + ppIn(d) + ')' : '')) + '</p>' +
        (trial ? '<p><span class="chip is-on">Пробный период до ' + imDate(s.trialUntil) + '</span></p>' : '') + (was ? '<p class="hint">Цена менялась: было ' + imCur(was.n, s.currency) + '</p>' : '') + (s.note ? '<p class="hint">' + esc(s.note) + '</p>' : '') +
        '<div class="btn-group">' + (s.status === 'active' ? imBtn('pay:' + s.id, inc ? 'Записать доход' : 'Записать оплату', 'check') : imBtn('substate:active:' + s.id, 'Возобновить', 'undo')) + (s.status === 'active' && ipFlow(s) === 'sub' ? '<a class="btn" target="_blank" rel="noopener noreferrer" href="' + esc(url || 'https://www.google.com/search?q=' + encodeURIComponent('как отменить подписку ' + s.name)) + '">' + ic('open_in_new') + 'Отменить</a>' + imBtn('substate:cancelled:' + s.id, 'Уже отменена') : '') + '</div>' +
        (pays.length ? '<details><summary>История: ' + pays.length + '</summary>' + pays.slice(0, 24).map(imRow).join('') + '</details>' : '') + '</div></div>';
}
function imSubState(id, status) { const s = extra.find(x => x && x.id === id); if (!s) return; const r = { ...s, status }; if (status === 'cancelled') r.cancelledAt = todayKey(); else { delete r.cancelledAt; r.next = ILImport.roll(s, todayKey()); } if (imSave([r])) toast(status === 'cancelled' ? 'Отмечена отменённой. Напоминаний больше не будет' : 'Снова действует'); }
function imSubSheet(id, preset) {
    const old = extra.find(x => x && x.id === id), s = old || { flow: IP.flow, ...(preset || {}) }, flow = ipFlow(s), inc = flow === 'income', one = { sub: 'Подписка', bill: 'Регулярный платёж', income: 'Регулярный доход' }[flow];
    const f = imForm(old ? one : 'Новая запись: ' + one.toLowerCase(), [
        { html: '<label class="im-wide"><span>Название</span><input name="name" list="ip-names" maxlength="200" autocomplete="off" value="' + esc(s.name || '') + '"><datalist id="ip-names">' + (flow === 'sub' ? ILSubs.CATALOG.map(c => '<option value="' + esc(c.name) + '">').join('') : '') + '</datalist></label>' },
        { name: 'amount', label: inc ? 'Сумма' : 'Стоимость', value: imNum(s.amountMinor), money: true }, { name: 'currency', label: 'Валюта', value: s.currency || 'KZT', options: Object.entries(TX_CURRENCIES).map(([k, v]) => [k, v.sign + ' ' + v.name]) },
        { name: 'period', label: 'Как часто', value: s.period || 'month', options: Object.entries(ILMoney.PERIODS) }, { name: 'next', label: inc ? 'Следующая дата' : 'Следующая оплата', type: 'date', value: s.next || todayKey() },
        { name: 'status', label: 'Состояние', value: s.status || 'active', options: [['active', 'Действует'], ['paused', 'На паузе'], ['cancelled', inc ? 'Больше не приходит' : 'Отменена']] }, { name: 'remind', label: 'Напомнить', value: String(s.remind == null ? 1 : s.remind), options: [['-1', 'не напоминать'], ['0', 'в этот день'], ['1', 'за день'], ['3', 'за 3 дня'], ['7', 'за неделю']] },
        { html: '<label><span>Категория</span><input name="category" list="ip-cats" maxlength="160" value="' + esc(s.category || (flow === 'sub' ? 'Подписки' : inc ? 'Зарплата' : 'Жильё')) + '"><datalist id="ip-cats">' + imCats().map(c => '<option value="' + esc(c) + '">').join('') + '</datalist></label>' }, { name: 'start', label: 'С какого числа', type: 'date', value: s.start },
        ...(flow === 'sub' ? [{ name: 'trialUntil', label: 'Пробный период до', type: 'date', value: s.trialUntil }, { name: 'cancelUrl', label: 'Страница отмены (ссылка)', value: s.cancelUrl, ph: 'известные сервисы — сами' }] : []), { name: 'note', label: 'Заметка', value: s.note, wide: true }
    ], d => {
        const name = d.name.trim(); if (!name) throw Error('Укажите название'); if (!ILMoney.validDate(d.next)) throw Error('Укажите дату'); const amountMinor = ILMoney.minor(d.amount); if (amountMinor <= 0) throw Error('Сумма должна быть больше нуля');
        if (d.cancelUrl && !/^https?:\/\/[^\s"'<>]+$/i.test(d.cancelUrl.trim())) throw Error('Ссылка должна начинаться с https://'); for (const k of ['start', 'trialUntil']) if (d[k] && !ILMoney.validDate(d[k])) throw Error('Проверьте даты');
        const same = imList('fin_sub').find(x => x.id !== s.id && x.status === 'active' && d.status === 'active' && ipFlow(x) === flow && ILMoney.norm(x.name) === ILMoney.norm(name) && x.currency === d.currency && x.amountMinor === amountMinor); if (same) throw Error('Такая запись уже есть');
        let next = d.next; if (d.trialUntil && !old && next < d.trialUntil) next = d.trialUntil;                    // пока идёт пробный период, списания нет
        const hit = flow === 'sub' && ILSubs.match(name), rec = { ...ILImport.withPrice(old || {}, amountMinor, todayKey()), id: s.id && old ? s.id : uid('sb'), kind: 'fin_sub', name, currency: d.currency, period: d.period, next, anchor: next === s.next ? s.anchor || next : next, status: d.status, remind: +d.remind, category: d.category.trim() || 'Подписки' };
        if (flow !== 'sub') rec.flow = flow; if (old && old.currency !== d.currency) delete rec.prices; if (preset && preset.prices && !old) rec.prices = preset.prices;
        for (const [k, v] of [['start', d.start], ['trialUntil', d.trialUntil], ['cancelUrl', (d.cancelUrl || '').trim()], ['note', d.note.trim()], ['catalogId', hit ? hit.id : ''], ['cancelledAt', d.status === 'cancelled' ? s.cancelledAt || todayKey() : '']]) if (v) rec[k] = v; else delete rec[k];
        IP.flow = flow; if (IP.st !== 'all') IP.st = rec.status; return imSave([rec]);
    }, old ? [{ label: 'Удалить', kind: 'danger', onClick: () => { setTimeout(() => imDelete(s.id, one + ' «' + s.name + '»'), 230); } }] : null);
    return f;
}
// Оплата записывается один раз: номер операции зависит от подписки и срока, поэтому второе устройство не создаст вторую
function imSubPay(id) {
    const s = extra.find(x => x && x.id === id); if (!s) return; const acc = imList('fin_account'), inc = ipFlow(s) === 'income', kzt = ipKzt(s.amountMinor, s.currency), day = s.next < todayKey() ? s.next : todayKey(), txId = 'sp_' + s.id + '_' + s.next;
    const found = kzt == null ? null : ILImport.paidAlready(s, s.next, kzt, imTx()) || ILImport.paidAlready(s, todayKey(), kzt, imTx());
    if (found) { openSheet({ title: 'Похоже, это уже записано', html: '<p>' + esc(imDate(found.date) + ' · ' + (found.shop || found.note || found.category) + ' · ' + imMoney(found.amountMinor)) + '</p><p class="hint">Привяжите эту операцию, и вторая запись не появится.</p>', actions: [{ label: 'Это другая', onClick: () => { setTimeout(() => ipPayForm(s, { acc, inc, kzt, day, txId }), 230); } }, { label: 'Привязать', kind: 'primary', onClick: () => { const now = extra.find(x => x.id === found.id), sub = extra.find(x => x.id === s.id); if (now && sub && imSave([{ ...now, subId: s.id }, { ...sub, next: ILMoney.nextPay(sub) }])) toast('Операция привязана, следующая дата: ' + imDate(ILMoney.nextPay(sub))); } }] }); return; }
    ipPayForm(s, { acc, inc, kzt, day, txId });
}
function ipPayForm(s, o) {
    imForm((o.inc ? 'Доход: ' : 'Оплата: ') + s.name, [{ name: 'amount', label: (o.inc ? 'Получено' : 'Списано') + ' в тенге', value: o.kzt == null ? '' : imNum(o.kzt), money: true }, { name: 'date', label: 'Дата', type: 'date', value: o.day }, ...(o.acc.length ? [{ name: 'accountId', label: 'Счёт', options: [['', 'Не указан'], ...o.acc.map(a => [a.id, a.name])] }] : []), { html: s.currency === 'KZT' ? '' : '<p class="hint im-wide">Сумма пересчитана по курсу. Поправьте её по выписке банка.</p>' }], d => {
        if (d.date > todayKey()) throw Error('Эта дата ещё не наступила'); if (imTx().some(r => r.id === o.txId || r.subId === s.id && r.date === d.date)) throw Error('Оплата за этот срок уже записана');
        const sub = extra.find(x => x.id === s.id) || s; if (sub.next !== s.next) throw Error('Оплата за этот срок уже записана на другом устройстве');
        const rec = { id: o.txId, ...ILMoney.tx({ type: o.inc ? 'income' : 'expense', date: d.date, amount: d.amount, category: s.category || (o.inc ? 'Зарплата' : 'Подписки'), note: s.name, accountId: d.accountId, subId: s.id }) }; if (s.currency !== 'KZT') rec.original = { currency: s.currency, amount: s.amountMinor / 100 };
        return imSave([rec, { ...sub, next: ILMoney.nextPay(sub) }]);
    });
}
// Поиск подписок: по записанным операциям и по вставленным сообщениям банка. Текст остаётся на устройстве.
function ipFind(text) {
    const today = todayKey(), msgs = imTx().filter(r => r.type === 'expense' && !r.subId && !r.isSystem).map(r => ({ t: 'Покупка ' + (r.amountMinor / 100) + ' ₸ ' + (r.shop || r.note || r.category), d: keyToMs(r.date) }));
    String(text || '').split(/\n/).forEach(l => { const m = l.match(/(\d{1,2}[./]\d{1,2}[./]\d{2,4})/), d = m && ILImport.when(m[1]); if (l.trim()) msgs.push({ t: l.replace(/\d{1,2}[./]\d{1,2}[./]\d{2,4}/g, ' '), d: keyToMs(d ? d.date : today) }); });
    const have = imList('fin_sub'), names = new Set(have.map(s => ILMoney.norm(s.name))), ids = new Set(have.map(s => s.catalogId).filter(Boolean));
    return ILSubs.find(msgs, { today: keyToMs(today) }).filter(x => !names.has(ILMoney.norm(x.name)) && !ids.has(x.catalogId));
}
function ipFindSheet() {
    const node = document.createElement('div'); node.innerHTML = '<p class="hint">iLife смотрит на записанные операции. Чтобы нашлось больше, вставьте сообщения банка, по одному в строке. Текст никуда не отправляется и не сохраняется.</p><textarea class="ai-data" rows="4" maxlength="200000" aria-label="Сообщения банка" placeholder="05.12.2026 Покупка 4 990 ₸ NETFLIX.COM"></textarea><div class="ip-found"></div>'; let list = [];
    const draw = () => { list = ipFind($('textarea', node).value); $('.ip-found', node).innerHTML = list.map((x, i) => '<div class="im-line-btn">' + ipAvatar(x) + '<span>' + esc(x.name) + '<small>' + esc(imCur(Math.round(x.price * 100), x.currency) + ' ' + ILMoney.PERIODS[x.period] + ' · списаний: ' + x.count + (x.confidence === 'high' ? '' : ' · проверьте')) + '</small></span><button type="button" class="btn" data-add="' + i + '">Добавить</button></div>').join('') || '<p class="hint">Новых подписок не нашлось.</p>'; };
    const sh = openSheet({ title: 'Найти подписки', node, actions: [{ label: 'Закрыть' }] }); draw(); $('textarea', node).addEventListener('input', debounce(draw, 350));
    node.addEventListener('click', e => { const b = e.target.closest('[data-add]'); if (!b) return; const x = list[+b.dataset.add]; sh.close(); setTimeout(() => imSubSheet('', { flow: 'sub', name: x.name, amountMinor: Math.round(x.price * 100), currency: x.currency, period: x.period, next: x.next, start: x.start, ...(x.priceChanged ? { prices: [{ d: x.start, n: Math.round(x.priceChanged * 100) }, { d: x.lastCharge, n: Math.round(x.price * 100) }] } : {}) }), 230); });
}

// ---------- Бюджеты и цели ----------
function ipBudgets() {
    const today = todayKey(), [a, b] = ILMoney.range('month', today), rows = imTx().filter(r => ILMoney.inRange(r, a, b)), spent = new Map(ILMoney.byCategory(rows).map(c => [c.category, c.sum])), all = l => Math.max(0, ILMoney.totals(l).expense);
    return imList('fin_budget').map(x => ({ x, day: x.period === 'day', sum: x.category === ILImport.ALL ? all(x.period === 'day' ? rows.filter(r => r.date === today) : rows) : Math.max(0, spent.get(x.category) || 0) })).sort((p, q) => (q.x.category === ILImport.ALL) - (p.x.category === ILImport.ALL) || p.x.category.localeCompare(q.x.category, 'ru'));
}
const ipBudgetHtml = l => l.map(({ x, day, sum }) => { const k = sum / x.limitMinor; return '<button type="button" class="im-cat" data-im="budget:' + esc(x.id) + '"><span>' + esc(x.category) + (day ? ' за сегодня' : '') + '</span><b>' + imMoney(sum) + ' из ' + imMoney(x.limitMinor) + '</b><i class="' + (k > 1 ? 'im-over' : '') + '"><u style="width:' + Math.min(100, k * 100).toFixed(1) + '%"></u></i><small>' + (k > 1 ? 'больше предела на ' + imMoney(sum - x.limitMinor) : 'осталось ' + imMoney(x.limitMinor - sum)) + '</small></button>'; }).join('');
function ipGoalHtml(g, tools) {
    const saved = ipGoalSaved(g), k = saved / g.targetMinor, left = g.targetMinor - saved, days = g.date ? medDaysBetween(todayKey(), g.date) : 0;
    return '<div class="ip-goal"><button type="button" class="im-cat" data-im="goal:' + esc(g.id) + '"><span>' + esc(g.name) + '</span><b>' + imMoney(saved) + ' из ' + imMoney(g.targetMinor) + '</b><i><u style="width:' + Math.max(0, Math.min(100, k * 100)).toFixed(1) + '%"></u></i><small>' + (left <= 0 ? 'Цель достигнута' : 'осталось ' + imMoney(left) + (g.date ? ' к ' + imDate(g.date) + (days > 0 ? ', по ' + imMoney(Math.ceil(left / Math.max(1, Math.ceil(days / 30.4)))) + ' в месяц' : '') : '') + (g.plan ? ' · план: ' + imMoney(g.plan.amountMinor) + ' ' + { day: 'в день', week: 'в неделю', month: 'в месяц' }[g.plan.period] : '')) + '</small></button>' + (tools ? '<div class="btn-group">' + imBtn('save:' + g.id, 'Отложить', 'add') + (g.url ? '<a class="btn" target="_blank" rel="noopener noreferrer" href="' + esc(g.url) + '">' + ic('open_in_new') + 'Товар</a>' : '') + imBtn('saves:' + g.id, 'История') + '</div>' : '') + '</div>';
}
function renderImPlans() {
    const host = $('#im-plans'); if (!host) return; const wish = todos.filter(t => t && t.type === 'buy' && !t.done), goals = imList('fin_goal');
    host.innerHTML = '<div class="im-cols"><div>' + imCard('Бюджеты', (ipBudgetHtml(ipBudgets()) || '<p class="hint">Задайте предел для категории или для всех расходов, и iLife покажет, сколько осталось.</p>') + imBtn('budget:', 'Бюджет', 'add')) +
        imCard('Планируемые покупки', (wish.slice(0, 30).map(t => '<div class="im-line-btn"><span>' + esc(t.name) + '<small>' + esc([t.qty, t.store].filter(Boolean).join(' · ')) + '</small></span><b>' + (t.price ? fmtCur(t.price, t.currency || 'KZT') : '') + '</b></div>').join('') || '<p class="hint">Список покупок пуст.</p>') + '<button type="button" class="btn" data-u-tab="todo">' + ic('shopping_cart') + 'Открыть «Покупки»</button>') + '</div><div>' +
        imCard('Цели', (goals.map(g => ipGoalHtml(g, true)).join('') || '<p class="hint">Например: отпуск, ноутбук, подушка безопасности.</p>') + imBtn('goal:', 'Цель', 'add')) + imCard('Свои категории', (imList('fin_cat').map(c => '<div class="im-line-btn"><span>' + esc(c.parent ? c.parent + ' → ' + c.name : c.name) + '</span><button type="button" class="icon-btn" data-im="catdel:' + esc(c.id) + '" aria-label="Удалить категорию">' + ic('close') + '</button></div>').join('') || '<p class="hint">Готовые категории уже есть, свои добавьте здесь.</p>') + imBtn('cat', 'Категория', 'add')) + '</div></div>';
}
function imBudgetSheet(id) {
    const x = extra.find(y => y && y.id === id) || {};
    imForm('Бюджет', [{ name: 'category', label: 'На что', value: x.category || ILImport.ALL, options: [[ILImport.ALL, ILImport.ALL], ...imCats().map(c => [c, c])] }, { name: 'period', label: 'Срок (для всех расходов)', value: x.period || 'month', options: [['month', 'на месяц'], ['day', 'на день']] }, { name: 'limit', label: 'Предел, ₸', value: imNum(x.limitMinor), money: true }], d => {
        const limitMinor = ILMoney.minor(d.limit), day = d.period === 'day'; if (limitMinor <= 0) throw Error('Предел должен быть больше нуля'); if (day && d.category !== ILImport.ALL) throw Error('Дневной предел задаётся только для всех расходов');
        if (imList('fin_budget').some(y => y.category === d.category && (y.period === 'day') === day && y.id !== x.id)) throw Error('Такой бюджет уже задан'); const rec = { ...x, id: x.id || uid('bd'), kind: 'fin_budget', category: d.category, limitMinor }; if (day) rec.period = 'day'; else delete rec.period; return imSave([rec]);
    }, imDelAct(x, 'Бюджет'));
}
function imGoalSheet(id) {
    const g = extra.find(y => y && y.id === id) || {}, p = g.plan || {};
    imForm('Финансовая цель', [{ name: 'name', label: 'Название', value: g.name, wide: true }, { name: 'target', label: 'Нужно, ₸', value: imNum(g.targetMinor), money: true }, { name: 'saved', label: 'Было отложено до iLife, ₸', value: imNum(g.savedMinor || 0), money: true }, { name: 'date', label: 'К какой дате', type: 'date', value: g.date }, { name: 'url', label: 'Ссылка на товар', value: g.url, ph: 'необязательно' }, { name: 'plan', label: 'Откладывать по плану', value: p.period || '', options: [['', 'без плана'], ['day', 'каждый день'], ['week', 'каждую неделю'], ['month', 'каждый месяц']] }, { name: 'sum', label: 'По сколько, ₸', value: imNum(p.amountMinor), money: true }, { html: '<p class="hint im-wide">План только напоминает: деньги отмечаются отложенными, когда вы нажмёте «Отложить».</p>' }], d => {
        if (!d.name.trim()) throw Error('Укажите название'); const targetMinor = ILMoney.minor(d.target); if (targetMinor <= 0) throw Error('Сумма цели должна быть больше нуля'); if (d.url.trim() && !/^https?:\/\/[^\s"'<>]+$/i.test(d.url.trim())) throw Error('Ссылка должна начинаться с https://');
        const rec = { ...g, id: g.id || uid('gl'), kind: 'fin_goal', name: d.name.trim(), targetMinor, savedMinor: d.saved.trim() ? ILMoney.minor(d.saved) : 0, date: d.date }; if (d.url.trim()) rec.url = d.url.trim(); else delete rec.url;
        if (d.plan) { const amountMinor = ILMoney.minor(d.sum || '0'); if (amountMinor <= 0) throw Error('Укажите, по сколько откладывать'); const next = p.period === d.plan && p.next ? p.next : todayKey(); rec.plan = { period: d.plan, amountMinor, next, anchor: p.period === d.plan ? p.anchor || next : next }; } else delete rec.plan; return imSave([rec]);
    }, imDelAct(g, 'Цель'));
}
function ipSaveSheet(id) {
    const g = extra.find(x => x && x.id === id); if (!g) return; const left = g.targetMinor - ipGoalSaved(g), plan = g.plan && g.plan.amountMinor, acc = imList('fin_account');
    imForm('Накопление: ' + g.name, [{ name: 'dir', label: 'Действие', value: '+', options: [['+', 'Отложить'], ['-', 'Взять из накоплений']] }, { name: 'amount', label: 'Сумма, ₸', value: imNum(plan && left > 0 ? Math.min(plan, left) : ''), money: true }, { name: 'date', label: 'Дата', type: 'date', value: todayKey() }, { name: 'note', label: 'Заметка' }, ...(acc.length > 1 ? [{ name: 'from', label: 'Перевести со счёта', options: [['', 'не переводить'], ...acc.map(a => [a.id, a.name])] }, { name: 'to', label: 'На счёт', options: acc.map(a => [a.id, a.name]).reverse() }] : [])], d => {
        const n = ILMoney.minor(d.amount); if (n <= 0) throw Error('Сумма должна быть больше нуля'); if (!ILMoney.validDate(d.date) || d.date > todayKey()) throw Error('Проверьте дату'); if (d.dir === '-' && n > ipGoalSaved(g)) throw Error('В накоплениях меньше');
        const cur = extra.find(x => x.id === g.id) || g, recs = [{ id: uid('sv'), kind: 'fin_save', goal: g.id, date: d.date, amountMinor: d.dir === '-' ? -n : n, note: d.note.trim() }]; if (cur.plan && d.dir === '+') recs.push({ ...cur, plan: { ...cur.plan, anchor: cur.plan.anchor || cur.plan.next, next: ILImport.planNext(cur.plan, todayKey()) } });
        if (d.from) { const [a, b] = d.dir === '-' ? [d.to, d.from] : [d.from, d.to]; recs.push({ id: uid('fin'), ...ILMoney.tx({ type: 'transfer', date: d.date, amountMinor: n, accountId: a, toAccountId: b, note: 'Цель: ' + g.name }) }); } return imSave(recs);
    });
}
function ipSavesSheet(id) {
    const g = extra.find(x => x && x.id === id); if (!g) return; const list = ipSaves().filter(x => x.goal === id).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt), node = document.createElement('div');
    node.innerHTML = ipGoalHtml(g) + '<div class="lf-scroll">' + (list.map(x => '<div class="im-line-btn"><span>' + imDate(x.date) + (x.note ? '<small>' + esc(x.note) + '</small>' : '') + '</span><b>' + (x.amountMinor < 0 ? '−' : '+') + imMoney(Math.abs(x.amountMinor)) + '</b><button type="button" class="icon-btn" data-sv="' + esc(x.id) + '" aria-label="Удалить">' + ic('close') + '</button></div>').join('') || '<p class="hint">Пока ничего не отложено.</p>') + '</div>';
    const sh = openSheet({ title: 'Накопления', node, actions: [{ label: 'Закрыть' }] }); node.addEventListener('click', e => { const b = e.target.closest('[data-sv]'); if (b) { sh.close(); setTimeout(() => imDelete(b.dataset.sv, 'Запись накопления'), 230); } else if (e.target.closest('[data-im]')) sh.close(); });
}
// Напоминание о накоплении по плану — в общий список уведомлений (life3.js, lfDue)
function ipDue(day) { return imList('fin_goal').filter(g => g.plan && g.plan.next === day && ipGoalSaved(g) < g.targetMinor).map(g => ({ type: 'sub', key: g.id + '|' + day + '|10:00', time: '10:00', title: 'Отложить на цель', line: g.name + ' — ' + imMoney(g.plan.amountMinor), done: false })); }

// ---------- Стена обзора: порядок, ширина и состав блоков ----------
const IM_WALL = ['chart', 'top', 'cats', 'accounts', 'regular', 'subs', 'budgets', 'goals', 'last'];
const IM_WALL_NAMES = { chart: 'Динамика', top: 'Крупнейшие покупки', cats: 'Категории', accounts: 'Счета', regular: 'Похоже на регулярные платежи', subs: 'Ближайшие оплаты', budgets: 'Бюджеты', goals: 'Цели', last: 'Последние операции' };
const IM_WALL_OFF = ['subs', 'budgets', 'goals', 'last'];
function ipWallCards() {
    const today = todayKey(), end = ILMoney.dayAdd(today, 14), due = imList('fin_sub').filter(s => s.status === 'active' && s.next <= end).sort((a, b) => a.next.localeCompare(b.next)), more = (tab, t) => '<button type="button" class="icon-btn" data-u-tab="' + tab + '" aria-label="Открыть: ' + t + '">' + ic('chevron_right') + '</button>';
    return {
        subs: imCard(IM_WALL_NAMES.subs, due.slice(0, 8).map(s => '<div class="im-line-btn">' + ipAvatar(s) + '<span>' + esc(s.name) + '<small>' + imDate(s.next) + '</small></span><b>' + (ipFlow(s) === 'income' ? '+' : '') + imCur(s.amountMinor, s.currency) + '</b></div>').join('') || '<p class="hint">В ближайшие две недели оплат нет.</p>', more('fin-subs', 'Подписки')),
        budgets: imCard(IM_WALL_NAMES.budgets, ipBudgetHtml(ipBudgets()) || '<p class="hint">Бюджеты не заданы.</p>', more('fin-plans', 'Бюджеты')),
        goals: imCard(IM_WALL_NAMES.goals, imList('fin_goal').map(g => ipGoalHtml(g)).join('') || '<p class="hint">Целей пока нет.</p>', more('fin-plans', 'Цели')),
        last: imCard(IM_WALL_NAMES.last, imTx().slice().sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')) || b.createdAt - a.createdAt).slice(0, 8).map(imRow).join('') || '<p class="hint">Операций пока нет.</p>', more('finance', 'Операции'))
    };
}
function ipWallHtml(cards) {
    const own = LS.get('im_wall', null); if (!own) return '<div class="im-cols"><div>' + cards.chart + cards.top + '</div><div>' + cards.cats + cards.accounts + (cards.regular || '') + '</div></div>';
    const cfg = unLayout(own, IM_WALL), all = { ...cards, ...ipWallCards() }; return '<div class="ip-wall">' + cfg.order.filter(k => !cfg.hidden.includes(k) && all[k]).map(k => '<div class="' + (cfg.large.includes(k) ? 'is-wide' : '') + '">' + all[k] + '</div>').join('') + '</div>';
}
function ipWallSheet() {
    unLayoutSheet({ title: 'Блоки обзора', key: 'im_wall', keys: IM_WALL, names: IM_WALL_NAMES, start: { order: ['chart', 'cats', 'top', 'accounts', 'regular', 'subs', 'budgets', 'goals', 'last'], hidden: IM_WALL_OFF, large: [] }, after: renderImOverview, extra: '<label class="un-config-row"><span><input type="checkbox" data-im-color ' + (LS.get('im_color', false) ? 'checked' : '') + '> Свой цвет iMoney (бирюзовый)</span></label>' });
}
function ipColor(on) { if (on !== undefined) LS.set('im_color', !!on); document.documentElement.toggleAttribute('data-im-own', !!LS.get('im_color', false)); }

// ---------- Перенос данных ----------
function ipImportSheet() {
    const user = window.MMAccount && MMAccount.user(), row = (k, icon, t, s, off) => '<button type="button" class="im-line-btn" data-src="' + k + '"' + (off ? ' disabled' : '') + '>' + ic(icon) + '<span>' + t + '<small>' + s + '</small></span>' + ic('chevron_right') + '</button>';
    const node = document.createElement('div'); node.innerHTML = '<p class="hint">Сначала iLife покажет, что нашлось. Повторный перенос не создаёт копий, исходные данные не меняются.</p>' + row('mm', 'payments', 'My Money: файл', 'копия JSON или my_money_data.json с Google Диска') + row('mmcloud', 'cloud_download', 'My Money: из аккаунта', user ? 'операции, подписки, цели, цены' : 'сначала войдите в аккаунт в «Настройках»', !user) + row('pd', 'repeat', '«Мое_подписки»: из аккаунта', user ? 'подписки, даты, цены' : 'сначала войдите в аккаунт в «Настройках»', !user) + row('table', 'checklist', 'Таблица Excel или CSV', 'столбцы iLife определит сама, их можно поправить') + row('bank', 'payments', 'Выписка банка', 'PDF или скопированный текст, например из Kaspi') + '<input type="file" hidden>';
    const sh = openSheet({ title: 'Перенос данных', node, actions: [{ label: 'Закрыть' }] }), inp = $('input', node); let src = '';
    const next = f => { sh.close(); setTimeout(() => Promise.resolve().then(f).catch(e => { console.warn(e); toast(e.message || 'Не удалось прочитать данные', { ms: 7000 }); }), 230); };
    node.addEventListener('click', e => { const b = e.target.closest('[data-src]'); if (!b) return; src = b.dataset.src; if (src === 'mm') { inp.accept = '.json,application/json'; inp.click(); } else if (src === 'table') { inp.accept = '.xlsx,.csv,.txt,text/csv'; inp.click(); } else if (src === 'bank') next(ipBankSheet); else next(async () => { const d = await MMAccount.peek(src === 'pd' ? 'apps/podpiski' : 'mm'); if (!d) throw Error('В аккаунте таких данных нет'); (src === 'pd' ? ipPodpiskiPreview : ipMmPreview)(d); }); });
    inp.addEventListener('change', () => { const f = inp.files[0]; if (!f) return; if (f.size > 60e6) { toast('Файл больше 60 МБ'); return; } next(async () => { if (src === 'mm') { let d; try { d = JSON.parse(await f.text()); } catch (e) { throw Error('Файл повреждён или это не JSON'); } if (Array.isArray(d.subs) && !d.tx && d.subs.some(s => s && s.anchor)) ipPodpiskiPreview(d); else ipMmPreview(d); } else { const u = new Uint8Array(await f.arrayBuffer()), sheets = u[0] === 0x50 && u[1] === 0x4B ? await ILImport.xlsx(u) : [{ name: f.name, rows: ILImport.csv(ipText(u)) }]; ipTableSheet(sheets); } }); });
}
function ipText(u) { try { return new TextDecoder('utf-8', { fatal: true }).decode(u); } catch (e) { return new TextDecoder('windows-1251').decode(u); } }
const IP_COUNT = { tx: 'Операции', subs: 'Подписки', goals: 'Цели', saves: 'Накопления на цели', cats: 'Свои категории', limit: 'Дневной предел', savings: 'Копилка (станет счётом)', todos: 'Список покупок', prices: 'Цены товаров' };
function ipConfirm(title, r, apply) {
    const rows = Object.entries(r.count).filter(x => x[1]), n = rows.reduce((a, x) => a + x[1], 0);
    openSheet({ title, html: '<div class="im-table">' + rows.map(([k, v]) => '<div><span>' + IP_COUNT[k] + '</span><b>' + v + '</b></div>').join('') + '</div>' + (n ? '' : '<p>Нового ничего нет: всё уже перенесено.</p>') + '<p class="hint">' + [r.skipped ? 'Уже есть в iLife: ' + r.skipped : '', r.bad ? 'Не прочитано: ' + r.bad : ''].filter(Boolean).join('. ') + '</p>', actions: n ? [{ label: 'Отмена' }, { label: 'Перенести', kind: 'primary', onClick: () => { if (!apply()) return false; toast('Перенесено записей: ' + n); } }] : [{ label: 'Закрыть' }] });
}
function ipMmPreview(d) {
    const build = () => ILImport.fromMyMoney(d, { extra, todos, prices }, todayKey(), Date.now());
    ipConfirm('Из My Money', build(), () => {
        const r = build(), was = [todos, prices];                                     // считаем заново: за время просмотра могла прийти синхронизация
        if (r.todos.length || r.prices.length) { todos = todos.concat(r.todos); prices = prices.concat(r.prices); if (!LS.set('todos', todos) || !LS.set('prices', prices)) { [todos, prices] = was; LS.set('todos', todos); LS.set('prices', prices); toast('Не хватило места, ничего не перенесено'); return false; } }
        if (r.extra.length && !imSave(r.extra)) { [todos, prices] = was; LS.set('todos', todos); LS.set('prices', prices); return false; }
        saveTodos(); renderTodo(); if (settings.lastTab === 'finance') renderFinance(); return true;
    });
}
function ipPodpiskiPreview(d) { const build = () => ILImport.fromPodpiski(d, extra, todayKey(), Date.now()); ipConfirm('Из «Мое_подписки»', build(), () => { const r = build(); return !r.extra.length || imSave(r.extra); }); }
function ipTableSheet(sheets) {
    let at = 0, g = ILImport.guess(sheets[0].rows), def = 'expense'; const node = document.createElement('div');
    const cols = () => { const r = sheets[at].rows, w = Math.min(60, r.slice(0, 60).reduce((n, x) => Math.max(n, x.length), 0)); return [['', 'нет'], ...Array.from({ length: w }, (_, i) => [String(i), (g.head >= 0 && String(r[g.head][i] || '').slice(0, 40)) || 'столбец ' + (i + 1)])]; };
    const draw = () => { const items = ILImport.table(sheets[at].rows, g, extra, todayKey(), def); $('.ip-map', node).innerHTML = (sheets.length > 1 ? '<label><span>Лист</span><select data-sheet>' + imOpt(sheets.map((s, i) => [String(i), s.name]), String(at)) + '</select></label>' : '') + ILImport.COLS.map(([k, n]) => '<label><span>' + n + '</span><select data-col="' + k + '">' + imOpt(cols(), g.map[k] === undefined ? '' : String(g.map[k])) + '</select></label>').join('') + '<label><span>Если тип не указан</span><select data-def>' + imOpt([['expense', 'расход'], ['income', 'доход']], def) + '</select></label>'; ipRows($('.ip-rows', node), items); };
    node.innerHTML = '<details class="im-photo"><summary>Столбцы</summary><div class="im-form ip-map"></div></details><div class="ip-rows"></div>'; draw(); if (g.map.date === undefined || g.map.amount === undefined && g.map.income === undefined && g.map.expense === undefined) $('details', node).open = true;
    node.addEventListener('change', e => { const d = e.target.dataset; if ('sheet' in d) { at = +e.target.value; g = ILImport.guess(sheets[at].rows); } else if (d.col) { if (e.target.value === '') delete g.map[d.col]; else g.map[d.col] = +e.target.value; } else if ('def' in d) def = e.target.value; else return; draw(); });
    openSheet({ title: 'Операции из таблицы', node, actions: [{ label: 'Отмена' }, { label: 'Добавить отмеченные', kind: 'primary', onClick: () => ipAddRows($('.ip-rows', node)) }] }).el.classList.add('im-wide-sheet');
}
function ipBankSheet() {
    const node = document.createElement('div'); node.innerHTML = '<p class="hint">Вставьте текст выписки или сообщения банка либо выберите PDF. Логин и пароль банка iLife не спрашивает, файл остаётся на устройстве.</p><textarea class="ai-data" rows="4" maxlength="2000000" aria-label="Текст выписки" placeholder="05.12.26 - 1 500,00 ₸ Покупка MAGNUM"></textarea><div class="btn-group"><button type="button" class="btn" data-pdf>' + ic('picture_as_pdf') + 'Выбрать PDF</button></div><input type="file" hidden accept="application/pdf,.pdf"><p class="hint" data-bal></p><div class="ip-rows"></div>';
    const area = $('textarea', node), draw = () => { const r = ILImport.bank(area.value, extra, todayKey()); $('[data-bal]', node).textContent = r.balance == null ? '' : 'Остаток по выписке: ' + imMoney(r.balance); ipRows($('.ip-rows', node), r.items); };
    area.addEventListener('input', debounce(draw, 350)); $('[data-pdf]', node).onclick = () => $('input[type=file]', node).click();
    $('input[type=file]', node).onchange = async e => { const f = e.target.files[0]; if (!f) return; const b = $('[data-pdf]', node); b.disabled = true; try { area.value = (await ipPdfLines(f)).join('\n'); draw(); } catch (err) { console.warn(err); toast('PDF не прочитан: ' + (err.message || 'ошибка') + '. Скопируйте текст выписки вручную', { ms: 8000 }); } finally { b.disabled = false; } };
    openSheet({ title: 'Выписка банка', node, actions: [{ label: 'Отмена' }, { label: 'Добавить отмеченные', kind: 'primary', onClick: () => ipAddRows($('.ip-rows', node)) }] }).el.classList.add('im-wide-sheet'); draw();
}
async function ipPdfLines(file) {
    const lib = await medPdfLib(), pdf = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise, out = [];
    for (let p = 1; p <= Math.min(pdf.numPages, 80); p++) { const rows = new Map(); (await (await pdf.getPage(p)).getTextContent()).items.forEach(i => { if (!i.str || !i.str.trim()) return; const y = Math.round(i.transform[5] / 3) * 3; if (!rows.has(y)) rows.set(y, []); rows.get(y).push(i); }); [...rows].sort((a, b) => b[0] - a[0]).forEach(([, l]) => out.push(l.sort((a, b) => a.transform[4] - b.transform[4]).map(i => i.str).join(' '))); } return out;
}
const IP_STATE = { new: '', like: 'похожая уже есть', same: 'уже перенесена', bad: 'пропущена' };
function ipRows(host, items) {
    host.__items = items; const n = k => items.filter(i => i.state === k).length; if (!items.length) { host.innerHTML = '<p class="hint">Операций пока не видно.</p>'; return; }
    host.innerHTML = '<p><b>Новых: ' + n('new') + '</b>' + (n('like') ? ', похожи на записанные: ' + n('like') : '') + (n('same') ? ', уже перенесены: ' + n('same') : '') + (n('bad') ? ', не прочитаны: ' + n('bad') : '') + '</p><div class="lf-scroll">' + items.slice(0, 400).map((i, k) => '<label class="im-line-btn ip-row is-' + i.state + '"><input type="checkbox" class="check" data-k="' + k + '"' + (i.state === 'new' ? ' checked' : '') + (i.rec && i.state !== 'same' ? '' : ' disabled') + '><span>' + (i.rec ? esc([i.rec.shop || i.rec.note || i.rec.category]) + '<small>' + esc([imDate(i.rec.date), i.rec.category, IP_STATE[i.state]].filter(Boolean).join(' · ')) + '</small>' : esc(i.src || 'строка') + '<small>' + esc(i.why) + '</small>') + '</span><b>' + (i.rec ? (i.rec.type === 'income' ? '+' : '−') + imMoney(i.rec.amountMinor) : '') + '</b></label>').join('') + '</div>' + (items.length > 400 ? '<p class="hint">Показаны первые 400. Остальные новые строки (' + items.slice(400).filter(i => i.state === 'new').length + ') тоже будут добавлены.</p>' : '');
}
function ipAddRows(host) {
    const items = host.__items || [], on = new Set($$('[data-k]', host).filter(c => c.checked).map(c => +c.dataset.k)), have = new Set(extra.map(x => x && x.id)), recs = items.filter((i, k) => i.rec && !have.has(i.rec.id) && (k < 400 ? on.has(k) : i.state === 'new')).map(i => ({ ...i.rec, author: authorName() })); if (!recs.length) { toast('Отметьте хотя бы одну операцию'); return false; }
    const changed = ipLinkSubs(recs); if (!imSave([...recs, ...changed])) return false; if (settings.lastTab === 'finance') renderFinance(); toast('Добавлено операций: ' + recs.length + (changed.length ? '. Привязано подписок: ' + changed.length : ''));
}
// Списания из выписки сразу закрывают срок подписки, чтобы потом не записать их второй раз
function ipLinkSubs(recs) {
    const out = []; imList('fin_sub').filter(s => s.status === 'active').forEach(s => { let cur = s, n = 0; const kzt = ipKzt(s.amountMinor, s.currency); if (kzt == null) return; while (n++ < 24 && cur.next <= todayKey()) { const hit = ILImport.paidAlready(cur, cur.next, kzt, recs); if (!hit) break; hit.subId = s.id; cur = { ...cur, next: ILMoney.nextPay(cur) }; } if (cur !== s) out.push(cur); }); return out;
}

function imPlusAction(act, id) {
    if (act === 'subflow') { IP.flow = id; IP.st = 'active'; renderImSubs(); } else if (act === 'subst') { IP.st = id; renderImSubs(); } else if (act === 'subfind') ipFindSheet();
    else if (act === 'substate') imSubState(id.slice(id.indexOf(':') + 1), id.slice(0, id.indexOf(':'))); else if (act === 'save') ipSaveSheet(id); else if (act === 'saves') ipSavesSheet(id); else if (act === 'wall') ipWallSheet(); else if (act === 'import') ipImportSheet();
}
function initImPlus() { ipColor(); document.addEventListener('change', e => { if ('imColor' in e.target.dataset) ipColor(e.target.checked); }); }
