'use strict';
// Мастер установки: из папки dist/win-unpacked (её делает electron-builder --win dir) собирает dist/iLife_Setup_vX.Y.Z.exe.
// Нужен makensis: на Linux/macOS берётся из кеша electron-builder (после первого запуска electron-builder), на Windows — установленный NSIS.
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const root = __dirname, dist = path.join(root, 'dist');
const version = require('./package.json').version;
const out = path.join(dist, 'iLife_Setup_v' + version + '.exe');
// dxcompiler.dll (26 МБ) нужен только для WebGPU, которым iLife не пользуется; без него установщик заметно меньше лимита GitHub (100 МБ на файл)
['dxcompiler.dll', 'dxil.dll'].forEach(f => fs.rmSync(path.join(dist, 'win-unpacked', f), { force: true }));
let nsisDir = process.env.NSISDIR || '';
if (!nsisDir) {
    const base = path.join(os.homedir(), '.cache', 'electron-builder', 'nsis-3.0.4.1');
    if (fs.existsSync(base)) { const d = fs.readdirSync(base).find(x => fs.existsSync(path.join(base, x, 'Include', 'MUI2.nsh'))); if (d) nsisDir = path.join(base, d); }
}
let exe = 'makensis';
if (nsisDir && process.platform === 'linux') exe = path.join(nsisDir, 'linux', 'makensis');
if (nsisDir && process.platform === 'darwin') exe = path.join(nsisDir, 'mac', 'makensis');
const env = Object.assign({}, process.env, nsisDir ? { NSISDIR: nsisDir } : {});
const r = cp.spawnSync(exe, ['-V2', '-INPUTCHARSET', 'UTF8', '-DVERSION=' + version, '-DOUT=' + out, '-DSRC=' + path.join(dist, 'win-unpacked'), path.join(root, 'installer.nsi')], { cwd: root, env, stdio: 'inherit' });
if (r.status !== 0) { console.error('makensis не справился (код ' + r.status + ')'); process.exit(1); }
console.log('Готово: ' + out + ' (' + (fs.statSync(out).size / 1048576).toFixed(1) + ' МБ)');
