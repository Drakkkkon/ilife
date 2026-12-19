'use strict';
// =====================================================================================================
// iLife 2.15.0 — БОКОВОЕ МЕНЮ НА ТЕЛЕФОНЕ. То же меню, что слева на компьютере (.sidebar), на телефоне выезжает слева:
// кнопка в левом верхнем углу или смахивание от левого края. Включается html[data-menu="side"] (по умолчанию),
// в «Настройках → Темы → Меню на телефоне» можно вернуть нижнее. Подменю («Заметки», «ДНД», …) и кнопка «Назад» работают как раньше.
// =====================================================================================================
(function () {
    const root = document.documentElement;
    const side = () => root.dataset.layout === 'compact' && root.dataset.menu !== 'bottom';
    const isOpen = () => root.classList.contains('drawer-open');
    let btn = null, scrim = null;
    function setOpen(on) {
        on = !!on && side();
        root.classList.toggle('drawer-open', on);
        if (btn) btn.setAttribute('aria-expanded', String(on));
        const sb = $('.sidebar'); if (sb) { sb.setAttribute('aria-hidden', side() && !on ? 'true' : 'false'); if ('inert' in sb) sb.inert = side() && !on; }
        document.body.classList.toggle('is-drawer', on);
        if (on) { const a = $('.sidebar .main-nav button.active, .sidebar-nav button.active'); }
    }
    function build() {
        btn = document.createElement('button'); btn.type = 'button'; btn.className = 'dr-btn'; btn.setAttribute('aria-label', 'Открыть меню'); btn.setAttribute('aria-expanded', 'false');
        btn.innerHTML = ic('menu'); document.body.appendChild(btn);
        scrim = document.createElement('div'); scrim.className = 'dr-scrim'; document.body.appendChild(scrim);
        btn.addEventListener('click', () => setOpen(!isOpen()));
        scrim.addEventListener('click', () => setOpen(false));
        // страница выбрана или нужен поиск — закрываем; переход в подменю («Заметки», «ДНД»…) и «Назад» оставляют меню открытым
        const sb = $('.sidebar');
        if (sb) sb.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || !isOpen()) return; if (b.hasAttribute('data-tab') || b.hasAttribute('data-u-tab') || b.hasAttribute('data-u-group') || b.hasAttribute('data-u-add') || b.hasAttribute('data-u-all') || b.hasAttribute('data-u-inbox') || b.hasAttribute('data-search-open') || b.hasAttribute('data-more') || b.hasAttribute('data-goto-changelog')) setTimeout(() => setOpen(false), 60); });
        document.addEventListener('keydown', e => { if (e.key === 'Escape' && isOpen() && !sheetStack.length) setOpen(false); });
        // смахивание: от левого края вправо — открыть, по меню или по затемнению влево — закрыть
        let sx = 0, sy = 0, t0 = 0, mode = '';
        document.addEventListener('touchstart', e => {
            if (!side() || e.touches.length !== 1 || sheetStack.length) { mode = ''; return; }
            const t = e.touches[0]; sx = t.clientX; sy = t.clientY; t0 = Date.now();
            mode = isOpen() ? 'close' : (sx < 22 ? 'open' : '');
        }, { passive: true });
        document.addEventListener('touchend', e => {
            if (!mode) return; const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
            if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.6 && Date.now() - t0 < 700) { if (mode === 'open' && dx > 0) setOpen(true); else if (mode === 'close' && dx < 0) setOpen(false); }
            mode = '';
        }, { passive: true });
        // системная кнопка «Назад» в приложении: сначала закрыть меню
        const prev = window.ilBack;
        window.ilBack = () => { if (isOpen()) { setOpen(false); return true; } return typeof prev === 'function' ? prev() : false; };
        const upd = () => { if (!side() && isOpen()) setOpen(false); else setOpen(isOpen()); };
        window.addEventListener('resize', debounce(upd, 120));
        new MutationObserver(upd).observe(root, { attributes: true, attributeFilter: ['data-layout', 'data-menu'] });
        setOpen(false);
    }
    build();
    if (settings.fresh215) { delete settings.fresh215; saveSettings(); setTimeout(() => toast('Новый дизайн «Проектор» и боковое меню. Прежние темы — в «Настройках»', { ms: 7000, action: 'Настройки', onAction: () => showTab('settings') }), 1200); }
})();
