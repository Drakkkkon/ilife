'use strict';
// =====================================================================================================
// iLife 3.0.0-rc.3 — ДЕРЕВО РАЗДЕЛОВ (оформление Hub Tree, компьютер и планшет).
// Страницы, адреса и записи прежние: здесь только другое меню. На телефоне остаётся нижнее или боковое меню.
// Свёрнутые группы, избранное и ширина панели запоминаются на этом устройстве (nav_tree, look.size.side).
// =====================================================================================================
const NT_GROUPS = [
    ['today', 'Сегодня', [['today', 'Мой день', 'today'], ['day-cal', 'Календарь', 'calendar_month'], ['day-plan', 'Задачи и встречи', 'checklist'], ['day-habits', 'Привычки', 'repeat_habit'], ['day-people', 'Люди и даты', 'cake'], ['day-food', 'Питание', 'restaurant'], ['day-card', 'Карточка дня', 'print'], ['day-summary', 'Итоги дня', 'done_all'], ['timeline', 'Хронология', 'history']]],
    ['health', 'Здоровье', [['wellness', 'Самочувствие', 'thermostat'], ['med-mood', 'Настроение', 'mood'], ['med-schedule', 'Лекарства', 'medication'], ['med-stock', 'Остатки и пропуски', 'store'], ['med-orders', 'Назначения врача', 'description'], ['med-rx', 'Рецепты и документы', 'folder']]],
    ['own', 'Личное', [['diary', 'Дневник', 'edit_note'], ['diary-shelf', 'Полки дневников', 'auto_stories'], ['ideas', 'Идеи и заметки', 'lightbulb'], ['scripts', 'Сценарии', 'theaters'], ['day-stats', 'Статистика', 'bar_chart']]],
    ['work', 'Работа', [['work', 'Учёт работы', 'timer']]],
    ['projects', 'Проекты', [['project-hub', 'Все проекты', 'folder'], ['project-map', 'Карта проектов', 'account_tree']]],
    ['money', 'iMoney', [['fin-overview', 'Обзор финансов', 'grid_view'], ['finance', 'Операции', 'swap_horiz'], ['fin-subs', 'Подписки', 'repeat'], ['fin-plans', 'Бюджеты и цели', 'flag'], ['fin-prices', 'Товары и цены', 'tag'], ['fin-compare', 'Магазины', 'store'], ['fin-report', 'Отчёты', 'bar_chart'], ['fin-inflation', 'Личная инфляция', 'arrow_upward'], ['todo', 'Покупки', 'shopping_cart']]],
    ['library', 'Медиатека', [['movies', 'Кино', 'movie'], ['books', 'Книги', 'menu_book'], ['music', 'Музыка', 'music_note'], ['comics', 'Комиксы', 'comic'], ['sovsek', 'Мое_совсек', 'photo_library']]],
    ['dnd', 'D&D', [['dnd-games', 'Кампании', 'd20'], ['dnd-builder', 'Карточки', 'view_agenda'], ['dnd-chars', 'Персонажи', 'groups'], ['dnd-visual', 'Мир', 'public'], ['dnd-plot', 'Сюжет', 'account_tree'], ['dnd-settings', 'Настройки D&D', 'tune']]],
    ['manage', 'Управление', [['messages', 'Сообщения', 'forum'], ['!inbox', 'Записи от ChatGPT', 'cloud_download'], ['look', 'Персонализация', 'palette'], ['settings', 'Настройки', 'settings']]]
];
const NT_WORDS = { look: 'тема цвет акцент шрифт плотность оформление', settings: 'синхронизация копии замок интеграции mcp безопасность', 'day-plan': 'дела напоминания', finance: 'доходы расходы чеки зарплата', 'fin-overview': 'счета', 'fin-prices': 'история цен', messages: 'chatgpt', work: 'расценки рабочий день', 'med-schedule': 'таблетки', sovsek: 'instagram видео фото' };
const NT_ALL = NT_GROUPS.flatMap(g => g[2]);
function ntPrefs() { const v = LS.get('nav_tree', {}); const o = v && typeof v === 'object' && !Array.isArray(v) ? v : {}; return { shut: Array.isArray(o.shut) ? o.shut : ['money', 'library', 'dnd'], pins: (Array.isArray(o.pins) ? o.pins : []).filter(x => NT_ALL.some(t => t[0] === x)) }; }
function ntSave(p) { LS.set('nav_tree', p); }
function ntOn() { const d = document.documentElement.dataset; return d.look === 'hub' && (d.layout === 'wide' || d.menu === 'side'); }
function ntRow([id, name, icon]) {
    return '<button type="button" class="nt-row" ' + (id === '!inbox' ? 'data-u-inbox' : 'data-u-tab="' + id + '" data-nt="' + id + '"') + ' title="' + esc(name) + '">' + ic(icon) + '<span>' + esc(name) + '</span></button>';
}
let ntKey = '';
function ntRender() {
    const bar = $('#unified-sidebar'); if (!bar) return;
    const p = ntPrefs(), key = JSON.stringify(p), cur = NT_GROUPS.find(g => g[2].some(t => t[0] === settings.lastTab));
    if (ntKey !== key || !$('.nt', bar)) {
        ntKey = key;
        const group = (id, name, rows) => '<section class="nt-group" data-nt-group="' + id + '"><button type="button" class="nt-head" data-nt-fold="' + id + '" aria-expanded="' + !p.shut.includes(id) + '">' + ic('expand_more') + '<span>' + esc(name) + '</span></button><div class="nt-rows">' + rows.map(ntRow).join('') + '</div></section>';
        bar.innerHTML = '<div class="nt"><div class="nt-top"><div class="nt-brand"><b>iLife</b><button type="button" class="ver-chip" data-goto-changelog title="Что нового">' + esc(APP_VERSION) + '</button></div>' +
            '<button type="button" class="btn btn-primary nt-add" data-u-add>' + ic('add') + '<span>Добавить запись</span></button>' +
            '<label class="nt-find">' + ic('search') + '<input type="search" id="nt-find" placeholder="Найти раздел" aria-label="Найти раздел" autocomplete="off"></label></div>' +
            (p.pins.length ? group('pins', 'Избранное', p.pins.map(id => NT_ALL.find(t => t[0] === id))) : '') + NT_GROUPS.map(g => group(...g)).join('') + '</div>';
        $('.nt-brand [data-goto-changelog]', bar).onclick = goToChangelog;
        $('#nt-find', bar).addEventListener('input', e => ntFilter(e.target.value));
        $('#nt-find', bar).addEventListener('keydown', e => { if (e.key === 'Enter') { const b = $$('.nt-row', bar).find(x => x.offsetParent && x.dataset.nt); if (b) { e.target.value = ''; ntFilter(''); showTab(b.dataset.nt); } } else if (e.key === 'Escape') { e.target.value = ''; ntFilter(''); } });
    }
    // группа открытой страницы раскрыта, пока страница открыта; выбор владельца при этом не меняется
    $$('.nt-group', bar).forEach(g => { const id = g.dataset.ntGroup, open = !p.shut.includes(id) || (cur && cur[0] === id && !ntClosed.has(id)); g.classList.toggle('is-shut', !open); $('.nt-head', g).setAttribute('aria-expanded', String(!!open)); });
    $$('.nt-row', bar).forEach(b => { const on = b.dataset.nt === settings.lastTab; b.classList.toggle('active', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    // строка открытой страницы видна и тогда, когда страницу открыли ссылкой, а не из дерева
    if (ntSeen !== settings.lastTab) { ntSeen = settings.lastTab; const on = $('.nt-group:not([data-nt-group="pins"]) .nt-row.active', bar); if (on && ntOn()) on.scrollIntoView({ block: 'nearest' }); }
}
let ntSeen = '';
const ntClosed = new Set();
function ntFilter(text) {
    const q = normText(text).trim(), bar = $('#unified-sidebar');
    bar.classList.toggle('is-find', !!q);
    $$('.nt-row', bar).forEach(b => { const id = b.dataset.nt || ''; b.hidden = !!q && !(normText(b.textContent).includes(q) || (NT_WORDS[id] || '').split(' ').some(w => w.startsWith(q))); });
    $$('.nt-group', bar).forEach(g => { g.hidden = !!q && (g.dataset.ntGroup === 'pins' || !$$('.nt-row', g).some(b => !b.hidden)); });
}
function ntPin(id) { const p = ntPrefs(); p.pins = p.pins.includes(id) ? p.pins.filter(x => x !== id) : p.pins.concat(id); ntSave(p); ntRender(); toast(p.pins.includes(id) ? 'Закреплено в избранном' : 'Убрано из избранного'); }
function ntInit() {
    const bar = $('#unified-sidebar'), side = $('.sidebar'); if (!bar || !side) return;
    bar.addEventListener('click', e => {
        const f = e.target.closest('[data-nt-fold]'); if (!f) return; const id = f.dataset.ntFold, p = ntPrefs(), shut = f.closest('.nt-group').classList.contains('is-shut');
        p.shut = p.shut.filter(x => x !== id); if (shut) ntClosed.delete(id); else { p.shut.push(id); ntClosed.add(id); } ntSave(p); ntKey = JSON.stringify(ntPrefs()); ntRender();
    });
    bar.addEventListener('contextmenu', e => { const b = e.target.closest('[data-nt]'); if (!b || !ntOn()) return; e.preventDefault(); ntPin(b.dataset.nt); });
    // ширина панели: потянуть за правый край, двойной щелчок возвращает обычную
    const grip = document.createElement('div'); grip.className = 'nt-grip'; grip.title = 'Потяните, чтобы изменить ширину. Двойной щелчок вернёт обычную'; side.appendChild(grip);
    let from = null; const S = HubTree.DATA.size.side, fit = x => Math.max(S.min, Math.min(S.max, Math.round(x)));
    grip.addEventListener('pointerdown', e => { from = [e.clientX, side.offsetWidth]; grip.setPointerCapture(e.pointerId); e.preventDefault(); });
    grip.addEventListener('pointermove', e => { if (from) document.documentElement.style.setProperty('--ht-side', fit(from[1] + e.clientX - from[0]) + 'px'); });
    grip.addEventListener('pointerup', e => { if (!from) return; const w = fit(from[1] + e.clientX - from[0]), moved = Math.abs(e.clientX - from[0]) > 2; from = null; if (moved) lkChange({ size: { side: w } }); });
    grip.addEventListener('dblclick', () => lkChange({ size: { side: null } }));
    document.addEventListener('ilife-look', () => unRenderNav()); window.addEventListener('resize', debounce(() => unRenderNav(), 120));
    unRenderNav();
}
