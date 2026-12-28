'use strict';
// =====================================================================================================
// iLife 3.0 — КАРТОЧКА ДНЯ. Не копирует дела: хранит только выбор (цели, обязательные, скрытые, заметку), а сами дела,
// встречи, лекарства, даты и платежи берёт из существующих разделов. Запись: extra { id:'dc'+день, kind:'daycard' }.
// Печать и PDF — один лист A4, читается без цвета.
// =====================================================================================================
let dcDay = todayKey();
const dcGet = day => extra.find(x => x && x.kind === 'daycard' && x.date === day && !x.deletedAt) || null;
const dcIsMeet = t => !!t.meet || /(^|\s)(встреч|созвон|звонок|при[её]м у|совещан)/i.test(t.text || '');
// Собирает разделы карточки. Дело попадает ровно в один раздел.
function dcBuild(day, card) {
    card = card || dcGet(day) || {}; const must = new Set(card.must || []), hide = new Set(card.hide || []), today = todayKey();
    const rows = wkItemsOn(day).map(d => ({ key: d.key, task: d.task, time: d.time === '*' ? '' : d.time, text: d.task.text, note: d.task.note || '', done: d.done }));
    if (day === today) tdOverdue(today).forEach(d => rows.push({ key: d.task.id + '|' + d.date + '|' + d.time, task: d.task, time: '', text: d.task.text, note: 'с ' + fmtDayKey(d.date), done: false, late: true }));
    const s = { must: [], meet: [], work: [], home: [], project: [], more: [], remind: [] };
    rows.filter(r => !hide.has(r.task.id)).forEach(r => { const t = r.task; s[must.has(t.id) || t.prio === 1 ? 'must' : dcIsMeet(t) ? 'meet' : t.projectRef ? 'project' : t.area === 'work' ? 'work' : t.area === 'home' ? 'home' : 'more'].push(r); });
    medDosesOn(day).forEach(d => s.remind.push({ med: d.key, time: d.time, text: d.plan.drug, note: d.plan.dose || '', done: d.taken }));
    exList('person').filter(p => ppNext(p, day) === day).forEach(p => s.remind.push({ time: '', text: p.name, note: ppWhat(p, day), info: true }));
    imList('fin_sub').filter(x => x.status === 'active' && x.next === day).forEach(x => s.remind.push({ time: '', text: (x.flow === 'income' ? 'Доход: ' : 'Оплата: ') + x.name, note: imCur(x.amountMinor, x.currency), info: true }));
    s.remind.sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
    const all = [...s.must, ...s.meet, ...s.work, ...s.home, ...s.project, ...s.more];
    return { day, goals: (card.goals || []).filter(Boolean), note: card.note || '', s, total: all.length, done: all.filter(r => r.done).length, rows };
}
const DC_PARTS = [['must', 'Обязательно'], ['meet', 'Встречи'], ['work', 'Работа'], ['home', 'Личное'], ['project', 'Проекты'], ['more', 'Дополнительно'], ['remind', 'Напоминания']];
function dcSave(day, patch) { const c = dcGet(day); return imSave([{ ...(c || { id: 'dc' + day, kind: 'daycard', date: day }), ...patch }]) !== false; }
function dcRow(r) { return '<label class="td-row' + (r.done ? ' is-done' : '') + '">' + (r.info ? '<span class="dc-dot"></span>' : '<input type="checkbox" class="check" ' + (r.med ? 'data-dc-med="' + esc(r.med) + '"' : 'data-dc-task="' + esc(r.key) + '"') + (r.done ? ' checked' : '') + '>') + '<span><b>' + (r.time ? '<time>' + esc(r.time) + '</time> ' : '') + esc(r.text) + '</b>' + (r.note ? '<small>' + esc(r.note) + '</small>' : '') + '</span>' + (r.task ? '<button type="button" class="icon-btn" data-td-menu="' + esc(r.key) + '" aria-label="Действия">' + ic('more_horiz') + '</button>' : '') + '</label>'; }
function renderDayCard() {
    const host = $('#dc-body'); if (!host) return; const card = dcGet(dcDay), b = dcBuild(dcDay, card);
    $('#dc-title').textContent = dayTitle(dcDay); $('#dc-date').value = dcDay;
    const parts = DC_PARTS.filter(([k]) => b.s[k].length);
    host.innerHTML = '<div class="card im-card dc-sheet"><div class="card-body"><div class="dc-top"><div><h2>' + esc(capitalizeFirst(medDayFull(dcDay))) + '</h2><p class="hint">' + (b.total ? 'Сделано ' + b.done + ' из ' + b.total : 'Дел на этот день нет') + (card ? '' : ' · карточка ещё не сохранена') + '</p></div>' + (b.total ? '<svg class="dc-ring" viewBox="0 0 44 44" role="img" aria-label="Выполнено ' + Math.round(b.done / b.total * 100) + ' %"><circle cx="22" cy="22" r="18"/><circle cx="22" cy="22" r="18" pathLength="100" stroke-dasharray="' + b.done / b.total * 100 + ' 100"/><text x="22" y="26" text-anchor="middle">' + Math.round(b.done / b.total * 100) + '%</text></svg>' : '') + '</div>' +
        (b.goals.length ? '<h4 class="opt-h">Главные цели</h4><ol class="dc-goals">' + b.goals.map(g => '<li>' + esc(g) + '</li>').join('') + '</ol>' : '') + '<div class="dc-parts">' + parts.map(([k, n]) => '<section><h4 class="opt-h">' + n + '</h4>' + b.s[k].map(dcRow).join('') + '</section>').join('') + '</div>' + (b.note ? '<h4 class="opt-h">Заметки</h4><p class="dc-note">' + esc(b.note) + '</p>' : '') +
        '<div class="btn-group">' + imBtnDc('edit', card ? 'Изменить' : 'Составить карточку', 'edit', 'btn-primary') + imBtnDc('ai', 'Предложить с ИИ', 'auto_awesome') + imBtnDc('print', 'Печать A4', 'print') + imBtnDc('pdf', 'PDF', 'picture_as_pdf') + (dcDay <= todayKey() && b.total > b.done ? imBtnDc('carry', 'Перенести незавершённое', 'chevron_right') : '') + '</div></div></div>';
    const arch = extra.filter(x => x && x.kind === 'daycard' && !x.deletedAt).sort((x, y) => y.date.localeCompare(x.date)), last = Array.from({ length: 28 }, (x, i) => medDayAdd(todayKey(), i - 27)).map(d => [d, wkDayState(d)]).filter(x => x[1].total), td = last.reduce((n, x) => n + x[1].done, 0), tt = last.reduce((n, x) => n + x[1].total, 0);
    $('#dc-archive').innerHTML = imCard('Архив карточек', (tt ? '<p>За 4 недели сделано ' + td + ' из ' + tt + ' (' + Math.round(td / tt * 100) + ' %).</p>' : '') + (arch.slice(0, 60).map(x => { const st = wkDayState(x.date); return '<button type="button" class="im-line-btn' + (x.date === dcDay ? ' is-on' : '') + '" data-dc-day="' + x.date + '"><span>' + esc(imDate(x.date)) + '<small>' + esc((x.goals || []).filter(Boolean).join(' · ') || 'без целей') + '</small></span><b>' + (st.total ? st.done + '/' + st.total : '') + '</b></button>'; }).join('') || '<p class="hint">Здесь появятся сохранённые карточки.</p>'));
}
const imBtnDc = (a, l, i, c) => '<button type="button" class="btn ' + (c || '') + '" data-dc="' + a + '">' + (ICONS[i] ? ic(i) : '') + l + '</button>';
function dcEdit(draft) {
    const day = dcDay, card = draft || dcGet(day) || {}, items = [...new Map(dcBuild(day, { ...card, hide: [] }).rows.map(r => [r.task.id, r.task])).values()], must = new Set(card.must || []), hide = new Set(card.hide || []), node = document.createElement('div'); node.className = 'im-form';
    node.innerHTML = (draft ? '<p class="im-okay im-wide">Это предложение ИИ. Поправьте его; без кнопки «Сохранить» ничего не запишется.</p>' : '') + [0, 1, 2].map(i => '<label class="im-wide"><span>Главная цель ' + (i + 1) + '</span><input data-g maxlength="160" value="' + esc((card.goals || [])[i] || '') + '"></label>').join('') + '<div class="im-wide"><h4 class="opt-h">Дела этого дня</h4>' + (items.map(t => '<div class="dc-pick" data-id="' + esc(t.id) + '"><span>' + esc(t.text) + '</span><select aria-label="Место в карточке: ' + esc(t.text) + '">' + imOpt([['', 'обычное'], ['must', 'обязательное'], ['hide', 'не показывать']], must.has(t.id) ? 'must' : hide.has(t.id) ? 'hide' : '') + '</select></div>').join('') || '<p class="hint">Дел нет. Добавьте их кнопкой «Дело».</p>') + '</div><label class="im-wide"><span>Заметки</span><textarea data-n rows="3" maxlength="1500">' + esc(card.note || '') + '</textarea></label>';
    openSheet({ title: 'Карточка: ' + fmtDayKey(day), node, actions: [{ label: 'Отмена' }, { label: 'Сохранить', kind: 'primary', onClick: () => { const pick = v => $$('.dc-pick', node).filter(d => $('select', d).value === v).map(d => d.dataset.id); if (!dcSave(day, { goals: $$('[data-g]', node).map(x => x.value.trim()), note: $('[data-n]', node).value.trim(), must: pick('must'), hide: pick('hide') })) return false; renderDayCard(); toast('Карточка сохранена'); } }] });
}
// Перенос: у разового дела меняется дата, у повторяющегося создаётся разовое дело на новый день — и только после согласия
function dcMoveTask(id, from, time, to) {
    const t = wkById(id); if (!t) return; if (t.mode === 'once' && wkSlots(t).length < 2) { t.date = t.from = t.to = to; t.moved = (t.moved || 0) + 1; }
    else { const nid = 'wmv_' + t.id + '_' + to + '_' + String(time).replace(':', ''); if (!wkById(nid)) dayplan.push({ ...structuredClone(t), id: nid, mode: 'once', date: to, from: to, to, times: time === '*' ? [] : [time], done: {}, movedFrom: t.id, createdAt: Date.now() }); if (t.mode === 'once') { t.times = t.times.filter(x => x !== time); } }
}
function dcCarry() {
    const rows = dcBuild(dcDay).rows.filter(r => !r.done); if (!rows.length) return; const base = dcDay < todayKey() ? todayKey() : medDayAdd(dcDay, 1), node = document.createElement('div'); node.className = 'im-form';
    node.innerHTML = '<label class="im-wide"><span>На какой день</span><input type="date" data-to min="' + todayKey() + '" value="' + base + '"></label><div class="im-wide">' + rows.map(r => '<label class="td-row"><input type="checkbox" class="check" checked value="' + esc(r.key) + '"><span><b>' + esc(r.text) + '</b></span></label>').join('') + '</div><p class="hint im-wide">Перенести дело — нормально. Отмеченные дела сменят день, остальные останутся.</p>';
    openSheet({ title: 'Перенести дела', node, actions: [{ label: 'Отмена' }, { label: 'Перенести', kind: 'primary', onClick: () => { const to = $('[data-to]', node).value, sel = $$('input:checked', node).filter(i => i.value.includes('|')); if (!to || to < todayKey()) { toast('Выберите сегодняшний или будущий день'); return false; } if (!sel.length) return false; sel.forEach(i => { const [id, d, tm] = i.value.split('|'); if (d !== to) dcMoveTask(id, d, tm, to); }); saveDayPlan(); renderDayPlan(); renderToday(); renderDayCard(); toast('Перенесено: ' + sel.length); } }] });
}
// Меню дела: перенос, время, приоритет, комментарий
function dcTaskMenu(key) {
    const [id, day, time] = key.split('|'), t = wkById(id); if (!t) return; const node = document.createElement('div'); node.className = 'im-form';
    node.innerHTML = '<div class="btn-group im-wide">' + [[1, 'На завтра'], [2, 'На послезавтра'], [7, 'Через неделю']].map(([n, l]) => '<button type="button" class="btn" data-plus="' + n + '">' + l + '</button>').join('') + '</div><label><span>День</span><input type="date" data-d value="' + (day || todayKey()) + '"></label><label><span>Время</span><input type="time" data-t value="' + (time && time !== '*' ? time : '') + '"></label><label><span>Приоритет</span><select data-p>' + imOpt([['', 'обычный'], ['1', 'обязательно'], ['3', 'если останется время']], String(t.prio || '')) + '</select></label><label><span>Область</span><select data-a>' + imOpt([['', 'не указана'], ['work', 'работа'], ['home', 'личное']], t.area || '') + '</select></label><label class="im-wide"><span>Комментарий</span><textarea data-c rows="2" maxlength="1000">' + esc(t.note || '') + '</textarea></label>';
    const done = () => { saveDayPlan(); renderDayPlan(); renderToday(); renderDayCard(); };
    const sh = openSheet({ title: t.text, node, actions: [{ label: 'Подробно', onClick: () => { setTimeout(() => wkTaskSheet(t, { onSave: () => { renderToday(); renderDayCard(); } }), 230); } }, { label: 'Сохранить', kind: 'primary', onClick: () => {
        const d = $('[data-d]', node).value, tm = $('[data-t]', node).value; t.note = $('[data-c]', node).value.trim(); const p = $('[data-p]', node).value, a = $('[data-a]', node).value; if (p) t.prio = +p; else delete t.prio; if (a) t.area = a; else delete t.area;
        if (t.mode === 'someday') { if (tm || (d && d !== todayKey())) Object.assign(t, { mode: 'once', date: d, from: d, to: d, times: tm ? [tm] : [] }); }
        else if (d && d !== day) { dcMoveTask(id, day, time, d); const n = t.mode === 'once' ? t : wkById('wmv_' + id + '_' + d + '_' + String(time).replace(':', '')); if (n) n.times = tm ? [tm] : []; }
        else if (t.mode === 'once' && tm !== (time === '*' ? '' : time)) t.times = [...new Set([...t.times.filter(x => x !== time), ...(tm ? [tm] : [])])].sort();
        else if (tm !== (time === '*' ? '' : time)) toast('У повторяющегося дела время меняется в «Подробно»');
        done(); } }] });
    node.addEventListener('click', e => { const b = e.target.closest('[data-plus]'); if (!b) return; const to = medDayAdd(todayKey(), +b.dataset.plus); if (t.mode === 'someday') Object.assign(t, { mode: 'once', date: to, from: to, to, times: [] }); else dcMoveTask(id, day, time, to); done(); sh.close(); toast('Перенесено на ' + fmtDayKey(to)); });
}

// ---------- Печать: лист A4; если день не помещается, остальное целиком переходит на следующие листы ----------
async function dcPdf(day) {
    const b = dcBuild(day), pdf = new PdfWriter({ title: 'iLife — карточка дня ' + day, footer: false }), K = '#111111', G = '#555555', M = 40, W = pdf.W - M * 2, p = almatyParts(keyToMs(day));
    pdf.rect(M, 34, 74, 74, K, 10); pdf.textAt(String(p.d), M + 37, 82, 40, { bold: true, color: '#ffffff', align: 'center' }); pdf.textAt(MED_WD[medWd(day)].toUpperCase(), M + 37, 99, 10, { bold: true, color: '#ffffff', align: 'center' });
    pdf.textAt(capitalizeFirst(MONTHS_NOM[p.mo]) + ' ' + p.y, M + 90, 58, 21, { bold: true, color: K }); pdf.textAt(capitalizeFirst(WEEKDAYS[p.wd]) + ' · план дня', M + 90, 76, 11.5, { color: G });
    // полоса дня: дела и встречи со временем
    const X0 = M + 90, XW = W - 90, timed = [...b.s.must, ...b.s.meet, ...b.s.work, ...b.s.home, ...b.s.project, ...b.s.more, ...b.s.remind].filter(r => r.time), h0 = 6, h1 = 24, tx = t => X0 + Math.min(1, Math.max(0, (medMin(t) / 60 - h0) / (h1 - h0))) * XW;
    pdf.line(X0, 97, X0 + XW, 97, K, 1); for (let h = h0; h <= h1; h += 3) { pdf.line(X0 + (h - h0) / (h1 - h0) * XW, 94, X0 + (h - h0) / (h1 - h0) * XW, 100, K, .8); pdf.textAt(String(h), X0 + (h - h0) / (h1 - h0) * XW, 113, 7.5, { color: G, align: 'center' }); }
    timed.forEach(r => pdf.rect(tx(r.time) - 2.6, 90.5, 5.2, 13, K, 2));
    // сколько места нужно при данном размере букв; уменьшаем, пока всё не поместится на один лист
    const secs = DC_PARTS.map(([k, n]) => [n, b.s[k]]).filter(x => x[1].length), colW = (W - 18) / 2, top = 128, bottom = pdf.H - 40;
    const layout = f => {
        const lh = f * 1.28, wrapRow = r => pdf.wrap((r.time ? r.time + '  ' : '') + r.text, f, false, colW - 24), noteOf = r => r.note ? pdf.wrap(r.note, f - 2, false, colW - 24).slice(0, 2) : [];
        let y = top; const goals = b.goals.map(g => pdf.wrap(g, f + 1.5, true, W - 46)), gh = goals.length ? 30 + goals.reduce((n, l) => n + l.length * (f + 1.5) * 1.3 + 5, 0) : 0;
        const blocks = secs.map(([n, rows]) => ({ n, rows: rows.map(r => { const l = wrapRow(r), t = noteOf(r); return { r, l, t, h: l.length * lh + t.length * (f - 2) * 1.25 + 7 }; }) })).map(s => ({ ...s, h: 24 + s.rows.reduce((n, r) => n + r.h, 0) + 8 }));
        // заполняем левую колонку до половины, длинный раздел продолжается в правой
        const cols = [[], []], hh = [0, 0], half = blocks.reduce((n, s) => n + s.h, 0) / 2; let c = 0;
        blocks.forEach(s => {
            if (!c && hh[0] && hh[0] + 24 + s.rows[0].h > half + 12) c = 1;
            let part = { n: s.n, rows: [], h: 32 };
            s.rows.forEach(r => { if (!c && hh[0] + part.h + r.h > half + r.h * .6 && part.rows.length && s.rows.length > 3) { cols[0].push(part); hh[0] += part.h; c = 1; part = { n: s.n + ' (продолжение)', rows: [], h: 32 }; } part.rows.push(r); part.h += r.h; });
            cols[c].push(part); hh[c] += part.h;
        });
        return { f, lh, goals, gh, cols, body: Math.max(...hh), free: bottom - top - gh - Math.max(...hh) };
    };
    const noteText = b.note, noteMin = () => 78; let L = layout(12.5); for (let f = 12.5; f > 9 && L.free < noteMin(); f -= .5) L = layout(f - .5);
    const rest = []; let cut = 0; while (L.free < 40 && secs.length) { const s = secs.slice().sort((x, y) => y[1].length - x[1].length)[0]; if (s[1].length < 2) break; rest.push([s[0], s[1][s[1].length - 1]]); s[1] = s[1].slice(0, -1); secs[secs.findIndex(x => x[0] === s[0])] = s; cut++; L = layout(9); }
    let y = top; if (L.goals.length) { pdf.rect(M, y, W, L.gh - 8, '#efefef', 8); pdf.textAt('ГЛАВНОЕ', M + 12, y + 16, 9, { bold: true, color: G }); let gy = y + 24; L.goals.forEach((l, i) => { pdf.textAt((i + 1) + '.', M + 12, gy + L.f + 1, L.f + 1.5, { bold: true, color: K }); l.forEach((x, k) => pdf.textAt(x, M + 32, gy + L.f + 1 + k * (L.f + 1.5) * 1.3, L.f + 1.5, { bold: true, color: K })); gy += l.length * (L.f + 1.5) * 1.3 + 5; }); y += L.gh; }
    L.cols.forEach((col, c) => { const x = M + c * (colW + 18); let cy = y; col.forEach(s => { pdf.textAt(s.n, x, cy + 13, 12, { bold: true, color: K }); pdf.line(x, cy + 18, x + colW, cy + 18, K, 1.1); cy += 24; s.rows.forEach(({ r, l, t, h }) => { if (r.info) pdf.rect(x + 4, cy + L.f * .35, 4, 4, K, 2); else pdf.box(x + 1, cy + 1, L.f, K, r.done); l.forEach((q, i) => pdf.textAt(q, x + 22, cy + L.f - .5 + i * L.lh, L.f, { color: K, bold: false })); t.forEach((q, i) => pdf.textAt(q, x + 22, cy + L.f - 1 + l.length * L.lh + i * (L.f - 2) * 1.25, L.f - 2, { color: G })); cy += h; }); cy += 8; }); });
    // длинные заметки к делам на первом листе показаны двумя строками, полный текст — дальше
    const longNotes = L.cols.flat().flatMap(p => p.rows).filter(x => x.r.note && pdf.wrap(x.r.note, L.f - 2, false, colW - 24).length > 2).map(x => x.r);
    let noteRest = noteText ? pdf.wrap(noteText, 11, false, W) : []; y += L.body + 6; if (bottom - y > 36) { pdf.textAt('Заметки', M, y + 12, 12, { bold: true, color: K }); pdf.line(M, y + 17, M + W, y + 17, K, 1.1); y += 22; const all = noteText ? pdf.wrap(noteText, 11, false, W) : []; while (all.length && y + 14 < bottom) { pdf.textAt(all.shift(), M, y + 12, 11, { color: K }); y += 15; } noteRest = all; for (let ly = y + 22; ly <= bottom; ly += 22) pdf.line(M, ly, M + W, ly, '#9a9a9a', .6); }
    pdf.textAt('iLife · ' + authorName() + (cut || noteRest.length || longNotes.length ? ' · продолжение на следующем листе' : ''), M, pdf.H - 20, 8, { color: G }); if (b.total) pdf.textAt('Дел: ' + b.total, pdf.W - M, pdf.H - 20, 8, { color: G, align: 'right' });
    const more = cut || noteRest.length || longNotes.length;
    if (more) {
        const head = () => { pdf.textAt('Продолжение · ' + fmtDayKey(day, true), M, 48, 13, { bold: true, color: K }); pdf.line(M, 56, M + W, 56, K, 1); y = 66; }, room = h => { if (y + h > pdf.H - 40) { pdf.newPage(); head(); } }, title = t => { room(40); pdf.textAt(t, M, y + 13, 12, { bold: true, color: K }); y += 22; }, line = (t, x, f, o) => { room(f * 1.35); pdf.textAt(t, x, y + f, f, { color: K, ...o }); y += f * 1.35; };
        pdf.newPage(); head(); let last = '';
        rest.reverse().sort((a, c) => DC_PARTS.findIndex(x => x[1] === a[0]) - DC_PARTS.findIndex(x => x[1] === c[0])).forEach(([n, r]) => { if (n !== last) { title(n); last = n; } room(16); if (!r.info) pdf.box(M + 1, y + 1, 10, K, r.done); pdf.wrap((r.time ? r.time + '  ' : '') + r.text, 10.5, false, W - 24).forEach(t => line(t, M + 22, 10.5)); if (r.note) pdf.wrap(r.note, 9, false, W - 24).forEach(t => line(t, M + 22, 9, { color: G })); y += 5; });
        if (longNotes.length) { title('Подробности дел'); longNotes.forEach(r => { pdf.wrap(r.text, 10.5, true, W).forEach(t => line(t, M, 10.5, { bold: true })); pdf.wrap(r.note, 10, false, W).forEach(t => line(t, M, 10)); y += 6; }); }
        if (noteRest.length) { title('Заметки, продолжение'); noteRest.forEach(t => line(t, M, 11)); }
    }
    return { pdf, cut, more, pages: pdf.pages.length, size: L.f };
}
async function dcPrint() {
    const { pdf, more, pages } = await dcPdf(dcDay); if (more) toast('День не помещается на один лист: остальное напечатается на следующих, всего листов ' + pages, { ms: 7000 }); const blob = await pdf.build();
    if (isMobileDevice() || nativeFileBridge()) { const r = await deliverFile(blob, stampName('Карточка_' + dcDay, 'pdf')); toast(r === 'unsupported' ? 'Откройте iLife в браузере, чтобы сохранить PDF' : 'PDF готов, отправьте его на печать'); return; }
    const old = $('#dc-print'); if (old) old.remove(); const f = document.createElement('iframe'), u = URL.createObjectURL(blob); f.id = 'dc-print'; f.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0'; f.src = u;
    f.onload = () => setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { window.open(u, '_blank'); } }, 300); document.body.appendChild(f);
}
function initDayCard() {
    const root = $('#day-card'); if (!root) return;
    const go = d => { if (ILMoney.validDate(d)) { dcDay = d; renderDayCard(); } };
    document.addEventListener('click', e => { const m = e.target.closest('[data-td-menu]'); if (m) { e.preventDefault(); dcTaskMenu(m.dataset.tdMenu); } });
    root.addEventListener('click', e => {
        const a = e.target.closest('[data-dc]'), d = e.target.closest('[data-dc-day]'); if (d) go(d.dataset.dcDay); if (!a) return; const v = a.dataset.dc;
        if (v === 'prev') go(medDayAdd(dcDay, -1)); else if (v === 'next') go(medDayAdd(dcDay, 1)); else if (v === 'today') go(todayKey()); else if (v === 'edit') dcEdit(); else if (v === 'carry') dcCarry(); else if (v === 'add') wkTaskSheet(null, { date: dcDay, onSave: renderDayCard });
        else if (v === 'print') dcPrint().catch(x => { console.error(x); toast('Не удалось подготовить печать'); }); else if (v === 'pdf') dcPdf(dcDay).then(r => finishPdf(r.pdf, 'Карточка_' + dcDay)).catch(x => { console.error(x); toast('Не удалось собрать PDF'); }); else if (v === 'ai') aiDayCard();
    });
    root.addEventListener('change', e => { const k = e.target.dataset.dcTask, m = e.target.dataset.dcMed, on = e.target.checked; if (e.target.id === 'dc-date') { go(e.target.value); return; } if (k) { const [id, d, tm] = k.split('|'), t = wkById(id); if (t) { wkSetDone(t, d, tm, on); saveDayPlan(); renderDayPlan(); } } if (m) { const [id, d, tm] = m.split('|'), p = medById(id); if (p) { medSetTaken(p, d, tm, on); saveMeds(); medScheduleChanged(); } } if (k || m) renderDayCard(); });
}
