'use strict';
// =====================================================================================================
// iLife 2.17.0 — «НАСТРОЙКИ» ПО РАЗДЕЛАМ
// Блоки настроек остаются теми же (index.html, #settings), но показываются по одному разделу:
//  • телефон и узкое окно: список разделов → открытый раздел с кнопкой «Настройки» (назад);
//  • широкий экран (от 72rem): список разделов слева, блоки выбранного раздела справа.
// Любое место приложения, которое ведёт к блоку настроек (Spotify, YouTube, Telegram, Кино, раскадровка,
// инструкции), вызывает sgReveal(id) — нужный раздел открывается сам (см. gotoCard в app.js).
// =====================================================================================================

const SG_SECTIONS = [
    { id: 'account', i: 'cloud_done', t: 'Аккаунт и защита', d: 'Синхронизация, профиль, замок на личное', cards: ['sync-card', 'profile-card', 'lock-card', 'bridge-card'] },
    { id: 'links', i: 'link', t: 'Подключения', d: 'Spotify, YouTube, Telegram-канал', cards: ['spotify-card', 'yt-card', 'tg-cfg-card'] },
    { id: 'ai', i: 'movie', t: 'Кино и рисунки', d: 'Базы фильмов, ИИ для раскадровки', cards: ['movies-cfg-card', 'sb-card'] },
    { id: 'aicenter', i: 'auto_awesome', t: 'Центр ИИ', d: 'Ollama, LM Studio и что видит каждый помощник', cards: ['ai-center-card'] },
    { id: 'look', i: 'palette', t: 'Оформление', d: 'Масштаб, темы, разделы меню', cards: ['zoom-card', 'look-card', 'menu-card'] },
    { id: 'data', i: 'backup', t: 'Данные и корзина', d: 'Копии, восстановление, удалённое', cards: ['data-card', 'trash-card'] },
    { id: 'updates', i: 'download', t: 'Обновления', d: 'Версии, облако и ручной установщик', cards: ['update-center-card'] },
    { id: 'app', i: 'info', t: 'Приложение', d: 'Версия, журнал изменений, уведомления', cards: ['apk-card', 'about-card'] },
    { id: 'help', i: 'help', t: 'Сайты и инструкции', d: 'Где брать ключи и как всё настроить', cards: ['links-card'] }
];
const SG_WIDE = '(min-width: 72rem)';
let sgCur = '';          // '' — список разделов (только на узком экране)
let sgReady = false;

function sgIsWide() { return window.matchMedia(SG_WIDE).matches; }
function sgSection(id) { return SG_SECTIONS.find(s => s.id === id); }
function sgSectionOfCard(cardId) {
    const el = document.getElementById(cardId); if (!el) return null;
    const box = el.closest('#settings [data-sg]'); return box ? sgSection(box.dataset.sg) : null;
}

function sgBuild() {
    const root = $('#settings'); if (!root || sgReady) return;
    const head = root.querySelector('.page-head');
    const cards = Array.from(root.children).filter(el => el.classList && el.classList.contains('card'));
    cards.forEach(c => { c.dataset.sg = ''; });
    SG_SECTIONS.forEach(s => s.cards.forEach(id => { const c = document.getElementById(id); if (c && cards.includes(c)) c.dataset.sg = s.id; }));
    cards.forEach(c => { if (!c.dataset.sg) c.dataset.sg = 'app'; });   // непредвиденный блок попадает в «Приложение», а не пропадает

    const bar = document.createElement('div'); bar.className = 'sg-bar'; bar.id = 'sg-bar';
    bar.innerHTML = '<button type="button" class="sg-back" id="sg-back">' + ic('arrow_back') + '<span>Настройки</span></button>';
    const wrap = document.createElement('div'); wrap.className = 'sg'; wrap.id = 'sg';
    const nav = document.createElement('nav'); nav.className = 'sg-nav'; nav.id = 'sg-nav'; nav.setAttribute('aria-label', 'Разделы настроек');
    nav.innerHTML = SG_SECTIONS.map(s =>
        '<button type="button" class="sg-item" data-sg-go="' + s.id + '"><span class="sg-ico">' + ic(s.i) + '</span>' +
        '<span class="sg-txt"><b>' + s.t + '</b><small>' + s.d + '</small></span><span class="sg-chev">' + ic('chevron_right') + '</span></button>').join('');
    const pane = document.createElement('div'); pane.className = 'sg-pane'; pane.id = 'sg-pane';
    cards.forEach(c => pane.appendChild(c));
    wrap.appendChild(nav); wrap.appendChild(pane);
    root.insertBefore(bar, head); root.appendChild(wrap);

    nav.addEventListener('click', e => { const b = e.target.closest('[data-sg-go]'); if (b) sgSet(b.dataset.sgGo); });
    bar.addEventListener('click', e => { if (e.target.closest('#sg-back')) sgSet(''); });
    const mq = window.matchMedia(SG_WIDE);
    const onMq = () => { if (sgCur === '' && sgIsWide()) sgSet(LS.get('sgCur', 'account')); else sgSet(sgCur, { keepScroll: true }); };
    if (mq.addEventListener) mq.addEventListener('change', onMq); else if (mq.addListener) mq.addListener(onMq);
    sgReady = true;
    sgSet('', { keepScroll: true });
}

// Показать раздел id (или список, если id пустой). На широком экране список всегда виден слева, а справа — какой-то раздел.
function sgSet(id, opts) {
    const root = $('#settings'); if (!root) return;
    if (!sgReady) sgBuild();
    opts = opts || {};
    const wide = sgIsWide();
    if (!id && wide) id = sgSection(LS.get('sgCur', 'account')) ? LS.get('sgCur', 'account') : 'account';
    if (id && !sgSection(id)) id = wide ? 'account' : '';
    sgCur = id;
    if (id) LS.set('sgCur', id);
    root.dataset.sgView = id ? 'section' : 'home';
    $$('#settings [data-sg]').forEach(c => c.classList.toggle('sg-off', c.dataset.sg !== id));
    $$('#sg-nav .sg-item').forEach(b => { const on = b.dataset.sgGo === id; b.classList.toggle('is-on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    const h1 = root.querySelector('.page-title'), s = sgSection(id);
    if (h1) { h1.textContent = (s && !wide) ? s.t : 'Настройки'; h1.classList.toggle('is-sub', !!(s && !wide)); }
    if(id==='updates')updateCenterRefresh();
    if (!opts.keepScroll && !wide) window.scrollTo(0, 0);
}

// Вызывается из showTab('settings'): на телефоне каждый раз начинаем со списка разделов
function sgTabOpened() { sgBuild(); sgSet(sgIsWide() ? LS.get('sgCur', 'account') : '', { keepScroll: true }); }

// Открыть раздел, в котором лежит блок cardId (или любой элемент внутри блока)
function sgReveal(cardId) {
    if (!sgReady) sgBuild();
    const s = sgSectionOfCard(cardId); if (s && s.id !== sgCur) sgSet(s.id, { keepScroll: true });
}

// Windows bridge: no arbitrary executable paths or URLs are accepted from the website.
let updateCenterReady=false;
function updateCenterRefresh(){
    const cur=$('#upd-current'), latest=$('#upd-latest'), status=$('#upd-status');
    if(!cur||!latest||!status)return;
    const native=!!window.__ILIFE_DESKTOP__&&!!window.chrome?.webview;
    const supported=native&&typeof window.__ILIFE_DESKTOP_VERSION__==='string';
    const post=m=>window.chrome.webview.postMessage(m);
    cur.textContent=supported?window.__ILIFE_DESKTOP_VERSION__:native?'До 2.22.1':'Не установлена';
    $('#upd-check').disabled=!supported;$('#upd-cloud').disabled=!native;$('#upd-manual').disabled=!supported;
    if(!updateCenterReady){
        updateCenterReady=true;
        $('#upd-backup').onclick=()=>backupData();$('#upd-check').onclick=()=>post('update-status');$('#upd-cloud').onclick=()=>post('update');$('#upd-manual').onclick=()=>post('update-manual');
        if(native)window.chrome.webview.addEventListener('message',e=>{
            const v=e.data;if(!v||v.type!=='ilife-update-status')return;
            cur.textContent=String(v.current||'—');latest.textContent=String(v.latest||'—');status.textContent=String(v.status||'');
        });
    }
    if(supported){status.textContent='Проверка облака…';post('update-status');}
    else status.textContent=native?'Для ручного обновления установите новую оболочку через облако или официальный установщик.':'Этот экран открыт в браузере. Веб-версия обновляется автоматически; установщик Windows доступен по ссылке.';
}
