'use strict';
// Мастер установки лёгкой версии: из папки вывода dotnet publish (по умолчанию out/) собирает dist/iLife_Desktop_Setup_vX.Y.Z.exe.
// Сборка: dotnet publish -c Release -o out; затем node make-installer.cjs [папка] — (на Linux нужен .NET SDK 8 и makensis из кеша electron-builder).
// Нужен makensis: на Linux/macOS берётся из кеша electron-builder (после первого запуска electron-builder), на Windows — установленный NSIS.
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), cp = require('child_process');
const root = __dirname, dist = path.join(root, 'dist');
const version = (fs.readFileSync(path.join(root, 'ILifeLite.csproj'), 'utf8').match(/<Version>([^<]+)<\/Version>/) || [])[1];
// проверочная 3.0: node make-installer.cjs <папка с site/> --test 3.0.0-rc.1
const testAt = process.argv.indexOf('--test'), test = testAt > 0 ? process.argv[testAt + 1] : '';
const srcArg = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, 'out');
const qa = process.argv.includes('--qa');   // установщик с вызываемыми отказами: только для tools/shell-test/setup.sh, никому не передавать
const out = path.join(dist, qa ? 'QA_ne_dlya_vypuska.exe' : test ? 'iLife_3.0_Test_Setup_v' + test + '.exe' : 'iLife_Desktop_Setup_v' + version + '.exe');
fs.mkdirSync(dist, { recursive: true });
// в папку программы идёт только нужное: без WPF-библиотеки (iLife Lite на WinForms)
const stage = path.join(dist, 'stage'); fs.rmSync(stage, { recursive: true, force: true });
fs.cpSync(srcArg, stage, { recursive: true });
for (const f of fs.readdirSync(stage)) if (/\.(xml|pdb)$|Wpf\.dll$/i.test(f)) fs.rmSync(path.join(stage, f), { force: true });
if (!fs.existsSync(path.join(stage, 'site', 'ilife', 'index.html'))) { console.error('Нет папки site/ilife: сначала node tools/release.cjs stage <папка программы>'); process.exit(1); }
if (test) fs.writeFileSync(path.join(stage, 'test.flag'), test); else fs.rmSync(path.join(stage, 'test.flag'), { force: true });
// Состав: установщик сверяет SHA-256 каждого файла после распаковки и после замены, а список верхнего уровня должен совпадать с NewItems в installer.nsi
const nsi = fs.readFileSync(path.join(root, 'installer.nsi'), 'utf8'), part = nsi.slice(nsi.indexOf('!macro NewItems DO'), nsi.indexOf('!macro OldItems DO'));
const known = [...part.matchAll(/\$\{DO\} "([^"]+)"/g)].map(m => m[1].replace('${EXE}', 'iLifeLite.exe')).filter(x => test || x !== 'test.flag'), have = fs.readdirSync(stage).concat('icon.ico', 'Uninstall.exe');
const odd = known.filter(x => !have.includes(x)).concat(have.filter(x => !known.includes(x)));
if (odd.length) { console.error('Состав программы не совпал со списком NewItems в installer.nsi: ' + odd.join(', ')); process.exit(1); }
let files = 0, bytes = 0; const sums = [];
const add = (p, name) => { const b = fs.readFileSync(p); files++; bytes += b.length; sums.push(crypto.createHash('sha256').update(b).digest('hex') + ' *program\\' + name); };
(function walk(d, at) { for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : 1)) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p, at + e.name + '\\'); else add(p, at + e.name); } })(stage, '');
add(path.join(root, 'build', 'icon.ico'), 'icon.ico');
// список сумм в том же виде, в каком установщик пишет свои: UTF-16 с меткой, последняя строка — число файлов (sums.nsh)
const list = path.join(dist, 'setup.sha256'); fs.writeFileSync(list, '\ufeff' + ['#sha256', ...sums, '#end ' + sums.length, ''].join('\r\n'), 'utf16le');
let nsisDir = process.env.NSISDIR || '';
if (!nsisDir) delete process.env.NSISDIR;   // пустая переменная сбивает makensis
if (!nsisDir) {
    const base = path.join(os.homedir(), '.cache', 'electron-builder', 'nsis-3.0.4.1');
    if (fs.existsSync(base)) { const d = fs.readdirSync(base).find(x => fs.existsSync(path.join(base, x, 'Include', 'MUI2.nsh'))); if (d) nsisDir = path.join(base, d); }
}
let exe = process.platform === 'win32' && nsisDir ? path.join(nsisDir,'makensis.exe') : 'makensis';
if (nsisDir && process.platform === 'linux') exe = path.join(nsisDir, 'linux', 'makensis');
if (nsisDir && process.platform === 'darwin') exe = path.join(nsisDir, 'mac', 'makensis');
const env = Object.assign({}, process.env, process.platform === 'win32' ? {} : { LC_ALL: 'C.UTF-8' },   // без UTF-8 makensis падает на русских именах файлов
    nsisDir ? { NSISDIR: nsisDir } : {});
const flag = process.platform === 'win32' ? '/' : '-';
const r = cp.spawnSync(exe, [flag+'V2', flag+'INPUTCHARSET', 'UTF8', flag+'DVERSION=' + (test || version), flag+'DFILEVER=' + version + '.0', ...(test ? [flag+'DTEST'] : []), ...(qa ? [flag+'DQA'] : []), flag+'DFILES=' + files, flag+'DBYTES=' + bytes, flag+'DSUMS=' + list, flag+'DNEWMB=' + Math.ceil(bytes / 1048576 + 2), flag+'DOUT=' + out, flag+'DSRC=' + stage, path.join(root, 'installer.nsi')], { cwd: root, env, stdio: 'inherit' });
if (r.status !== 0) { console.error('makensis не справился (код ' + r.status + ')'); process.exit(1); }
console.log('Готово: ' + out + ' (' + (fs.statSync(out).size / 1048576).toFixed(1) + ' МБ)');
