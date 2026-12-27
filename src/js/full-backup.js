'use strict';
// =====================================================================================================
// iLife 3.0 — ПОЛНАЯ КОПИЯ: все записи и все вложения (фото, аудио, видео, обложки, чеки) в обычных ZIP-файлах.
// Архив собирается из ссылок на файлы, поэтому большая медиатека не читается в память целиком. Копию можно открыть любым
// архиватором. Перед восстановлением проверяется каждый файл; пока проверка не прошла, на устройстве ничего не меняется.
// =====================================================================================================
const FB_FMT = 'iLife-full';
const fbVolume = () => nativeFileBridge() ? 45e6 : 1900e6;   // приложение Android принимает файл целиком через память
const fbName = id => encodeURIComponent(id).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16));
async function fbCollect(limit) {
    const data = await ILBackup.seal(ILBackup.collect()), files = [], missing = [], big = []; let total = 0;
    for (const id of await BlobDB.ids()) {
        const r = await BlobDB.get(id); if (!r) continue; const meta = { id: r.id, name: r.name || '', type: r.type || '', size: r.size || 0 }, n = fbName(id);
        if (r.blob && r.blob.size <= limit * .97) { files.push({ ...meta, path: 'files/' + n, blob: r.blob }); total += r.blob.size; } else if (r.blob) big.push(meta); else missing.push(meta);
        if (r.thumb) { files.push({ ...meta, thumb: true, thumbType: r.thumb.type || '', path: 'thumbs/' + n, blob: r.thumb }); total += r.thumb.size; }
    }
    return { data, files, missing, big, total };
}
async function fbBuild(onStep, limitOver) {
    const limit = limitOver || fbVolume(), c = await fbCollect(limit), json = new Blob([JSON.stringify(c.data)], { type: 'application/json' }), set = uid('set'), parts = [[]]; let room = limit - json.size - 200000;
    for (const f of c.files) { if (f.blob.size + 400 > room) { parts.push([]); room = limit - 200000; } parts[parts.length - 1].push(f); room -= f.blob.size + 400; }
    const strip = f => { const { blob, ...m } = f; return m; }, out = [], sum = json.size + c.total; let done = 0;
    for (let i = 0; i < parts.length; i++) {
        const man = { app: FB_FMT, v: 1, set, part: i + 1, parts: parts.length, version: APP_VERSION, createdAt: new Date().toISOString(), counts: ILBackup.counts(c.data), files: parts[i].map(strip), ...(i ? {} : { missing: c.missing.map(m => m.id), big: c.big }) };
        const blob = await ILLife.zip([{ name: 'manifest.json', blob: new Blob([JSON.stringify(man)]) }, ...(i ? [] : [{ name: 'ilife_data.json', blob: json }]), ...parts[i].map(f => ({ name: f.path, blob: f.blob }))], n => { done += n; if (onStep && onStep(Math.min(1, done / sum)) === false) throw Error('stop'); });
        out.push({ name: stampName('полная_копия' + (parts.length > 1 ? '_часть' + (i + 1) + 'из' + parts.length : ''), 'zip'), blob });
    }
    return { out, missing: c.missing, big: c.big, files: c.files.filter(f => !f.thumb).length, size: out.reduce((n, x) => n + x.blob.size, 0) };
}
async function fbSave() {
    if (!(await lkAsk())) return; const ctl = aiBusySheet('Собираю полную копию');
    try {
        const r = await fbBuild(k => { ctl.set('Готово ' + Math.round(k * 100) + ' %', k); return !ctl.stop; }); ctl.close(); await new Promise(x => setTimeout(x, 240));
        const given = new Set(), node = document.createElement('div'); node.innerHTML = '<p>Файлов во вложениях: <b>' + r.files + '</b>, размер копии: <b>' + fmtBytes(r.size) + '</b>.</p>' + (r.missing.length ? '<div class="im-warn">' + ic('info') + '<div>На этом устройстве нет оригиналов: ' + r.missing.length + '. Они лежат на Google Диске, в копию вошли только превью.</div></div>' : '') + (r.big.length ? '<div class="im-warn">' + ic('warning') + '<div>Слишком большие для сохранения из приложения и не вошли: ' + esc(r.big.slice(0, 5).map(b => b.name || b.id).join(', ')) + (r.big.length > 5 ? ' и ещё ' + (r.big.length - 5) : '') + '. Сделайте копию на компьютере.</div></div>' : '') + '<p class="hint">Копия не зашифрована: в ней дневник, лекарства и финансы. Храните её там, где к ней нет доступа у других.' + (r.out.length > 1 ? ' Для восстановления нужны все части.' : '') + '</p>' + r.out.map((x, i) => '<button type="button" class="im-line-btn" data-k="' + i + '"><span>' + esc(x.name) + '<small>' + fmtBytes(x.blob.size) + '</small></span>' + ic('download') + '</button>').join('');
        node.addEventListener('click', async e => { const b = e.target.closest('[data-k]'); if (!b) return; const x = r.out[+b.dataset.k]; b.disabled = true; try { const res = await deliverFile(x.blob, x.name); if (res === 'unsupported') toast('Здесь сохранить файл нельзя, откройте iLife в браузере'); else { $('small', b).textContent = fmtBytes(x.blob.size) + ' · передан'; LS.set('backup_at', Date.now()); LS.set('full_backup_at', Date.now()); renderStorageInfo(); given.add(b.dataset.k); if (ilCloudHold && given.size === r.out.length) ILBackup.holdCheck(true); } } catch (z) { toast('Не удалось сохранить файл'); } b.disabled = false; });
        openSheet({ title: 'Полная копия готова', node, actions: [{ label: 'Закрыть' }] });
    } catch (e) { ctl.close(); if (e.message !== 'stop') { console.error(e); toast('Копия не собрана: ' + e.message, { ms: 7000 }); } }
}
// Проверяет все части и каждый файл. Бросает понятную ошибку; данные устройства не трогает
async function fbCheck(blobs, onStep) {
    const parts = []; for (const b of blobs) { const z = await ILLife.unzip(b), m = z.get('manifest.json'); if (!m || !(await ILLife.checkEntry(m))) throw Error('Это не полная копия iLife'); const man = JSON.parse(await m.blob().text()); if (man.app !== FB_FMT || man.v > 1) throw Error(man.v > 1 ? 'Копия сделана более новой версией iLife' : 'Это не полная копия iLife'); parts.push({ z, man }); }
    const first = parts[0].man; if (parts.some(p => p.man.set !== first.set)) throw Error('Выбраны части разных копий'); const nums = new Set(parts.map(p => p.man.part)), lost = Array.from({ length: first.parts }, (_, i) => i + 1).filter(n => !nums.has(n)); if (lost.length) throw Error('Не хватает частей: ' + lost.join(', ') + ' из ' + first.parts); if (nums.size !== parts.length) throw Error('Одна часть выбрана дважды');
    parts.sort((a, b) => a.man.part - b.man.part); const sum = blobs.reduce((n, b) => n + b.size, 0); let done = 0; for (const p of parts) { for (const f of p.man.files) if (!p.z.has(f.path)) throw Error('В части ' + p.man.part + ' нет файла «' + (f.name || f.id) + '»'); for (const e of p.z.values()) if (!(await ILLife.checkEntry(e, n => { done += n; if (onStep && onStep(Math.min(1, done / sum)) === false) throw Error('stop'); }))) throw Error('Повреждён файл в части ' + p.man.part + '. Копия не применена'); }
    const j = parts[0].z.get('ilife_data.json'); if (!j) throw Error('В копии нет записей'); const data = JSON.parse(await j.blob().text()), chk = await ILBackup.check(data); if (!chk.ok) throw Error(chk.why); return { parts, data, counts: chk.counts, man: parts[0].man };
}
async function fbApply(c, onStep) {
    const list = c.parts.flatMap(p => p.man.files.map(f => ({ f, e: p.z.get(f.path) }))), by = new Map(); list.forEach(({ f, e }) => { const o = by.get(f.id) || { meta: f }; o[f.thumb ? 'thumb' : 'full'] = { f, e }; by.set(f.id, o); });
    await ILBackup.snapshot('restore'); let n = 0;   // снимок нынешних записей; если не получился, восстановление не начинается
    // сначала все файлы, потом записи: при обрыве останутся прежние записи и лишние файлы, а не записи без файлов
    for (const [id, o] of by) { const was = await BlobDB.get(id), blob = o.full ? new Blob([await o.full.e.blob().arrayBuffer()], { type: o.full.f.type }) : was && was.blob || null, thumb = o.thumb ? new Blob([await o.thumb.e.blob().arrayBuffer()], { type: o.thumb.f.thumbType }) : was && was.thumb || null; BlobDB.revoke(id); await BlobDB.put({ id, name: o.meta.name, type: o.meta.type, size: o.meta.size, blob, thumb }); if (onStep) onStep(++n / by.size); }
    // контрольная сумма уже проверена в fbCheck; служебные отметки её изменили бы
    if (!await restoreObject({ ...c.data, integrity: undefined, noMedia: true, confirmed: true })) throw Error('записи не заменены, прежние остались на месте');
    return true;
}
async function fbRestore(files) {
    if (!(await lkAsk())) return; const ctl = aiBusySheet('Проверяю копию'); let c;
    try { c = await fbCheck(files, k => { ctl.set('Проверено ' + Math.round(k * 100) + ' %', k); return !ctl.stop; }); ctl.close(); } catch (e) { ctl.close(); if (e.message !== 'stop') toast(e.message, { ms: 8000 }); return; }
    const n = c.parts.flatMap(p => p.man.files).filter(f => !f.thumb), need = n.reduce((a, f) => a + f.size, 0); try { const s = await navigator.storage.estimate(); if (s.quota && s.quota - s.usage < need * 1.05) { toast('На устройстве не хватит места: нужно ' + fmtBytes(need), { ms: 8000 }); return; } } catch (e) {}
    await new Promise(x => setTimeout(x, 240)); if (!await confirmSheet('Восстановить полную копию?', 'Копия от ' + fmtDateTime(Date.parse(c.man.createdAt)) + ', записей: ' + Object.values(c.counts).reduce((a, b) => a + b, 0) + ', файлов: ' + n.length + '. Записи на этом устройстве будут заменены. Нынешние останутся в снимке «перед восстановлением».', 'Заменить', true)) return;
    await new Promise(x => setTimeout(x, 240)); const ct = aiBusySheet('Восстанавливаю'); try { await fbApply(c, k => ct.set('Файлы: ' + Math.round(k * 100) + ' %', k)); ct.close(); } catch (e) { ct.close(); console.error(e); toast(e.name === 'QuotaExceededError' ? 'Место закончилось. Записи не изменены' : 'Восстановить не удалось: ' + e.message, { ms: 8000 }); }
}
function initFullBackup() { const b = $('#full-backup'); if (!b) return; b.addEventListener('click', fbSave); const inp = $('#full-file'); $('#full-restore').addEventListener('click', () => { inp.value = ''; inp.click(); }); inp.addEventListener('change', () => { if (inp.files.length) fbRestore([...inp.files]); }); }
