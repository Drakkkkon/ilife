'use strict';
// Проверка сохранности записей при синхронизации. Только искусственные данные; наружу не выходит ни один запрос.
// Нужны: Chrome, playwright, пакет firebase@9.23.0 и эмулятор базы Firebase (firebase-database-emulator) на 127.0.0.1:9000.
//   FIREBASE_DIR=…/node_modules/firebase node tools/sync-test/run.cjs [папка сайта]
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..', '..')), FB = process.env.FIREBASE_DIR;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/json' };
const server = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
    fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(b); }); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let browser, base, ns = '', nsN = 0; const RUN = Date.now().toString(36);   // у каждого прогона свои базы: эмулятор помнит прошлые
const results = [];
const DB = () => 'http://127.0.0.1:9000/users/u1/apps/ilife';
const AUTH = "(function(){var i=firebase.initializeApp;firebase.initializeApp=function(){var a=i.apply(firebase,arguments);var u={uid:'u1',email:'test@example.invalid'};a.auth=function(){return{onAuthStateChanged:function(f){setTimeout(function(){f(u)},0)},signOut:function(){return Promise.resolve()}}};return a}})();";

async function rest(method, p, body) { const r = await fetch(DB() + p + '.json?ns=t' + ns, { method, headers: { Authorization: 'Bearer owner' }, body: body === undefined ? undefined : JSON.stringify(body) }); return r.json(); }
async function cloud() { const j = await rest('GET', '/json'); return j ? JSON.parse(j) : null; }

// ---- имитация Google Диска: файлы с историей версий ----
function fakeDrive() {
    let n = 0; const files = new Map(), d = { files, delay: 0, beforeWrite: null, writes: 0 };
    const stamp = () => new Date(1.8e12 + (++n) * 1000).toISOString();
    const view = f => ({ id: f.id, name: f.name, modifiedTime: f.mod, createdTime: f.created, trashed: false, headRevisionId: f.revs.length ? f.revs[f.revs.length - 1].id : undefined });
    d.put = (f, text) => { f.revs.push({ id: 'r' + (++n), text }); f.mod = stamp(); };
    d.add = (name, folder, text) => { const f = { id: 'f' + (++n), name, folder, created: stamp(), mod: '', revs: [] }; f.mod = f.created; files.set(f.id, f); if (text !== undefined) d.put(f, text); return f; };
    d.data = () => [...files.values()].find(f => f.name === 'ilife_data.json');
    d.handle = async route => {
        const q = route.request(), u = new URL(q.url()), m = q.method(), ok = o => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: typeof o === 'string' ? o : JSON.stringify(o) });
        if (d.delay) await sleep(d.delay);
        const id = (u.pathname.match(/files\/([^/]+)/) || [])[1], f = files.get(id);
        if (u.pathname.startsWith('/upload/')) {
            if (m === 'PATCH') { if (d.beforeWrite) { const h = d.beforeWrite; d.beforeWrite = null; await h(f); } d.put(f, q.postData()); d.writes++; return ok(view(f)); }
            const t = q.postData() || '', name = JSON.parse(t.split('\r\n\r\n')[1].split('\r\n--')[0]).name, body = t.split('\r\n\r\n').slice(2).join('\r\n\r\n').replace(/\r\n--[^\r\n]*--$/, '');
            return ok(view(d.add(name, false, body)));
        }
        if (id && /\/revisions$/.test(u.pathname)) return ok({ revisions: f.revs.map(r => ({ id: r.id })) });
        const rv = (u.pathname.match(/revisions\/([^/]+)/) || [])[1];
        if (rv) return ok(f.revs.find(r => r.id === rv).text);
        if (id && m === 'GET') return !f ? route.fulfill({ status: 404, body: '{}' }) : ok(u.searchParams.get('alt') === 'media' ? f.revs[f.revs.length - 1].text : view(f));
        if (m === 'POST') { const b = JSON.parse(q.postData()); return ok(view(d.add(b.name, true))); }
        const name = ((u.searchParams.get('q') || '').match(/name='([^']+)'/) || [])[1];
        return ok({ files: [...files.values()].filter(x => name && x.name === name).map(view) });
    };
    return d;
}

async function device(o) {
    o = o || {};
    const ctx = o.ctx || await browser.newContext({ serviceWorkers: 'block' }), page = await ctx.newPage();
    page.errors = []; page.on('pageerror', e => page.errors.push(String(e)));
    if (!o.ctx) await ctx.route('**/*', async route => {
        const u = route.request().url();
        if (u.startsWith(base)) {
            if (/\/js\/mm-account\.js/.test(u)) { const s = fs.readFileSync(path.join(ROOT, 'js/mm-account.js'), 'utf8').replace(/https:\/\/money99774-default-rtdb\.firebaseio\.com/, 'http://127.0.0.1:9000?ns=t' + ns); return route.fulfill({ contentType: 'text/javascript', body: s }); }
            return route.continue();
        }
        const m = u.match(/firebase-(app|auth|database)-compat\.js/);
        if (m) return route.fulfill({ contentType: 'text/javascript', body: m[1] === 'auth' ? AUTH : fs.readFileSync(path.join(FB, 'firebase-' + m[1] + '-compat.js'), 'utf8') });
        if (/googleapis\.com\/(upload\/)?drive/.test(u) && o.drive) return o.drive.handle(route);
        if (u.startsWith('http://127.0.0.1:9000')) return route.continue();
        return route.abort();
    });
    if (o.account !== false) await ctx.addInitScript(() => localStorage.setItem('mma.user', '{"email":"test@example.invalid"}'));
    await page.goto(base + '/index.html'); await page.waitForFunction(() => typeof runCloudSync === 'function' && gBaseline);
    page.add = (id, text) => page.evaluate(([id, text]) => { ideas.unshift({ id, text: text || id, createdAt: Date.now(), files: [] }); saveIdeas(); }, [id, text]);
    page.ids = () => page.evaluate(() => ideas.map(i => i.id).sort());
    page.stored = () => page.evaluate(() => LS.get('ideas', []).map(i => i.id).sort());
    page.sync = () => page.evaluate(async () => { for (let i = 0; i < 100; i++) { const st = MMAccount.status().state; if (st !== 'syncing') break; await new Promise(r => setTimeout(r, 50)); } return MMAccount.sync(); });
    if (o.account !== false) await page.waitForFunction(() => MMAccount.user() && MMAccount.status().state !== 'syncing' && MMAccount.status().state !== 'off', null, { timeout: 15000 });
    if (o.drive) { page.login = () => page.evaluate(() => { gToken = 'fake'; gTokenExpiry = Date.now() + 3.6e6; gUser = { email: 'test@example.invalid' }; LS.set('google', Object.assign(gCfg(), { media: false, auto: false })); LS.set('g_bk_at', Date.now()); }); await page.login(); }
    page.drive = () => page.evaluate(async () => { const r = await runCloudSync(); const again = LS.get('g_dirty', false); return { r, again }; });
    page.driveAll = async () => { for (let i = 0; i < 12; i++) { const x = await page.drive(); if (x.r && !x.again) return true; await sleep(30 + Math.random() * 80); } return false; };
    return page;
}
function has(list, ids, what) { for (const id of ids) if (!list.includes(id)) throw new Error((what || '') + ' нет записи ' + id + ' (есть: ' + list.join(', ') + ')'); }
async function test(name, fn) {
    ns = RUN + 'x' + (++nsN); const opened = browser.contexts().length;
    try { await fn(); results.push([true, name]); console.log('ok   ' + name); } catch (e) { results.push([false, name]); console.log('СБОЙ ' + name + '\n       ' + String(e.message).split('\n')[0]); }
    for (const c of browser.contexts().slice(opened)) await c.close();
}
const snap = (ids, extra) => Object.assign({ app: 'ilife', format: 1, appVersion: 'test', savedAt: 1, ideas: ids.map(i => ({ id: i, text: i, createdAt: 1, updatedAt: 1, files: [] })), todos: [], prices: [], movies: [], scalars: {}, scalarsAt: 0, deleted: {} }, extra);

(async () => {
    await new Promise(r => server.listen(0, '127.0.0.1', r)); base = 'http://127.0.0.1:' + server.address().port;
    browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });

    await test('Аккаунт: запись, добавленная во время загрузки снимка, остаётся', async () => {
        const a = await device(); await rest('PUT', '', { json: JSON.stringify(snap(['с_другого'])), updatedAt: 5, v: 1 });
        // запись появляется после того, как устройство собрало своё состояние, но до применения облачного
        await a.evaluate(() => { const o = gMerge; let once = true; gMerge = function (l, r) { const m = o(l, r); if (once) { once = false; ideas = [{ id: 'во_время', text: 'x', createdAt: 1, files: [] }, ...ideas]; saveIdeas(); } return m; }; });
        await a.sync(); await sleep(200); await a.sync();
        has(await a.ids(), ['с_другого', 'во_время'], 'в памяти'); has(await a.stored(), ['с_другого', 'во_время'], 'в хранилище'); has((await cloud()).ideas.map(i => i.id), ['с_другого', 'во_время'], 'в облаке');
    });
    await test('Аккаунт: запись, добавленная во время отправки, уходит следующим заходом', async () => {
        const a = await device(); await a.add('первая');
        await a.evaluate(() => { const p = MMAccount.sync(); const t = setInterval(() => {}, 1e6); return Promise.all([p, (async () => { for (let i = 0; i < 40; i++) { await new Promise(r => setTimeout(r, 1)); if (i % 4 === 0) { ideas.unshift({ id: 'поток' + i, text: 'x', createdAt: 1, files: [] }); saveIdeas(); } } })()]); });
        await sleep(300); await a.sync(); await a.sync();
        const want = ['первая', ...Array.from({ length: 10 }, (_, i) => 'поток' + i * 4)]; has(await a.ids(), want, 'в памяти'); has((await cloud()).ideas.map(i => i.id), want, 'в облаке');
    });
    await test('Аккаунт: удаление во время синхронизации не отменяется', async () => {
        const a = await device(); await a.add('лишняя'); await a.sync();
        const s = await cloud(); s.ideas.push(snap(['новая']).ideas[0]); await rest('PUT', '', { json: JSON.stringify(s), updatedAt: 7, v: 1 });
        await a.evaluate(() => { const o = gMerge; let once = true; gMerge = function (l, r) { const m = o(l, r); if (once) { once = false; ideas = ideas.filter(i => i.id !== 'лишняя'); saveIdeas(); } return m; }; });
        await a.sync(); await sleep(200); await a.sync(); const ids = await a.ids(); has(ids, ['новая']);
        if (ids.includes('лишняя') || (await cloud()).ideas.some(i => i.id === 'лишняя')) throw new Error('удалённая запись вернулась');
    });
    await test('Аккаунт: атомарная запись — облако изменилось между чтением и записью', async () => {
        const a = await device(); await a.add('моя');
        await a.exposeFunction('intrude', async () => { await rest('PUT', '', { json: JSON.stringify(snap(['чужая'])), updatedAt: 777, v: 1 }); });
        // вмешательство ровно в момент подготовки отправляемого текста
        await a.evaluate(() => { window.__intr = false; const D = firebase.database.Reference.prototype;
            for (const m of ['set', 'transaction']) { const o = D[m]; D[m] = function () { const me = this, ar = arguments; if (window.__intr) return o.apply(me, ar); window.__intr = true; return intrude().then(() => o.apply(me, ar)); }; } });
        await a.sync(); has((await cloud()).ideas.map(i => i.id), ['чужая', 'моя'], 'в облаке'); has(await a.ids(), ['чужая', 'моя']);
    });
    await test('Аккаунт: 3 устройства пишут одновременно 5 раундов — не пропало ничего', async () => {
        const ds = [await device(), await device(), await device()], want = [];
        for (let r = 0; r < 5; r++) await Promise.all(ds.map(async (d, i) => { const id = 'у' + i + '_р' + r; want.push(id); await d.add(id); await d.sync(); }));
        has((await cloud()).ideas.map(i => i.id), want, 'в облаке сразу после записи'); for (const d of ds) { await d.sync(); has(await d.ids(), want); }
    });
    for (const [what, val] of [['оборванный JSON', '{"app":"ilife","ideas":[{"id":"ценная"'], ['пустая строка', ''], ['чужой объект', '{"hello":1}'], ['более новый формат', JSON.stringify(snap(['ценная'], { format: 9 }))]])
        await test('Аккаунт: повреждённый снимок (' + what + ') не затирается', async () => {
            const a = await device(); await a.add('моя'); await rest('PUT', '', { json: val, updatedAt: 9, v: 1 });
            const ok = await a.sync(); if (await rest('GET', '/json') !== val) throw new Error('облако перезаписано'); has(await a.stored(), ['моя']); if (ok) throw new Error('ошибка не показана');
            await rest('PUT', '', { json: JSON.stringify(snap(['ценная'])), updatedAt: 10, v: 1 }); await a.sync(); has((await cloud()).ideas.map(i => i.id), ['ценная', 'моя'], 'после починки');
        });
    await test('Аккаунт: без интернета записи копятся и уходят один раз после возвращения', async () => {
        const a = await device(); await a.sync(); await a.context().setOffline(true); await a.add('офлайн1'); await a.add('офлайн2'); await a.sync(); has(await a.stored(), ['офлайн1', 'офлайн2']);
        await a.context().setOffline(false); await sleep(1500); for (let i = 0; i < 20 && !((await cloud()) || { ideas: [] }).ideas.some(x => x.id === 'офлайн2'); i++) { await a.sync(); await sleep(300); }
        const ids = (await cloud()).ideas.map(i => i.id); has(ids, ['офлайн1', 'офлайн2']); if (ids.length !== new Set(ids).size) throw new Error('дубли');
    });
    await test('Аккаунт: закрытие приложения посреди обмена', async () => {
        const a = await device(); await a.add('до_сбоя'); a.evaluate(() => MMAccount.sync()).catch(() => {}); await sleep(15); const ctx = a.context(); await a.close({ runBeforeUnload: false });
        const b = await device({ ctx }); has(await b.ids(), ['до_сбоя']); await b.sync(); const ids = (await cloud()).ideas.map(i => i.id); has(ids, ['до_сбоя']); if (ids.filter(x => x === 'до_сбоя').length !== 1) throw new Error('дубль');
    });
    await test('Аккаунт: одну запись правят два устройства — на всех одинаковая последняя правка', async () => {
        const a = await device(), b = await device(); await a.add('общая'); await a.sync(); await b.sync();
        const ed = (d, t) => d.evaluate(t => { ideas.find(i => i.id === 'общая').text = t; saveIdeas(); }, t);
        await ed(a, 'правка А'); await sleep(30); await ed(b, 'правка Б'); await Promise.all([a.sync(), b.sync()]); await a.sync(); await b.sync(); await a.sync();
        for (const d of [a, b]) { const t = await d.evaluate(() => ideas.find(i => i.id === 'общая').text); if (t !== 'правка Б') throw new Error('осталось «' + t + '»'); }
    });
    await test('Аккаунт: старая 2.23.x рядом с новой — новая восстанавливает затёртое', async () => {
        const a = await device(); await a.add('новая_версия'); await a.sync(); await rest('PUT', '', { json: JSON.stringify(snap(['старая_версия'])), updatedAt: 12345, v: 1 });
        await a.sync(); has((await cloud()).ideas.map(i => i.id), ['новая_версия', 'старая_версия'], 'в облаке');
    });
    await test('Диск: запись другого устройства между чтением и записью не теряется', async () => {
        const drive = fakeDrive(), a = await device({ account: false, drive }); await a.driveAll(); await a.add('моя');
        drive.beforeWrite = f => drive.put(f, JSON.stringify(snap(['чужая']))); await a.driveAll();
        const f = drive.data(), ids = JSON.parse(f.revs[f.revs.length - 1].text).ideas.map(i => i.id); has(ids, ['чужая', 'моя'], 'на Диске'); has(await a.ids(), ['чужая', 'моя']);
    });
    await test('Диск: обрыв сразу после записи — перезаписанное находится при следующем запуске', async () => {
        const drive = fakeDrive(), a = await device({ account: false, drive }); await a.driveAll(); await a.add('моя');
        drive.beforeWrite = f => drive.put(f, JSON.stringify(snap(['чужая'])));
        await a.evaluate(() => { const o = gFetch; gFetch = function (u, x, n) { if (/\/revisions/.test(u)) return new Promise(() => {}); return o(u, x, n); }; }); a.evaluate(() => runCloudSync()).catch(() => {}); await sleep(900);
        const ctx = a.context(); await a.close(); const b = await device({ account: false, drive, ctx }); await b.driveAll(); has(await b.ids(), ['чужая', 'моя']);
        const f = drive.data(); has(JSON.parse(f.revs[f.revs.length - 1].text).ideas.map(i => i.id), ['чужая', 'моя'], 'на Диске');
    });
    await test('Диск: 3 устройства одновременно 4 раунда — не пропало ничего', async () => {
        const drive = fakeDrive(); const ds = []; for (let i = 0; i < 3; i++) ds.push(await device({ account: false, drive })); await ds[0].driveAll(); drive.delay = 6; const want = [];
        for (let r = 0; r < 4; r++) await Promise.all(ds.map(async (d, i) => { const id = 'у' + i + '_р' + r; want.push(id); await d.add(id); await d.driveAll(); }));
        for (const d of [...ds, ...ds]) await d.driveAll(); for (const d of ds) has(await d.ids(), want);
        const f = drive.data(); has(JSON.parse(f.revs[f.revs.length - 1].text).ideas.map(i => i.id), want, 'на Диске');
    });
    await test('Диск: повреждённый файл не затирается', async () => {
        const drive = fakeDrive(), a = await device({ account: false, drive }); await a.driveAll(); await a.add('моя'); const f = drive.data(); drive.put(f, '{"app":"ilife","ide');
        const n = f.revs.length; await a.drive(); if (f.revs.length !== n) throw new Error('файл перезаписан'); has(await a.stored(), ['моя']);
    });
    await test('Вложение записи, вернувшейся во время обмена, не удаляется', async () => {
        const a = await device({ account: false });
        const left = await a.evaluate(async () => {
            await BlobDB.put({ id: 'файл1', blob: new Blob(['abc']), name: 'a.txt' }); ideas.unshift({ id: 'с_файлом', text: 'x', createdAt: 1, files: [{ id: 'файл1' }] }); saveIdeas();
            const l = gLocalSnapshot(), r = JSON.parse(JSON.stringify(l)); r.ideas = []; r.deleted.ideas = { 'с_файлом': Date.now() + 5 }; const m = gMerge(l, r);
            ideas.find(i => i.id === 'с_файлом').text = 'снова нужна'; ideas.find(i => i.id === 'с_файлом').updatedAt = Date.now() + 1000; saveIdeas(); await gApply(m); return !!(await BlobDB.get('файл1')) && ideas.some(i => i.id === 'с_файлом');
        }); if (!left) throw new Error('вложение или запись пропали');
    });
    const bad = results.filter(r => !r[0]).length; console.log('\nИтого: ' + (results.length - bad) + ' из ' + results.length + ' (' + ROOT + ')');
    await browser.close(); server.close(); process.exit(bad ? 1 : 0);
})();
