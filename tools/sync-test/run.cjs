'use strict';
// Проверка сохранности записей при синхронизации. Только искусственные данные; наружу не выходит ни один запрос.
// Нужны: Chrome, playwright, пакет firebase@9.23.0 и эмулятор базы Firebase (firebase-database-emulator) на 127.0.0.1:9000.
//   FIREBASE_DIR=…/node_modules/firebase node tools/sync-test/run.cjs [папка сайта] [папка 2.23.4] [папка 2.23.5] [папка 2.23.2]
// Вторая и третья папки включают проверку совместимости версий и отката.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..', '..')), OLD = process.argv[3] && path.resolve(process.argv[3]), RB = process.argv[4] && path.resolve(process.argv[4]), V2 = process.argv[5] && path.resolve(process.argv[5]), FB = process.env.FIREBASE_DIR;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/json' };
const at = u => u.includes('/~old/') ? OLD : u.includes('/~rb/') ? RB : u.includes('/~v2/') ? V2 : ROOT;
const server = http.createServer((q, r) => { const f = path.join(at(q.url), decodeURIComponent(q.url.split('?')[0]).replace(/^\/~(old|rb|v2)/, '').replace(/\/$/, '/index.html'));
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
        const id = (u.pathname.match(/files\/([^/]+)/) || [])[1], f = files.get(id), no = c => route.fulfill({ status: c, headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"error":"insufficientFilePermissions"}' });
        if (f && d.deny && d.deny(f)) return no(403);
        if (d.noHistory && /\/revisions/.test(u.pathname)) return no(403);
        if (u.pathname.startsWith('/upload/')) {
            if (m === 'PATCH') { if (d.beforeWrite) { const h = d.beforeWrite; d.beforeWrite = null; await h(f); } d.put(f, q.postData()); d.writes++; return ok(view(f)); }
            const t = q.postData() || '', name = JSON.parse(t.split('\r\n\r\n')[1].split('\r\n--')[0]).name, body = t.split('\r\n\r\n').slice(2).join('\r\n\r\n').replace(/\r\n--[^\r\n]*--$/, '');
            return ok(view(d.add(name, false, body)));
        }
        if (id && /\/revisions$/.test(u.pathname)) return ok({ revisions: (d.dropHistory ? f.revs.slice(-1) : f.revs).map(r => ({ id: r.id })) });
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
            if (/\/js\/mm-account\.js/.test(u)) { const s = fs.readFileSync(path.join(at(u), 'js/mm-account.js'), 'utf8').replace(/https:\/\/money99774-default-rtdb\.firebaseio\.com/, 'http://127.0.0.1:9000?ns=t' + ns); return route.fulfill({ contentType: 'text/javascript', body: s }); }
            return route.continue();
        }
        const m = u.match(/firebase-(app|auth|database)-compat\.js/);
        if (m) return route.fulfill({ contentType: 'text/javascript', body: m[1] === 'auth' ? AUTH : fs.readFileSync(path.join(FB, 'firebase-' + m[1] + '-compat.js'), 'utf8') });
        if (/googleapis\.com\/(upload\/)?drive/.test(u) && o.drive) return o.drive.handle(route);
        if (u.startsWith('http://127.0.0.1:9000')) return route.continue();
        return route.abort();
    });
    if (o.account !== false) await ctx.addInitScript(() => localStorage.setItem('mma.user', '{"email":"test@example.invalid"}'));
    await page.goto(base + (o.root ? '/~' + o.root : '') + '/index.html'); await page.waitForFunction(() => typeof runCloudSync === 'function' && gBaseline);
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
    if (process.env.ONLY && !new RegExp(process.env.ONLY, 'i').test(name)) return;
    ns = RUN + 'x' + (++nsN); const opened = browser.contexts().length;
    try { await fn(); results.push([true, name]); console.log('ok   ' + name); } catch (e) { results.push([false, name]); console.log('СБОЙ ' + name + '\n       ' + String(e.message).split('\n')[0]); }
    for (const c of browser.contexts().slice(opened)) await c.close();
}
const snap = (ids, extra) => Object.assign({ app: 'ilife', format: 1, appVersion: 'test', savedAt: 1, ideas: ids.map(i => ({ id: i, text: i, createdAt: 1, updatedAt: 1, files: [] })), todos: [], prices: [], movies: [], scalars: {}, scalarsAt: 0, deleted: {} }, extra);

(async () => {
    await new Promise(r => server.listen(0, '127.0.0.1', r)); base = 'http://127.0.0.1:' + server.address().port;
    browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });

    if (process.env.DATA) { const code = await require('./data.cjs')({ device, rest, cloud, fakeDrive, sleep, base, next: () => { ns = RUN + 'd' + (++nsN); }, has: { OLD, RB, V2 } }); process.exit(code); }
    if (process.env.SOAK) { const code = await require('./soak.cjs')({ device, rest, cloud, fakeDrive, sleep, base, next: () => { ns = RUN + 's' + (++nsN); } }); process.exit(code); }
    if (process.env.ZAMER) { // замер: 2000 идей и столько же операций; ZAMER=1 node tools/sync-test/run.cjs <папка сайта>
        const a = await device(); await a.sync(); await a.evaluate(() => { for (let i = 0; i < 2000; i++) { ideas.push({ id: 'z' + i, text: 'Вымышленная идея номер ' + i, createdAt: 1, files: [] }); extra.push({ id: 'o' + i, kind: 'finance_tx', type: 'expense', date: '2026-0' + (1 + i % 9) + '-11', time: '', amountMinor: 100 + i, currency: 'KZT', category: 'Продукты', note: '', createdAt: 1 }); } saveIdeas(); saveExtra(); });
        const t = async f => { const x = Date.now(); await f(); return Date.now() - x; }, r = { первая: await t(() => a.sync()), повторная: [], новая_запись: [] };
        for (let i = 0; i < 7; i++) { await sleep(150); r.повторная.push(await t(() => a.sync())); await a.add('н' + i); r.новая_запись.push(await t(() => a.sync())); }
        const m = x => x.sort((p, q) => p - q)[3]; console.log('синхронизация, мс: первая отправка', r.первая, '| без изменений', m(r.повторная), '| одна новая запись', m(r.новая_запись), '| идей в облаке', ((await cloud()) || {}).ideas?.length ?? '?'); process.exit(0);
    }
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
    // ---------- ключи доступа ----------
    await test('Ключи: устройство с выключенной синхронизацией ключей не стирает их из облака', async () => {
        const a = await device(); await a.evaluate(() => { LS.set('movie_cfg', Object.assign(mvCfg(), { tmdb: 'KLYUCH1' })); cloudLocalChanged(); }); await a.sync(); if ((await cloud()).keys.tmdb !== 'KLYUCH1') throw new Error('ключ не дошёл до облака');
        const b = await device(); await b.evaluate(() => { LS.set('google', Object.assign(gCfg(), { keys: false })); }); await b.add('от_Б'); await b.sync(); const s = await cloud();
        has(s.ideas.map(i => i.id), ['от_Б'], 'в облаке'); if (!s.keys || s.keys.tmdb !== 'KLYUCH1') throw new Error('ключ пропал из облака'); if (!(Number(s.keysAt.tmdb) > 0)) throw new Error('пропало время ключа');
        const at = await rest('GET', '/updatedAt'); await b.sync(); await sleep(1800); await b.sync(); if (await rest('GET', '/updatedAt') !== at) throw new Error('устройство бесконечно переписывает облако');
        await a.evaluate(() => { LS.set('movie_cfg', Object.assign(mvCfg(), { tmdb: 'KLYUCH2' })); cloudLocalChanged(); }); await a.sync(); await b.add('ещё'); await b.sync(); if ((await cloud()).keys.tmdb !== 'KLYUCH2') throw new Error('вернулся старый ключ');
        if (await b.evaluate(() => mvCfg().tmdb) === 'KLYUCH2') throw new Error('ключ попал на устройство, где это выключено');
    });
    const is3 = /3\.\d/.test(fs.readFileSync(path.join(ROOT, 'src/js/core.js'), 'utf8').match(/APP_VERSION = '([^']+)/)[1]);
    if (is3) {
        const edit = (d, id, t, f) => d.evaluate(([id, t, f]) => { const i = ideas.find(i => i.id === id); i.text = t; if (f) i.files = [{ id: f }]; saveIdeas(); }, [id, t, f]);
        const other = d => d.evaluate(() => LS.get('conflicts', []).map(c => c.other.text));
        await test('3.0: запись изменили на двух устройствах — сохраняются обе версии', async () => {
            const a = await device(), b = await device(); await a.add('общая'); await a.sync(); await b.sync(); await sleep(20); await edit(a, 'общая', 'версия А'); await sleep(20); await edit(b, 'общая', 'версия Б'); await a.sync(); await b.sync(); await a.sync();
            for (const d of [a, b]) if (await d.evaluate(() => ideas.find(i => i.id === 'общая').text) !== 'версия Б') throw new Error('победила не последняя правка'); const all = [...await other(a), ...await other(b)]; if (!all.includes('версия А')) throw new Error('вторая версия потеряна'); if (all.filter(x => x === 'версия А').length > 1) throw new Error('вторая версия записана повторно');
        });
        await test('3.0: обе версии и при столкновении на Google Диске', async () => {
            const drive = fakeDrive(), a = await device({ account: false, drive }); await a.driveAll(); await a.add('общая'); await a.driveAll(); await sleep(20); await edit(a, 'общая', 'версия А');
            drive.beforeWrite = async f => { const s = JSON.parse(f.revs[f.revs.length - 1].text); const i = s.ideas.find(x => x.id === 'общая'); i.text = 'версия Б'; i.updatedAt = Date.now() + 5; drive.put(f, JSON.stringify(s)); }; await a.driveAll();
            const f = drive.data(), t = JSON.parse(f.revs[f.revs.length - 1].text).ideas.find(i => i.id === 'общая').text; if (t !== 'версия Б') throw new Error('на Диске «' + t + '»'); if (!(await other(a)).includes('версия А')) throw new Error('вторая версия потеряна');
        });
        await test('3.0: файл второй версии не удаляется, пока владелец не решил', async () => {
            const a = await device(); await a.add('общая'); await a.evaluate(async () => { await BlobDB.put({ id: 'фА', blob: new Blob(['a']), name: 'a' }); }); await edit(a, 'общая', 'версия А', 'фА'); await a.sync(); await sleep(20); await edit(a, 'общая', 'версия А2', 'фА');
            const s = await cloud(), i = s.ideas.find(x => x.id === 'общая'); i.text = 'версия Б'; i.files = []; i.updatedAt = Date.now() + 50; await rest('PUT', '', { json: JSON.stringify(s), updatedAt: Date.now() + 999, v: 1 }); await a.sync();
            if (!await a.evaluate(async () => !!(await BlobDB.get('фА')))) throw new Error('файл удалён'); if (!(await other(a)).includes('версия А2')) throw new Error('второй версии нет');
        });
        const fill = (d, n, p) => d.evaluate(([n, p]) => { for (let i = 0; i < n; i++) extra.push({ id: p + i, kind: 'finance_tx', type: 'expense', date: '20' + (20 + i % 6) + '-0' + (1 + i % 9) + '-1' + i % 10, time: '', amountMinor: 100 + i, currency: 'KZT', category: 'Продукты', note: 'искусственная операция для проверки хранилища ' + i, createdAt: 1 }); saveExtra(); return ILStore.flush(); }, [n, p]);
        const sum = d => d.evaluate(() => { const l = extra.filter(x => x.kind === 'finance_tx'); return [l.length, l.reduce((a, x) => a + x.amountMinor, 0)].join('/'); });
        await test('3.0: 12 000 операций в IndexedDB — синхронизация в обе стороны и перезапуск', async () => {
            const a = await device(); await fill(a, 12000, 'оп'); const cold = await a.evaluate(() => ILStore.info().cold); if (!cold) throw new Error('хранилище не задействовано'); await a.sync(); const want = await sum(a), b = await device(); await b.sync(); await b.evaluate(() => ILStore.flush()); if (await sum(b) !== want) throw new Error('на втором устройстве ' + await sum(b) + ' вместо ' + want);
            await b.evaluate(() => { const old = extra.filter(x => x.kind === 'finance_tx').sort((x, y) => x.date.localeCompare(y.date)); old[0].amountMinor += 1000000; extra = extra.filter(x => x !== old[1]); saveExtra(); return ILStore.flush(); }); const w2 = await sum(b); await b.sync(); await a.sync(); await a.evaluate(() => ILStore.flush()); if (await sum(a) !== w2) throw new Error('правка старой операции: ' + await sum(a) + ' вместо ' + w2);
            const ctx = a.context(); await a.close(); const a2 = await device({ ctx }); if (await sum(a2) !== w2) throw new Error('после перезапуска ' + await sum(a2)); await a2.sync(); if (await a2.evaluate(() => LS.get('conflicts', []).length)) throw new Error('ложные конфликты');
        });
        if (OLD) {
            await test('Совместимость: 2.23.4 и 3.0 пишут одновременно 4 раунда', async () => {
                const ds = [await device(), await device({ root: 'old' }), await device()], want = []; for (let r = 0; r < 4; r++) await Promise.all(ds.map(async (d, i) => { const id = 'у' + i + '_р' + r; want.push(id); await d.add(id); await d.sync(); })); has((await cloud()).ideas.map(i => i.id), want, 'в облаке'); for (const d of ds) { await d.sync(); has(await d.ids(), want); }
            });
            await test('Совместимость: новые виды записей 3.0 проходят через 2.23.4 без потерь', async () => {
                const a = await device(), kinds = ['book', 'food', 'wellness', 'wellness_param', 'med_stock', 'idea_folder', 'idea_rev', 'idea_link', 'daycard', 'fin_account', 'fin_product', 'неизвестный_вид']; await a.evaluate(k => { k.forEach((x, i) => extra.push({ id: 'n' + i, kind: x, date: '2026-01-01', name: x, any: { deep: [1, 2] }, createdAt: 1 })); ideas.unshift({ id: 'и1', text: 'т', files: [], folderId: 'n5', links: [{ to: 'x' }], createdAt: 1 }); saveIdeas(); saveExtra(); }, kinds); await a.sync();
                const b = await device({ root: 'old' }); await b.sync(); await b.add('из_старой'); await b.sync(); await a.sync(); const s = await cloud(), got = s.extra.filter(x => /^n\d/.test(x.id)); if (got.length !== kinds.length || got.some(x => JSON.stringify(x.any) !== '{"deep":[1,2]}')) throw new Error('дошло ' + got.length); const i = s.ideas.find(x => x.id === 'и1'); if (i.folderId !== 'n5' || i.links[0].to !== 'x') throw new Error('поля идеи пропали'); has(await a.ids(), ['из_старой', 'и1']);
                const errs = b.errors.length ? b.errors : []; if (errs.length) throw new Error('ошибки в 2.23.4: ' + errs[0]);
            });
            await test('Совместимость: большой журнал — 3.0 с IndexedDB рядом с 2.23.4', async () => { const a = await device(); await fill(a, 9000, 'оп'); await a.sync(); const w = await sum(a), b = await device({ root: 'old' }); await b.sync(); await b.add('х'); await b.sync(); await a.sync(); if (await sum(a) !== w || (await cloud()).extra.length < 9000) throw new Error(await sum(a) + ' вместо ' + w); });
        }
        if (RB) await test('Откат 3.0 → 2.23.5 → 3.0: видны и изменяемы все 12 000 операций, без интернета', async () => {
            const a = await device({ account: false }); await fill(a, 12000, 'оп'); const w = await sum(a), ctx = a.context(); await a.close(); const b = await device({ account: false, ctx, root: 'rb' }); if (await b.evaluate(() => APP_VERSION) !== '2.23.5') throw new Error('не та версия'); const note = await b.evaluate(() => { extra.push({ id: 'кн', kind: 'book', title: 'к' }, { id: 'вз', kind: 'finance_tx', type: 'refund', date: '2026-01-01', amountMinor: 1, category: 'x' }); il3Notice(); const t = (document.querySelector('#il3-note') || {}).textContent || ''; extra = extra.filter(x => x.id !== 'кн' && x.id !== 'вз'); return t; }); if (!/книги — 1/.test(note) || !/Возвратов и переводов: 1/.test(note)) throw new Error('2.23.5 молчит о невидимых записях'); if (await sum(b) !== w) throw new Error('после отката ' + await sum(b) + ' вместо ' + w);
            await b.evaluate(() => { extra.find(x => x.id === 'оп0').amountMinor = 777; extra.push({ id: 'новая_оп', kind: 'finance_tx', type: 'income', date: '2026-12-20', amountMinor: 5, category: 'x' }); extra = extra.filter(x => x.id !== 'оп6'); saveExtra(); return ILStore.flush(); }); const w2 = await sum(b); await b.close(); const c = await device({ account: false, ctx }); if (await sum(c) !== w2 || await c.evaluate(() => extra.some(x => x.id === 'оп6') || extra.find(x => x.id === 'оп0').amountMinor !== 777)) throw new Error('после возврата ' + await sum(c) + ' вместо ' + w2);
        });
    }
    if (is3) {
        const G = async () => { const r = await fetch('http://127.0.0.1:9000/users/u1/apps/ilife3/json.json?ns=t' + ns, { headers: { Authorization: 'Bearer owner' } }); const j = await r.json(); return j ? JSON.parse(j) : null; };
        const wipeOld = ids => rest('PUT', '', { json: JSON.stringify(snap(ids, { appVersion: '2.23.2', savedAt: Date.now() })), updatedAt: Date.now() + 5000, v: 1 });
        await test('Защищённая копия: снимок затёрт старой версией, все устройства 3.0 пропали — новое получает всё', async () => {
            const a = await device(); await a.add('ценная1'); await a.add('ценная2'); await a.evaluate(() => { extra.push({ id: 'бк', kind: 'book', title: 'к', createdAt: 1 }); saveExtra(); }); await a.sync(); await a.context().close();
            await wipeOld(['от_старой']); const n = await device(); await n.sync(); has(await n.ids(), ['ценная1', 'ценная2', 'от_старой']); if (!await n.evaluate(() => extra.some(x => x.id === 'бк'))) throw new Error('пропала книга');
            has((await cloud()).ideas.map(i => i.id), ['ценная1', 'ценная2', 'от_старой'], 'в прежнем снимке'); has((await G()).ideas.map(i => i.id), ['ценная1', 'ценная2', 'от_старой'], 'в защищённой копии');
            if (await n.evaluate(() => (LS.get('old_client', {}) || {}).v) !== '2.23.2') throw new Error('нет предупреждения о старой версии');
        });
        await test('Защищённая копия: удалённое не возвращается после затирания старой версией', async () => {
            const a = await device(); await a.add('удалю'); await a.add('живая'); await a.sync(); const was = await cloud(); await a.evaluate(() => { ideas = ideas.filter(i => i.id !== 'удалю'); saveIdeas(); }); await a.sync(); await a.context().close();
            await rest('PUT', '', { json: JSON.stringify({ ...was, appVersion: '2.23.2' }), updatedAt: Date.now() + 5000, v: 1 }); const n = await device(); await n.sync(); const ids = await n.ids(); has(ids, ['живая']); if (ids.includes('удалю')) throw new Error('удалённая вернулась');
        });
        const setRules = rules => fetch('http://127.0.0.1:9000/.settings/rules.json?ns=t' + ns, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: JSON.stringify({ rules }) });
        const onlyOld = { users: { $u: { apps: { ilife: { '.read': true, '.write': true } } } } }, open = { users: { $u: { '.read': true, '.write': true } } };
        await test('Защищённое место закрыто: облако не меняется, чужое читается, владелец предупреждён; после открытия всё уходит', async () => {
            const was = JSON.stringify(snap(['в_облаке'], { appVersion: '2.23.5' })); await rest('PUT', '', { json: was, updatedAt: 5, v: 1 }); await setRules(onlyOld);
            const a = await device(); await a.add('моя'); const ok = await a.sync(); if (ok) throw new Error('обмен назван удачным'); if (await rest('GET', '/json') !== was || await rest('GET', '/updatedAt') !== 5) throw new Error('общий снимок перезаписан');
            has(await a.ids(), ['моя', 'в_облаке'], 'на устройстве'); has(await a.stored(), ['моя', 'в_облаке'], 'в хранилище'); if (await G()) throw new Error('правила не сработали');
            const t = await a.evaluate(() => [document.querySelector('#sync-guard').textContent, MMAccount.status().text, MMAccount.guard()]); if (!/не отправля/.test(t[0]) || !/не отправля/.test(t[1]) || t[2] !== 'off') throw new Error('нет ясного предупреждения: ' + t.join(' | '));
            await setRules(open); if (!await a.sync()) throw new Error('обмен не возобновился: ' + await a.evaluate(() => MMAccount.status().text)); has((await cloud()).ideas.map(i => i.id), ['моя', 'в_облаке'], 'в облаке'); has((await G()).ideas.map(i => i.id), ['моя', 'в_облаке'], 'в защищённой копии');
        });
        await test('Правило из firebase/ilife3.rules.json: два устройства пишут одновременно, ничего не отклонено', async () => {
            const r = JSON.parse(fs.readFileSync(path.join(ROOT, 'firebase/ilife3.rules.json'), 'utf8')).ilife3; r['.read'] = true; r['.write'] = 'newData.exists()';   // вход в этой проверке не настоящий; права по пользователям — в rules.cjs
            await setRules({ users: { $uid: { apps: { ilife: { '.read': true, '.write': true }, ilife3: r } } } }); const ds = [await device(), await device()], want = [];
            for (let i = 0; i < 4; i++) await Promise.all(ds.map(async (d, n) => { const id = 'у' + n + '_р' + i; want.push(id); await d.add(id); if (!await d.sync()) throw new Error(await d.evaluate(() => MMAccount.status().text)); }));
            for (const d of ds) { await d.sync(); has(await d.ids(), want); } has((await G()).ideas.map(i => i.id), want, 'в защищённой копии');
        });
        await test('Защищённое место открыто только на чтение: общий снимок не перезаписывается', async () => {
            const was = JSON.stringify(snap(['в_облаке'])); await rest('PUT', '', { json: was, updatedAt: 5, v: 1 }); await setRules({ users: { $u: { apps: { ilife: { '.read': true, '.write': true }, ilife3: { '.read': true } } } } });
            const a = await device(); await a.add('моя'); if (await a.sync()) throw new Error('обмен назван удачным'); if (await rest('GET', '/json') !== was) throw new Error('общий снимок перезаписан'); has(await a.ids(), ['моя', 'в_облаке']);
        });
        await test('Защищённая копия: прежний снимок повреждён — устройства 3.0 всё равно обмениваются', async () => {
            const a = await device(), b = await device(); await a.sync(); await b.sync(); await rest('PUT', '', { json: '{"app":"ilife","ide', updatedAt: Date.now() + 5000, v: 1 }); await a.add('через_защиту'); await a.sync(); await b.sync(); has(await b.ids(), ['через_защиту']); if (await rest('GET', '/json') !== '{"app":"ilife","ide') throw new Error('повреждённый снимок перезаписан');
        });
        await test('Защищённая копия: сбой прежней ветки не рождает ложных «двух версий»', async () => {
            const a = await device(); await a.add('одна'); await a.sync(); await rest('PUT', '', { json: 'сломано', updatedAt: Date.now() + 5000, v: 1 }); for (let i = 0; i < 3; i++) { await sleep(15); await a.evaluate(i => { ideas.find(x => x.id === 'одна').text = 'правка ' + i; saveIdeas(); }, i); await a.sync(); }
            if (await a.evaluate(() => LS.get('conflicts', []).length)) throw new Error('ложный конфликт'); if ((await G()).ideas.find(x => x.id === 'одна').text !== 'правка 2') throw new Error('правка не дошла');
        });
        await test('Google Диск: защищённая копия переживает затирание старой версией', async () => {
            const drive = fakeDrive(), a = await device({ account: false, drive }); await a.driveAll(); await a.add('ценная'); await a.driveAll(); await a.context().close(); const g = [...drive.files.values()].find(f => f.name === 'ilife3_data.json'); if (!g) throw new Error('нет файла ilife3_data.json');
            const f = drive.data(); f.revs = []; drive.put(f, JSON.stringify(snap(['от_старой'], { appVersion: '2.23.2' }))); const n = await device({ account: false, drive }); await n.driveAll(); has(await n.ids(), ['ценная', 'от_старой']); await n.driveAll(); has(JSON.parse(f.revs.at(-1).text).ideas.map(i => i.id), ['ценная', 'от_старой'], 'в прежнем файле'); has(JSON.parse(g.revs.at(-1).text).ideas.map(i => i.id), ['ценная', 'от_старой'], 'в защищённом файле');
        });
        const guardFile = d => [...d.files.values()].find(f => f.name === 'ilife3_data.json'), last = f => f.revs[f.revs.length - 1].text;
        await test('Диск: защищённая копия повреждена или закрыта — общий файл не перезаписывается', async () => {
            for (const mode of ['повреждена', 'закрыта']) {
                const drive = fakeDrive(), a = await device({ account: false, drive }); await a.driveAll(); await a.add('первая'); await a.driveAll(); const g = guardFile(drive), was = last(drive.data()), n = drive.data().revs.length;
                if (mode === 'повреждена') drive.put(g, '{"app":"ilife","ide'); else drive.deny = f => f === g; await a.add('моя'); const r = await a.drive();
                if (drive.data().revs.length !== n || last(drive.data()) !== was) throw new Error(mode + ': общий файл перезаписан'); if (r.r) throw new Error(mode + ': обмен назван удачным'); has(await a.stored(), ['первая', 'моя']); const t = await a.evaluate(() => gStatus.state + ' ' + gStatus.message); if (!/^error.*ащищённая копия/.test(t)) throw new Error(mode + ': нет предупреждения: ' + t);
            }
        });
        for (const [what, f] of [['недоступна', d => { d.noHistory = true; }], ['без нужных версий', d => { d.dropHistory = true; }]])
            await test('Диск: история версий ' + what + ' — владелец предупреждён, перезаписанное досылает второе устройство', async () => {
                const drive = fakeDrive(), a = await device({ account: false, drive }), b = await device({ account: false, drive }); await a.driveAll(); await b.driveAll(); await a.add('моя'); await b.add('чужая'); f(drive);
                // запись второго устройства попадает ровно между чтением и записью первого, и в истории её не видно
                drive.beforeWrite = async file => { const s = JSON.parse(last(file)); s.ideas = [...s.ideas, ...await b.evaluate(() => ideas.filter(i => i.id === 'чужая'))]; drive.put(file, JSON.stringify(s)); };
                for (let i = 0; i < 6; i++) await a.drive(); has(await a.stored(), ['моя']); const w = await a.evaluate(() => LS.get('drive_unsure', 0)); if (!w) throw new Error('нет отметки о неполной истории'); if (!/истори/i.test(await a.evaluate(() => (document.querySelector('#sync-guard').textContent)))) throw new Error('нет предупреждения');
                await b.driveAll(); for (let i = 0; i < 4; i++) { await a.driveAll(); await b.driveAll(); } has(JSON.parse(last(drive.data())).ideas.map(i => i.id), ['моя', 'чужая'], 'на Диске'); has(await a.ids(), ['моя', 'чужая']); has(await b.ids(), ['моя', 'чужая']);
            });
        await test('Больше ста записей изменены на двух устройствах — ни одна вторая версия не потеряна', async () => {
            const a = await device(); await a.evaluate(() => { for (let i = 0; i < 150; i++) ideas.push({ id: 'к' + i, text: 'исходная', createdAt: 1, files: [] }); saveIdeas(); }); await a.sync(); const b = await device(); await b.sync(); await sleep(20);
            await a.evaluate(() => { ideas.forEach(i => { i.text = 'А'; }); saveIdeas(); }); await sleep(20); await b.evaluate(() => { ideas.forEach(i => { i.text = 'Б'; }); saveIdeas(); }); await a.sync(); await b.sync(); const n = await b.evaluate(() => new Set(LS.get('conflicts', []).map(c => c.other.id)).size); if (n !== 150) throw new Error('сохранено вторых версий: ' + n);
        });
        await test('Обновление без снимка записей: обмен не начинается, пока владелец не сохранит копию', async () => {
            const v = await device({ root: RB ? 'rb' : undefined }); await v.add('до_обновления'); await v.sync(); const ctx = v.context(); await v.close(); const at0 = await rest('GET', '/updatedAt');
            await ctx.addInitScript(() => { window.CompressionStream = function () { throw Error('нет места'); }; if (!sessionStorage.v) { sessionStorage.v = 1; localStorage.removeItem('ilife_version_seen'); } });
            const a = await device({ ctx }).catch(() => null) || ctx.pages().pop(); await sleep(1200); const st = await a.evaluate(async () => { ideas.unshift({ id: 'новая', text: 'x', createdAt: 1, files: [] }); saveIdeas(); await MMAccount.sync(); return document.querySelector('#sync-guard').textContent; });
            if (await rest('GET', '/updatedAt') !== at0) throw new Error('облако изменено без снимка'); if (!/снимок/i.test(st)) throw new Error('нет объяснения: ' + st);
            await a.evaluate(async () => { deliverFile = async () => 'saved'; await backupData(); }); await sleep(300); await a.evaluate(() => MMAccount.sync()); await sleep(1500); await a.evaluate(() => MMAccount.sync()); has((await cloud()).ideas.map(i => i.id), ['до_обновления', 'новая'], 'после копии');
        });
        await test('Проверочная сборка Windows: свои ветка аккаунта и папка Диска', async () => {
            const drive = fakeDrive(), ctx0 = await browser.newContext(); await ctx0.close(); const a = await device({ drive, account: false }); await a.addInitScript(() => { Object.defineProperty(window, '__ILIFE_TEST__', { value: true }); }); await a.reload(); await a.waitForFunction(() => gBaseline); await a.login(); await a.add('тестовая'); await a.driveAll();
            if (![...drive.files.values()].some(f => f.name === 'iLife Test')) throw new Error('не своя папка'); if (await a.evaluate(() => ACCT_APP + ACCT_GUARD) !== 'ilife-testilife3-test') throw new Error('ветка аккаунта общая');
        });
        if (V2) await test('Настоящая 2.23.2 и две 3.0 пишут одновременно 6 раундов — в 3.0 не пропало ничего', async () => {
            const ds = [await device(), await device({ root: 'v2' }), await device()], want = []; for (let r = 0; r < 6; r++) await Promise.all(ds.map(async (d, i) => { const id = 'у' + i + '_р' + r; if (i !== 1) want.push(id); await d.add(id); await d.sync(); })); for (const d of [ds[0], ds[2], ds[0]]) await d.sync(); has((await G()).ideas.map(i => i.id), want, 'в защищённой копии'); for (const d of [ds[0], ds[2]]) has(await d.ids(), want); has((await cloud()).ideas.map(i => i.id), want, 'в прежнем снимке');
        });
    }
    const bad = results.filter(r => !r[0]).length; console.log('\nИтого: ' + (results.length - bad) + ' из ' + results.length + ' (' + ROOT + ')');
    await browser.close(); server.close(); process.exit(bad ? 1 : 0);
})();
