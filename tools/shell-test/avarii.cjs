'use strict';
// Аварийные сценарии установщика в Wine (не Windows 11): код завершения сравнивается с тем, что на самом деле лежит на диске.
// node avarii.cjs --old <2.23.2.exe> --new <3.0.0.exe> --qa <QA.exe> [--only drop,lost,...] [--json отчёт.json] [--step N]
// Правило одно: код 0 — стоит 3.0.0 целиком; 3 и 4 — прежняя версия побайтно, номер прежний; 5 — вернуть не удалось и сказано об этом;
// записи во всех случаях побайтно прежние. Любое другое сочетание — ложное сообщение.
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process'), crypto = require('crypto');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const OLD = path.resolve(arg('old')), NEW = path.resolve(arg('new')), QA = path.resolve(arg('qa')), only = arg('only', '').split(',').filter(Boolean), STEP = +arg('step', 1), JSONF = arg('json', '');
const W = fs.mkdtempSync(path.join(os.tmpdir(), 'avarii-')), DN = 100 + Math.floor(Math.random() * 400), UID = 1500;
const X = cp.spawn('Xvfb', [':' + DN, '-screen', '0', '800x600x16'], { stdio: 'ignore' }); cp.spawnSync('sleep', ['1']);
// не root: иначе запрет доступа к папке не действует
fs.chmodSync(W, 0o777); cp.spawnSync('chown', ['-R', UID + ':' + UID, W]);
const env = { HOME: W, PATH: process.env.PATH, WINEPREFIX: W + '/p', WINEDEBUG: '-all', WINEDLLOVERRIDES: 'mscoree,mshtml=', DISPLAY: ':' + DN, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' };
const wine = (...a) => { const r = cp.spawnSync('wine', a, { env, uid: UID, gid: UID, cwd: W, timeout: 170000, encoding: 'utf8' }); return r; };
const run = (exe, ...a) => wine(exe, ...a).status;
const SH = c => cp.spawnSync('sh', ['-c', c], { uid: UID, gid: UID, encoding: 'utf8' }), q = s => "'" + String(s).replace(/'/g, "'\\''") + "'";
for (const [n, f] of [['old', OLD], ['new', NEW], ['qa', QA]]) fs.copyFileSync(f, W + '/' + n + '.exe');
const E = { old: W + '/old.exe', new: W + '/new.exe', qa: W + '/qa.exe' };
wine('wineboot', '-i');
const users = W + '/p/drive_c/users', U = path.join(users, fs.readdirSync(users).find(x => x !== 'Public')), P = U + '/AppData/Local/Programs/iLife Lite', D = U + '/AppData/Local/iLife Lite', R = D + '/WebView2/EBWebView/Default';
const K = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\kz.drakkkkon.ilifelite';
const files = (d, at = '') => { let r = []; let l; try { l = fs.readdirSync(d, { withFileTypes: true }); } catch { return r; } for (const e of l) { const p = path.join(d, e.name); if (e.isDirectory()) r = r.concat(files(p, at + e.name + '/')); else if (e.isFile()) r.push(at + e.name); else r.push(at + e.name + '@'); } return r.sort(); };
const tree = (d, skip) => { if (!fs.existsSync(d)) return 'нет'; const h = crypto.createHash('sha256'); for (const f of files(d)) { if (skip && skip.test(f)) continue; h.update(f + '\0'); if (!f.endsWith('@')) h.update(crypto.createHash('sha256').update(fs.readFileSync(path.join(d, f))).digest()); } return h.digest('hex').slice(0, 16); };
const own = /^(update-|мой файл|Uninstall\.exe$)/;            // служебные папки и чужой файл — отдельно; Uninstall.exe у каждой сборки свой
const ver = () => ((wine('reg', 'query', K, '/v', 'DisplayVersion').stdout || '').replace(/\r/g, '').match(/REG_SZ\s+(\S+)/) || [])[1] || '';
const ini = () => { try { const t = fs.readFileSync(D + '/update-diagnostics.ini').toString('utf16le'); return Object.fromEntries([...t.replace(/\r/g, '').matchAll(/^(\w+)=(.*)$/mg)].map(m => [m[1], m[2]])); } catch { return {}; } };
const left = () => fs.existsSync(P) ? fs.readdirSync(P).filter(x => x.startsWith('update-')).concat(['previous', 'reinstall'].flatMap(s => { try { return fs.readdirSync(D + '/' + s).filter(x => /(^new|\.new|new\.sha256|\.old|\.none)$/.test(x)).map(x => s + '/' + x); } catch { return []; } })) : [];
const w = (f, b) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, b); }, rnd = n => crypto.randomBytes(n), chown = () => cp.spawnSync('chown', ['-R', UID + ':' + UID, U]);
const flip = f => { const b = fs.readFileSync(f), i = Math.min(100, b.length - 1); b[i] ^= 255; fs.writeFileSync(f, b); };

// --- исходные состояния
run(E.new, '/S'); const FRESH = tree(P, own);
fs.rmSync(P, { recursive: true, force: true }); fs.rmSync(D, { recursive: true, force: true }); wine('reg', 'delete', K, '/f');
run(E.old, '/S'); const V0 = ver();
w(R + '/Local Storage/leveldb/000003.log', rnd(300000)); w(R + '/IndexedDB/https_drakkkkon.github.io_0.indexeddb.leveldb/000005.ldb', rnd(900000)); w(R + '/IndexedDB/https_drakkkkon.github.io_0.indexeddb.leveldb/пустой файл.log', ''); w(R + '/IndexedDB/вложенная папка/ещё одна/файл с пробелом.bin', rnd(5000)); w(R + '/Cookies', 'вход'); w(P + '/мой файл.txt', 'чужое'); chown();
const keep = W + '/keep'; fs.mkdirSync(keep); cp.spawnSync('cp', ['-a', P, keep + '/P']); cp.spawnSync('cp', ['-a', D, keep + '/D']); wine('reg', 'export', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall', 'C:\\keep.reg', '/y');
const BEFORE = tree(P, own), DATA = tree(D + '/WebView2');
const reset = (clean) => { SH('chmod -R u+rwX ' + q(U + '/AppData/Local')); fs.rmSync(P, { recursive: true, force: true }); fs.rmSync(D, { recursive: true, force: true }); if (!clean) cp.spawnSync('cp', ['-a', keep + '/P', P]); cp.spawnSync('cp', ['-a', keep + '/D', D]); if (clean) wine('reg', 'delete', K, '/f'); else wine('reg', 'add', K, '/v', 'DisplayVersion', '/d', V0, '/f'); };
const out = [];
// что лежит на самом деле
function truth() { const t = tree(P, own); return { prog: t === BEFORE ? 'прежняя' : t === FRESH ? '3.0.0' : fs.existsSync(P + '/iLifeLite.exe') ? 'смесь' : 'нет программы', ver: ver(), rec: tree(D + '/WebView2') === DATA }; }
function judge(code, t, clean, done) {
    const e = []; if (!t.rec) e.push('ЗАПИСИ ИЗМЕНИЛИСЬ');
    if (code === 0) { if (t.prog !== '3.0.0' || t.ver !== '3.0.0') e.push('код 0, а стоит: ' + t.prog + ', номер ' + t.ver); }
    else if (code === 3 || code === 4) { if (done && t.prog === '3.0.0' && t.ver === '3.0.0' && ini().installed === '3.0.0') { /* первая установка успела закончиться: «прежней» уже стала 3.0.0, и она цела */ } else if (clean ? t.prog !== 'нет программы' || t.ver : t.prog !== 'прежняя' || t.ver !== V0) e.push('код ' + code + ' («прежняя на месте»), а на деле: ' + t.prog + ', номер ' + (t.ver || '—')); }
    else if (code === 5) { if (!clean && t.prog === 'прежняя' && t.ver === V0) e.push('лишний код 5: прежняя цела'); const i = ini(); if (i.code !== '5') e.push('нет диагностики кода 5'); }
    else if (code !== 1 && code !== 2) e.push('неизвестный код ' + code);
    return e;
}
function note(id, name, code, extra = [], clean, done) { const t = truth(), e = judge(code, t, clean, done).concat(extra.filter(Boolean)), i = ini(); out.push({ id, name, code, fact: t.prog + (t.ver ? ' / ' + t.ver : ''), records: t.rec, ok: !e.length, errors: e, reason: i.reason, detail: i.detail, recordsState: i.records }); console.log((e.length ? 'СБОЙ ' : 'ok   ') + id + ' ' + name + ': код ' + code + ', на диске ' + t.prog + ' ' + t.ver + (e.length ? ' — ' + e.join('; ') : '')); return !e.length; }
const J = D + '/update-state', want = g => !only.length || only.includes(g);
module.exports = { W, E, P, D, R, U, run, wine, reset, note, out, truth, judge, tree, ver, ini, left, flip, w, want, J, STEP, SH, q, BEFORE, FRESH, DATA, V0, files, own, env, UID, keep, chown, fs, path, cp, finish() { wine('wineboot', '-k'); X.kill(); for (const l of cp.spawnSync('mount', { encoding: 'utf8' }).stdout.split('\n')) if (l.includes(W)) cp.spawnSync('umount', [l.split(' ')[2]]); const bad = out.filter(x => !x.ok).length; console.log('Итого ' + (out.length - bad) + ' из ' + out.length); if (JSONF) fs.writeFileSync(JSONF, JSON.stringify({ stand: 'Wine ' + (cp.spawnSync('wine', ['--version'], { encoding: 'utf8' }).stdout || '').trim() + ', Linux', total: out.length, passed: out.length - bad, results: out }, null, 1)); fs.rmSync(W, { recursive: true, force: true }); process.exitCode = bad ? 1 : 0; } };
if (require.main === module) require('./avarii-list.cjs')(module.exports);
