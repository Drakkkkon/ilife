'use strict';
// =====================================================================================================
// iLife 3.0 — КОМАНДЫ СЛОВАМИ. Строка принимает набранный или продиктованный текст (Win+H в Windows, микрофон клавиатуры
// Android), разбирает намерение на устройстве и показывает черновик. Без подтверждения ничего не записывается.
// Дневник: между «начали» (или «запись») и «конец записи» сохраняется дословная расшифровка.
// =====================================================================================================
(function (root) {
    const W = { 'ноль': 0, 'один': 1, 'одна': 1, 'одну': 1, 'два': 2, 'две': 2, 'три': 3, 'четыре': 4, 'пять': 5, 'шесть': 6, 'семь': 7, 'восемь': 8, 'девять': 9, 'десять': 10, 'одиннадцать': 11, 'двенадцать': 12, 'тринадцать': 13, 'четырнадцать': 14, 'пятнадцать': 15, 'шестнадцать': 16, 'семнадцать': 17, 'восемнадцать': 18, 'девятнадцать': 19, 'двадцать': 20, 'тридцать': 30, 'сорок': 40, 'пятьдесят': 50, 'шестьдесят': 60, 'семьдесят': 70, 'восемьдесят': 80, 'девяносто': 90, 'сто': 100, 'двести': 200, 'триста': 300, 'четыреста': 400, 'пятьсот': 500, 'шестьсот': 600, 'семьсот': 700, 'восемьсот': 800, 'девятьсот': 900 };
    const mul = w => /^(тысяч[аиу]?|тыс|к)$/.test(w) ? 1000 : /^(миллион(а|ов)?|млн)$/.test(w) ? 1e6 : 0;
    // «34 тысячи», «три тысячи пятьсот», «3 500», «2,5 тысячи» → число тенге; ends — где сумма кончается в тексте
    function amount(text) {
        const s = String(text).toLowerCase().replace(/ё/g, 'е'), re = /\d+(?:[ \u00a0]\d{3})*(?:[.,]\d+)?|[а-я]+/g, found = []; let m, cur = null;
        const flush = () => { if (cur && cur.any) found.push({ value: Math.round((cur.sum + cur.part) * 100) / 100, from: cur.from, to: cur.to }); cur = null; };
        while ((m = re.exec(s))) {
            const w = m[0], d = /^\d/.test(w) ? Number(w.replace(/[ \u00a0]/g, '').replace(',', '.')) : W[w], k = mul(w), gap = cur && s.slice(cur.to, m.index).trim();
            if (cur && gap) flush();
            if (d !== undefined && (!/^\d/.test(w) || !cur || !cur.part)) { cur = cur || { sum: 0, part: 0, from: m.index }; cur.part += d; cur.any = true; cur.to = re.lastIndex; }
            else if (d !== undefined) { flush(); cur = { sum: 0, part: d, from: m.index, to: re.lastIndex, any: true }; }
            else if (k && cur) { cur.sum += (cur.part || 1) * k; cur.part = 0; cur.to = re.lastIndex; }
            else if (k) cur = { sum: k, part: 0, from: m.index, to: re.lastIndex, any: true };
            else flush();
        }
        flush(); const money = found.filter(f => /^\s*(тенге|тг|₸)/.test(s.slice(f.to)));
        return { best: money.length === 1 ? money[0] : found.length === 1 ? found[0] : null, count: found.length };
    }
    const CAT = [['Одежда и обувь', /кроссов|ботин|куртк|одежд|обув|футбол|джинс|плать|носк/], ['Продукты', /продукт|молок|хлеб|мяс|овощ|фрукт|сыр|еда|еду|магнум/], ['Транспорт', /такси|автобус|бензин|проезд|метро/], ['Кафе и рестораны', /кафе|кофе|ресторан|обед|ужин/], ['Подписки', /подписк|chatgpt|claude/], ['Здоровье', /аптек|лекарств|врач/], ['Бытовые товары', /порошок|мыл|шампун|бумаг/], ['Жильё', /аренд|коммунал|интернет|квартплат/]];
    function intent(raw, ctx) {
        ctx = ctx || {}; const text = String(raw || '').trim(), s = text.toLowerCase().replace(/ё/g, 'е').replace(/[.!?]+$/, ''); let m; if (!s) return { type: 'none' };
        if (/^(начали|начало записи|запись)$/.test(s) || /^(начали|запись)[\s,.:]/.test(s) && !/^запись\s+(расход|доход|иде|дел)/.test(s)) return { type: 'diary', text: dictation(text).text };
        const proj = name => { const n = String(name).replace(/["«»]/g, '').trim(), list = ctx.projects || [], hit = list.filter(p => p.toLowerCase().replace(/ё/g, 'е') === n), near = list.filter(p => { const q = p.toLowerCase().replace(/ё/g, 'е'); return n.length > 3 && (q.startsWith(n.slice(0, -1)) || n.startsWith(q)); }); return hit[0] || (near.length === 1 ? near[0] : null); };
        if ((m = s.match(/^(?:покажи|открой|какие)\s+(?:все\s+)?(?:мои\s+)?иде[ияй]\s*(?:(?:из\s+|по\s+|в\s+)?проект[аеу]?\s+(.+))?$/))) { const p = m[1] && proj(m[1]); return m[1] && !p ? { type: 'unclear', why: 'Не нашёл проект «' + m[1] + '»' } : { type: 'show_ideas', project: p || '' }; }
        if (/^(?:покажи|открой|какие)\s+(?:мои\s+)?(?:дела|план|задачи)/.test(s)) return { type: 'show_tasks', day: /завтра/.test(s) ? 1 : 0 };
        if (/^(?:покажи|открой|какие|сколько)\s.*(?:расход|трат|потрат)/.test(s)) return { type: 'show_money' };
        if ((m = s.match(/^(?:добавь|запиши|новая|создай)\s+идею?\s*(?:в\s+проект\s+)?(.*)$/)) || (m = s.match(/^(новая идея)\s*(.*)$/))) {
            const inProj = /иде[юя]\s+в\s+проект/.test(s); let project = '', body = text.slice(text.length - m[m.length - 1].length).replace(/^[:,\s]+/, '');
            if (inProj) { const parts = body.split(/\s*[:—,]\s*|\s+-\s+/), all = (ctx.projects || []).slice().sort((a, b) => b.length - a.length), bl = body.toLowerCase().replace(/ё/g, 'е'), hit = all.find(p => bl.startsWith(p.toLowerCase().replace(/ё/g, 'е'))); if (hit) { project = hit; body = body.slice(hit.length); } else { project = proj(parts[0].toLowerCase()) || ''; if (!project) return { type: 'unclear', why: 'Не нашёл проект «' + parts[0] + '»' }; body = parts.slice(1).join(', '); } }
            return { type: 'idea', project, text: body.replace(/^[\s:,.—-]+/, '') };
        }
        const inc = /(?:доход|получил|заработал|зарплат|пришл[аои])/.test(s), exp = /(?:расход|потратил|купил|заплатил|оплатил|трат[аыу])/.test(s);
        if (inc || exp) { if (inc && exp) return { type: 'unclear', why: 'Не понял: это доход или расход?' }; const a = amount(text); if (!a.best) return { type: 'unclear', why: a.count ? 'В тексте несколько чисел. Напишите сумму со словом «тенге»' : 'Не нашёл сумму' }; const cat = CAT.find(c => c[1].test(s)); const what = (text.slice(0, a.best.from) + ' ' + text.slice(a.best.to)).replace(/(^|\s)(запиши|добавь|расход[а-я]*|доход[а-я]*|сегодня|вчера|купила?|потратила?|заплатила?|оплатила?|получила?|тенге|тг|₸|за|на)(?=[\s,.]|$)/giu, '$1').replace(/\s+/g, ' ').replace(/^[\s,.:—-]+|[\s,.:—-]+$/g, ''); return { type: inc ? 'income' : 'expense', amount: a.best.value, day: /вчера/.test(s) ? -1 : 0, category: inc ? (/зарплат/.test(s) ? 'Зарплата' : '') : cat ? cat[0] : '', note: what }; }
        if ((m = s.match(/^(?:добавь|создай|запиши|новое)\s+(?:дело|задачу|задание|встречу)\s*(.*)$/)) || (m = s.match(/^(?:напомни)\s+(?:мне\s+)?(.*)$/))) { const t = (s.match(/(?:^|\s)в\s+(\d{1,2})[:. ](\d{2})(?!\d)/) || []), h = !t.length && s.match(/(?:^|\s)в\s+(\d{1,2})(?:\s+час[а-я]*)?(?=\s|$)/); const hh = t.length ? +t[1] : h ? +h[1] : -1, time = hh >= 0 && hh < 24 ? String(hh).padStart(2, '0') + ':' + (t[2] || '00') : ''; return { type: 'task', meet: /встреч/.test(s), day: /послезавтра/.test(s) ? 2 : /завтра/.test(s) ? 1 : 0, time, text: text.slice(text.length - m[1].length).replace(/(^|\s)(сегодня|послезавтра|завтра|в\s+\d{1,2}([:. ]\d{2})?(\s+час[а-я]*)?)(?=[\s,.]|$)/giu, ' ').replace(/\s+/g, ' ').replace(/^[\s:,.]+|[\s,.]+$/g, '') }; }
        return { type: 'unclear', why: 'Не понял команду' };
    }
    // Дословно: ни буквы внутри не меняется, снимаются только сами команды по краям
    function dictation(raw) { const s = String(raw || ''), a = s.match(/^\s*(?:начали|начало записи|запись)(?![а-яё])[\s,.:!—-]*/i), end = s.match(/[\s,.;:—-]*конец записи[\s.!]*$/i); let t = a ? s.slice(a[0].length) : s; const closed = !!end; if (end) { const i = t.search(/[\s,.;:—-]*конец записи[\s.!]*$/i); const cut = t.slice(0, i), punct = t.slice(i).match(/^[.;]/); t = i >= 0 ? cut + (punct ? punct[0] : '') : t; } return { started: !!a, closed, text: t }; }
    const api = { amount, intent, dictation }; if (typeof module === 'object' && module.exports) module.exports = api; else root.ILVoice = api;
})(typeof globalThis === 'object' ? globalThis : this);

function vcOpen() {
    const node = document.createElement('div'); node.innerHTML = '<textarea rows="4" class="ai-data" id="vc-text" placeholder="Например: сегодня купил зимние кроссовки за 34 тысячи тенге"></textarea><p class="hint">Диктовать можно клавишами Win+H или микрофоном клавиатуры телефона. Для дневника скажите «начали», а в конце «конец записи».</p><p class="im-error" role="alert"></p>';
    openSheet({ title: 'Команда словами', node, actions: [{ label: 'Отмена' }, { label: 'Понять', kind: 'primary', onClick: () => { const raw = $('#vc-text', node).value, r = ILVoice.intent(raw, { projects: typeof ideaProjectNames === 'function' ? ideaProjectNames() : [] }); if (r.type === 'none' || r.type === 'unclear') { $('.im-error', node).textContent = r.type === 'none' ? 'Введите или продиктуйте команду' : r.why + '. Ничего не записано.'; return false; } setTimeout(() => vcRun(r, raw), 230); } }], onOpen: () => { setTimeout(() => $('#vc-text', node).focus(), 60); sttButton(node, t => { const x = $('#vc-text', node); x.value = (x.value ? x.value.trim() + ' ' : '') + t; }); } });
}
function vcRun(r, raw) {
    const day = medDayAdd(todayKey(), r.day || 0);
    if (r.type === 'expense' || r.type === 'income') imTxSheet({ type: r.type, amountMinor: ILMoney.minor(r.amount), date: day, category: r.category, note: r.note }, { title: r.type === 'income' ? 'Черновик дохода' : 'Черновик расхода' });
    else if (r.type === 'task') { wkTaskSheet(null, { date: day, times: r.time ? [r.time] : [], text: r.text, onSave: renderToday }); }
    else if (r.type === 'show_tasks') { dcDay = day; showTab('day-card'); } else if (r.type === 'show_money') { IM.kind = 'month'; IM.day = todayKey(); showTab('fin-overview'); }
    else if (r.type === 'show_ideas') { showTab('ideas'); const q = $('#idea-search'); q.value = r.project; q.dispatchEvent(new Event('input')); }
    else if (r.type === 'idea') imForm('Черновик идеи', [{ name: 'text', label: 'Идея', area: true, wide: true, value: r.text }, { name: 'project', label: 'Проект', value: r.project, options: [['', 'без проекта'], ...ideaProjectNames().map(p => [p, p])] }], d => { const text = d.text.trim(); if (!text) throw Error('Напишите текст идеи'); ideas.unshift({ id: uid('id'), text, ...(d.project ? { project: d.project } : {}), tags: extractTags(text), files: [], track: null, createdAt: Date.now(), author: authorName() }); saveIdeas(); IX.clear(); renderIdeas(); toast('Идея сохранена'); });
    else if (r.type === 'diary') vcDiary(raw);
}
// Запись дневника: оригинал хранится отдельно и не меняется, правка владельца — рядом
function vcDiary(raw) {
    if (lkLocked('diary')) { showTab('diary'); return; } const d = ILVoice.dictation(raw), node = document.createElement('div');
    node.innerHTML = (d.closed ? '' : '<p class="im-warn">Слов «конец записи» не было. Проверьте, что текст полный.</p>') + '<h4 class="opt-h">Расшифровка дословно</h4><pre class="vc-raw"></pre><h4 class="opt-h">Что попадёт в запись дня</h4><textarea rows="7" class="ai-data"></textarea>'; $('.vc-raw', node).textContent = d.text; $('textarea', node).value = d.text;
    openSheet({ title: 'Запись в дневник', node, actions: [{ label: 'Отмена' }, { label: 'Сохранить', kind: 'primary', onClick: () => {
        const own = $('textarea', node).value; if (!own.trim()) { toast('Текст пуст'); return false; } if (typeof dyDirty !== 'undefined' && dyDirty) dySaveNow(); const day = todayKey(), id = 'vc_' + uid('v'), now = Date.now(); let e = diary.find(x => x.date === day); if (!e) { e = { id: 'dy' + day, date: day, html: '', text: '', files: [], createdAt: now, author: authorName() }; diary.push(e); }
        e.bridgeEntries = [...(e.bridgeEntries || []), { id, text: d.text, at: now, src: 'voice', ...(own !== d.text ? { edited: own } : {}) }]; e.html = (e.html || '') + '<p>' + esc(own).replace(/\r?\n/g, '<br>') + '</p>'; e.text = ((e.text ? e.text + '\n' : '') + own).slice(0, 20000); saveDiary(); dyAfterSync(); toast('Запись сохранена, оригинал тоже'); } }] });
}
