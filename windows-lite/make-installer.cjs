'use strict';
// Мастер установки лёгкой версии: из папки вывода dotnet publish (по умолчанию out/) собирает dist/iLife_Desktop_Setup_vX.Y.Z.exe.
// Сборка: dotnet publish -c Release -o out; затем node make-installer.cjs [папка] — (на Linux нужен .NET SDK 8 и makensis из кеша electron-builder).
// Нужен makensis: на Linux/macOS берётся из кеша electron-builder (после первого запуска electron-builder), на Windows — установленный NSIS.
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const root = __dirname, dist = path.join(root, 'dist');
const version = (fs.readFileSync(path.join(root, 'ILifeLite.csproj'), 'utf8').match(/<Version>([^<]+)<\/Version>/) || [])[1];
const srcArg = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, 'out');
const out = path.join(dist, 'iLife_Desktop_Setup_v' + version + '.exe');
fs.mkdirSync(dist, { recursive: true });
// в папку программы идёт только нужное: без WPF-библиотеки (iLife Lite на WinForms)
const stage = path.join(dist, 'stage'); fs.rmSync(stage, { recursive: true, force: true });
fs.cpSync(srcArg, stage, { recursive: true });
fs.rmSync(path.join(stage, 'Microsoft.Web.WebView2.Wpf.dll'), { force: true });
let nsisDir = process.env.NSISDIR || '';
if (!nsisDir) {
    const base = path.join(os.homedir(), '.cache', 'electron-builder', 'nsis-3.0.4.1');
    if (fs.existsSync(base)) { const d = fs.readdirSync(base).find(x => fs.existsSync(path.join(base, x, 'Include', 'MUI2.nsh'))); if (d) nsisDir = path.join(base, d); }
}
let exe = process.platform === 'win32' && nsisDir ? path.join(nsisDir,'makensis.exe') : 'makensis';
if (nsisDir && process.platform === 'linux') exe = path.join(nsisDir, 'linux', 'makensis');
if (nsisDir && process.platform === 'darwin') exe = path.join(nsisDir, 'mac', 'makensis');
const env = Object.assign({}, process.env, nsisDir ? { NSISDIR: nsisDir } : {});
const flag = process.platform === 'win32' ? '/' : '-';
const r = cp.spawnSync(exe, [flag+'V2', flag+'INPUTCHARSET', 'UTF8', flag+'DVERSION=' + version, flag+'DOUT=' + out, flag+'DSRC=' + stage, path.join(root, 'installer.nsi')], { cwd: root, env, stdio: 'inherit' });
if (r.status !== 0) { console.error('makensis не справился (код ' + r.status + ')'); process.exit(1); }
console.log('Готово: ' + out + ' (' + (fs.statSync(out).size / 1048576).toFixed(1) + ' МБ)');
