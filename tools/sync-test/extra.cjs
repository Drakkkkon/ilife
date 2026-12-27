'use strict';
// Откат 2.23.4 → старая версия → 2.23.4 на одном профиле, обход разделов без ошибок, режим «items» общего аккаунта.
//   FIREBASE_DIR=… node tools/sync-test/extra.cjs <папка новой версии> <папка старой версии>
const http = require('http'), fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const NEW = path.resolve(process.argv[2]), OLD = path.resolve(process.argv[3]), FB = process.env.FIREBASE_DIR, NS = 'e' + Date.now().toString(36); let root = NEW;
const VER = (fs.readFileSync(path.join(NEW, 'src/js/core.js'), 'utf8').match(/APP_VERSION\s*=\s*'([^']+)'/) || [])[1];
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const AUTH = "(function(){var i=firebase.initializeApp;firebase.initializeApp=function(){var a=i.apply(firebase,arguments);a.auth=function(){return{onAuthStateChanged:function(f){setTimeout(function(){f({uid:'u1',email:'t@example.invalid'})},0)}}};return a}})();";
const sv = http.createServer((q, r) => { const u = q.url.split('?')[0]; if (u === '/blank') { r.writeHead(200, { 'Content-Type': 'text/html' }); return r.end('<!doctype html><script src="js/mm-account.js"></script>'); }
    fs.readFile(path.join(root, decodeURIComponent(u)), (e, b) => { r.writeHead(e ? 404 : 200, { 'Content-Type': T[path.extname(u)] || 'application/octet-stream' }); r.end(b); }); });
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) { console.log('СБОЙ ' + m, JSON.stringify(a), JSON.stringify(b)); process.exitCode = 1; } else console.log('ok   ' + m); };
(async () => {
    await new Promise(r => sv.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + sv.address().port;
    const br = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
    const ctxNew = async () => { const c = await br.newContext({ serviceWorkers: 'block' }); await c.route('**/*', rt => { const u = rt.request().url();
        if (/\/js\/mm-account\.js/.test(u)) return rt.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(root, 'js/mm-account.js'), 'utf8').replace('https://money99774-default-rtdb.firebaseio.com', 'http://127.0.0.1:9000?ns=' + NS) });
        const m = u.match(/firebase-(app|auth|database)-compat/); if (m) return rt.fulfill({ contentType: 'text/javascript', body: m[1] === 'auth' ? AUTH : fs.readFileSync(path.join(FB, 'firebase-' + m[1] + '-compat.js'), 'utf8') });
        return u.startsWith(base) || u.startsWith('http://127.0.0.1:9000') ? rt.continue() : rt.abort(); }); return c; };
    // --- откат ---
    const c = await ctxNew(), errs = [];
    const open = async r => { root = r; const p = await c.newPage(); p.on('pageerror', e => errs.push(String(e))); await p.goto(base + '/index.html'); await p.waitForFunction(() => typeof gBaseline !== 'undefined' && gBaseline); await p.waitForTimeout(500); return p; };
    const fin = p => p.evaluate(() => ({ v: APP_VERSION, ideas: ideas.map(i => i.id).sort(), fin: extra.filter(x => x.type === 'finance_tx' || /^fx/.test(x.id)).map(x => [x.id, x.amount]).sort() }));
    let p = await open(OLD); await p.evaluate(() => { ideas.unshift({ id: 'а', text: 'а', createdAt: 1, files: [] }); saveIdeas(); for (let i = 0; i < 50; i++) extra.push({ id: 'fx' + i, type: 'finance_tx', amount: i * 100, createdAt: 1 }); cloudLocalChanged(); LS.set('extra', extra); });
    const s0 = await fin(p); await p.close(); p = await open(NEW); const s1 = await fin(p); eq([s1.v, s1.ideas, s1.fin], [VER, s0.ideas, s0.fin], 'обновление: записи и финансовые операции на месте');
    await p.evaluate(() => { ideas.unshift({ id: 'б', text: 'б', createdAt: 1, files: [] }); saveIdeas(); });
    const tabs = await p.evaluate(() => [...document.querySelectorAll('section.tab')].map(x => x.id)); for (const t of tabs) await p.evaluate(t => { showTab(t); if (!document.getElementById(t).offsetHeight && !document.querySelector('section.tab.active, section.tab.is-active')) throw new Error('раздел не показан'); }, t).catch(e => errs.push(t + ': ' + e.message)); await p.waitForTimeout(300);
    eq(errs, [], 'разделы открываются без ошибок (' + tabs.length + ')'); await p.close();
    p = await open(OLD); const s2 = await fin(p); eq([s2.ideas.includes('б'), s2.fin], [true, s0.fin], 'откат: старая версия видит всё, включая финансы'); await p.close(); p = await open(NEW); eq((await fin(p)).fin, s0.fin, 'повторное обновление после отката'); await c.close();
    // --- режим items ---
    root = NEW; const dev = async () => { const c = await ctxNew(), p = await c.newPage(); await p.goto(base + '/blank'); await p.evaluate(() => MMAccount.setup({ app: 'other', title: 't', ls: ['k0', 'k1', 'k2', 'общий'], onRemoteApplied: () => {} })); await p.evaluate(() => { localStorage.setItem('mma.user', '{}'); }); await p.reload(); await p.evaluate(() => MMAccount.setup({ app: 'other', title: 't', ls: ['k0', 'k1', 'k2', 'общий'], onRemoteApplied: () => {} })); await p.waitForFunction(() => MMAccount.user() && MMAccount.status().state === 'ok', null, { timeout: 15000 }); return p; };
    const d = [await dev(), await dev(), await dev()];
    await Promise.all(d.map((p, i) => p.evaluate(async i => { localStorage.setItem('k' + i, 'v' + i); await MMAccount.sync(); }, i))); for (const p of [...d, ...d]) await p.evaluate(() => MMAccount.sync());
    const all = []; for (const p of d) all.push(await p.evaluate(() => ['k0', 'k1', 'k2'].map(k => localStorage.getItem(k)))); eq(all, [1, 2, 3].map(() => ['v0', 'v1', 'v2']), 'режим «items»: 3 устройства одновременно, всё сошлось');
    await d[0].evaluate(async () => { localStorage.removeItem('k0'); await MMAccount.sync(); }); await d[1].evaluate(() => MMAccount.sync()); eq(await d[1].evaluate(() => localStorage.getItem('k0')), null, 'режим «items»: удаление доходит');
    await br.close(); sv.close();
})();
