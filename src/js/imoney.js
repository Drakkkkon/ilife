'use strict';
// =====================================================================================================
// iLife 3.0 — iMoney: ЭКРАНЫ. Расчёты — imoney-core.js, чеки — ocr.js. Данные — список extra (см. imoney-core.js).
// Операции по-прежнему живут в одном журнале с разделом «Финансы» 2.21+, второй базы нет.
// =====================================================================================================
const IM = { kind: 'month', day: todayKey(), prodQ: '', prodId: '', prodSpan: 'all', infl: 'year' };
const imList = kind => extra.filter(x => x && x.kind === kind && !x.deletedAt);
const imTx = () => ILMoney.live(extra);
const imMoney = n => financeMoney(n || 0);
const imPct = v => v == null || !Number.isFinite(v) ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toLocaleString('ru-RU', { maximumFractionDigits: 1 }) + ' %';
const imQty = i => (i.qtyMilli / 1000).toLocaleString('ru-RU') + ' ' + i.unit;
const imDate = d => fmtDayKey(d, true);
const imCats = () => { const own = imList('fin_cat'), hid = new Set(own.filter(c => c.hidden).map(c => c.name)); return [...new Set([...Object.keys(ILMoney.CATS), ...own.filter(c => !c.parent && !c.hidden).map(c => c.name), ...imTx().filter(r => r.type !== 'transfer').map(r => r.category)])].filter(n => n && !hid.has(n)); };
const imSubcats = cat => [...new Set([...(ILMoney.CATS[cat] || []), ...imList('fin_cat').filter(c => c.parent === cat).map(c => c.name), ...imTx().filter(r => r.category === cat && r.subcategory).map(r => r.subcategory)])];
const imShops = () => [...new Set(imTx().map(r => r.shop).filter(Boolean))].sort();
const imOpt = (list, cur) => list.map(([v, t]) => '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(t) + '</option>').join('');

// Единственный путь записи: новые и изменённые записи одним сохранением. Если места нет, не меняется ничего.
function imSave(recs, removeIds) {
    const now = Date.now(), map = new Map(recs.map(r => [r.id, r])), gone = new Set(removeIds || []);
    const next = extra.filter(x => !x || !gone.has(x.id)).map(x => { const r = x && map.get(x.id); if (!r) return x; map.delete(x.id); return { ...r, updatedAt: Math.max(now, (x.updatedAt || 0) + 1) }; });
    map.forEach(r => next.push({ createdAt: now, ...r, updatedAt: now }));
    const ok = financeCommit(next); if (ok) imRender(); return ok;
}
function imDelete(id, what) { confirmSheet('Удалить?', what + ' попадёт в корзину и будет храниться 30 дней.', 'Удалить', true).then(ok => { if (ok && imSave([], [id])) toast('Удалено. Вернуть можно в «Настройки → Данные и корзина»'); }); }
function imForm(title, fields, onSave, extraActions) {
    const node = document.createElement('form'); node.className = 'im-form'; node.onsubmit = e => e.preventDefault();
    node.innerHTML = fields.map(f => f.html || '<label class="' + (f.wide ? 'im-wide' : '') + '"><span>' + esc(f.label) + '</span>' + (f.options ? '<select name="' + f.name + '">' + imOpt(f.options, String(f.value == null ? '' : f.value)) + '</select>' : f.area ? '<textarea name="' + f.name + '" rows="2" maxlength="2000">' + esc(f.value || '') + '</textarea>' : '<input name="' + f.name + '" type="' + (f.type || 'text') + '" value="' + esc(f.value == null ? '' : f.value) + '"' + (f.money ? ' inputmode="decimal" autocomplete="off"' : '') + (f.list ? ' list="' + f.list + '"' : '') + ' placeholder="' + esc(f.ph || '') + '" maxlength="200">') + '</label>').join('') + '<p class="im-error im-wide" role="alert"></p>';
    const sheet = openSheet({ title, node, actions: [...(extraActions || []), { label: 'Отмена' }, { label: 'Сохранить', kind: 'primary', onClick: async () => { try { return await onSave(Object.fromEntries(new FormData(node)), node); } catch (e) { $('.im-error', node).textContent = e.message; return false; } } }] });
    return { node, sheet };
}

// ---------- График: столбцы или линия, подсказка по наведению и касанию ----------
function imChart(host, o) {
    const W = 640, H = o.h || 220, L = 58, R = 10, T = 12, B = 26, n = o.labels.length, all = o.series.flatMap(s => s.values.filter(v => v != null));
    if (!n || !all.length || all.every(v => v === 0)) { host.innerHTML = '<p class="hint im-empty">' + (o.empty || 'За этот период данных нет.') + '</p>'; return; }
    let max = Math.max(...all), min = o.line ? Math.min(...all) : 0; if (o.line) { const pad = (max - min || max || 1) * .12; min = Math.max(0, min - pad); max += pad; }
    const raw = (max - min) / 4, mag = 10 ** Math.floor(Math.log10(raw || 1)), step = [1, 2, 2.5, 5, 10].map(k => k * mag).find(s => s >= raw) || raw; min = Math.floor(min / step) * step; max = Math.ceil(max / step) * step || 1;
    const X = i => L + (W - L - R) * (o.xs ? o.xs[i] : o.line ? (n === 1 ? .5 : i / (n - 1)) : (i + .5) / n), Y = v => T + (H - T - B) * (1 - (v - min) / (max - min));
    const short = v => { const t = v / 100; return Math.abs(t) >= 1e6 ? (t / 1e6).toLocaleString('ru-RU', { maximumFractionDigits: 1 }) + ' млн' : Math.abs(t) >= 1e4 ? (t / 1e3).toLocaleString('ru-RU', { maximumFractionDigits: 0 }) + ' тыс' : t.toLocaleString('ru-RU', { maximumFractionDigits: t < 100 ? 1 : 0 }); };
    let g = ''; for (let v = min; v <= max + step / 2; v += step) g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v) + '" y2="' + Y(v) + '" class="im-grid"/><text x="' + (L - 7) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + short(v) + '</text>';
    const every = Math.ceil(n / (o.ticks || 8)); let lastX = -999; const wide = Math.max(...o.labels.map(l => String(l).length)) * (matchMedia('(max-width:600px)').matches ? 11 : 6.6) + 12;
    o.labels.forEach((l, i) => { if (i % every && i !== n - 1) return; if (X(i) - lastX < wide) return; lastX = X(i); g += '<text x="' + Math.min(W - wide / 2 + 6, Math.max(L, X(i))) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(l) + '</text>'; });
    if (o.line) o.series.forEach(s => { const p = s.values.map((v, i) => v == null ? null : [X(i), Y(v)]).filter(Boolean); g += '<path class="im-line ' + s.cls + '" d="' + p.map((q, i) => (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join('') + '"/>'; if (n <= 60) p.forEach(q => { g += '<circle class="im-dot ' + s.cls + '" cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="3.5"/>'; }); });
    else { const slot = (W - L - R) / n, bw = Math.min(22, slot * .7 / o.series.length); o.series.forEach((s, k) => s.values.forEach((v, i) => { if (!v) return; const x = X(i) - bw * o.series.length / 2 + k * bw, y = Y(Math.max(0, v)), h = Math.max(1.5, Y(0) - y); g += '<rect class="' + s.cls + '" x="' + (x + .5).toFixed(1) + '" y="' + (Y(0) - h).toFixed(1) + '" width="' + Math.max(1, bw - 1).toFixed(1) + '" height="' + h.toFixed(1) + '" rx="' + Math.min(3, bw / 3) + '"/>'; })); }
    host.innerHTML = '<div class="im-chart">' + (o.series.length > 1 ? '<div class="im-legend">' + o.series.map(s => '<span><i class="' + s.cls + '"></i>' + esc(s.name) + '</span>').join('') + '</div>' : '') + '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(o.title || 'График') + '">' + g + '<line class="im-cursor" y1="' + T + '" y2="' + (H - B) + '" hidden/></svg><div class="im-tip" hidden></div></div>';
    const svg = $('svg', host), tip = $('.im-tip', host), cur = $('.im-cursor', host);
    const move = e => { const b = svg.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * W; let i = 0, d = 1e9; for (let k = 0; k < n; k++) { const q = Math.abs(X(k) - x); if (q < d) { d = q; i = k; } } cur.setAttribute('x1', X(i)); cur.setAttribute('x2', X(i)); cur.removeAttribute('hidden'); tip.hidden = false; tip.innerHTML = '<b>' + esc((o.full || o.labels)[i]) + '</b>' + o.series.map(s => '<span>' + (o.series.length > 1 ? esc(s.name) + ': ' : '') + esc((o.fmt || imMoney)(s.values[i] || 0)) + '</span>').join('') + (o.note ? '<small>' + esc(o.note(i)) + '</small>' : ''); const px = X(i) / W * b.width; tip.style.left = Math.min(b.width - tip.offsetWidth - 4, Math.max(4, px - tip.offsetWidth / 2)) + 'px'; };
    svg.addEventListener('pointermove', move); svg.addEventListener('pointerdown', move); svg.addEventListener('pointerleave', () => { tip.hidden = true; cur.setAttribute('hidden', ''); });
}
const imCard = (title, body, tools) => '<div class="card im-card"><h3 class="card-title"><span class="ttl">' + title + '</span>' + (tools || '') + '</h3><div class="card-body">' + body + '</div></div>';
const imBtn = (act, label, icon, cls) => '<button type="button" class="btn ' + (cls || '') + '" data-im="' + act + '">' + (icon ? ic(icon) : '') + label + '</button>';

// ---------- Обзор ----------
function imTitle(kind, a, b) { return kind === 'day' ? dayTitle(a) : kind === 'week' ? fmtDayKey(a, false) + ' – ' + fmtDayKey(b, true) : kind === 'month' ? medMonthTitle(+a.slice(0, 4), +a.slice(5, 7) - 1) : kind === 'year' ? a.slice(0, 4) + ' год' : 'Всё время'; }
function renderImOverview() {
    const host = $('#im-overview'); if (!host) return;
    const list = imTx(), [a, b] = ILMoney.range(IM.kind, IM.day), rows = list.filter(r => ILMoney.inRange(r, a, b)), t = ILMoney.totals(rows), prev = ILMoney.prevRange(IM.kind, a);
    const pr = prev ? list.filter(r => ILMoney.inRange(r, prev[0], prev[1])) : [], pt = prev ? ILMoney.totals(pr) : null, acc = imList('fin_account'), bal = ILMoney.balances(acc, list);
    const diff = (now, was) => !pt || !was ? '' : '<small>' + imPct((now - was) / was * 100) + ' к прошлому периоду</small>';
    const cats = ILMoney.byCategory(rows), sum = cats.reduce((n, c) => n + Math.max(0, c.sum), 0), budgets = new Map(imList('fin_budget').filter(x => x.period !== 'day').map(x => [x.category, x.limitMinor]));
    const top = rows.filter(r => r.type === 'expense' && !r.isSystem).sort((x, y) => y.amountMinor - x.amountMinor).slice(0, 5), reg = ILMoney.regular(list).slice(0, 6);
    host.innerHTML = '<div class="im-bar"><div class="seg" role="group" aria-label="Период">' + [['day', 'День'], ['week', 'Неделя'], ['month', 'Месяц'], ['year', 'Год'], ['all', 'Всё']].map(([k, n]) => '<button type="button" data-im="kind:' + k + '" class="' + (k === IM.kind ? 'is-on active' : '') + '" aria-pressed="' + (k === IM.kind) + '">' + n + '</button>').join('') + '</div>' +
        (IM.kind === 'all' ? '' : '<div class="im-nav"><button type="button" class="icon-btn" data-im="go:-1" aria-label="Раньше">' + ic('chevron_left') + '</button><b>' + esc(imTitle(IM.kind, a, b)) + '</b><button type="button" class="icon-btn" data-im="go:1" aria-label="Позже">' + ic('chevron_right') + '</button></div>') + '<span class="im-grow"></span>' + imBtn('receipt', 'Чек', 'photo_camera', 'btn-primary') + imBtn('new', 'Операция', 'add') + imBtn('export', 'Выгрузить', 'download') + imBtn('wall', 'Блоки', 'tune') + '</div>' +
        '<div class="im-metrics"><div><span>Доходы</span><b class="im-in">' + imMoney(t.income) + '</b>' + diff(t.income, pt && pt.income) + '</div><div><span>Расходы</span><b class="im-out">' + imMoney(t.expense) + '</b>' + diff(t.expense, pt && pt.expense) + (t.refund ? '<small>возвраты учтены: ' + imMoney(t.refund) + '</small>' : '') + '</div><div><span>Разница</span><b>' + imMoney(t.net) + '</b></div><div><span>На счетах</span><b>' + (acc.length ? imMoney([...bal.values()].reduce((x, y) => x + y, 0)) : '—') + '</b><small>' + (acc.length ? 'по записям iLife' : 'счета не добавлены') + '</small></div></div>' +
        ipWallHtml({ chart: imCard('Динамика', '<div id="im-chart"></div>'), top: imCard('Крупнейшие покупки', top.map(imRow).join('') || '<p class="hint">Расходов за период нет.</p>'),
        cats: imCard('Категории', cats.length ? cats.map(c => { const lim = IM.kind === 'month' && budgets.get(c.category), share = lim ? c.sum / lim : sum ? c.sum / sum : 0; return '<div class="im-cat"><span>' + esc(c.category) + '</span><b>' + imMoney(c.sum) + '</b><i class="' + (lim && share > 1 ? 'im-over' : '') + '"><u style="width:' + Math.max(0, Math.min(100, share * 100)).toFixed(1) + '%"></u></i>' + (lim ? '<small>' + (share > 1 ? 'больше бюджета на ' + imMoney(c.sum - lim) : 'осталось ' + imMoney(lim - c.sum) + ' из ' + imMoney(lim)) + '</small>' : '') + '</div>'; }).join('') : '<p class="hint">Расходов за период нет.</p>'),
        accounts: imCard('Счета', (acc.map(x => '<button type="button" class="im-line-btn" data-im="acc:' + esc(x.id) + '"><span>' + esc(x.name) + '<small>' + esc(ILMoney.ACCOUNT_TYPES[x.type] || '') + '</small></span><b>' + imMoney(bal.get(x.id)) + '</b></button>').join('') || '<p class="hint">Добавьте наличные и карты, тогда iLife посчитает остаток, а переводы между ними не попадут в расходы.</p>') + '<div class="btn-group">' + imBtn('acc:', 'Счёт', 'add') + (acc.length > 1 ? imBtn('transfer', 'Перевод', 'swap_horiz') : '') + '</div>'),
        regular: (reg.length ? imCard('Похоже на регулярные платежи', reg.map(x => '<div class="im-line-btn"><span>' + esc(x.name) + '<small>' + esc(x.category) + ' · месяцев подряд или с перерывами: ' + x.months + '</small></span><b>' + imMoney(x.amountMinor) + '</b></div>').join('')) : '') });
    const s = $('#im-chart') ? ILMoney.series(list, IM.kind === 'day' ? 'week' : IM.kind, ...(IM.kind === 'day' ? ILMoney.range('week', IM.day) : [a, b])) : []; if (!$('#im-chart')) return;
    const lab = k => k.length === 10 ? String(+k.slice(8)) : k.length === 7 ? MONTHS_NOM[+k.slice(5) - 1].slice(0, 3) + (IM.kind === 'all' ? ' ' + k.slice(2, 4) : '') : k;
    imChart($('#im-chart'), { title: 'Доходы и расходы', labels: s.map(x => lab(x.key)), full: s.map(x => x.key.length === 10 ? imDate(x.key) : x.key.length === 7 ? medMonthTitle(+x.key.slice(0, 4), +x.key.slice(5) - 1) : x.key), ticks: 16, series: [{ name: 'Доходы', cls: 'im-c-in', values: s.map(x => x.income) }, { name: 'Расходы', cls: 'im-c-out', values: s.map(x => Math.max(0, x.expense)) }] });
}
function imRow(r) { const what = r.type === 'transfer' ? 'Перевод' : (r.shop || (r.items && r.items[0].name) || r.note || r.category); return '<button type="button" class="im-line-btn" data-im="tx:' + esc(r.id) + '"><span>' + esc(what) + '<small>' + esc([imDate(r.date), r.category, r.items ? 'позиций: ' + r.items.length : ''].filter(Boolean).join(' · ')) + '</small></span><b>' + (r.type === 'expense' ? '−' : r.type === 'transfer' ? '' : '+') + imMoney(r.amountMinor) + '</b></button>'; }

// ---------- Подробная операция (и проверка чека) ----------
const IM_ROLES = { receipt: 'Чек', product: 'Товар', pack: 'Упаковка', price: 'Ценник', doc: 'Документ' };
const imNum = n => n == null ? '' : String(n / 100).replace('.', ',');
function imTxSheet(src, o) {
    o = o || {}; const r = src || {}, isNew = !r.id, acc = imList('fin_account'), node = document.createElement('div'); node.className = 'im-tx';
    let files = (r.files || []).slice(), items = (r.items || []).map(i => ({ ...i })), added = [], saved = false;
    const v = (n, d) => esc(r[n] == null ? d || '' : r[n]);
    node.innerHTML = (o.warnings && o.warnings.length ? '<div class="im-warn">' + ic('warning') + '<div><b>Проверьте чек</b>' + o.warnings.map(w => '<p>' + esc(w) + '</p>').join('') + '</div></div>' : o.checked ? '<div class="im-okay">' + ic('check') + 'Сумма позиций совпала с итогом чека. Просмотрите строки и сохраните.</div>' : '') + (o.preview ? '<details class="im-photo"' + (o.warnings && o.warnings.length ? ' open' : '') + '><summary>Фото чека</summary><img alt="Фото чека" src="' + o.preview + '"></details>' : '') + (o.raw ? '<details class="im-photo"><summary>Распознанный текст</summary><pre class="vc-raw">' + esc(o.raw) + '</pre></details>' : '') +
        '<div class="im-form"><label><span>Тип</span><select data-f="type">' + imOpt(Object.entries(ILMoney.TYPES).filter(([k]) => k !== 'transfer' || acc.length > 1 || r.type === k), r.type || 'expense') + '</select></label><label><span>Оплачено, ₸</span><input data-f="amount" inputmode="decimal" autocomplete="off" value="' + esc(imNum(r.amountMinor)) + '" placeholder="посчитается по позициям"></label>' +
        '<label data-not="transfer"><span>Категория</span><input data-f="category" list="im-dl-cat" maxlength="160" value="' + v('category') + '"></label><label data-not="transfer"><span>Подкатегория</span><input data-f="subcategory" list="im-dl-sub" maxlength="160" value="' + v('subcategory') + '"></label>' +
        '<label><span>Дата</span><input type="date" data-f="date" max="' + todayKey() + '" value="' + v('date', todayKey()) + '"></label><label><span>Время</span><input type="time" data-f="time" value="' + v('time') + '"></label>' +
        '<label data-not="transfer"><span>Магазин</span><input data-f="shop" list="im-dl-shop" maxlength="200" value="' + v('shop') + '"></label><label' + (acc.length ? '' : ' hidden') + '><span data-from>Счёт</span><select data-f="accountId">' + imOpt([['', 'Не указан'], ...acc.map(x => [x.id, x.name])], r.accountId || '') + '</select></label><label data-only="transfer"><span>На счёт</span><select data-f="toAccountId">' + imOpt(acc.map(x => [x.id, x.name]), r.toAccountId || (acc[1] && acc[1].id)) + '</select></label>' +
        '<label data-not="transfer"><span>Скидка на чек, ₸</span><input data-f="discount" inputmode="decimal" value="' + esc(imNum(r.discountMinor)) + '"></label><label data-not="transfer"><span>Оплачено бонусами, ₸</span><input data-f="bonus" inputmode="decimal" value="' + esc(imNum(r.bonusMinor)) + '"></label></div>' +
        '<div data-not="transfer"><h4 class="opt-h">Позиции</h4><div class="im-items"></div><button type="button" class="btn" data-add-item>' + ic('add') + 'Добавить позицию</button><p class="im-sum" aria-live="polite"></p></div>' +
        '<h4 class="opt-h">Фото и документы</h4><div class="im-files"></div><div class="im-addfile"><select aria-label="Что на снимке" data-role>' + imOpt(Object.entries(IM_ROLES), 'product') + '</select><button type="button" class="btn" data-add-file>' + ic('attach_file') + 'Прикрепить</button><input type="file" hidden multiple accept="image/*,application/pdf"></div>' +
        '<label class="im-note"><span>Комментарий</span><textarea data-f="note" rows="2" maxlength="2000">' + v('note') + '</textarea></label><p class="im-error" role="alert"></p><datalist id="im-dl-cat"></datalist><datalist id="im-dl-sub"></datalist><datalist id="im-dl-shop"></datalist>';
    const f = n => $('[data-f="' + n + '"]', node), dl = (id, a) => { $(id, node).innerHTML = a.map(x => '<option value="' + esc(x) + '">').join(''); };
    const drawItems = () => { $('.im-items', node).innerHTML = items.length ? '<div class="im-ihead"><span>Товар</span><span>Кол-во</span><span>Ед.</span><span>Цена</span><span>Сумма</span><span></span></div>' + items.map((i, k) => '<div class="im-irow' + (i.suspect ? ' is-suspect' : '') + '" data-k="' + k + '"><input data-i="name" aria-label="Товар" value="' + esc(i.name || '') + '" maxlength="200"><input data-i="qty" aria-label="Количество" inputmode="decimal" value="' + esc(i.qtyMilli == null ? 1 : String(i.qtyMilli / 1000).replace('.', ',')) + '"><select data-i="unit" aria-label="Единица">' + imOpt([...new Set(['шт', 'кг', 'г', 'л', 'мл', 'уп', 'м', i.unit || 'шт'])].map(u => [u, u]), i.unit || 'шт') + '</select><input data-i="price" aria-label="Цена" inputmode="decimal" value="' + esc(imNum(i.priceMinor)) + '"><input data-i="total" aria-label="Сумма" inputmode="decimal" value="' + esc(imNum(i.totalMinor)) + '"><button type="button" class="icon-btn" data-del-item aria-label="Удалить позицию">' + ic('close') + '</button>' + (i.suspect ? '<small class="im-fix">Не сходится. Оставить: <button type="button" class="linkbtn" data-fix="total">сумму ' + imMoney(i.totalMinor) + '</button> или <button type="button" class="linkbtn" data-fix="calc">цена × количество = ' + imMoney(ILMoney.mulQty(i.priceMinor || 0, i.qtyMilli || 0) - (i.discountMinor || 0)) + '</button></small>' : '') + (o.raw && k ? '<small><button type="button" class="linkbtn" data-glue>Приклеить название к строке выше</button></small>' : '') + (i.discountMinor ? '<small>скидка ' + imMoney(i.discountMinor) + ' уже вычтена</small>' : '') + '</div>').join('') : '<p class="hint">Позиции нужны для истории цен. Для простой записи их можно не добавлять.</p>'; calc(); };
    const drawFiles = async () => { const host = $('.im-files', node); host.innerHTML = files.map((x, k) => '<figure data-k="' + k + '"><button type="button" data-open-file><img alt="' + esc(x.name) + '" data-id="' + esc(x.id) + '"></button><figcaption>' + esc(IM_ROLES[x.role] || 'Документ') + '</figcaption><button type="button" class="icon-btn" data-del-file aria-label="Убрать">' + ic('close') + '</button></figure>').join(''); for (const im of $$('img', host)) { const u = await BlobDB.url(im.dataset.id, 'thumb'); if (u) im.src = u; else im.alt = 'Файл ещё не загружен на это устройство'; } };
    const val = n => (f(n).value || '').trim(), mon = n => val(n) ? ILMoney.minor(val(n)) : 0;
    const calc = () => { const type = val('type'); $$('[data-not]', node).forEach(e => { e.hidden = e.dataset.not === type; }); $$('[data-only]', node).forEach(e => { e.hidden = e.dataset.only !== type; }); $('[data-from]', node).textContent = type === 'transfer' ? 'Со счёта' : 'Счёт'; const p = $('.im-sum', node); if (!items.length) { p.textContent = ''; return; } try { const sum = ILMoney.itemsTotal(items) - mon('discount') - mon('bonus'), paid = val('amount') ? ILMoney.minor(val('amount')) : sum; p.className = 'im-sum' + (sum === paid ? '' : ' is-bad'); p.textContent = 'По позициям: ' + imMoney(sum) + (sum === paid ? '' : ' · отличается от оплаченного на ' + imMoney(Math.abs(sum - paid))); } catch (e) { p.textContent = e.message; } };
    dl('#im-dl-cat', imCats()); dl('#im-dl-shop', imShops()); dl('#im-dl-sub', imSubcats(val('category')));
    node.addEventListener('input', e => {
        const row = e.target.closest('.im-irow'), key = e.target.dataset.i;
        if (row && key) { const i = items[+row.dataset.k], txt = e.target.value; delete i.suspect; row.classList.remove('is-suspect'); try { if (key === 'name') { i.name = txt; delete i.productId; } else if (key === 'unit') i.unit = txt; else if (key === 'qty') { i.qtyMilli = ILMoney.milli(txt); if (i.priceMinor != null) i.totalMinor = ILMoney.mulQty(i.priceMinor, i.qtyMilli) - (i.discountMinor || 0); } else if (key === 'price') { i.priceMinor = ILMoney.minor(txt); i.totalMinor = ILMoney.mulQty(i.priceMinor, i.qtyMilli == null ? 1000 : i.qtyMilli) - (i.discountMinor || 0); } else { i.totalMinor = ILMoney.minor(txt); if (i.qtyMilli) i.priceMinor = Number(ILMoney.divRound(BigInt(i.totalMinor + (i.discountMinor || 0)) * 1000n, BigInt(i.qtyMilli))); } i.bad = false; e.target.removeAttribute('aria-invalid'); } catch (err) { i.bad = true; e.target.setAttribute('aria-invalid', 'true'); } if (key === 'qty' || key === 'price') { const t = $('[data-i="total"]', row); if (i.totalMinor != null) t.value = imNum(i.totalMinor); } if (key === 'total' && i.priceMinor != null) $('[data-i="price"]', row).value = imNum(i.priceMinor); }
        if (e.target.dataset.f === 'category') dl('#im-dl-sub', imSubcats(val('category'))); calc();
    });
    const inp = $('input[type=file]', node);
    node.addEventListener('click', async e => {
        const row = e.target.closest('.im-irow'), fig = e.target.closest('figure');
        if (e.target.closest('[data-add-item]')) { items.push({ name: '', qtyMilli: 1000, unit: 'шт', priceMinor: null, totalMinor: null }); drawItems(); $('.im-irow:last-child [data-i=name]', node).focus(); }
        else if (row && e.target.closest('[data-fix]')) { const i = items[+row.dataset.k]; if (e.target.closest('[data-fix]').dataset.fix === 'total') { if (i.qtyMilli) i.priceMinor = Number(ILMoney.divRound(BigInt(i.totalMinor + (i.discountMinor || 0)) * 1000n, BigInt(i.qtyMilli))); } else i.totalMinor = ILMoney.mulQty(i.priceMinor || 0, i.qtyMilli || 0) - (i.discountMinor || 0); delete i.suspect; drawItems(); }
        else if (row && e.target.closest('[data-glue]')) { const k = +row.dataset.k, up = items[k - 1], i = items[k]; items[k - 1] = { ...i, name: ((up.name || '') + ' ' + (i.name || '')).trim().slice(0, 200), ...(up.totalMinor != null && up.totalMinor !== i.totalMinor && i.totalMinor == null ? { totalMinor: up.totalMinor, priceMinor: up.priceMinor, qtyMilli: up.qtyMilli, unit: up.unit } : {}) }; delete items[k - 1].productId; items.splice(k, 1); drawItems(); toast('Строки объединены. Проверьте сумму'); }
        else if (row && e.target.closest('[data-del-item]')) { items.splice(+row.dataset.k, 1); drawItems(); }
        else if (e.target.closest('[data-add-file]')) inp.click();
        else if (fig && e.target.closest('[data-del-file]')) { files.splice(+fig.dataset.k, 1); drawFiles(); }
        else if (fig && e.target.closest('[data-open-file]')) { const x = files[+fig.dataset.k]; if (/^image/.test(x.type)) openLightbox(files.filter(q => /^image/.test(q.type)).map(q => q.id), files.filter(q => /^image/.test(q.type)).indexOf(x)); else { const u = await BlobDB.url(x.id); if (u) window.open(u, '_blank'); } }
    });
    inp.addEventListener('change', async () => { for (const file of inp.files) { try { const m = await imAttach(file, $('[data-role]', node).value); files.push(m); added.push(m.id); } catch (e) { toast('Не удалось прикрепить ' + file.name); } } inp.value = ''; drawFiles(); });
    if (o.fileIds) added.push(...o.fileIds);
    drawItems(); drawFiles();
    const save = async () => {
        try {
            if (items.some(i => i.bad)) throw Error('В позициях есть неверное число');
            const its = items.filter(i => i.name || i.totalMinor != null), type = val('type');
            const rec = { ...r, ...ILMoney.tx({ type, date: val('date'), time: val('time'), amount: val('amount'), category: val('category'), subcategory: val('subcategory'), shop: val('shop'), note: val('note'), accountId: val('accountId'), toAccountId: type === 'transfer' ? val('toAccountId') : '', discountMinor: type === 'transfer' ? 0 : mon('discount'), bonusMinor: type === 'transfer' ? 0 : mon('bonus'), items: type === 'transfer' ? [] : its, files, pay: r.pay, refundOf: type === 'refund' ? r.refundOf : '', receiptKey: r.receiptKey, subId: r.subId }) };
            for (const k of ['subcategory', 'shop', 'accountId', 'toAccountId', 'discountMinor', 'bonusMinor', 'items', 'files', 'refundOf']) { const has = { subcategory: val('subcategory'), shop: val('shop'), accountId: val('accountId'), toAccountId: type === 'transfer', discountMinor: type !== 'transfer' && val('discount'), bonusMinor: type !== 'transfer' && val('bonus'), items: type !== 'transfer' && its.length, files: files.length, refundOf: type === 'refund' && r.refundOf }[k]; if (!has) delete rec[k]; }
            if (rec.date > todayKey()) throw Error('Это будущая дата. Запишите операцию, когда она состоится');
            if (type === 'refund' && rec.refundOf) { const orig = extra.find(x => x.id === rec.refundOf); if (orig && rec.amountMinor > ILMoney.refundLeft(orig, extra.filter(x => x.id !== rec.id))) throw Error('Возврат больше оставшейся суммы покупки'); }
            const cs = ILMoney.checkSum(rec); if (!cs.ok && !await confirmSheet('Суммы не сходятся', 'По позициям получается ' + imMoney(cs.sum) + ', а оплачено ' + imMoney(rec.amountMinor) + '. Сохранить как есть?', 'Сохранить')) return false;
            rec.id = rec.id || uid('fin'); const dup = ILMoney.findDuplicate(rec, extra);
            if (dup && dup.level === 'exact') throw Error('Этот чек уже записан ' + imDate(dup.tx.date) + ' на ' + imMoney(dup.tx.amountMinor));
            if (dup && !await confirmSheet('Похожая запись уже есть', imDate(dup.tx.date) + ', ' + (dup.tx.shop || dup.tx.category) + ', ' + imMoney(dup.tx.amountMinor) + '. Это другая покупка?', 'Да, другая')) return false;
            rec.author = rec.author || authorName(); const fresh = rec.type === 'expense' ? imLinkProducts(rec) : [];
            if (!imSave([rec, ...fresh])) return false;
            saved = true; for (const old of (r.files || [])) if (!files.some(x => x.id === old.id)) await BlobDB.del(old.id);
            for (const id of added) if (!files.some(x => x.id === id)) await BlobDB.del(id);
            toast(isNew ? 'Операция сохранена' : 'Изменения сохранены'); if (o.onSave) o.onSave(rec); return true;
        } catch (e) { $('.im-error', node).textContent = e.message; $('.im-error', node).scrollIntoView({ block: 'nearest' }); return false; }
    };
    const acts = [{ label: 'Отмена' }, { label: 'Сохранить', kind: 'primary', onClick: save }];
    if (!isNew && r.type === 'expense') acts.unshift({ label: 'Возврат', onClick: s => { s.close(); setTimeout(() => imTxSheet({ type: 'refund', refundOf: r.id, category: r.category, shop: r.shop, accountId: r.accountId, amountMinor: ILMoney.refundLeft(r, extra) }), 230); return false; } });
    openSheet({ title: o.title || (isNew ? 'Новая операция' : 'Операция'), node, actions: acts, onClose: async () => { if (!saved) for (const id of added) await BlobDB.del(id); } }).el.classList.add('im-wide-sheet');
}
async function imAttach(file, role) { const a = await makeAttachment(file, /^image\//.test(file.type) ? 'image' : 'file'); await persistAttachment(a); return { id: a.id, name: a.name, type: a.type, size: a.size, role }; }
// Позиции привязываются к каталогу только при точном совпадении названия и упаковки; иначе создаётся новая карточка
function imLinkProducts(rec) {
    const products = imList('fin_product'), fresh = [], R = ILMoney.resolver(products);
    (rec.items || []).forEach(i => {
        if (i.productId && products.some(p => p.id === i.productId)) return;
        const hit = R.find(i.name) || fresh.find(p => ILMoney.prodKey(p.name) === ILMoney.prodKey(i.name)); if (hit) { i.productId = hit.id; return; }
        const pack = ILMoney.packOf(i.name), p = { id: uid('gd'), kind: 'fin_product', name: i.name, category: i.category || rec.category }; if (pack) { p.packQ = pack.q; p.packU = pack.u; } fresh.push(p); i.productId = p.id;
    });
    return fresh;
}

// ---------- Чек с фотографии ----------
function imReceipt(camera) {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; if (camera) inp.capture = 'environment';
    inp.onchange = () => { if (inp.files[0]) imReadReceipt(inp.files[0]); }; inp.click();
}
async function imReadReceipt(file) {
    const node = document.createElement('div'); node.innerHTML = '<p>Чек читается на этом устройстве, снимок никуда не отправляется.</p><div class="im-prog"><u></u></div><p class="hint">Обычно это занимает несколько секунд. В первый раз дольше: загружается модель.</p>';
    let cancelled = false; const sh = openSheet({ title: 'Читаю чек…', node, actions: [{ label: 'Отмена' }], onClose: () => { cancelled = true; } });
    let meta = null;
    try {
        meta = await imAttach(file, 'receipt'); const buf = await file.arrayBuffer(), hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map(x => x.toString(16).padStart(2, '0')).join('');
        const same = imTx().find(r => r.photoHash === hash); if (same) { await BlobDB.del(meta.id); cancelled = true; sh.close(); toast('Этот снимок уже записан: ' + imDate(same.date) + ', ' + imMoney(same.amountMinor)); return; }
        const res = await ILOcr.read(file, p => { $('.im-prog u', node).style.width = Math.round(p * 100) + '%'; }); if (cancelled) { await BlobDB.del(meta.id); return; }
        cancelled = true; sh.close(); const c = res.receipt, old = imTx().filter(r => r.shop && ILMoney.norm(r.shop) === ILMoney.norm(c.shop)).pop(), acc = imList('fin_account');
        const by = c.pay === 'Наличные' ? 'cash' : c.pay ? 'card' : '', accs = acc.filter(a => a.type === by), url = await BlobDB.url(meta.id);
        const rec = { type: 'expense', date: c.date && c.date <= todayKey() ? c.date : todayKey(), time: c.time, shop: c.shop, category: old ? old.category : 'Продукты', amountMinor: c.totalMinor == null ? undefined : c.totalMinor, items: c.items.map(i => ({ ...i })), discountMinor: c.discountMinor || undefined, pay: c.pay, files: [meta], receiptKey: ILMoney.receiptKey(c), photoHash: hash, accountId: accs.length === 1 ? accs[0].id : '' };
        const dup = ILMoney.findDuplicate({ ...rec, id: '-' }, extra); const warn = c.warnings.slice(); if (dup && dup.level === 'exact') warn.unshift('Такой чек уже записан ' + imDate(dup.tx.date) + '. Повторно он не сохранится');
        setTimeout(() => imTxSheet(rec, { title: 'Проверка чека', warnings: warn, checked: c.matches, raw: res.text, preview: url, fileIds: [meta.id] }), 230);
    } catch (e) { console.error(e); cancelled = true; sh.close(); if (meta) setTimeout(() => imTxSheet({ type: 'expense', files: [meta] }, { title: 'Чек', warnings: ['Прочитать снимок не удалось: ' + e.message + '. Фото прикреплено, заполните поля вручную'], fileIds: [meta.id] }), 230); else toast('Не удалось открыть снимок'); }
}

// ---------- Товары и цены ----------
function renderImProducts() {
    const host = $('#im-products'); if (!host) return;
    const products = imList('fin_product'), list = imTx(), q = ILMoney.norm(IM.prodQ), R = ILMoney.resolver(products), seen = new Map();
    list.forEach(r => r.type === 'expense' && (r.items || []).forEach(i => { const p = i.productId && R.root(i.productId); if (!p) return; const s = seen.get(p.id) || { n: 0, last: '' }; s.n++; if (r.date > s.last) s.last = r.date; seen.set(p.id, s); }));
    const shown = products.filter(p => !p.mergedInto && (!q || ILMoney.norm([p.name, p.brand, p.category, ...(p.aliases || [])].join(' ')).includes(q))).sort((a, b) => ((seen.get(b.id) || {}).last || '').localeCompare((seen.get(a.id) || {}).last || '') || a.name.localeCompare(b.name, 'ru'));
    if (!$('#im-prod-q')) { host.innerHTML = '<div class="im-split"><div class="card im-card"><div class="card-body"><input type="search" id="im-prod-q" placeholder="Найти товар" aria-label="Найти товар"><div id="im-prod-list"></div></div></div><div id="im-prod-card"></div></div>'; $('#im-prod-q').value = IM.prodQ; $('#im-prod-q').addEventListener('input', e => { IM.prodQ = e.target.value; renderImProducts(); }); }
    const LIM = IM.prodMore || 80;
    $('#im-prod-list').innerHTML = shown.slice(0, LIM).map(p => { const s = seen.get(p.id); return '<button type="button" class="im-line-btn' + (p.id === IM.prodId ? ' is-on' : '') + '" data-im="prod:' + esc(p.id) + '"><span>' + esc(p.name) + '<small>' + (s ? 'покупок: ' + s.n + ' · ' + imDate(s.last) : 'без покупок') + '</small></span>' + ic('chevron_right') + '</button>'; }).join('') + (shown.length > LIM ? imBtn('more', 'Показать ещё (' + (shown.length - LIM) + ')') : '') || '<p class="hint">' + (q ? 'Ничего не найдено.' : 'Каталог пополняется сам: добавьте чек или операцию с позициями.') + '</p>';
    const cur = R.root(IM.prodId) || (matchMedia('(min-width:900px)').matches ? shown[0] : null); IM.prodId = cur ? cur.id : ''; imProductCard($('#im-prod-card'), cur, products, list);
    $('.im-split', host).classList.toggle('has-card', !!IM.prodPick && !!cur);
}
function imProductCard(host, p, products, list) {
    if (!p) { host.innerHTML = ''; return; }
    const h = ILMoney.history(p.id, list, products), s = ILMoney.priceStats(h), merged = products.filter(x => x.mergedInto && ILMoney.resolver(products).root(x.id).id === p.id), sim = ILMoney.similar(p.name, products.filter(x => x.id !== p.id), 3);
    const since = IM.prodSpan === 'month' ? ILMoney.monthAdd(todayKey(), -1) : IM.prodSpan === 'year' ? ILMoney.monthAdd(todayKey(), -12) : '', show = s ? h.filter(x => x.per === s.per && x.date >= since) : [], unit = s ? ' / ' + s.per : '';
    host.innerHTML = '<div class="card im-card"><h3 class="card-title"><button type="button" class="icon-btn im-back" data-im="prod:" aria-label="К списку">' + ic('arrow_back') + '</button><span class="ttl">' + esc(p.name) + '</span><button type="button" class="icon-btn" data-im="prodedit" aria-label="Изменить карточку">' + ic('edit') + '</button></h3><div class="card-body"><p class="hint">' + esc([p.brand, p.category, p.packQ ? 'упаковка ' + ILMoney.packText({ q: p.packQ, u: p.packU }) : ''].filter(Boolean).join(' · ')) + '</p>' +
        (s ? '<div class="im-metrics im-m3">' + [['Первая цена', s.first, imDate(s.firstDate)], ['Последняя цена', s.last, imDate(s.lastDate)], ['Изменение', null, 'за всё время'], ['Минимум', s.min], ['Средняя', s.avg], ['Максимум', s.max]].map(([n, v, d]) => '<div><span>' + n + '</span><b>' + (v == null ? imPct(s.changePct) : imMoney(v) + '<em>' + esc(unit) + '</em>') + '</b>' + (d ? '<small>' + esc(d) + '</small>' : '') + '</div>').join('') + '</div><div class="seg" role="group" aria-label="Период графика">' + [['month', 'Месяц'], ['year', 'Год'], ['all', 'Всё время']].map(([k, n]) => '<button type="button" data-im="span:' + k + '" class="' + (IM.prodSpan === k ? 'is-on active' : '') + '">' + n + '</button>').join('') + '</div><div id="im-prod-chart"></div>' + (s.skipped ? '<p class="hint">Не вошло в сравнение: ' + s.skipped + ', у них другая единица измерения.</p>' : '') +
            '<h4 class="opt-h">Магазины</h4><p>' + (s.shops.map(esc).join(', ') || 'не указаны') + '</p><h4 class="opt-h">История покупок</h4>' + h.slice().reverse().slice(0, 60).map(x => '<button type="button" class="im-line-btn" data-im="tx:' + esc(x.txId) + '"><span>' + esc(imDate(x.date) + (x.shop ? ' · ' + x.shop : '')) + '<small>' + esc(imQty(x) + ' × ' + imMoney(x.packPrice)) + '</small></span><b>' + imMoney(x.perMinor) + '<em>/' + esc(x.per) + '</em></b></button>').join('') : '<p class="hint">Покупок с ценой пока нет.</p>') +
        (merged.length ? '<h4 class="opt-h">Объединено с этой карточкой</h4>' + merged.map(x => '<div class="im-line-btn"><span>' + esc(x.name) + '</span><button type="button" class="btn" data-im="unmerge:' + esc(x.id) + '">Разъединить</button></div>').join('') : '') + (sim.length ? '<h4 class="opt-h">Возможно, тот же товар</h4>' + sim.map(x => '<div class="im-line-btn"><span>' + esc(x.product.name) + '</span><button type="button" class="btn" data-im="merge:' + esc(x.product.id) + '">Объединить</button></div>').join('') : '') + '<div class="btn-group">' + imBtn('mergepick', 'Объединить с другим…', 'link') + '</div></div></div>';
    if (s) { const t0 = Date.parse(show[0] && show[0].date), t1 = Date.parse(show.length && show[show.length - 1].date); imChart($('#im-prod-chart'), { line: true, title: 'Цена: ' + p.name, empty: 'За этот период покупок не было.', labels: show.map(x => x.date.slice(8) + '.' + x.date.slice(5, 7) + '.' + x.date.slice(2, 4)), full: show.map(x => imDate(x.date)), xs: show.map(x => t1 > t0 ? (Date.parse(x.date) - t0) / (t1 - t0) : .5), series: [{ name: 'Цена', cls: 'im-c-main', values: show.map(x => x.perMinor) }], fmt: v => imMoney(v) + ' / ' + s.per, note: i => show[i].shop }); }
}
function imProductEdit(p) {
    imForm('Карточка товара', [{ name: 'name', label: 'Название', value: p.name, wide: true }, { name: 'brand', label: 'Бренд', value: p.brand }, { name: 'category', label: 'Категория', value: p.category }, { name: 'packQ', label: 'Вес, объём или штук в упаковке', value: p.packQ ? String(p.packQ / 1000).replace('.', ',') : '', money: true, ph: 'например 0,9' }, { name: 'packU', label: 'Единица', value: p.packU || '', options: [['', 'не указана'], ['кг', 'кг'], ['л', 'л'], ['шт', 'шт']] }], d => {
        if (!d.name.trim()) throw Error('Укажите название'); const rec = { ...p, name: d.name.trim(), brand: d.brand.trim(), category: d.category.trim(), aliases: [...new Set([...(p.aliases || []), ILMoney.prodKey(p.name)])] };
        delete rec.packQ; delete rec.packU; if (d.packQ && d.packU) { rec.packQ = ILMoney.milli(d.packQ); rec.packU = d.packU; if (rec.packQ <= 0) throw Error('Размер упаковки должен быть больше нуля'); } return imSave([rec]);
    });
}
function imMerge(fromId, toId) { const p = extra.find(x => x.id === fromId), to = extra.find(x => x.id === toId); if (!p || !to || fromId === toId) return; confirmSheet('Объединить карточки?', '«' + p.name + '» войдёт в «' + to.name + '». Покупки не меняются, объединение можно отменить.', 'Объединить').then(ok => { if (ok) imSave([{ ...p, mergedInto: to.id }]); }); }

// ---------- Личная инфляция ----------
function imInflRanges() { const t = todayKey(), m0 = t.slice(0, 8) + '01'; if (IM.infl === 'month') return [ILMoney.range('month', ILMoney.monthAdd(m0, -1)), [m0, t]]; if (IM.infl === 'quarter') return [[ILMoney.monthAdd(t, -6), ILMoney.dayAdd(ILMoney.monthAdd(t, -3), -1)], [ILMoney.monthAdd(t, -3), t]]; if (IM.infl === 'cal') { const y = +t.slice(0, 4); return [[(y - 1) + '-01-01', (y - 1) + t.slice(4)], [y + '-01-01', t]]; } return [[ILMoney.monthAdd(t, -24), ILMoney.dayAdd(ILMoney.monthAdd(t, -12), -1)], [ILMoney.monthAdd(t, -12), t]]; }
function renderImInflation() {
    const host = $('#im-inflation'); if (!host) return; const [A, B] = imInflRanges(), r = ILMoney.inflation(imTx(), imList('fin_product'), A, B), i = r.index;
    host.innerHTML = '<div class="im-bar"><label class="im-inline">Сравнить <select id="im-infl">' + imOpt([['year', 'последние 12 месяцев с предыдущими'], ['cal', 'этот год с тем же временем прошлого'], ['quarter', 'последние 3 месяца с предыдущими'], ['month', 'этот месяц с прошлым']], IM.infl) + '</select></label></div><p class="hint">' + esc(imDate(A[0]) + ' – ' + imDate(A[1]) + '  →  ' + imDate(B[0]) + ' – ' + imDate(B[1])) + '</p>' +
        (r.enough ? '<div class="im-metrics im-m3"><div><span>Цены одинаковых товаров</span><b class="' + (i.pricePct > 0 ? 'im-out' : 'im-in') + '">' + imPct(i.pricePct) + '</b><small>сравнимых товаров: ' + r.matched + '</small></div><div><span>Объём покупок этих товаров</span><b>' + imPct(i.volumePct) + '</b><small>стали покупать ' + (i.volumePct >= 0 ? 'больше' : 'меньше') + '</small></div><div><span>Траты на них</span><b>' + imPct(i.spendPct) + '</b><small>цена и объём вместе</small></div></div><p class="hint">Расчёт охватывает ' + Math.round(r.coveragePct) + ' % расходов периода. Остальное куплено без позиций или только в одном из периодов.</p>' : '<div class="im-warn">' + ic('info') + '<div><b>Данных пока мало</b><p>Нужно хотя бы ' + r.need + ' товара, купленных в обоих периодах. Сейчас таких: ' + r.matched + '. Процент появится, когда накопятся покупки с позициями.</p></div></div>') +
        '<div class="im-cols"><div>' + imCard('По категориям', r.categories.length ? '<div class="im-table"><div class="im-th"><span>Категория</span><span>Цены</span><span>Траты</span></div>' + r.categories.map(c => '<div><span>' + esc(c.category) + '<small>' + imMoney(c.spendA) + ' → ' + imMoney(c.spendB) + '</small></span><b>' + (c.index ? imPct(c.index.pricePct) : '<em>мало данных</em>') + '</b><b>' + imPct(c.spendPct) + '</b></div>').join('') + '</div>' : '<p class="hint">Расходов в этих периодах нет.</p>') + '</div><div>' + imCard('Сильнее всего изменились', r.goods.slice(0, 12).map(g => '<button type="button" class="im-line-btn" data-im="prodgo:' + esc(g.id) + '"><span>' + esc(g.name) + '<small>' + imMoney(Math.round(g.was)) + ' → ' + imMoney(Math.round(g.now)) + ' / ' + esc(g.per) + '</small></span><b class="' + (g.pct > 0 ? 'im-out' : 'im-in') + '">' + imPct(g.pct) + '</b></button>').join('') || '<p class="hint">Пока нечего сравнивать.</p>') + '</div></div><p class="hint">Это расчёт по вашим покупкам, а не официальная инфляция Казахстана. Цена — индекс Фишера по товарам, купленным в обоих периодах.</p>';
    $('#im-infl').onchange = e => { IM.infl = e.target.value; renderImInflation(); };
}

// ---------- Подписки ----------
const imCur = (n, c) => (n / 100).toLocaleString('ru-RU', { maximumFractionDigits: 2 }) + ' ' + ((TX_CURRENCIES[c] || {}).sign || c);
// Экраны подписок, целей, бюджетов и перенос данных — imoney-plus.js

// ---------- Бюджеты, цели, планируемые покупки ----------
const imDelAct = (r, what) => r.id ? [{ label: 'Удалить', kind: 'danger', onClick: () => { setTimeout(() => imDelete(r.id, what), 230); } }] : null;
function imAccountSheet(id) { const a = extra.find(x => x.id === id) || {}; imForm(a.id ? 'Счёт' : 'Новый счёт', [{ name: 'name', label: 'Название', value: a.name, wide: true, ph: 'например, Kaspi Gold' }, { name: 'type', label: 'Вид', value: a.type || 'card', options: Object.entries(ILMoney.ACCOUNT_TYPES) }, { name: 'opening', label: 'Остаток до первой записи, ₸', value: imNum(a.openingMinor || 0), money: true }, { html: '<p class="hint im-wide">Номер карты не нужен, iLife его не хранит.</p>' }], d => { if (!d.name.trim()) throw Error('Укажите название'); if (/\d{12,}/.test(d.name.replace(/[\s-]/g, ''))) throw Error('Не записывайте номер карты, достаточно названия'); return imSave([{ ...a, id: a.id || uid('ac'), kind: 'fin_account', name: d.name.trim(), type: d.type, openingMinor: d.opening.trim() ? ILMoney.minor(d.opening) : 0 }]); }, a.id && !imTx().some(r => r.accountId === a.id || r.toAccountId === a.id) ? imDelAct(a, 'Счёт') : null); }

// ---------- Выгрузка ----------
function imExportSheet() {
    const [a, b] = ILMoney.range(IM.kind, IM.day), rows = imTx().filter(r => ILMoney.inRange(r, a, b)), name = 'iMoney_' + (IM.kind === 'all' ? 'всё' : a + '_' + b);
    const go = fn => async () => { try { const res = await fn(); toast(res === 'unsupported' ? 'Здесь сохранить файл нельзя, откройте iLife в браузере' : 'Файл готов'); } catch (e) { console.error(e); toast('Не удалось собрать файл'); } };
    openSheet({ title: 'Выгрузить операции', html: '<p>' + esc(imTitle(IM.kind, a, b)) + '. Операций: ' + rows.length + '.</p>', actions: [{ label: 'CSV', onClick: go(() => deliverFile(new Blob([ILMoney.csv([ILMoney.EXPORT_HEAD, ...ILMoney.exportRows(rows, imList('fin_account'))])], { type: 'text/csv' }), name + '.csv')) }, { label: 'XLSX', onClick: go(async () => deliverFile(await imXlsx(rows), name + '.xlsx')) }, { label: 'PDF', kind: 'primary', onClick: go(() => imPdf(rows, imTitle(IM.kind, a, b), name)) }] });
}
// ZIP со сжатием: без него книга на 100 000 операций весит около 100 МБ, и телефон не может её сохранить
async function imZip(files) {
    if (typeof CompressionStream === 'undefined') return new Blob([dndZip(files)]);
    const T = imZip.t || (imZip.t = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; })), out = [], dir = []; let at = 0, dirSize = 0;
    const head = (sig, size, f) => { const v = new DataView(new ArrayBuffer(size)); v.setUint32(0, sig, true); f(v); return new Uint8Array(v.buffer); };
    for (const f of files) {
        const name = new TextEncoder().encode(f.name); let c = 0xFFFFFFFF; for (let i = 0; i < f.data.length; i++) c = T[(c ^ f.data[i]) & 255] ^ (c >>> 8); c = (c ^ 0xFFFFFFFF) >>> 0;
        const z = new Uint8Array(await new Response(new Blob([f.data]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
        const common = (v, o) => { v.setUint16(o, 20, true); v.setUint16(o + 2, 0x800, true); v.setUint16(o + 4, 8, true); v.setUint16(o + 8, 0x21, true); v.setUint32(o + 10, c, true); v.setUint32(o + 14, z.length, true); v.setUint32(o + 18, f.data.length, true); v.setUint16(o + 22, name.length, true); }, off = at;
        const h = head(0x04034b50, 30, v => common(v, 4)); out.push(h, name, z); at += h.length + name.length + z.length;
        const d = head(0x02014b50, 46, v => { v.setUint16(4, 20, true); common(v, 6); v.setUint32(42, off, true); }); dir.push(d, name); dirSize += d.length + name.length;
    }
    return new Blob([...out, ...dir, head(0x06054b50, 22, v => { v.setUint16(8, files.length, true); v.setUint16(10, files.length, true); v.setUint32(12, dirSize, true); v.setUint32(16, at, true); })]);
}
async function imXlsx(rows) {
    const cats = ILMoney.byCategory(rows).map(c => [c.category, c.sum / 100]), prod = imList('fin_product'), pr = prod.filter(p => !p.mergedInto).map(p => [p, ILMoney.priceStats(ILMoney.history(p.id, imTx(), prod))]).filter(x => x[1]).map(([p, s]) => [p.name, s.per, s.count, s.first / 100, s.last / 100, s.min / 100, s.avg / 100, s.max / 100, s.changePct == null ? '' : Math.round(s.changePct * 10) / 10]);
    const files = ILMoney.xlsxFiles([{ name: 'Операции', rows: [ILMoney.EXPORT_HEAD, ...ILMoney.exportRows(rows, imList('fin_account'))], widths: [12, 8, 12, 20, 16, 22, 34, 11, 10, 12, 11, 14, 18, 34, 20, 16] }, { name: 'Категории', rows: [['Категория', 'Расход, ₸'], ...cats], widths: [30, 16] }, { name: 'Цены', rows: [['Товар', 'За единицу', 'Покупок', 'Первая, ₸', 'Последняя, ₸', 'Минимум, ₸', 'Средняя, ₸', 'Максимум, ₸', 'Изменение, %'], ...pr], widths: [40, 11, 9, 12, 13, 12, 12, 13, 13] }]);
    return new Blob([await imZip(files.map(([name, text]) => ({ name, data: new TextEncoder().encode(text) })))], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
async function imPdf(rows, title, name) {
    const pdf = new PdfWriter({ title: 'iMoney', footer: 'iLife · iMoney · ' + authorName() }), t = ILMoney.totals(rows);
    pdfHeader(pdf, 'iMoney · ' + title, 'Доходы: ' + imMoney(t.income) + '  ·  расходы: ' + imMoney(t.expense) + '  ·  разница: ' + imMoney(t.net), pdfAccent());
    const line = (l, r, o) => { const ls = pdf.wrap(l, 9.5, o && o.bold, pdf.cw - 110); pdf.ensure(ls.length * 12 + 4); ls.forEach((x, i) => pdf.textAt(x, pdf.mx, pdf.y + 10 + i * 12, 9.5, o)); pdf.textAt(r, pdf.W - pdf.mx, pdf.y + 10, 9.5, { ...(o || {}), align: 'right' }); pdf.y += ls.length * 12 + 4; };
    line('Расходы по категориям', '', { bold: true }); ILMoney.byCategory(rows).forEach(c => line(c.category, imMoney(c.sum))); pdf.gap(10); line('Операции', '', { bold: true });
    rows.slice().sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time)).forEach(r => line([r.date, r.shop, r.category, r.note, (r.items || []).map(i => i.name).join(', ')].filter(Boolean).join(' · ').slice(0, 260), (r.type === 'expense' ? '−' : r.type === 'transfer' ? '' : '+') + imMoney(r.amountMinor)));
    return finishPdf(pdf, name);
}

// ---------- Общее ----------
const IM_VIEWS = { 'fin-overview': renderImOverview, 'fin-prices': renderImProducts, 'fin-inflation': renderImInflation, 'fin-subs': () => renderImSubs(), 'fin-plans': () => renderImPlans() };
function imRender() { const f = IM_VIEWS[settings.lastTab]; if (f) f(); }
function imTabOpened(id) { if (IM_VIEWS[id]) { if (id === 'fin-prices') IM.prodPick = false; IM_VIEWS[id](); } }
function imAction(v) {
    const [act, ...rest] = v.split(':'), id = rest.join(':');
    if (act === 'kind') { IM.kind = id; renderImOverview(); }
    else if (act === 'go') { const [a, b] = ILMoney.range(IM.kind, IM.day); IM.day = ILMoney.dayAdd(+id < 0 ? a : b, +id); renderImOverview(); }
    else if (act === 'receipt') { if (isMobileDevice()) unSheet('Чек', '<div class="un-add-grid im-two"><button type="button" data-u-choice="cam">' + ic('photo_camera') + '<span>Снять</span></button><button type="button" data-u-choice="file">' + ic('image') + '<span>Выбрать фото</span></button></div>', c => imReceipt(c === 'cam')); else imReceipt(false); }
    else if (act === 'new') imTxSheet(); else if (act === 'transfer') imTxSheet({ type: 'transfer' }); else if (act === 'export') imExportSheet();
    else if (act === 'tx') { const r = extra.find(x => x.id === id); if (r) imTxSheet(r); }
    else if (act === 'acc') imAccountSheet(id); else if (act === 'sub') imSubSheet(id); else if (act === 'pay') imSubPay(id); else if (act === 'budget') imBudgetSheet(id); else if (act === 'goal') imGoalSheet(id);
    else if (act === 'cat') imForm('Своя категория', [{ name: 'name', label: 'Название' }, { name: 'parent', label: 'Внутри категории', options: [['', 'самостоятельная'], ...imCats().map(c => [c, c])] }], d => { const name = d.name.trim(); if (!name) throw Error('Укажите название'); if ((d.parent ? imSubcats(d.parent) : imCats()).some(c => ILMoney.norm(c) === ILMoney.norm(name))) throw Error('Такая категория уже есть'); return imSave([{ id: uid('ct'), kind: 'fin_cat', name, parent: d.parent }]); });
    else if (act === 'catdel') imDelete(id, 'Категория');
    else if (act === 'prod') { IM.prodId = id; IM.prodPick = !!id; renderImProducts(); if (id) $('#im-prod-card').scrollIntoView({ block: 'nearest' }); }
    else if (act === 'prodgo') { IM.prodId = id; showTab('fin-prices'); IM.prodId = id; IM.prodPick = true; renderImProducts(); }
    else if (act === 'more') { IM.prodMore = (IM.prodMore || 80) + 200; renderImProducts(); } else if (act === 'span') { IM.prodSpan = id; renderImProducts(); }
    else if (act === 'prodedit') { const p = extra.find(x => x.id === IM.prodId); if (p) imProductEdit(p); }
    else if (act === 'merge') imMerge(id, IM.prodId); else if (act === 'unmerge') { const p = { ...extra.find(x => x.id === id) }; delete p.mergedInto; imSave([p]); }
    else if (act === 'mergepick') { const to = IM.prodId, l = imList('fin_product').filter(p => !p.mergedInto && p.id !== to); if (!l.length) { toast('Других товаров пока нет'); return; } imForm('Объединить с другим товаром', [{ name: 'id', label: 'Какая карточка войдёт в эту', wide: true, options: l.sort((a, b) => a.name.localeCompare(b.name, 'ru')).map(p => [p.id, p.name]) }], d => { setTimeout(() => imMerge(d.id, to), 230); }); }
    else imPlusAction(act, id);
}
// Напоминания об оплате подписок: только напоминание, расход сам не создаётся
function imSubsDue(day) { return imList('fin_sub').filter(s => s.status === 'active' && s.remind >= 0 && ILMoney.dayAdd(s.next, -s.remind) <= day); }
function initIMoney() { document.addEventListener('click', e => { const b = e.target.closest('[data-im]'); if (b) imAction(b.dataset.im); }); }
