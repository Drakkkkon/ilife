'use strict';
// =====================================================================================================
// iLife для Windows (2.15.0) — оболочка сайта iLife: окно с сайтом, как приложение на телефоне.
// Сам сайт открывается из интернета и обновляется сам; установленная часть меняется редко. Данные хранятся в этом приложении
// отдельно от браузера: войдите в общий аккаунт или восстановите резервную копию.
// =====================================================================================================
const { app, BrowserWindow, shell, session, Menu, dialog } = require('electron');
const path = require('path');
const fs = require('fs');

const HOME = (!app.isPackaged && (process.argv.find(a => a.startsWith('--home=')) || '').slice(7)) || 'https://drakkkkon.github.io/ilife/';
const ORIGIN = new URL(HOME).origin;
// Chrome-подобное имя программы: Google и другие сервисы не любят «Electron» в окне входа
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/' + process.versions.chrome + ' Safari/537.36';

if (!app.requestSingleInstanceLock()) { app.quit(); }
app.setAppUserModelId('kz.drakkkkon.ilife');

let win = null;
const stateFile = () => path.join(app.getPath('userData'), 'window.json');
function loadState() { try { return JSON.parse(fs.readFileSync(stateFile(), 'utf8')); } catch (e) { return {}; } }
function saveState() {
    if (!win || win.isDestroyed()) return;
    const max = win.isMaximized(), bounds = (max || win.isMinimized()) ? loadState() : win.getBounds();
    try { fs.writeFileSync(stateFile(), JSON.stringify(Object.assign({}, bounds, { max }))); } catch (e) {}
}
const isHome = url => { try { return new URL(url).origin === ORIGIN; } catch (e) { return false; } };
const isGoogleAuth = url => { try { const h = new URL(url).hostname; return h === 'accounts.google.com' || h.endsWith('.google.com') && h.startsWith('accounts.'); } catch (e) { return false; } };

function createWindow() {
    const st = loadState();
    win = new BrowserWindow({
        width: st.width || 1280, height: st.height || 840, x: st.x, y: st.y, minWidth: 360, minHeight: 520,
        backgroundColor: '#0d0e14', title: 'iLife', autoHideMenuBar: true, show: false,
        icon: path.join(__dirname, 'build', 'icon.png'),
        webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: true }
    });
    win.webContents.setUserAgent(UA);
    if (st.max) win.maximize();
    win.once('ready-to-show', () => win.show());
    ['resize', 'move', 'maximize', 'unmaximize', 'close'].forEach(e => win.on(e, saveState));
    win.on('closed', () => { win = null; });

    // чужие адреса — в обычный браузер; вход Google — в маленьком окне внутри программы (он возвращает ответ странице)
    win.webContents.setWindowOpenHandler(({ url }) => {
        if (isGoogleAuth(url)) return { action: 'allow', overrideBrowserWindowOptions: { width: 520, height: 720, autoHideMenuBar: true, title: 'Вход в Google', webPreferences: { sandbox: true } } };
        if (/^https?:|^mailto:|^tg:/i.test(url)) shell.openExternal(url);
        return { action: 'deny' };
    });
    win.webContents.on('will-navigate', (e, url) => {
        if (isHome(url) || url.startsWith('file:') || url.startsWith('data:')) return;
        e.preventDefault(); if (/^https?:|^mailto:|^tg:/i.test(url)) shell.openExternal(url);
    });
    win.webContents.on('did-fail-load', (e, code, desc, url, isMain) => {
        if (!isMain || code === -3) return;   // -3 — загрузка прервана самой страницей
        win.loadFile(path.join(__dirname, 'offline.html'), { query: { home: HOME } });
    });
    win.loadURL(HOME);
}

app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    const ses = session.defaultSession;
    ses.setUserAgent(UA);
    // микрофон (диктофон), уведомления и буфер обмена — только для самого iLife
    ses.setPermissionRequestHandler((wc, permission, cb, details) => cb(isHome(details.requestingUrl || wc.getURL()) && ['media', 'notifications', 'clipboard-sanitized-write', 'clipboard-read', 'fullscreen'].includes(permission)));
    ses.setPermissionCheckHandler((wc, permission, origin) => isHome(origin) && ['media', 'notifications', 'clipboard-sanitized-write', 'clipboard-read', 'fullscreen'].includes(permission));
    createWindow();
    app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => app.quit());
