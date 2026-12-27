'use strict';
// =====================================================================================================
// iLife 3.0.0-rc.3 — «ПЕРСОНАЛИЗАЦИЯ»: темы, акцент, плотность, размеры, анимации, расписание, свои темы, общая тема.
// Правила и расчёт цветов — js/design.js (общие для всех программ), применение — js/theme.js. Здесь страница.
// Навели или перешли клавишей — образец показывает вид; нажали — применилось сразу, без перезагрузки.
// =====================================================================================================
const LK_DENS = HubTree.DATA.density, LK_MOTION = HubTree.DATA.motion, LK_SIZE = HubTree.DATA.size, LK_ORANGE = HubTree.DATA.brands.ilife[1];
const LK_ROWS = ['font', 'ctl', 'row', 'icon', 'side', 'width', 'rule', 'radius'];
const lkUndo = [];
let lkReady = false, lkLate = 0;
const lkList = k => { const v = LS.get(k, []); return Array.isArray(v) ? v : []; };
const lkHexes = k => lkList(k).filter(x => typeof x === 'string' && /^#[0-9a-f]{6}$/.test(x));
const lkSame = (a, b) => JSON.stringify(HubTree.clean(a)[0]) === JSON.stringify(HubTree.clean(b)[0]);
const lkIsTangerine = l => l.theme === 'custom' && JSON.stringify(l.custom) === JSON.stringify(LK_TANGERINE.custom);
const lkPresets = () => lkList('look_presets').map(p => { try { return { id: String(p.id), name: HubTree.title(p.name), look: HubTree.clean(p.look)[0] }; } catch (e) { return null; } }).filter(Boolean).slice(0, 40);
function lkPut(next, remember) {
    let l; try { l = HubTree.clean(next)[0]; } catch (e) { toast(e.message); return; }
    if (lkSame(l, look) && settings.theme === 'hubtree') { lkPaint(); return; }
    if (!LS.set('look', l)) return;
    if (remember !== false) { lkUndo.push({ look, theme: settings.theme }); if (lkUndo.length > 30) lkUndo.shift(); }
    if (l.accent && l.accent !== look.accent) LS.set('look_recent', [l.accent, ...lkHexes('look_recent').filter(x => x !== l.accent)].slice(0, 10));
    look = l; const was = settings.theme; applyTheme('hubtree'); if (was !== 'hubtree') { applyFont('system'); saveSettings(); } else LS.set('settings', settings);
    applyScale(); lkPaint();
}
// lkChange({accent:'#ff681d'}), lkChange({size:{font:110}}): вложенные таблицы дополняются, null убирает значение
function lkChange(a) { const l = lkCopy(look); for (const k of Object.keys(a)) { if (a[k] && typeof a[k] === 'object') for (const n of Object.keys(a[k])) { if (a[k][n] === null) delete l[k][n]; else l[k][n] = a[k][n]; } else l[k] = a[k]; } lkPut(l); }
function lkBack() { const u = lkUndo.pop(); if (!u) return; look = u.look; LS.set('look', look); applyTheme(u.theme); saveSettings(); applyScale(); lkPaint(); }

function lkMock(k, full) {   // маленькая iLife в этих цветах: считается теми же правилами, что и сама тема
    const r = Math.min(k.radius, 12), t = (c, w) => '<i style="background:' + c + ';width:' + w + '"></i>';
    if (!full) return '<span class="lk-mock" style="background:' + k.bg + '"><span class="s" style="background:' + k.rail + ';border-color:' + k.line + '">' + t(k.dim, '60%') + '<em style="background:' + k.select + '">' + t(k.ink, '70%') + '</em>' + t(k.dim, '55%') + t(k.dim, '66%') + '</span><span class="m">' + t(k.text, '52%') + t(k.dim, '74%') + '<span class="c" style="background:' + k.panel + ';border-color:' + k.line + ';border-radius:' + r * .6 + 'px">' + t(k.text, '40%') + t(k.dim, '62%') + '</span><span class="b"><u style="background:' + k.fill + ';border-radius:' + r * .6 + 'px"></u><u style="background:' + k.panel + ';box-shadow:inset 0 0 0 1px ' + k.strong + ';border-radius:' + r * .6 + 'px"></u></span></span></span>';
    const f = k.font / 100, px = n => Math.round(n * f) + 'px', btn = 'height:' + k.ctl + 'px;padding:0 ' + Math.round(13 * k.gap) + 'px;border-radius:' + r + 'px;font-size:' + px(13) + ';';
    const row = (name, icon, on) => '<span style="display:flex;align-items:center;gap:9px;height:' + k.row + 'px;padding:0 10px;border-radius:' + r + 'px;font-size:' + px(13) + ';color:' + (on ? k.ink : k.text) + (on ? ';background:' + k.select : '') + '"><span style="width:' + k.icon + 'px;height:' + k.icon + 'px;display:grid">' + ic(icon) + '</span><span class="lk-cut">' + name + '</span></span>';
    return '<div class="lk-full" style="background:' + k.bg + ';color:' + k.text + ';border-color:' + k.line + '"><div class="s" style="background:' + k.rail + ';border-color:' + k.line + ';padding:' + Math.round(10 * k.gap) + 'px 8px">' + row('Мой день', 'today', true) + row('Дневник', 'edit_note') + row('Финансы', 'grid_view') + '</div><div class="m" style="padding:' + Math.round(14 * k.gap) + 'px ' + Math.round(18 * k.gap) + 'px;gap:' + Math.round(10 * k.gap) + 'px"><b style="font-size:' + px(18) + '">Мой день</b><span style="color:' + k.dim + ';font-size:' + px(12.5) + '">План дня: 3 из 5</span><div class="c" style="background:' + k.panel + ';border-color:' + k.line + ';border-radius:' + r + 'px;padding:' + Math.round(12 * k.gap) + 'px;gap:' + Math.round(10 * k.gap) + 'px"><span class="x" style="' + btn + 'background:' + k.fill + ';color:' + k.onfill + '">Добавить</span><span class="x" style="' + btn + 'background:' + k.raised + ';color:' + k.text + '">Карточки</span><span class="p" style="background:' + k.raised + '"><i style="background:' + k.fill + '"></i></span><span style="color:' + k.ok + ';font-size:' + px(12.5) + '">Принято</span><span style="color:' + k.warn + ';font-size:' + px(12.5) + '">Скоро</span><span style="color:' + k.bad + ';font-size:' + px(12.5) + '">Пропущено</span></div></div></div>';
}
function lkTry(part) {   // показать в образце, ничего не меняя
    const box = $('#lk-sample'); if (!box) return; const l = lkCopy(lkNow());
    if (part) { for (const k of Object.keys(part)) l[k] = part[k] && typeof part[k] === 'object' ? Object.assign({}, l[k], part[k]) : part[k]; if (part.theme) l.schedule.on = false; }
    box.innerHTML = lkMock(lkTokens(HubTree.clean(l)[0]), true);
}
const LK_THEMES = () => [['tangerine', 'Neon Tangerine', { theme: 'custom', custom: LK_TANGERINE.custom }]].concat(Object.keys(HubTree.DATA.themes).map(k => [k, HubTree.DATA.themes[k].title, k === 'custom' ? { theme: k } : { theme: k }]));
function lkSwatch(c, name, small) { return '<button type="button" class="lk-sw' + (small ? ' is-small' : '') + '" data-lk-color="' + c + '" title="' + esc(name) + '" aria-label="' + esc(name) + '"><i style="background:' + c + '"></i></button>'; }
function lkBuild() {
    const card = (title, hint, body, id) => '<div class="card lk-card"' + (id ? ' id="' + id + '"' : '') + '><h2>' + title + '</h2>' + (hint ? '<p class="hint">' + hint + '</p>' : '') + body + '</div>';
    const seg = (id, items) => '<div class="lk-row" id="' + id + '" role="group">' + items.map(([k, t]) => '<button type="button" class="btn" data-v="' + k + '">' + t + '</button>').join('') + '</div>';
    $('#lk-body').innerHTML =
        '<div class="lk-top"><div id="lk-sample" aria-hidden="true"></div><div class="lk-row"><button type="button" class="btn" id="lk-undo">Отменить изменение</button><button type="button" class="btn" id="lk-reset">Стандартное оформление</button></div><p class="hint" id="lk-note" role="status"></p></div>' +
        card('Тема', '', '<div class="lk-grid" id="lk-themes"></div><div id="lk-own" hidden><div class="lk-row"><label>На основе темы <select id="lk-base">' + HubTree.REAL.map(k => '<option value="' + k + '">' + HubTree.DATA.themes[k].title + '</option>').join('') + '</select></label></div><div class="lk-row">' + [['bg', 'Фон'], ['rail', 'Боковая панель'], ['panel', 'Карточки'], ['text', 'Текст'], ['line', 'Границы']].map(([k, t]) => '<label class="lk-surface">' + t + '<input type="color" data-lk-surface="' + k + '"></label>').join('') + '</div><p class="hint" id="lk-fixed"></p></div>') +
        card('Акцентный цвет', '<span id="lk-accent-note"></span>', '<div class="lk-row lk-sws" id="lk-accents">' + HubTree.DATA.accents.map(([, t, c]) => lkSwatch(c, t + ', ' + c.toUpperCase())).join('') + '</div><div class="lk-row lk-fields"><label>Палитра <input type="color" id="lk-pick"></label><label>HEX <input type="text" id="lk-hex" maxlength="24" spellcheck="false" autocomplete="off"></label><label>RGB <input type="number" min="0" max="255" data-lk-rgb aria-label="Красный"><input type="number" min="0" max="255" data-lk-rgb aria-label="Зелёный"><input type="number" min="0" max="255" data-lk-rgb aria-label="Синий"></label><button type="button" class="btn" id="lk-like"></button><button type="button" class="btn" id="lk-brand">Фирменный цвет</button></div><div class="lk-row lk-sws" id="lk-liked"></div><div class="lk-row lk-sws" id="lk-recent"></div>') +
        card('Плотность интерфейса', '', seg('lk-density', Object.keys(LK_DENS).map(k => [k, LK_DENS[k].title])) + '<p class="hint" id="lk-density-note"></p>') +
        card('Размеры', '', '<div class="lk-sizes" id="lk-sizes">' + LK_ROWS.map(k => '<label for="lk-s-' + k + '">' + LK_SIZE[k].title + '</label><input type="range" id="lk-s-' + k + '" data-lk-size="' + k + '" min="' + LK_SIZE[k].min + '" max="' + LK_SIZE[k].max + '" step="' + LK_SIZE[k].step + '"><output></output><button type="button" class="btn" data-lk-auto="' + k + '" aria-label="' + LK_SIZE[k].title + ': обычное значение">Авто</button>').join('') + '</div><p class="hint">Масштаб всего интерфейса меняется в «Настройках», раздел «Оформление».</p>') +
        card('Анимации', 'Если анимации отключены в системе, iLife тоже показывает всё сразу.', seg('lk-motion', Object.keys(LK_MOTION).map(k => [k, LK_MOTION[k][0]]))) +
        card('Смена темы по времени', 'Днём одна тема, вечером другая. Выбор темы вручную отключает расписание.', '<label class="lk-switch"><input type="checkbox" class="switch" id="lk-clock"> Менять по времени</label><div class="lk-row" id="lk-hours">' + [['day', 'Днём с'], ['night', 'Вечером с']].map(([k, t]) => '<label>' + t + ' <input type="time" data-lk-hour="' + k + '"></label><select data-lk-hour="' + k + '_theme" aria-label="' + t + ': тема">' + Object.keys(HubTree.DATA.themes).filter(x => x !== 'system').map(x => '<option value="' + x + '">' + HubTree.DATA.themes[x].title + '</option>').join('') + '</select>').join('') + '</div>') +
        card('Мои темы', 'Файл темы подходит и для Hub. В нём только цвета, размеры и названия режимов: код и ссылки iLife из него не берёт.', '<div id="lk-presets"></div><div class="lk-row"><button type="button" class="btn btn-primary" id="lk-keep">Сохранить текущую</button><button type="button" class="btn" id="lk-import">Из файла…</button><button type="button" class="btn" id="lk-export">В файл…</button><input type="file" id="lk-file" accept=".json,application/json" hidden></div>') +
        card('Общая тема программ', '<span id="lk-shared-note"></span>', '<div class="lk-row"><button type="button" class="btn" id="lk-shared"></button></div>', 'lk-shared-card') +
        card('Прежние темы', '«Проектор», Fluent, Лаванда и другие остались в «Настройках», раздел «Оформление».', '<div class="lk-row"><button type="button" class="btn" id="lk-before"></button><button type="button" class="btn" id="lk-old">Открыть прежние темы</button></div>');
    const root = $('#lk-body');
    root.addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
        if (d.lkTheme) { const t = LK_THEMES().find(x => x[0] === d.lkTheme), l = lkCopy(look); l.theme = t[2].theme; if (t[2].custom) l.custom = lkCopy(t[2].custom); else if (d.lkTheme === 'custom' && lkIsTangerine(look)) l.custom = { base: 'graphite' }; l.schedule.on = false; lkPut(l); }
        else if (d.lkColor) lkChange({ accent: d.lkColor }); else if (d.lkAuto) lkChange({ size: { [d.lkAuto]: null } });
        else if (b.parentElement.id === 'lk-density') lkChange({ density: d.v, size: { row: null, ctl: null, icon: null, tile: null } }); else if (b.parentElement.id === 'lk-motion') lkChange({ motion: d.v });
        else if (d.lkPreset) lkPreset(d.lkPreset, d.act);
    });
    const see = e => { const b = e.target.closest('[data-lk-theme],[data-lk-color],#lk-density button'); if (!b) return lkTry(null); if (b.dataset.lkTheme) lkTry(LK_THEMES().find(x => x[0] === b.dataset.lkTheme)[2]); else if (b.dataset.lkColor) lkTry({ accent: b.dataset.lkColor }); else lkTry({ density: b.dataset.v }); };
    root.addEventListener('pointerover', see); root.addEventListener('focusin', see); root.addEventListener('pointerleave', () => lkTry(null));
    root.addEventListener('input', e => {
        const d = e.target.dataset;
        if (d.lkSize) { const v = +e.target.value; e.target.nextElementSibling.textContent = v + ' ' + LK_SIZE[d.lkSize].unit; lkTry({ size: { [d.lkSize]: v } }); clearTimeout(lkLate); lkLate = setTimeout(() => lkChange({ size: { [d.lkSize]: v } }), 260); }
        else if (e.target.id === 'lk-pick') lkTry({ accent: e.target.value });
    });
    root.addEventListener('change', e => {
        const t = e.target, d = t.dataset;
        if (t.id === 'lk-pick') lkChange({ accent: t.value });
        else if (t.id === 'lk-hex') { const c = HubTree.colour(t.value); if (c) lkChange({ accent: c }); else { toast('Нужен цвет вида #FF681D'); lkPaint(); } }
        else if ('lkRgb' in d) { const v = $$('[data-lk-rgb]').map(x => Math.max(0, Math.min(255, +x.value || 0))); lkChange({ accent: HubTree.hexed(...v) }); }
        else if (t.id === 'lk-base') lkPut(Object.assign(lkCopy(look), { theme: 'custom', custom: { base: t.value } }));
        else if (d.lkSurface) lkChange({ custom: { [d.lkSurface]: t.value } });
        else if (t.id === 'lk-clock') lkChange({ schedule: { on: t.checked } }); else if (d.lkHour) { if (t.value) lkChange({ schedule: { [d.lkHour]: t.value } }); else lkPaint(); }
        else if (t.id === 'lk-file') { const f = t.files[0]; t.value = ''; if (f) (f.size > 65536 ? Promise.resolve('x'.repeat(65537)) : f.text()).then(lkTake).catch(() => toast('Не удалось прочитать файл')); }
    });
    $('#lk-undo').onclick = lkBack; $('#lk-brand').onclick = () => lkChange({ accent: '' });
    $('#lk-reset').onclick = async () => { if (await confirmSheet('Стандартное оформление?', 'Вернутся Neon Tangerine, обычные размеры и анимации. Свои темы останутся, действие можно отменить.', 'Вернуть')) lkPut(LK_TANGERINE); };
    $('#lk-like').onclick = () => { const c = look.accent || LK_ORANGE, l = lkHexes('look_liked'); LS.set('look_liked', l.includes(c) ? l.filter(x => x !== c) : [c, ...l].slice(0, 16)); lkPaint(); };
    $('#lk-keep').onclick = () => lkName('Название темы', 'Моя тема ' + (lkPresets().length + 1), n => { const l = lkPresets(); if (l.length >= 40) { toast('Сохранено уже 40 тем. Удалите лишние'); return; } LS.set('look_presets', l.concat({ id: uid('lk'), name: HubTree.title(n), look })); lkPaint(); });
    $('#lk-import').onclick = () => $('#lk-file').click(); $('#lk-export').onclick = () => lkFile('Моя тема', look);
    $('#lk-shared').onclick = () => { lkOwn = !lkOwn; LS.set('look_own', lkOwn); applyTheme('hubtree'); applyScale(); lkPaint(); };
    $('#lk-old').onclick = () => { showTab('settings'); sgReveal('look-card'); };
    $('#lk-before').onclick = () => { const id = settings.theme === 'hubtree' ? settings.theme_before || 'projector' : 'hubtree'; if (settings.theme !== 'hubtree') lkPut(look); applyTheme(id); applyFont(id === 'hubtree' ? 'system' : settings.font_before || 'onest'); saveSettings(); applyScale(); renderThemes(); lkPaint(); };
    lkReady = true;
}
function lkName(title, value, done) { const node = document.createElement('div'); node.innerHTML = '<label class="field-label">Название</label><input type="text" maxlength="60">'; const i = $('input', node); i.value = value; openSheet({ title, node, actions: [{ label: 'Отмена' }, { label: 'Сохранить', kind: 'primary', onClick: () => { if (!i.value.trim()) return false; done(i.value); } }], onOpen: () => setTimeout(() => i.select(), 60) }); }
function lkFile(name, l) { const url = URL.createObjectURL(new Blob([HubTree.pack(name, l)], { type: 'application/json' })), a = document.createElement('a'); a.href = url; a.download = name.replace(/[^\p{L}\p{N} _-]/gu, '_') + '.json'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000); }
function lkTake(raw) {
    let t; try { t = HubTree.unpack(raw); } catch (e) { toast(e.message); return; }
    LS.set('look_presets', lkPresets().concat({ id: uid('lk'), name: t.name, look: t.look }).slice(-40)); lkPaint();
    $('#lk-note').textContent = 'Добавлена тема «' + t.name + '». Чтобы включить её, нажмите «Применить».' + (t.bad.length ? ' Пропущены незнакомые параметры: ' + t.bad.slice(0, 6).join(', ') + '.' : '');
}
async function lkPreset(id, act) {
    const l = lkPresets(), p = l.find(x => x.id === id); if (!p) return;
    if (act === 'use') lkPut(p.look); else if (act === 'file') lkFile(p.name, p.look);
    else if (act === 'name') lkName('Переименовать тему', p.name, n => { p.name = HubTree.title(n); LS.set('look_presets', l); lkPaint(); });
    else if (act === 'drop' && await confirmSheet('Удалить тему?', '«' + p.name + '» будет удалена. Нынешнее оформление не изменится.', 'Удалить', true)) { LS.set('look_presets', l.filter(x => x !== p)); lkPaint(); }
}
function lkPaint() {
    if (!lkReady || !$('#look').classList.contains('is-active')) return;
    const l = look, k = lkTokens(), acc = l.accent || LK_ORANGE, hub = settings.theme === 'hubtree', custom = hub && l.theme === 'custom' && !lkIsTangerine(l);
    const cur = !hub || l.schedule.on ? '' : lkIsTangerine(l) ? 'tangerine' : l.theme;
    $('#lk-themes').innerHTML = LK_THEMES().map(([id, name, part]) => { const x = Object.assign(lkCopy(l), lkCopy(part)); x.schedule.on = false; if (id === 'custom' && lkIsTangerine(l)) x.custom = { base: 'graphite' }; return '<button type="button" class="lk-theme' + (id === cur ? ' is-on' : '') + '" data-lk-theme="' + id + '" aria-pressed="' + (id === cur) + '">' + lkMock(lkTokens(x)) + '<span>' + name + '</span></button>'; }).join('');
    $('#lk-own').hidden = !custom;
    if (custom) { const s = HubTree.surfaces(Object.assign(lkCopy(l), { schedule: Object.assign({}, l.schedule, { on: false }) }))[1]; $('#lk-base').value = l.custom.base; $$('[data-lk-surface]').forEach(i => { i.value = s[i.dataset.lkSurface]; }); $('#lk-fixed').textContent = Object.keys(l.custom).some(n => n !== 'base' && s[n] !== l.custom[n]) ? 'Некоторые цвета изменены, чтобы текст можно было прочитать.' : ''; }
    $$('#lk-accents .lk-sw,#lk-liked .lk-sw,#lk-recent .lk-sw').forEach(b => b.classList.toggle('is-on', b.dataset.lkColor === acc));
    const named = HubTree.DATA.accents.find(a => a[2] === acc);
    $('#lk-accent-note').textContent = (named ? named[1] : acc.toUpperCase()) + ' · текст на кнопках ' + (k.onfill === '#ffffff' ? 'белый' : 'чёрный') + ', контраст ' + HubTree.contrast(k.fill, k.onfill).toFixed(1).replace('.', ',') + ' : 1';
    $('#lk-pick').value = acc; if (document.activeElement !== $('#lk-hex')) $('#lk-hex').value = acc.toUpperCase(); HubTree.rgb(acc).forEach((v, i) => { $$('[data-lk-rgb]')[i].value = v; });
    const liked = lkHexes('look_liked'), recent = lkHexes('look_recent'); $('#lk-like').textContent = liked.includes(acc) ? 'Убрать из избранных' : 'В избранные';
    [['#lk-liked', 'Избранные', liked], ['#lk-recent', 'Последние', recent]].forEach(([s, t, c]) => { const h = $(s); h.hidden = !c.length; h.innerHTML = '<small>' + t + '</small>' + c.map(x => lkSwatch(x, x.toUpperCase(), true)).join(''); });
    $$('#lk-density button').forEach(b => { const on = b.dataset.v === l.density; b.classList.toggle('btn-primary', on); b.setAttribute('aria-pressed', on); }); $('#lk-density-note').textContent = LK_DENS[l.density].note + '.';
    $$('#lk-motion button').forEach(b => { const on = b.dataset.v === l.motion; b.classList.toggle('btn-primary', on); b.setAttribute('aria-pressed', on); });
    LK_ROWS.forEach(n => { const i = $('#lk-s-' + n), own = n in l.size, v = own ? l.size[n] : LK_DENS[l.density][n] ?? LK_SIZE[n].own; i.value = v || 1100; i.nextElementSibling.textContent = n === 'width' && !v ? 'у страницы своя' : v + ' ' + LK_SIZE[n].unit; $('[data-lk-auto="' + n + '"]').disabled = !own; });
    $('#lk-clock').checked = l.schedule.on; $('#lk-hours').hidden = !l.schedule.on; $$('[data-lk-hour]').forEach(i => { i.value = l.schedule[i.dataset.lkHour]; });
    const P = lkPresets(); $('#lk-presets').innerHTML = P.length ? P.map(p => '<div class="lk-preset">' + lkMock(lkTokens(p.look)) + '<b>' + esc(p.name) + '</b><div class="lk-row">' + [['use', 'Применить'], ['name', 'Переименовать'], ['file', 'В файл…'], ['drop', 'Удалить']].map(([a, t], i) => '<button type="button" class="btn' + (i ? '' : ' btn-primary') + '" data-lk-preset="' + esc(p.id) + '" data-act="' + a + '">' + t + '</button>').join('') + '</div></div>').join('') : '<p class="hint">Своих тем пока нет.</p>';
    $('#lk-shared-note').textContent = lkShared ? (lkOwn ? 'Hub передал общую тему «' + lkShared.name + '», но iLife использует своё оформление.' : 'iLife использует общую тему «' + lkShared.name + '» из Hub' + (lkShared.mode === 'accent' ? ' со своим цветом' : '') + '. Настройки ниже сохраняются, но подействуют после отключения.') : 'Общую тему включает Hub: «Персонализация», «Программы экосистемы». В браузере и на телефоне перенесите её файлом.';
    $('#lk-shared').hidden = !lkShared; $('#lk-shared').textContent = lkOwn ? 'Использовать общую тему' : 'Использовать своё оформление';
    $('#lk-undo').disabled = !lkUndo.length; $('#lk-before').textContent = hub ? 'Вернуть прежнюю тему' : 'Включить Hub Tree';
    if (lkTrouble) { $('#lk-note').textContent = lkTrouble; lkTrouble = ''; }
    lkTry(null);
}
function lkOpened() { if (!lkReady) lkBuild(); lkPaint(); }
document.addEventListener('ilife-look', () => { if (lkReady) lkPaint(); });
