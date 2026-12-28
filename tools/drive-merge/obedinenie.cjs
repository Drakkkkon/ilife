'use strict';
// =====================================================================================================
// Будущее объединение двух папок iLife с Google Диска. Работает ТОЛЬКО с локальными копиями папок: в Google Диск не ходит, исходные папки не меняет и не удаляет.
//   node obedinenie.cjs opis <старая> <новая>                       — опись, сравнение, конфликты и предпросмотр; ничего не пишет
//   node obedinenie.cjs sobrat <старая> <новая> <результат>         — собирает третью папку, сверяет её, пишет ZHURNAL.json
//   node obedinenie.cjs vernut <результат>                          — убирает только то, что собрала эта программа
// Запись есть в обеих папках и отличается — берётся правка новее, вторая версия остаётся в KONFLIKTY.json. Равное время — решает человек, сборка не начинается.
// =====================================================================================================
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const LISTS = ['ideas', 'todos', 'prices', 'movies', 'gallery', 'videos', 'songs', 'scripts', 'dnd', 'musicfav', 'meds', 'chat', 'dayplan', 'extra', 'diary', 'trash'], DATA = 'ilife_data.json';
const sha = b => crypto.createHash('sha256').update(b).digest('hex'), walk = (d, at = '') => fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : 1).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name), at + e.name + '/') : e.isFile() ? [at + e.name] : []);
const canon = v => Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().filter(k => k !== 'updatedAt').map(k => [k, canon(v[k])])) : v, text = x => JSON.stringify(canon(x));
const mid = f => path.basename(f).split('__')[0];      // iLife называет вложения «номер__имя»
function inventory(dir) {
    const files = walk(dir), f = path.join(dir, DATA); if (!fs.existsSync(f)) throw Error('нет ' + DATA + ' в ' + dir); let data; try { data = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { throw Error('испорчен ' + f); } if (data.app !== 'ilife' || data.format !== 1) throw Error('незнакомый формат: ' + f);
    const rows = new Map(); for (const l of LISTS) for (const x of data[l] || []) { const k = l + '/' + x.id; if (rows.has(k)) throw Error('два раза записан номер ' + k); rows.set(k, x); }
    const media = new Map(files.filter(x => !/^ilife3?_data\.json$/.test(x) && !x.startsWith('Копии/')).map(x => { const b = fs.readFileSync(path.join(dir, x)); return [x, { size: b.length, sha: sha(b), mid: mid(x) }]; }));
    return { dir, data, rows, media, sum: sha(files.map(x => x + sha(fs.readFileSync(path.join(dir, x)))).join('\n')) };
}
function plan(oldDir, newDir) {
    const a = inventory(oldDir), b = inventory(newDir), P = { старая: a.dir, новая: b.dir, sums: [a.sum, b.sum], same: 0, onlyOld: [], onlyNew: [], changed: [], undecided: [], deleted: [], files: { same: 0, copyOld: [], copyNew: [], rename: [] }, missing: [], warnings: [] };
    const dead = k => { const [l, id] = [k.slice(0, k.indexOf('/')), k.slice(k.indexOf('/') + 1)]; return Number(((b.data.deleted || {})[l] || {})[id]) || 0; };
    for (const [k, x] of a.rows) { const y = b.rows.get(k); if (!y) { const d = dead(k); if (d && d >= (Number(x.updatedAt) || 0)) P.deleted.push(k); else P.onlyOld.push(k); continue; } if (text(x) === text(y)) { P.same++; continue; } const t = [Number(x.updatedAt) || 0, Number(y.updatedAt) || 0]; if (t[0] === t[1]) P.undecided.push({ key: k, old: x, new: y }); else P.changed.push({ key: k, take: t[1] > t[0] ? 'новая' : 'старая', old: x, new: y }); }
    for (const k of b.rows.keys()) if (!a.rows.has(k)) P.onlyNew.push(k);
    for (const [f, m] of a.media) { const n = b.media.get(f); if (!n) P.files.copyOld.push(f); else if (n.sha === m.sha) P.files.same++; else P.files.rename.push({ file: f, as: f.replace(/(\.[^./]+)?$/, ' (из старой папки)$1') }); } for (const f of b.media.keys()) if (!a.media.has(f)) P.files.copyNew.push(f);
    // вложения, на которые ссылаются записи, но которых нет ни в одной папке
    const have = new Set([...a.media.values(), ...b.media.values()].map(m => m.mid)), need = new Set(); for (const [k, x] of [...a.rows, ...b.rows]) { (x.files || []).forEach && (x.files || []).forEach(f => f && f.id && need.add(f.id)); if (/^(gallery|videos)\//.test(k)) need.add(String(x.id)); } P.missing = [...need].filter(x => !have.has(x)); if (P.missing.length) P.warnings.push('Файлов нет ни в одной папке: ' + P.missing.length + '. Объединение их не вернёт');
    return { P, a, b };
}
function preview({ P }) { return ['Записей одинаковых: ' + P.same, 'Добавится из старой: ' + P.onlyOld.length, 'Есть только в новой: ' + P.onlyNew.length, 'Отличаются, берётся более поздняя правка: ' + P.changed.length + ' (вторые версии сохраняются отдельно)', 'Удалены в новой позже последней правки, не возвращаются: ' + P.deleted.length, 'Требуют решения человека: ' + P.undecided.length, 'Файлов одинаковых: ' + P.files.same, 'Файлов добавится из старой: ' + P.files.copyOld.length, 'Одно имя, разное содержание, остаются оба: ' + P.files.rename.length, ...P.warnings]; }
function build(oldDir, newDir, out) {
    const r = plan(oldDir, newDir), { P, a, b } = r; if (P.undecided.length) throw Error('сначала решите вручную: ' + P.undecided.map(x => x.key).join(', ')); if (fs.existsSync(out)) throw Error('папка результата уже есть: ' + out); const inside = (x, y) => (path.resolve(x) + path.sep).startsWith(path.resolve(y) + path.sep); if (inside(out, oldDir) || inside(out, newDir)) throw Error('результат нельзя класть внутрь исходной папки');
    const tmp = out + '.sborka'; if (fs.existsSync(tmp)) throw Error('осталась незаконченная сборка: ' + tmp); fs.mkdirSync(tmp, { recursive: true });
    const put = (from, f, as = f) => { const to = path.join(tmp, as); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(path.join(from, f), to, fs.constants.COPYFILE_EXCL); };
    for (const f of b.media.keys()) put(newDir, f); for (const f of P.files.copyOld) put(oldDir, f); for (const x of P.files.rename) put(oldDir, x.file, x.as);
    const data = JSON.parse(JSON.stringify(b.data)), take = new Map(P.changed.filter(x => x.take === 'старая').map(x => [x.key, x.old])); for (const l of LISTS) { const add = P.onlyOld.filter(k => k.startsWith(l + '/')).map(k => a.rows.get(k)); if (data[l] || add.length) data[l] = (data[l] || []).map(x => take.get(l + '/' + x.id) || x).concat(add); }
    fs.writeFileSync(path.join(tmp, DATA), JSON.stringify(data)); fs.writeFileSync(path.join(tmp, 'KONFLIKTY.json'), JSON.stringify(P.changed, null, 1)); for (const [n, d] of [['staraya', oldDir], ['novaya', newDir]]) fs.cpSync(d, path.join(tmp, 'ISHODNYE', n), { recursive: true, errorOnExist: true, force: false });
    check(tmp, r); const list = walk(tmp).map(f => [f, sha(fs.readFileSync(path.join(tmp, f)))]); fs.writeFileSync(path.join(tmp, 'ZHURNAL.json'), JSON.stringify({ made: new Date().toISOString(), by: 'obedinenie.cjs', sources: P.sums, files: list }, null, 1)); fs.renameSync(tmp, out); if (inventory(oldDir).sum !== P.sums[0] || inventory(newDir).sum !== P.sums[1]) throw Error('исходные папки изменились во время сборки'); return r;
}
function check(dir, { P, a, b }) {
    const d = JSON.parse(fs.readFileSync(path.join(dir, DATA), 'utf8')), rows = new Map(); for (const l of LISTS) for (const x of d[l] || []) { if (rows.has(l + '/' + x.id)) throw Error('дубль ' + l + '/' + x.id); rows.set(l + '/' + x.id, x); }
    const late = new Map(P.changed.map(x => [x.key, x.take === 'старая' ? x.old : x.new])); for (const [k, x] of [...b.rows, ...a.rows]) { if (P.deleted.includes(k)) continue; const want = late.get(k) || b.rows.get(k) || a.rows.get(k); if (!rows.has(k) || text(rows.get(k)) !== text(want)) throw Error('запись потеряна или изменена: ' + k); } if (rows.size !== new Set([...a.rows.keys(), ...b.rows.keys()]).size - P.deleted.length) throw Error('лишние записи');
    const as = new Map(P.files.rename.map(x => [x.file, x.as])); for (const [f, m] of b.media) if (sha(fs.readFileSync(path.join(dir, f))) !== m.sha) throw Error('файл изменился: ' + f); for (const [f, m] of a.media) if (sha(fs.readFileSync(path.join(dir, as.get(f) || f))) !== m.sha) throw Error('файл изменился: ' + f);
}
function undo(out) { const j = JSON.parse(fs.readFileSync(path.join(out, 'ZHURNAL.json'), 'utf8')); if (j.by !== 'obedinenie.cjs') throw Error('это не результат объединения'); const mine = new Set(j.files.map(x => x[0]).concat('ZHURNAL.json')), odd = walk(out).filter(f => !mine.has(f) || f !== 'ZHURNAL.json' && sha(fs.readFileSync(path.join(out, f))) !== j.files.find(x => x[0] === f)[1]); if (odd.length) throw Error('после сборки изменены или добавлены файлы, ничего не удалено: ' + odd.slice(0, 5).join(', ')); fs.rmSync(out, { recursive: true }); }
module.exports = { inventory, plan, preview, build, undo };
if (require.main === module) { const [cmd, a, b, c] = process.argv.slice(2); try { if (cmd === 'opis') console.log(preview(plan(a, b)).join('\n')); else if (cmd === 'sobrat') { console.log(preview(build(a, b, c)).join('\n')); console.log('Собрано и сверено: ' + c); } else if (cmd === 'vernut') { undo(a); console.log('Собранная папка убрана, исходные не тронуты'); } else throw Error('команды: opis, sobrat, vernut'); } catch (e) { console.error('СТОП: ' + e.message); process.exit(1); } }
