'use strict';
// =====================================================================================================
// iLife для Windows (2.16.0) — оболочка сайта iLife: окно с сайтом, как приложение на телефоне.
// Сам сайт открывается из интернета и обновляется сам; установленная часть меняется редко. Данные хранятся в этом приложении
// отдельно от браузера: войдите в общий аккаунт или восстановите резервную копию.
// =====================================================================================================
const { app, BrowserWindow, shell, session, Menu, dialog, net } = require('electron');
const crypto = require('crypto');
const cp = require('child_process');
const path = require('path');
const fs = require('fs');

const HOME = (!app.isPackaged && (process.argv.find(a => a.startsWith('--home=')) || '').slice(7)) || 'https://drakkkkon.github.io/ilife/';
const ORIGIN = new URL(HOME).origin;
// Chrome-подобное имя программы: Google и другие сервисы не любят «Electron» в окне входа
// Обновление самой оболочки (сайт и так обновляется сам): раз в 6 часов смотрим файл update.json в репозитории iLife.
// В нём version, url (установщик iLife_Setup_vX.Y.Z.exe), sha256 и size. Скачанный файл сверяем и запускаем мастер установки — он сам закроет iLife.
const UPDATE_URL = (!app.isPackaged && (process.argv.find(a => a.startsWith('--update-url=')) || '').slice(13)) || 'https://raw.githubusercontent.com/Drakkkkon/ilife/main/windows/update.json';
const UPDATE_TEST = !app.isPackaged && process.env.ILIFE_UPDATE_AUTO === '1';   // только для проверки на другой системе: отвечает на вопросы сам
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

const newer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
const updFile = () => path.join(app.getPath('userData'), 'update.json');
function loadUpd() { try { return JSON.parse(fs.readFileSync(updFile(), 'utf8')); } catch (e) { return {}; } }
function saveUpd(o) { try { fs.writeFileSync(updFile(), JSON.stringify(Object.assign(loadUpd(), o))); } catch (e) {} }
let updBusy = false;
async function checkUpdate(manual) {
    if (updBusy || (!app.isPackaged && !UPDATE_TEST && !manual)) return;
    updBusy = true;
    const ask = async (opts, pick) => UPDATE_TEST ? pick : (await dialog.showMessageBox(win && !win.isDestroyed() ? win : undefined, Object.assign({ type: 'question', title: 'iLife', noLink: true, cancelId: 1 }, opts))).response;
    try {
        const r = await net.fetch(UPDATE_URL + (UPDATE_URL.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store' });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const u = await r.json();
        if (!u || !u.version || !u.url || !u.sha256 || !newer(u.version, app.getVersion())) { if (manual) await dialog.showMessageBox({ type: 'info', title: 'iLife', message: 'У вас последняя версия программы (' + app.getVersion() + ').' }); return; }
        if (!manual && loadUpd().skip === u.version) return;
        const a = await ask({ message: 'Вышла новая версия программы iLife ' + u.version + ' (у вас ' + app.getVersion() + ').', detail: (u.notes ? u.notes + '\n\n' : '') + 'Сам iLife уже обновился. Это обновление оболочки программы для Windows. Скачать и установить?', buttons: ['Скачать и установить', 'Позже', 'Пропустить эту версию'] }, 0);
        if (a === 2) { saveUpd({ skip: u.version }); return; }
        if (a !== 0) return;
        const dir = path.join(app.getPath('temp'), 'iLife-update'); fs.mkdirSync(dir, { recursive: true });
        const file = path.join(dir, 'iLife_Setup_v' + String(u.version).replace(/[^0-9.]/g, '') + '.exe');
        const d = await net.fetch(u.url);
        if (!d.ok || !d.body) throw new Error('загрузка: HTTP ' + d.status);
        const total = Number(d.headers.get('content-length')) || u.size || 0, hash = crypto.createHash('sha256'), out = fs.createWriteStream(file);
        let got = 0;
        const reader = d.body.getReader();
        for (;;) {
            const { done, value } = await reader.read(); if (done) break;
            hash.update(value); got += value.length; if (!out.write(value)) await new Promise(ok => out.once('drain', ok));
            if (win && !win.isDestroyed() && total) win.setProgressBar(Math.min(got / total, 0.99));
        }
        await new Promise((ok, bad) => { out.on('error', bad); out.end(ok); });
        if (win && !win.isDestroyed()) win.setProgressBar(-1);
        if (hash.digest('hex') !== String(u.sha256).toLowerCase() || (u.size && got !== u.size)) { fs.rmSync(file, { force: true }); throw new Error('файл повреждён при загрузке (не совпала контрольная сумма)'); }
        const go = await ask({ type: 'info', message: 'Обновление скачано.', detail: 'Сейчас iLife закроется и откроется мастер установки. Ваши данные сохранятся.', buttons: ['Установить', 'Позже'] }, 0);
        if (go !== 0) return;
        if (process.platform === 'win32') { cp.spawn(file, [], { detached: true, stdio: 'ignore' }).unref(); app.quit(); }
        else if (UPDATE_TEST) console.log('UPDATE-OK ' + file + ' ' + got);
    } catch (e) {
        if (win && !win.isDestroyed()) win.setProgressBar(-1);
        if (manual) dialog.showMessageBox({ type: 'warning', title: 'iLife', message: 'Не удалось проверить или скачать обновление.', detail: String(e && e.message || e) });
        else console.log('update:', e && e.message || e);
    } finally { updBusy = false; }
}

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
    // горячие клавиши (меню скрыто): F11 — во весь экран, F5 / Ctrl+R — обновить, Ctrl+Shift+U — проверить обновление программы
    win.webContents.on('before-input-event', (e, i) => {
        if (i.type !== 'keyDown') return;
        const k = i.key.toLowerCase();
        if (k === 'f11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
        else if (k === 'f5' || (i.control && !i.shift && k === 'r')) { win.webContents.reload(); e.preventDefault(); }
        else if (i.control && i.shift && k === 'u') { checkUpdate(true); e.preventDefault(); }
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
    setTimeout(() => checkUpdate(false), UPDATE_TEST ? 3000 : 20000);
    setInterval(() => checkUpdate(false), 6 * 3600 * 1000);
    app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => app.quit());
