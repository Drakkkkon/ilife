'use strict';
// =====================================================================================================
// iLife — выпуск. Единственный источник номера версии: поле version в package.json.
//   node tools/release.cjs sync             — проставить номер в приложении, воркере, оболочке Windows и Android
//   node tools/release.cjs check            — проверить, что везде один номер и в CHANGELOG.md есть описание
//   node tools/release.cjs stage <папка>    — положить файлы iLife рядом с собранной оболочкой (site/ilife)
//   node tools/release.cjs manifest <setup.exe> [папка] — update.json, SHA256SUMS.txt и notes.md по готовому установщику
// Публикует не этот скрипт, а владелец: GitHub Actions делает только черновик.
// =====================================================================================================
const fs = require('fs'), path = require('path'), crypto = require('crypto'), root = path.resolve(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8'), version = JSON.parse(read('package.json')).version, die = t => { console.error('ОШИБКА: ' + t); process.exit(1); };
if (!/^\d{1,3}\.\d{1,2}\.\d{1,2}$/.test(version || '')) die('в package.json нужен номер вида 3.0.0');
const [a, b, c] = version.split('.').map(Number), code = a * 10000 + b * 100 + c, REPO = 'Drakkkkon/ilife';
// файл, что искать (в скобках — прежнее значение), что должно стоять
const PLACES = [
    ['src/js/core.js', /(const APP_VERSION = ')([^']+)(')/, version], ['src/sw.js', /(const CACHE = 'ilife-v)([^']+)(')/, version],
    ['windows-lite/ILifeLite.csproj', /(<Version>)([^<]+)(<\/Version>)/, version], ['windows-lite/ILifeLite.csproj', /(<FileVersion>)([^<]+)(<\/FileVersion>)/, version + '.0'],
    ['android/AndroidManifest.xml', /(android:versionName=")([^"]+)(")/, version], ['android/AndroidManifest.xml', /(android:versionCode=")([^"]+)(")/, String(code)],
];
const setupName = 'iLife_Desktop_Setup_v' + version + '.exe', setupUrl = 'https://github.com/' + REPO + '/releases/download/v' + version + '/' + setupName;
function notes() { const m = read('CHANGELOG.md').split(/^## /m).find(x => x.startsWith(version + ' ') || x.startsWith(version + '\n')); return m ? m.slice(m.indexOf('\n') + 1).trim() : ''; }
const short = t => { let out = ''; for (const l of t.split('\n').filter(x => /^- /.test(x)).map(x => '• ' + x.slice(2).replace(/\*\*/g, '').trim())) { if (out.length + l.length > 900) break; out += (out ? '\n' : '') + l; } return out; };   // показывается в окне обновления целыми строками
function verify(file, m) { const buf = fs.readFileSync(file); return buf.length === m.size && crypto.createHash('sha256').update(buf).digest('hex') === m.sha256; }
const [cmd, arg, dir] = process.argv.slice(2);
if (cmd === 'sync') { for (const [f, re, v] of PLACES) { const s = read(f); if (!re.test(s)) die(f + ': место для номера не найдено'); fs.writeFileSync(path.join(root, f), s.replace(re, (m, x, y, z) => x + v + z)); } console.log('Номер ' + version + ' (Android ' + code + ') проставлен. Теперь node build.cjs'); }
else if (cmd === 'check') {
    const bad = []; for (const [f, re, v] of PLACES) { const m = read(f).match(re); if (!m || m[2] !== v) bad.push(f + ': ' + (m ? m[2] : 'нет') + ', нужно ' + v); }
    if (!read('js/core.js').includes(version)) bad.push('js/core.js: сборка устарела, запустите node build.cjs'); if (!short(notes())) bad.push('CHANGELOG.md: нет описания версии ' + version); if (!read('index.html').includes(version)) bad.push('index.html: нет записи в журнале изменений');
    const tag = process.env.GITHUB_REF_TYPE === 'tag' ? process.env.GITHUB_REF_NAME : ''; if (tag && tag !== 'v' + version) bad.push('метка ' + tag + ' не равна v' + version); if (bad.length) die('номера расходятся\n  ' + bad.join('\n  ')); console.log(version);
} else if (cmd === 'stage') {
    if (!arg) die('укажите папку программы'); const to = path.join(path.resolve(arg), 'site', 'ilife'); fs.rmSync(path.join(path.resolve(arg), 'site'), { recursive: true, force: true }); fs.mkdirSync(to, { recursive: true });
    for (const f of ['index.html', 'manifest.webmanifest', 'favicon.ico', 'sw.js', 'js', 'css', 'images', 'comics', 'assets']) { if (!fs.existsSync(path.join(root, f))) die('нет ' + f); fs.cpSync(path.join(root, f), path.join(to, f), { recursive: true }); }
    if (!fs.existsSync(path.join(to, 'js', 'config.js'))) die('нет js/config.js: без него не работают вход Google и Диск'); fs.writeFileSync(path.join(to, '..', 'version.txt'), version + '\n');
    // номер один у всех кандидатов 3.0.0: по этому файлу видно, какая сборка стоит
    fs.writeFileSync(path.join(to, '..', 'build.json'), JSON.stringify({ version, candidate: JSON.parse(read('package.json')).candidate, commit: process.env.GITHUB_SHA || '' }) + '\n'); console.log('Файлы iLife ' + version + ' → ' + to);
} else if (cmd === 'manifest') {
    if (!arg || !fs.existsSync(arg)) die('нет установщика'); if (path.basename(arg) !== setupName) die('имя файла должно быть ' + setupName); const buf = fs.readFileSync(arg), out = path.resolve(dir || path.dirname(arg)); if (buf.length < 1e6 || buf.length > 2e8) die('подозрительный размер установщика: ' + buf.length); if (buf.toString('latin1', 0, 2) !== 'MZ') die('это не программа Windows');
    const m = { version, url: setupUrl, sha256: crypto.createHash('sha256').update(buf).digest('hex'), size: buf.length, notes: short(notes()) }; if (!m.notes) die('в CHANGELOG.md нет описания версии ' + version);
    fs.writeFileSync(path.join(out, 'update.json'), JSON.stringify(m, null, 2) + '\n'); if (!verify(arg, JSON.parse(fs.readFileSync(path.join(out, 'update.json'), 'utf8')))) die('манифест не совпал с файлом');
    fs.writeFileSync(path.join(out, 'notes.md'), notes() + '\n\nSHA-256 установщика: `' + m.sha256 + '`\n'); fs.writeFileSync(path.join(out, 'SHA256SUMS.txt'), [setupName, 'update.json'].map(f => crypto.createHash('sha256').update(f === setupName ? buf : fs.readFileSync(path.join(out, f))).digest('hex') + '  ' + f).join('\n') + '\n'); console.log(JSON.stringify(m, null, 2));
} else die('команды: sync, check, stage, manifest');
module.exports = { version, setupName };
