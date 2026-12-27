'use strict';
// =====================================================================================================
// iLife — ТЕМЫ «ANDROID», МАСШТАБ, ШРИФТ, ШИРИНА МАКЕТА.
// Пять вариантов цвета перенесены из My Money 4.8.1 (js/themes.js → ANDROID_PALETTES): Лаванда, Океан, Мята (светлые),
// Закат и Ночная роза (тёмные). Цвета — тональные палитры Material 3. Здесь они записываются в переменные --md-* у <html>
// (css/android.css), поэтому всё приложение перекрашивается мгновенно, без перезагрузки.
// Масштаб: 50–200 % меняет font-size у <html> (весь интерфейс в rem). «Под экран» подбирает масштаб по ширине экрана устройства.
// Макет: html[data-layout="compact"] — телефон (нижняя навигация-пилюля), "wide" — ПК/планшет (боковая панель).
// Ширину считаем с учётом масштаба: при 150 % «телефонный» макет включается раньше, чем при 100 %.
// =====================================================================================================

const PALETTES = [
    { id: 'hubtree', name: 'Hub Tree', v: 'hubtree', dark: true, skin: 'fluent', font: 'system', hub: true },   // 3.0.0-rc.3: цвета считает js/design.js из выбора владельца (look), см. lkPalette ниже
    { id: 'android', name: 'Лаванда', v: 'violet', dark: false,
      primary: '#6750a4', onPrimary: '#ffffff', primaryContainer: '#eaddff', secondaryContainer: '#e8def8',
      surface: '#fef7ff', surfaceLowest: '#ffffff', surfaceContainer: '#f3edf7', surfaceHigh: '#ece6f0', surfaceHighest: '#e6e0e9',
      onSurface: '#1d1b20', onSurfaceVariant: '#49454f', outline: '#79747e', outlineVariant: '#cac4d0', income: '#146c2e', expense: '#b3261e',
      tertiary: '#7d5260', tertiaryContainer: '#ffd8e4', onTertiaryContainer: '#31111d' },
    { id: 'android-ocean', name: 'Океан', v: 'ocean', dark: false,
      primary: '#005ac8', onPrimary: '#ffffff', primaryContainer: '#dde1ff', secondaryContainer: '#dde1ff',
      surface: '#f8f9ff', surfaceLowest: '#ffffff', surfaceContainer: '#ededf5', surfaceHigh: '#e7e8f0', surfaceHighest: '#e1e2ea',
      onSurface: '#1b1b21', onSurfaceVariant: '#454652', outline: '#757683', outlineVariant: '#c4c6d4', income: '#146c2e', expense: '#b3261e',
      tertiary: '#9b3978', tertiaryContainer: '#ffd7ed', onTertiaryContainer: '#4a0030' },
    { id: 'android-mint', name: 'Мята', v: 'mint', dark: false,
      primary: '#056c48', onPrimary: '#ffffff', primaryContainer: '#9cf4c9', secondaryContainer: '#caead9',
      surface: '#f2fcf6', surfaceLowest: '#ffffff', surfaceContainer: '#e7f0eb', surfaceHigh: '#e1eae5', surfaceHighest: '#dce5e0',
      onSurface: '#161d19', onSurfaceVariant: '#3c4a43', outline: '#6c7a72', outlineVariant: '#bacac1', income: '#146c2e', expense: '#b3261e',
      tertiary: '#006a78', tertiaryContainer: '#99f0ff', onTertiaryContainer: '#002431' },
    { id: 'android-sunset', name: 'Закат', v: 'sunset', dark: true,
      primary: '#ffb691', onPrimary: '#552100', primaryContainer: '#862300', secondaryContainer: '#653d28',
      surface: '#19120e', surfaceLowest: '#150c07', surfaceContainer: '#251e1b', surfaceHigh: '#302825', surfaceHighest: '#3b3330',
      onSurface: '#eae1dc', onSurfaceVariant: '#d4c3bc', outline: '#9d8e86', outlineVariant: '#51443e', income: '#80d485', expense: '#ffb4a9',
      tertiary: '#c9cc6b', tertiaryContainer: '#424c00', onTertiaryContainer: '#e5e886' },
    { id: 'android-orchid', name: 'Ночная роза', v: 'orchid', dark: true,
      primary: '#ffafcf', onPrimary: '#5e0033', primaryContainer: '#8d0053', secondaryContainer: '#643a4b',
      surface: '#191114', surfaceLowest: '#150b0f', surfaceContainer: '#251e20', surfaceHigh: '#30282b', surfaceHighest: '#3b3336',
      onSurface: '#eae0e3', onSurfaceVariant: '#d4c2c8', outline: '#9d8c92', outlineVariant: '#524348', income: '#80d485', expense: '#ffb4a9',
      tertiary: '#ffb597', tertiaryContainer: '#773215', onTertiaryContainer: '#ffdbcd' },
    { id: 'fluent-light', name: 'Fluent — светлая', v: 'fluent-light', dark: false, skin: 'fluent', font: 'system',
      primary: '#1769aa', onPrimary: '#ffffff', primaryContainer: '#e2effb', secondaryContainer: '#e2edf8',
      surface: '#f2f5f8', surfaceLowest: '#ffffff', surfaceContainer: '#ffffff', surfaceHigh: '#eef2f6', surfaceHighest: '#e6ebf1',
      onSurface: '#202732', onSurfaceVariant: '#5c6877', outline: '#8290a1', outlineVariant: '#dce2e8', income: '#21734c', expense: '#b2484a',
      tertiary: '#5e6a87', tertiaryContainer:'#e8edf5', onTertiaryContainer:'#33425f' },
    { id: 'fluent-dark', name: 'Fluent — тёмная', v: 'fluent-dark', dark: true, skin: 'fluent', font: 'system',
      primary: '#7fb9f1', onPrimary: '#102c46', primaryContainer: '#213b52', secondaryContainer: '#243848',
      surface: '#1b2027', surfaceLowest: '#20262e', surfaceContainer: '#262c35', surfaceHigh: '#303842', surfaceHighest: '#3b4653',
      onSurface: '#edf2f8', onSurfaceVariant: '#acb7c4', outline: '#718091', outlineVariant: '#3b4653', income: '#75caa0', expense: '#f09b9b',
      tertiary: '#9fb5d1', tertiaryContainer:'#344458', onTertiaryContainer:'#e6eef8' },
    // «Проектор» (2.15.0): тёмная, стеклянные панели, коралловый акцент, шрифт Onest (css/projector.css, html[data-skin="projector"])
    { id: 'projector', name: 'Проектор', v: 'projector', dark: true, skin: 'projector', font: 'onest',
      primary: '#ff8a5b', onPrimary: '#1a0e0a', primaryContainer: '#4a2a20', secondaryContainer: '#2a2c3d',
      surface: '#0d0e14', surfaceLowest: '#0a0b10', surfaceContainer: '#161823', surfaceHigh: '#1e2030', surfaceHighest: '#282b3f',
      onSurface: '#eceaf4', onSurfaceVariant: '#a9a7bc', outline: '#7c7a92', outlineVariant: '#34364a', income: '#7fd9a6', expense: '#ff8f86',
      tertiary: '#b7a3ff', tertiaryContainer: '#2b2745', onTertiaryContainer: '#e4dcff' }
];
function paletteById(id) { return PALETTES.find(p => p.id === id) || PALETTES[0]; }

// ---------- Оформление Hub Tree (3.0.0-rc.3) ----------
// look — выбор владельца: тема, акцент, плотность, размеры, анимации, расписание. Формат общий для всех программ экосистемы (js/design.js).
// Хранится только на этом устройстве (ilife_look). Повреждённая запись откладывается в ilife_look_broken, iLife открывается с Neon Tangerine.
const LK_TANGERINE = Object.assign(HubTree.fresh('custom'), { custom: { base: 'dark', bg: '#101011', rail: '#0b0b0c', panel: '#19191b', text: '#f3f3f3', line: '#303033' } });
let lkTrouble = '';
const lkCopy = o => JSON.parse(JSON.stringify(o));
function lkRead() {
    let raw = null; try { raw = localStorage.getItem('ilife_look'); } catch (e) {}
    if (raw === null) return lkCopy(LK_TANGERINE);
    try { return HubTree.clean(JSON.parse(raw))[0]; } catch (e) {
        try { localStorage.setItem('ilife_look_broken', raw); localStorage.removeItem('ilife_look'); } catch (e2) {}
        lkTrouble = 'Настройки оформления были повреждены. Они отложены отдельно, включена стандартная тема.';
        return lkCopy(LK_TANGERINE);
    }
}
let look = lkRead();
const lkDark = matchMedia('(prefers-color-scheme: dark)');
// Общая тема: программа для Windows читает её из папки HubTree и передаёт сюда до открытия страницы. Без неё — собственное оформление.
const lkShared = (() => { try { const v = window.__HUBTREE__; if (!v || !['shared', 'accent'].includes(v.mode)) return null; const t = HubTree.unpack(JSON.stringify(v.theme)); return { mode: v.mode, name: t.name, look: t.look, accent: HubTree.colour(v.accent || '') }; } catch (e) { return null; } })();
let lkOwn = LS.get('look_own', false) === true;   // «Своё оформление» выбрано в самой iLife поверх общей темы
function lkNow() {
    if (!lkShared || lkOwn) return look;
    const l = lkCopy(lkShared.look); if (lkShared.mode === 'accent') l.accent = lkShared.accent || look.accent || HubTree.DATA.brands.ilife[1]; return l;
}
function lkTokens(l) { return HubTree.tokens(l || lkNow(), 'ilife', lkDark.matches); }
function lkPalette(k) {
    return { id: 'hubtree', v: 'hubtree', dark: k.dark, skin: 'fluent', font: 'system', hub: true, primary: k.fill, onPrimary: k.onfill, primaryContainer: k.select, secondaryContainer: k.select,
        surface: k.bg, surfaceLowest: k.rail, surfaceContainer: k.panel, surfaceHigh: k.raised, surfaceHighest: HubTree.mix(k.raised, k.text, .07), onSurface: k.text, onSurfaceVariant: k.dim, outline: k.strong, outlineVariant: k.line,
        income: k.ok, expense: k.bad, tertiary: k.ink, tertiaryContainer: k.select, onTertiaryContainer: k.ink };
}
let lkTimer = 0;
function lkClock() {   // смена темы по времени: один таймер до ближайшего часа, в промежутке ничего не работает
    clearTimeout(lkTimer); const s = lkNow().schedule; if (settings.theme !== 'hubtree' || !s.on) return;
    const d = new Date(); lkTimer = setTimeout(() => { applyTheme('hubtree'); }, (HubTree.until(s, d.getHours() * 60 + d.getMinutes()) * 60 - d.getSeconds() + 1) * 1000);
}
function lkHub(k) {
    const root = document.documentElement; HubTree.apply(k); root.dataset.look = 'hub'; root.dataset.motion = lkNow().motion; root.dataset.density = lkNow().density; root.dataset.width = k.width ? 'own' : 'auto';
    root.style.setProperty('--md-accent', k.ink); lkClock();
    if (window.__ILIFE_DESKTOP__ && window.chrome && window.chrome.webview) { try { window.chrome.webview.postMessage('look:' + JSON.stringify({ theme: lkNow().theme, accent: lkNow().accent || HubTree.DATA.brands.ilife[1], bg: k.bg, dark: k.dark })); } catch (e) {} }
}
lkDark.addEventListener('change', () => { if (settings.theme === 'hubtree' && lkNow().theme === 'system') applyTheme('hubtree'); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && settings.theme === 'hubtree' && lkNow().schedule.on) applyTheme('hubtree'); });

function applyTheme(id) {
    let p = paletteById(id); const root = document.documentElement;
    if (p.hub) { const k = lkTokens(); p = lkPalette(k); lkHub(k); }
    else { delete root.dataset.look; delete root.dataset.motion; delete root.dataset.density; root.style.removeProperty('--md-accent'); root.style.colorScheme = ''; clearTimeout(lkTimer); if (window.__ILIFE_DESKTOP__ && window.chrome && window.chrome.webview) { try { window.chrome.webview.postMessage('look:'); } catch (e) {} } }
    const set = (k, v) => root.style.setProperty(k, v);
    set('--md-primary', p.primary); set('--md-on-primary', p.onPrimary);
    set('--md-primary-container', p.primaryContainer); set('--md-secondary-container', p.secondaryContainer);
    set('--md-surface', p.surface); set('--md-container', p.surfaceContainer); set('--md-container-high', p.surfaceHigh); set('--md-container-highest', p.surfaceHighest);
    // «Плитки» внутри карточек: у светлых тем — самый светлый слой, у тёмных — слой выше карточки (как в My Money)
    set('--md-tile', p.dark ? p.surfaceHigh : p.surfaceLowest);
    set('--md-on-surface', p.onSurface); set('--md-on-variant', p.onSurfaceVariant);
    set('--md-outline', p.outline); set('--md-outline-variant', p.outlineVariant);
    set('--md-error', p.expense); set('--md-income', p.income);
    set('--md-tertiary', p.tertiary); set('--md-tertiary-container', p.tertiaryContainer); set('--md-on-tertiary-container', p.onTertiaryContainer);
    root.dataset.mode = p.dark ? 'dark' : 'light';
    if (typeof comicsThemeChanged === 'function') setTimeout(comicsThemeChanged, 0);   // «Комиксы» (2.9.0) берут цвета темы
    root.dataset.variant = p.v;
    if (p.skin) root.dataset.skin = p.skin; else delete root.dataset.skin;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', p.surface);
    settings.theme = p.id;
    if (typeof applyScale === 'function' && lkFont !== lkFontNow()) applyScale();
    document.dispatchEvent(new CustomEvent('ilife-look'));
}

// ---------- Шрифты (группа «Android» из My Money) ----------
const FONTS = [
    { id: 'google-sans-flex', name: 'Google Sans Flex', stack: "'Google Sans Flex', 'Google Sans', 'Roboto Flex', 'Roboto', 'Noto Sans', system-ui, sans-serif", css: 'Google+Sans+Flex:wght@400;500;700' },
    { id: 'roboto-flex', name: 'Roboto Flex', stack: "'Roboto Flex', 'Roboto', 'Noto Sans', system-ui, sans-serif", css: 'Roboto+Flex:wght@400;500;700' },
    { id: 'onest', name: 'Onest', stack: "'Onest', 'Google Sans Flex', 'Roboto', 'Noto Sans', system-ui, sans-serif", css: 'Onest:wght@200;300;400;500;600;700' },
    { id: 'system', name: 'Системный', stack: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif", css: '' }
];
function applyFont(id) {
    const f = FONTS.find(x => x.id === id) || FONTS[0];
    document.documentElement.style.setProperty('--md-font', f.stack);
    if (f.css && !document.querySelector('link[data-font="' + f.id + '"]')) {
        const l = document.createElement('link');
        l.rel = 'stylesheet'; l.dataset.font = f.id; l.href = 'https://fonts.googleapis.com/css2?family=' + f.css + '&display=swap';
        document.head.appendChild(l);
    }
    settings.font = f.id;
}

// ---------- Масштаб и ширина макета ----------
const SCALE_MIN = 50, SCALE_MAX = 200;
// «Под экран»: телефон ≈ 85–115 % (около 100 % на 400 px), планшет / ПК 90–150 % по мере роста экрана (как в My Money)
function autoScalePercent() {
    const w = Math.max(window.screen && window.screen.width || 0, 0) || window.innerWidth;
    const shortSide = Math.min(w, (window.screen && window.screen.height) || w);
    const base = isMobileDevice() ? shortSide : w;
    let pct;
    if (base <= 600) pct = 85 + (Math.max(base, 320) - 320) / (480 - 320) * 30;
    else pct = 90 + (Math.min(base, 1920) - 600) / (1920 - 600) * 60;
    pct = Math.max(85, Math.min(150, pct));
    return Math.round(pct / 5) * 5;
}
function currentScale() {
    const v = settings.scaleMode === 'auto' ? autoScalePercent() : Number(settings.scale);
    return Math.max(SCALE_MIN, Math.min(SCALE_MAX, Number.isFinite(v) ? v : 100));
}
var lkFont = 100;   // размер шрифта из оформления Hub Tree; прежние темы его не используют
function lkFontNow() { return settings.theme === 'hubtree' ? lkTokens().font : 100; }
function applyScale() {
    const pct = currentScale(); lkFont = lkFontNow();
    document.documentElement.style.fontSize = (16 * pct / 100 * lkFont / 100) + 'px';
    document.documentElement.style.setProperty('--ht-fs', settings.theme === 'hubtree' ? pct * lkFont / 10000 : 1);   // надписи, заданные в px, растут вместе с остальными
    applyLayout();
    return pct;
}
function applyLayout() {
    const pct = currentScale();
    const remWidth = window.innerWidth / (16 * pct / 100 * lkFont / 100);
    document.documentElement.dataset.layout = remWidth <= 48 ? 'compact' : 'wide';
    document.documentElement.dataset.menu = settings.menu === 'side' ? 'side' : 'bottom';   // 2.15.0: на телефоне меню боковое (как на ПК) или нижнее
}
function setScale(pct, mode) {
    settings.scaleMode = mode || 'manual';
    if (settings.scaleMode === 'manual') settings.scale = Math.max(SCALE_MIN, Math.min(SCALE_MAX, Math.round(pct / 5) * 5));
    saveSettings();
    const shown = applyScale();
    if (typeof refreshScaleUI === 'function') refreshScaleUI();
    return shown;
}
window.addEventListener('resize', debounce(() => { if (settings.scaleMode === 'auto') applyScale(); else applyLayout(); if (typeof refreshScaleUI === 'function') refreshScaleUI(); }, 80));
window.addEventListener('orientationchange', () => setTimeout(() => { if (settings.scaleMode === 'auto') applyScale(); else applyLayout(); }, 200));

// 2.15.0: один раз включаем новый дизайн «Проектор» и боковое меню; прежние темы остаются в «Настройках», вернуть их можно в любой момент
if (!settings.v215) {
    settings.v215 = true; settings.menu = settings.menu || 'bottom';
    settings.theme = 'projector'; settings.font = 'onest'; settings.fresh215 = true;
    LS.set('settings', settings);
}
// Применяется до отрисовки страницы, чтобы не было мигания
// Desktop opt-in: keep other platforms and user theme preferences intact.
if(window.__ILIFE_DESKTOP__ && !LS.get('desktop_fluent_initialized',false)){
    settings.theme=matchMedia('(prefers-color-scheme: dark)').matches?'fluent-dark':'fluent-light';
    settings.font='system';LS.set('settings',settings);LS.set('desktop_fluent_initialized',true);
}
// 3.0.0-rc.3: один раз включается оформление Hub Tree. Прежняя тема запоминается, вернуть её можно в «Персонализации».
if (!settings.v3hub) {
    settings.v3hub = true; settings.theme_before = settings.theme; settings.font_before = settings.font; settings.theme = 'hubtree'; settings.font = 'system';
    LS.set('settings', settings);
}
applyTheme(settings.theme);
applyFont(settings.font);
applyScale();
