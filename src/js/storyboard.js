'use strict';
// =====================================================================================================
// iLife 2.15.0 — РАСКАДРОВКА К СЦЕНАРИЮ: ИИ рисует черновые кадры-зарисовки по описанию (вкладка «Раскадровка» на странице «Сценарии»).
//
// Что хранится. В записи сценария: s.sb = { o: последние выбранные параметры, seed, frames[] }, кадр:
//   { id, sc: id сцены (строка «ИНТ. …») или '', t: описание, st: стиль, o: параметры кадра, img: id картинки в IndexedDB (BlobDB) или '', eng: движок, at: время }
// Сами картинки лежат в BlobDB (как фото и вложения) на этом устройстве; описания кадров переезжают на другие устройства вместе со сценарием.
//
// Движки (сменные, выбираются в «Настройки → Рисунки раскадровки»):
//   cf     — Cloudflare Workers AI через ваш маленький «мост» (Worker): бесплатно ~170 картинок в день, FLUX.1 schnell;
//   horde  — AI Horde (aihorde.net): бесплатно, очередь добровольцев, ключ по умолчанию анонимный;
//   gemini — Google Gemini (платно, свой ключ);  openai — OpenAI Images (платно, свой ключ);
//   forge  — Stable Diffusion WebUI Forge на ПК (адрес в этой же сети или 127.0.0.1);
//   phone  — Local Dream на телефоне (его собственный HTTP-сервер, порт 8081);
//   ollama — заготовка на будущее (картинки в Ollama пока есть только на macOS).
// Все запросы идут прямо с устройства к выбранному сервису; ключи лежат только в памяти этого устройства (ключ ilife_sb_cfg).
// =====================================================================================================

// Значки, которых нет в общем наборе
if (window.ICONS) {
    Object.assign(window.ICONS, {
        menu: '<path d="M3 18h18v-2H3zm0-5h18v-2H3zm0-7v2h18V6z"/>',
        view_module: '<path d="M4 5v13h17V5zm4 11H6V7h2zm5 0h-3V7h3zm6 0h-4V7h4z"/>'
    });
}

const SB_STYLES = [
    { k: 'pencil', n: 'Карандаш', p: 'rough pencil storyboard sketch, loose graphite lines, light cross-hatching, white paper, monochrome' },
    { k: 'ink', n: 'Тушь', p: 'black ink storyboard drawing, bold confident contour lines, flat black shadows, white paper' },
    { k: 'marker', n: 'Маркер', p: 'storyboard marker sketch, grey marker shading with a few colored accents, quick strokes' },
    { k: 'water', n: 'Акварель', p: 'loose watercolor storyboard sketch, soft washes over light pencil lines, muted colors' }
];
const SB_SHOT = [
    { k: 'wide', n: 'Общий', p: 'wide establishing shot, the whole place visible, small figures' },
    { k: 'medium', n: 'Средний', p: 'medium shot, figure shown from the waist up' },
    { k: 'close', n: 'Крупный', p: 'close-up shot, face and shoulders fill the frame' },
    { k: 'detail', n: 'Деталь', p: 'extreme close-up on a single detail or object' }
];
const SB_HERO = [
    { k: 'none', n: 'Не важно', p: '' },
    { k: 'front', n: 'Анфас', p: 'person facing the camera, front view' },
    { k: 'profile', n: 'Профиль', p: 'person seen in side profile' },
    { k: 'three', n: 'Три четверти', p: 'person in three-quarter view' },
    { k: 'back', n: 'Со спины', p: 'person seen from behind, back to the camera' },
    { k: 'shoulder', n: 'Через плечо', p: 'over-the-shoulder shot, the foreground shoulder and head of one person in the frame edge' }
];
const SB_CAM = [
    { k: 'eye', n: 'Обычный', p: 'camera at eye level' },
    { k: 'low', n: 'Снизу', p: 'low angle shot looking up' },
    { k: 'high', n: 'Сверху', p: 'high angle shot looking down' },
    { k: 'dutch', n: 'Голландский', p: 'dutch angle, tilted horizon' }
];
const SB_LIGHT = [
    { k: 'day', n: 'День', p: 'daylight' },
    { k: 'dusk', n: 'Закат', p: 'golden hour, long shadows, warm light' },
    { k: 'night', n: 'Ночь', p: 'night scene, deep shadows, a single light source' },
    { k: 'rain', n: 'Дождь', p: 'rainy overcast weather, wet surfaces' }
];
const SB_RATIO = [
    { k: '16:9', n: '16:9', ar: 16 / 9, w: 704, h: 384, oa: '16:9', oai: '1536x1024' },
    { k: '2.39', n: '2.39:1', ar: 2.39, w: 768, h: 320, oa: '21:9', oai: '1536x1024' },
    { k: '4:3', n: '4:3', ar: 4 / 3, w: 640, h: 512, oa: '4:3', oai: '1536x1024' },
    { k: '9:16', n: '9:16', ar: 9 / 16, w: 384, h: 704, oa: '9:16', oai: '1024x1536' }
];
const SB_OPTS = [   // порядок в панели; l — подпись; list — варианты
    { k: 'st', l: 'Стиль зарисовки', list: SB_STYLES },
    { k: 'shot', l: 'Крупность', list: SB_SHOT },
    { k: 'hero', l: 'Человек в кадре', list: SB_HERO },
    { k: 'cam', l: 'Угол камеры', list: SB_CAM },
    { k: 'light', l: 'Свет и погода', list: SB_LIGHT },
    { k: 'ratio', l: 'Формат кадра', list: SB_RATIO }
];
const SB_DEF = { st: 'pencil', shot: 'medium', hero: 'none', cam: 'eye', light: 'day', ratio: '16:9', keep: false, n: 1 };

const SB_ENGINES = [
    { id: 'cf', n: 'Cloudflare — бесплатно', d: 'FLUX.1 schnell через ваш мост, около 170 картинок в день', cloud: true },
    { id: 'horde', n: 'AI Horde — бесплатно', d: 'Очередь добровольцев, быстро или не очень; описание видят чужие компьютеры', cloud: true },
    { id: 'gemini', n: 'Google Gemini — платно', d: 'Картинки по описанию, нужен платный ключ', cloud: true },
    { id: 'openai', n: 'OpenAI — платно', d: 'Картинки по описанию, нужен платный ключ', cloud: true },
    { id: 'forge', n: 'Forge на компьютере', d: 'Stable Diffusion на видеокарте ПК: без интернета и бесплатно' },
    { id: 'phone', n: 'Local Dream на телефоне', d: 'Stable Diffusion прямо на телефоне, без интернета' },
    { id: 'ollama', n: 'Ollama — на будущее', d: 'Картинки в Ollama пока работают только на macOS', soon: true }
];
const SB_CFG_DEF = { engine: 'cf', cfUrl: '', cfKey: '', hordeKey: '0000000000', geminiKey: '', geminiModel: 'gemini-2.5-flash-image', openaiKey: '', openaiModel: 'gpt-image-1', forgeUrl: 'http://127.0.0.1:7860', phoneUrl: 'http://127.0.0.1:8081', ollamaUrl: 'http://127.0.0.1:11434', tr: true };
const sbCfg = Object.assign({}, SB_CFG_DEF, LS.get('sb_cfg', {}));
const sbCfgSave = () => LS.set('sb_cfg', sbCfg);

const sbSt = { sel: '', busy: new Map(), ctl: null, urls: new Map() };
const sbBy = (list, k) => list.find(x => x.k === k) || list[0];
const sbEng = () => SB_ENGINES.find(e => e.id === sbCfg.engine) || SB_ENGINES[0];
function sbBoard(s) { if (!s.sb || typeof s.sb !== 'object') s.sb = { o: Object.assign({}, SB_DEF), seed: Math.floor(Math.random() * 4e9), frames: [] }; if (!Array.isArray(s.sb.frames)) s.sb.frames = []; s.sb.o = Object.assign({}, SB_DEF, s.sb.o); return s.sb; }

// ---------- Сборка описания для ИИ ----------
const sbTrCache = new Map();
async function sbTranslate(text, signal) {   // русский → английский через ваш мост Cloudflare (m2m100); без моста описание уходит как есть
    const t = String(text || '').trim();
    if (!t || !/[а-яё]/i.test(t) || !sbCfg.tr || !sbCfg.cfUrl) return t;
    if (sbTrCache.has(t)) return sbTrCache.get(t);
    try {
        const j = await sbBridge({ op: 'translate', text: t }, signal);
        if (j && j.text) { sbTrCache.set(t, j.text); return j.text; }
    } catch (e) { if (e && e.name === 'AbortError') throw e; }
    return t;
}
function sbPrompt(o, en, heroLine) {
    const st = sbBy(SB_STYLES, o.st), shot = sbBy(SB_SHOT, o.shot), hero = sbBy(SB_HERO, o.hero), cam = sbBy(SB_CAM, o.cam), light = sbBy(SB_LIGHT, o.light);
    return [st.p, shot.p, hero.p, cam.p, light.p, heroLine, 'film storyboard frame, clear composition', en].filter(Boolean).join(', ');
}
const SB_NEG = 'text, letters, watermark, signature, logo, frame border, deformed hands, extra fingers, blurry';

// ---------- Сеть ----------
function sbHttp(url, init) {   // в приложении Android есть свой мост для адресов без https (ПК и телефон в домашней сети)
    const N = window.iLifeNative;
    if (N && typeof N.httpFetch === 'function' && /^http:\/\//i.test(url)) {
        return new Promise((resolve, reject) => {
            const id = 'h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
            window.ilHttpWait = window.ilHttpWait || {};
            window.ilHttp = r => { const f = window.ilHttpWait[r.id]; if (f) { delete window.ilHttpWait[r.id]; f(r); } };
            const timer = setTimeout(() => { delete window.ilHttpWait[id]; reject(new Error('Нет ответа от ' + url)); }, 600000);
            window.ilHttpWait[id] = r => {
                clearTimeout(timer);
                if (r.error) { reject(new Error(r.error)); return; }
                resolve(new Response(r.body || '', { status: r.status || 200 }));
            };
            if (init && init.signal) init.signal.addEventListener('abort', () => { delete window.ilHttpWait[id]; clearTimeout(timer); reject(new DOMException('abort', 'AbortError')); });
            N.httpFetch(id, url, (init && init.method) || 'GET', JSON.stringify((init && init.headers) || {}), (init && init.body) || '');
        });
    }
    return fetch(url, init);
}
async function sbJson(res) {
    let j = null; const t = await res.text(); try { j = JSON.parse(t); } catch (e) {}
    if (!res.ok) { const m = j && (j.error && (j.error.message || j.error) || j.message || j.detail) || t.slice(0, 160) || ('код ' + res.status); throw new Error(String(typeof m === 'string' ? m : JSON.stringify(m)).slice(0, 220)); }
    return j;
}
function sbB64Blob(b64, mime) {
    const bin = atob(String(b64).replace(/^data:[^,]+,/, '')), a = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    return new Blob([a], { type: mime || 'image/png' });
}
const sbUrlOk = u => /^https?:\/\/[^\s]+$/i.test(String(u || '').trim());
const sbBase = u => String(u || '').trim().replace(/\/+$/, '');
const sbSleep = (ms, signal) => new Promise((res, rej) => { const t = setTimeout(res, ms); if (signal) signal.addEventListener('abort', () => { clearTimeout(t); rej(new DOMException('abort', 'AbortError')); }); });

async function sbBridge(body, signal) {   // мост Cloudflare (Worker)
    if (!sbUrlOk(sbCfg.cfUrl)) throw new Error('Не указан адрес моста Cloudflare — «Настройки» → «Рисунки раскадровки».');
    const h = { 'Content-Type': 'application/json' }; if (sbCfg.cfKey) h['x-key'] = sbCfg.cfKey.trim();
    return sbJson(await sbHttp(sbBase(sbCfg.cfUrl), { method: 'POST', headers: h, body: JSON.stringify(body), signal }));
}

const SB_ENGINE_FN = {
    async cf(p) {
        const j = await sbBridge({ prompt: p.prompt, steps: 4, seed: p.seed }, p.signal);
        if (!j || !j.image) throw new Error('Мост не вернул картинку');
        return sbB64Blob(j.image, 'image/jpeg');
    },
    async horde(p) {
        const key = (sbCfg.hordeKey || '0000000000').trim(), H = { 'Content-Type': 'application/json', apikey: key, 'Client-Agent': 'iLife:' + APP_VERSION + ':drakkkkon' };
        const r = await sbJson(await fetch('https://aihorde.net/api/v2/generate/async', { method: 'POST', headers: H, signal: p.signal,
            body: JSON.stringify({ prompt: p.prompt + ' ### ' + SB_NEG, params: { width: p.w, height: p.h, steps: 25, cfg_scale: 7, sampler_name: 'k_euler_a', n: 1, seed: String(p.seed) }, nsfw: false, censor_nsfw: true, r2: false }) }));
        if (!r || !r.id) throw new Error('AI Horde не принял задание');
        const t0 = Date.now();
        for (;;) {
            await sbSleep(3500, p.signal);
            const c = await sbJson(await fetch('https://aihorde.net/api/v2/generate/check/' + r.id, { headers: { 'Client-Agent': H['Client-Agent'] }, signal: p.signal }));
            if (c.faulted) throw new Error('AI Horde: задание не выполнено');
            p.progress(c.done ? 1 : (c.queue_position > 0 ? 'очередь: ' + c.queue_position : 'рисуется…'));
            if (c.done) break;
            if (Date.now() - t0 > 600000) throw new Error('AI Horde занят — очередь больше 10 минут. Попробуйте позже или другой движок.');
        }
        const s = await sbJson(await fetch('https://aihorde.net/api/v2/generate/status/' + r.id, { headers: { 'Client-Agent': H['Client-Agent'] }, signal: p.signal }));
        const g = s.generations && s.generations[0]; if (!g || !g.img) throw new Error('AI Horde не вернул картинку');
        if (/^https?:/i.test(g.img)) return (await fetch(g.img, { signal: p.signal })).blob();
        return sbB64Blob(g.img, 'image/webp');
    },
    async gemini(p) {
        if (!sbCfg.geminiKey.trim()) throw new Error('Не указан ключ Gemini.');
        const model = (sbCfg.geminiModel || 'gemini-2.5-flash-image').trim();
        const j = await sbJson(await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
            method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': sbCfg.geminiKey.trim() }, signal: p.signal,
            body: JSON.stringify({ contents: [{ parts: [{ text: p.prompt }] }], generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: p.ratio.oa === '21:9' ? '21:9' : p.ratio.oa } } }) }));
        const parts = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
        const im = parts.find(x => x.inlineData || x.inline_data); const d = im && (im.inlineData || im.inline_data);
        if (!d) throw new Error('Gemini не вернул картинку' + (j.promptFeedback ? ' (описание отклонено фильтром)' : ''));
        return sbB64Blob(d.data, d.mimeType || d.mime_type || 'image/png');
    },
    async openai(p) {
        if (!sbCfg.openaiKey.trim()) throw new Error('Не указан ключ OpenAI.');
        const j = await sbJson(await fetch('https://api.openai.com/v1/images/generations', {
            method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + sbCfg.openaiKey.trim() }, signal: p.signal,
            body: JSON.stringify({ model: (sbCfg.openaiModel || 'gpt-image-1').trim(), prompt: p.prompt, size: p.ratio.oai, n: 1 }) }));
        const d = j.data && j.data[0]; if (!d) throw new Error('OpenAI не вернул картинку');
        if (d.b64_json) return sbB64Blob(d.b64_json, 'image/png');
        if (d.url) return (await fetch(d.url, { signal: p.signal })).blob();
        throw new Error('OpenAI не вернул картинку');
    },
    async forge(p) {
        const j = await sbJson(await sbHttp(sbBase(sbCfg.forgeUrl) + '/sdapi/v1/txt2img', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: p.signal,
            body: JSON.stringify({ prompt: p.prompt, negative_prompt: SB_NEG, steps: 22, cfg_scale: 7, width: p.w, height: p.h, seed: p.seed, sampler_name: 'Euler a' }) }));
        if (!j || !j.images || !j.images[0]) throw new Error('Forge не вернул картинку');
        return sbB64Blob(j.images[0], 'image/png');
    },
    async phone(p) {   // Local Dream: POST /generate, ответ — поток событий (event: progress … event: complete с картинкой в base64)
        const res = await sbHttp(sbBase(sbCfg.phoneUrl) + '/generate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: p.signal,
            body: JSON.stringify({ prompt: p.prompt, negative_prompt: SB_NEG, steps: 20, cfg: 7, width: p.w, height: p.h, seed: p.seed, output_format: 'jpeg' }) });
        const text = await res.text();
        if (!res.ok) { let m = text; try { m = JSON.parse(text).error.message; } catch (e) {} throw new Error(String(m).slice(0, 200)); }
        let done = null, err = '';
        text.split(/\n\n+/).forEach(ev => {
            const m = ev.match(/^event:\s*(\w+)\s*\ndata:\s*([\s\S]*)$/); if (!m) return;
            try { const d = JSON.parse(m[2]); if (m[1] === 'complete') done = d; else if (m[1] === 'error') err = d.message || 'ошибка'; } catch (e) {}
        });
        if (err) throw new Error('Local Dream: ' + err);
        if (!done || !done.image) throw new Error('Local Dream не вернул картинку');
        return sbB64Blob(done.image, 'image/jpeg');
    },
    async ollama() { throw new Error('Картинки в Ollama пока доступны только на macOS. Выберите Forge, Cloudflare или другой движок.'); }
};

// Картинка → нужный формат кадра (обрезка по центру), не крупнее 1024 по длинной стороне, JPEG
async function sbFit(blob, ar) {
    const url = URL.createObjectURL(blob);
    try {
        const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Не удалось прочитать картинку')); i.src = url; });
        let sw = img.naturalWidth, sh = img.naturalHeight; if (!sw || !sh) throw new Error('Пустая картинка');
        let cw = sw, ch = sh; if (sw / sh > ar * 1.02) cw = Math.round(sh * ar); else if (sw / sh < ar / 1.02) ch = Math.round(sw / ar);
        const k = Math.min(1, 1024 / Math.max(cw, ch)), W = Math.max(1, Math.round(cw * k)), H = Math.max(1, Math.round(ch * k));
        const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
        cv.getContext('2d').drawImage(img, Math.round((sw - cw) / 2), Math.round((sh - ch) / 2), cw, ch, 0, 0, W, H);
        return await new Promise((res, rej) => cv.toBlob(b => b ? res(b) : rej(new Error('Не удалось сохранить картинку')), 'image/jpeg', 0.86));
    } finally { URL.revokeObjectURL(url); }
}

function sbErrText(e) {
    const m = String(e && e.message || e || '');
    if (e && e.name === 'AbortError') return 'Остановлено';
    if (/Failed to fetch|NetworkError|Load failed|network/i.test(m)) {
        const en = sbEng();
        if (en.id === 'forge') return 'Forge не отвечает. Запущен ли он с ключами --api и --cors-allow-origins=*? Для ПК по Wi-Fi нужен ещё --listen. Подробности — в инструкции в «Настройках».';
        if (en.id === 'phone') return 'Local Dream не отвечает. Откройте его, загрузите модель и проверьте адрес в «Настройках».';
        return 'Нет связи с сервисом. Проверьте интернет и адрес в «Настройках».';
    }
    return m || 'Не получилось нарисовать';
}

// ---------- Рисование ----------
async function sbGenerate(s, f, opts) {
    const B = sbBoard(s), o = f.o, ratio = sbBy(SB_RATIO, o.ratio);
    const ctl = new AbortController(); sbSt.busy.set(f.id, { ctl, note: '' });
    sbRenderFrames();
    try {
        const en = await sbTranslate(f.t, ctl.signal);
        let heroLine = '';
        if (o.keep) { const nm = o.who || ''; const d = nm && s.chars && s.chars[nm]; if (d) heroLine = 'the same character in every frame: ' + await sbTranslate(d, ctl.signal); }
        const seed = o.keep ? B.seed : Math.floor(Math.random() * 4e9);
        const prompt = sbPrompt(o, en, heroLine);
        const eng = sbEng(); if (eng.soon) throw new Error('Этот движок пока не готов.');
        const raw = await SB_ENGINE_FN[eng.id]({ prompt, w: ratio.w, h: ratio.h, ratio, seed, signal: ctl.signal, progress: n => { const b = sbSt.busy.get(f.id); if (b) { b.note = typeof n === 'string' ? n : ''; const el = $('#sc-board .sbd-card[data-id="' + f.id + '"] .sbd-note'); if (el) el.textContent = b.note; } } });
        const blob = await sbFit(raw, ratio.ar);
        const old = f.img, id = uid('sbi');
        await BlobDB.put({ id, blob, name: 'frame.jpg', type: 'image/jpeg', size: blob.size });
        f.img = id; f.eng = eng.id; f.at = Date.now(); f.seed = seed; delete f.err;
        if (old) sbDropBlob(old);
        scTouch(s); sbSt.busy.delete(f.id); sbRenderFrames();
        return true;
    } catch (e) {
        sbSt.busy.delete(f.id);
        if (!f.img) { B.frames = B.frames.filter(x => x.id !== f.id); if (sbSt.sel === f.id) sbSt.sel = ''; }
        sbRenderFrames();
        if (!(e && e.name === 'AbortError')) { console.warn('Раскадровка:', e); toast(sbErrText(e), { ms: 7000, action: 'Настройки', onAction: () => { showTab('settings'); setTimeout(() => gotoCard('sb-card'), 200); } }); } else toast('Остановлено');
        return false;
    }
}
function sbDropBlob(id) {   // убрать картинку с устройства, если на неё больше не ссылается ни один кадр (копии сценария делят картинки)
    if (!id) return;
    let refs = 0; scripts.forEach(x => (x.sb && x.sb.frames || []).forEach(f => { if (f.img === id) refs++; }));
    if (refs > 0) return;
    const u = sbSt.urls.get(id); if (u) { URL.revokeObjectURL(u); sbSt.urls.delete(id); }
    BlobDB.del(id);
}
function sbDropScript(s) { (s && s.sb && s.sb.frames || []).forEach(f => sbDropBlob(f.img)); }   // вызывается после удаления сценария из списка
async function sbUrl(id) { if (!id) return ''; if (sbSt.urls.has(id)) return sbSt.urls.get(id); const rec = await BlobDB.get(id); if (!rec || !rec.blob) return ''; const u = URL.createObjectURL(rec.blob); sbSt.urls.set(id, u); return u; }

// ---------- Экран ----------
function sbSceneList(s) {
    const g = scGroups(s), out = [];
    g.forEach(x => { if (x.head) out.push({ id: x.head.i, n: x.n, t: (x.head.x || '').trim() || 'Сцена без названия', sy: x.head.sy || '' }); });
    return out;
}
function sbFrameOpts(f) { return Object.assign({}, SB_DEF, f.o); }
function sbRender() {
    const root = $('#sc-p-board'), s = sc(); if (!root || !s) return;
    const B = sbBoard(s), o = B.o, chars = Object.keys(s.chars || {}).filter(k => (s.chars[k] || '').trim());
    const eng = sbEng();
    root.innerHTML =
        '<div class="sbd" id="sc-board"><div class="sbd-lead"><h2 class="sbd-h">Раскадровка</h2><p class="sbd-sub">Черновые зарисовки к сценам: опишите кадр, выберите, как его снять, и нажмите «Нарисовать».</p></div>' +
        '<div class="sbd-rows" id="sb-rows"></div>' +
        '<div class="sbd-dock" id="sb-dock">' +
        '<div class="sbd-sel" id="sb-sel" hidden></div>' +
        '<div class="sbd-line"><span class="sbd-spark">' + ic('auto_awesome') + '</span><textarea id="sb-text" rows="1" maxlength="600" placeholder="Что в кадре: кто, где, что происходит" aria-label="Описание кадра"></textarea>' +
        '<button type="button" class="sbd-go" id="sb-go">' + ic('edit') + '<span>Нарисовать</span></button></div>' +
        '<div class="sbd-opts" id="sb-opts">' + SB_OPTS.map(op =>
            '<label class="sbd-opt"><span>' + op.l + '</span><select data-o="' + op.k + '" aria-label="' + op.l + '">' + op.list.map(x => '<option value="' + x.k + '"' + (o[op.k] === x.k ? ' selected' : '') + '>' + x.n + '</option>').join('') + '</select></label>').join('') +
        '<label class="sbd-opt"><span>Вариантов</span><select data-o="n" aria-label="Сколько вариантов">' + [1, 2, 3].map(n => '<option value="' + n + '"' + (+o.n === n ? ' selected' : '') + '>' + n + '</option>').join('') + '</select></label>' +
        '</div>' +
        '<div class="sbd-foot"><label class="sbd-keep"><input type="checkbox" id="sb-keep"' + (o.keep ? ' checked' : '') + '><span class="sbd-sw"></span><span>Тот же герой в каждом кадре</span></label>' +
        '<select id="sb-who" aria-label="Какой герой"' + (o.keep ? '' : ' hidden') + '>' + (chars.length ? chars.map(c => '<option value="' + esc(c) + '"' + (o.who === c ? ' selected' : '') + '>' + esc(c) + '</option>').join('') : '<option value="">нет описаний героев</option>') + '</select>' +
        '<button type="button" class="sbd-eng" id="sb-eng" title="Сменить движок в «Настройках»">' + ic('tune') + '<span>' + esc(eng.n.replace(/ — .*$/, '')) + '</span></button></div></div></div>';
    sbRenderFrames(); sbSyncText();
}
async function sbRenderFrames() {
    const rows = $('#sb-rows'), s = sc(); if (!rows || !s) return;
    const B = sbBoard(s), scenes = sbSceneList(s), stray = B.frames.filter(f => !scenes.some(x => x.id === f.sc));
    if (!scenes.length && !B.frames.length) { rows.innerHTML = '<div class="empty"><div class="ico-big">' + ic('movie') + '</div><b>Пока нет сцен</b>Добавьте сцену на вкладке «Текст» — или просто опишите кадр ниже, он появится здесь.</div>'; return; }
    const rowHtml = (id, title, sub, frames) => '<section class="sbd-row" data-sc="' + esc(id) + '"><header class="sbd-rh"><b>' + title + '</b>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '<span class="sbd-cnt">' + (frames.length ? frames.length + ' кадр.' : '') + '</span></header><div class="sbd-grid">' +
        frames.map(f => sbCardHtml(f)).join('') + '<button type="button" class="sbd-add" data-add="' + esc(id) + '" aria-label="Добавить кадр в сцену">' + ic('add') + '<span>Кадр</span></button></div></section>';
    rows.innerHTML = scenes.map(x => rowHtml(x.id, '<i>' + x.n + '</i> ' + esc(x.t), x.sy, B.frames.filter(f => f.sc === x.id))).join('') + (stray.length ? rowHtml('', 'Без сцены', '', stray) : '');
    if (!sbSt.sel || !B.frames.some(f => f.id === sbSt.sel)) sbSt.sel = '';
    $$('.sbd-card', rows).forEach(c => c.classList.toggle('is-on', c.dataset.id === sbSt.sel));
    B.frames.forEach(async f => { if (!f.img || sbSt.busy.has(f.id)) return; const u = await sbUrl(f.img); const img = $('#sb-rows .sbd-card[data-id="' + f.id + '"] .sbd-pic'); if (!img) return; if (u) img.innerHTML = '<img src="' + u + '" alt="Кадр: ' + esc(f.t).slice(0, 80) + '">'; else img.classList.add('is-missing'); });
    sbSyncText();
}
function sbCardHtml(f) {
    const busy = sbSt.busy.get(f.id), r = sbBy(SB_RATIO, sbFrameOpts(f).ratio);
    return '<article class="sbd-card' + (sbSt.sel === f.id ? ' is-on' : '') + (busy ? ' is-busy' : '') + '" data-id="' + f.id + '" tabindex="0" role="button" aria-label="Кадр">' +
        '<div class="sbd-pic' + (f.img ? '' : ' is-empty') + '" style="aspect-ratio:' + r.ar.toFixed(3) + '">' + (busy ? '<div class="sbd-spin"></div><span class="sbd-note">' + esc(busy.note) + '</span>' : (f.img ? '' : ic('image'))) + '</div>' +
        '<div class="sbd-cap">' + esc(f.t || 'без описания') + '</div></article>';
}
function sbSyncText() {
    const s = sc(), ta = $('#sb-text'), sel = $('#sb-sel'); if (!s || !ta) return;
    const B = sbBoard(s), f = B.frames.find(x => x.id === sbSt.sel);
    if (f && document.activeElement !== ta) ta.value = f.t || '';
    if (sel) {
        sel.hidden = !f;
        if (f) sel.innerHTML = '<span>Выбран кадр: ' + esc((f.t || '').slice(0, 48) || 'без описания') + '</span><button type="button" data-k="redo">' + ic('refresh') + 'Заново</button>' +
            (f.img ? '<button type="button" data-k="save">' + ic('download') + 'Скачать</button>' : '') + '<button type="button" data-k="del">' + ic('delete') + 'Удалить</button><button type="button" data-k="off" aria-label="Снять выбор">' + ic('close') + '</button>';
    }
    const go = $('#sb-go span'); if (go) go.textContent = f ? 'Перерисовать' : 'Нарисовать';
    sbFitText();
}
function sbFitText() { const ta = $('#sb-text'); if (ta) { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 140) + 'px'; } }

function sbCurScene() {   // сцена, в которую попадёт новый кадр: у выбранного кадра, иначе первая
    const s = sc(), B = sbBoard(s), f = B.frames.find(x => x.id === sbSt.sel); if (f) return f.sc;
    const last = B.frames[B.frames.length - 1]; if (last && sbSceneList(s).some(x => x.id === last.sc)) return last.sc;   // продолжаем там, где рисовали в прошлый раз
    const list = sbSceneList(s); return list.length ? list[0].id : '';
}
async function sbGoClick(rowSc) {
    const s = sc(); if (!s) return; const B = sbBoard(s), ta = $('#sb-text'), text = (ta.value || '').trim();
    if (!text) { toast('Опишите кадр: кто в нём и что происходит'); ta.focus(); return; }
    if (sbSt.busy.size >= 3) { toast('Сначала дождитесь, пока дорисуются текущие кадры'); return; }
    const o = Object.assign({}, B.o), cur = B.frames.find(x => x.id === sbSt.sel);
    if (cur && !cur.img && sbSt.busy.has(cur.id)) { toast('Этот кадр ещё рисуется'); return; }
    let jobs = [];
    if (cur && rowSc === undefined) { cur.t = text; cur.o = o; jobs = [cur]; }   // «Нарисовать» с выбранным кадром — переделать его
    else { const sceneId = rowSc !== undefined ? rowSc : sbCurScene(); for (let i = 0; i < Math.max(1, Math.min(3, +o.n || 1)); i++) { const f = { id: uid('sb'), sc: sceneId, t: text, o: Object.assign({}, o), img: '', at: Date.now() }; B.frames.push(f); jobs.push(f); } sbSt.sel = jobs[0].id; }
    scTouch(s); sbRenderFrames();
    await Promise.all(jobs.map(f => sbGenerate(s, f)));
    scTouch(s);
}
function sbInitEvents() {
    const root = $('#sc-p-board'); if (!root || root.dataset.ev) return; root.dataset.ev = '1';
    root.addEventListener('click', async e => {
        const s = sc(); if (!s) return; const B = sbBoard(s);
        const card = e.target.closest('.sbd-card');
        if (card) {
            const f = B.frames.find(x => x.id === card.dataset.id); if (!f) return;
            if (sbSt.busy.has(f.id) && e.target.closest('.sbd-spin,.sbd-note,.sbd-pic')) { const b = sbSt.busy.get(f.id); if (await confirmSheet('Остановить рисование?', 'Кадр не будет нарисован.', 'Остановить', true)) b.ctl.abort(); return; }
            sbSt.sel = sbSt.sel === f.id ? '' : f.id; $$('#sb-rows .sbd-card').forEach(c => c.classList.toggle('is-on', c.dataset.id === sbSt.sel));
            const ta = $('#sb-text'); if (ta && sbSt.sel) ta.value = f.t || ''; if (sbSt.sel) { B.o = Object.assign({}, B.o, sbFrameOpts(f), { n: B.o.n, keep: B.o.keep, who: B.o.who }); sbSyncOptsUi(); } sbSyncText(); return;
        }
        const add = e.target.closest('[data-add]');
        if (add) { sbSt.sel = ''; const ta = $('#sb-text'); const sceneId = add.dataset.add; if (ta.value.trim()) sbGoClick(sceneId); else { ta.focus(); toast('Опишите кадр внизу и нажмите «Нарисовать» — он добавится в эту сцену'); sbSt.addTo = sceneId; } $$('#sb-rows .sbd-card').forEach(c => c.classList.remove('is-on')); sbSyncText(); return; }
        if (e.target.closest('#sb-go')) { const to = sbSt.addTo; sbSt.addTo = undefined; sbGoClick(sbSt.sel ? undefined : to); return; }
        if (e.target.closest('#sb-eng')) { showTab('settings'); setTimeout(() => gotoCard('sb-card'), 200); return; }
        const k = e.target.closest('#sb-sel [data-k]');
        if (k) {
            const f = B.frames.find(x => x.id === sbSt.sel); if (!f) return;
            if (k.dataset.k === 'off') { sbSt.sel = ''; $$('#sb-rows .sbd-card').forEach(c => c.classList.remove('is-on')); sbSyncText(); }
            else if (k.dataset.k === 'redo') { sbGoClick(); }
            else if (k.dataset.k === 'save') { const rec = await BlobDB.get(f.img); if (rec && rec.blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(rec.blob); a.download = (s.title || 'кадр').replace(/[^\p{L}\p{N} ._-]/gu, '') + ' кадр.jpg'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); } else toast('Картинки нет на этом устройстве — нарисуйте заново'); }
            else if (k.dataset.k === 'del') { if (await confirmSheet('Удалить кадр?', 'Рисунок будет удалён с этого устройства.', 'Удалить', true)) { B.frames = B.frames.filter(x => x.id !== f.id); sbDropBlob(f.img); sbSt.sel = ''; scTouch(s); sbRenderFrames(); } }
        }
    });
    root.addEventListener('keydown', e => { const c = e.target.closest('.sbd-card'); if (c && (e.key === 'Enter' || e.key === ' ') && e.target === c) { e.preventDefault(); c.click(); } if (e.target.id === 'sb-text' && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $('#sb-go').click(); } });
    root.addEventListener('input', e => { if (e.target.id === 'sb-text') sbFitText(); });
    root.addEventListener('change', e => {
        const s = sc(); if (!s) return; const B = sbBoard(s), t = e.target;
        if (t.dataset.o) { B.o[t.dataset.o] = t.dataset.o === 'n' ? +t.value : t.value; const f = B.frames.find(x => x.id === sbSt.sel); if (f && t.dataset.o !== 'n') f.o = Object.assign(sbFrameOpts(f), { [t.dataset.o]: t.value }); scTouch(s); }
        else if (t.id === 'sb-keep') { B.o.keep = t.checked; const w = $('#sb-who'); if (w) { w.hidden = !t.checked; if (t.checked && w.value) B.o.who = w.value; } scTouch(s); }
        else if (t.id === 'sb-who') { B.o.who = t.value; scTouch(s); }
    });
}
function sbSyncOptsUi() { const s = sc(); if (!s) return; const o = sbBoard(s).o; $$('#sb-opts [data-o]').forEach(sel => { if (o[sel.dataset.o] != null) sel.value = String(o[sel.dataset.o]); }); }

// ---------- «Настройки → Рисунки раскадровки» ----------
const SB_WORKER = [
    'export default {',
    '  async fetch(req, env) {',
    "    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type,x-key', 'Access-Control-Allow-Methods': 'POST,OPTIONS' };",
    "    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });",
    "    const out = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...cors, 'content-type': 'application/json' } });",
    "    if (env.KEY && req.headers.get('x-key') !== env.KEY) return out({ error: 'неверный секрет' }, 401);",
    '    let b; try { b = await req.json(); } catch (e) { return out({ error: \'нужен JSON\' }, 400); }',
    '    try {',
    "      if (b.op === 'translate') {",
    "        const r = await env.AI.run('@cf/meta/m2m100-1.2b', { text: String(b.text).slice(0, 1000), source_lang: 'russian', target_lang: 'english' });",
    '        return out({ text: r.translated_text });',
    '      }',
    "      const r = await env.AI.run('@cf/black-forest-labs/flux-1-schnell', { prompt: String(b.prompt).slice(0, 2000), steps: Math.min(8, b.steps || 4), seed: b.seed });",
    '      return out({ image: r.image });',
    '    } catch (e) { return out({ error: String((e && e.message) || e) }, 500); }',
    '  }',
    '};'
].join('\n');
function sbFieldsHtml() {
    const id = sbCfg.engine, f = (k, label, ph, type, hint) => '<label class="field-label" for="sb-f-' + k + '">' + label + '</label><input type="' + (type || 'text') + '" id="sb-f-' + k + '" data-sbf="' + k + '" placeholder="' + esc(ph || '') + '" value="' + esc(sbCfg[k] || '') + '" autocomplete="off" spellcheck="false" autocapitalize="off">' + (hint ? '<p class="hint" style="margin-top:0.375rem">' + hint + '</p>' : '');
    if (id === 'cf') return f('cfUrl', 'Адрес моста (Worker)', 'https://ilife-art.ваш-аккаунт.workers.dev', 'url') + f('cfKey', 'Секрет моста (по желанию)', 'любое слово, как в настройке моста', 'password');
    if (id === 'horde') return f('hordeKey', 'Ключ AI Horde', '0000000000', 'password', 'Анонимный ключ 0000000000 работает сразу, но с самой длинной очередью. Свой ключ — бесплатная регистрация.');
    if (id === 'gemini') return f('geminiKey', 'Ключ Gemini', 'AIza…', 'password') + f('geminiModel', 'Модель', 'gemini-2.5-flash-image');
    if (id === 'openai') return f('openaiKey', 'Ключ OpenAI', 'sk-…', 'password') + f('openaiModel', 'Модель', 'gpt-image-1');
    if (id === 'forge') return f('forgeUrl', 'Адрес Forge', 'http://127.0.0.1:7860', 'url', 'На самом ПК — 127.0.0.1. С телефона по Wi-Fi — адрес ПК, например http://192.168.0.15:7860 (Forge запускается с ключом --listen).');
    if (id === 'phone') return f('phoneUrl', 'Адрес Local Dream', 'http://127.0.0.1:8081', 'url', 'Это сервер самой программы Local Dream на телефоне: сначала откройте её и загрузите модель.');
    return f('ollamaUrl', 'Адрес Ollama', 'http://127.0.0.1:11434', 'url', 'Пока только для проверки связи: рисовать Ollama на Windows и Android ещё не умеет.');
}
function sbRenderSettings() {
    const box = $('#sb-box'); if (!box) return; const eng = sbEng();
    box.innerHTML = '<div class="sbd-engs" role="radiogroup" aria-label="Движок">' + SB_ENGINES.map(e => '<button type="button" role="radio" aria-checked="' + (e.id === sbCfg.engine) + '" class="sbd-e' + (e.id === sbCfg.engine ? ' is-on' : '') + '" data-eng="' + e.id + '"><b>' + esc(e.n) + '</b><small>' + esc(e.d) + '</small></button>').join('') + '</div>' +
        '<div class="sbd-fields">' + sbFieldsHtml() + '</div>' +
        (sbCfg.engine !== 'cf' ? '<label class="sbd-chk"><input type="checkbox" id="sb-tr"' + (sbCfg.tr ? ' checked' : '') + '><span>Переводить описание на английский через мост Cloudflare (если он указан)</span></label>' : '<label class="sbd-chk"><input type="checkbox" id="sb-tr"' + (sbCfg.tr ? ' checked' : '') + '><span>Переводить описание на английский (картинки выходят точнее)</span></label>') +
        '<div class="btn-group" style="margin-top:1rem"><button type="button" class="btn btn-primary" id="sb-test">' + ic('sync') + 'Проверить связь</button></div><div id="sb-test-out" class="mv-test-out" aria-live="polite"></div>' +
        '<p class="instr-row"><button type="button" class="linkbtn instr-link" data-instr="instr-sb">' + ic('help') + 'Инструкция: как подключить рисование кадров</button></p>';
    const b = $('#sb-badge'); if (b) b.textContent = eng.n.replace(/ — .*$/, '');
}
async function sbTest() {
    const out = $('#sb-test-out'), id = sbCfg.engine; out.textContent = 'Проверяю…'; out.className = 'mv-test-out';
    const ok = t => { out.textContent = t; out.className = 'mv-test-out is-ok'; }, bad = t => { out.textContent = t; out.className = 'mv-test-out is-bad'; };
    try {
        if (id === 'cf') { const j = await sbBridge({ op: 'translate', text: 'привет' }); ok('Мост отвечает. Перевод «привет»: ' + (j.text || '—')); }
        else if (id === 'horde') { const j = await sbJson(await fetch('https://aihorde.net/api/v2/find_user', { headers: { apikey: (sbCfg.hordeKey || '0000000000').trim(), 'Client-Agent': 'iLife:' + APP_VERSION + ':drakkkkon' } })); ok('AI Horde отвечает. Пользователь: ' + (j.username || 'аноним')); }
        else if (id === 'gemini') { await sbJson(await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { headers: { 'x-goog-api-key': sbCfg.geminiKey.trim() } })); ok('Ключ принят. Рисовать можно, если у ключа включена оплата.'); }
        else if (id === 'openai') { await sbJson(await fetch('https://api.openai.com/v1/models', { headers: { Authorization: 'Bearer ' + sbCfg.openaiKey.trim() } })); ok('Ключ принят.'); }
        else if (id === 'forge') { const j = await sbJson(await sbHttp(sbBase(sbCfg.forgeUrl) + '/sdapi/v1/sd-models')); ok('Forge отвечает. Моделей: ' + (Array.isArray(j) ? j.length : '?')); }
        else if (id === 'phone') { const r = await sbHttp(sbBase(sbCfg.phoneUrl) + '/health'); if (!r.ok) throw new Error('код ' + r.status); ok('Local Dream отвечает.'); }
        else { const j = await sbJson(await sbHttp(sbBase(sbCfg.ollamaUrl) + '/api/tags')); ok('Ollama отвечает. Моделей: ' + ((j.models || []).length)); }
    } catch (e) { bad(sbErrText(e)); }
}
function sbInitSettings() {
    const box = $('#sb-box'); if (!box || box.dataset.ev) return; box.dataset.ev = '1';
    box.addEventListener('click', e => {
        const b = e.target.closest('[data-eng]'); if (b) { sbCfg.engine = b.dataset.eng; sbCfgSave(); sbRenderSettings(); return; }
        if (e.target.closest('#sb-test')) sbTest();
    });
    box.addEventListener('change', e => { const t = e.target; if (t.dataset.sbf) { sbCfg[t.dataset.sbf] = t.value.trim(); sbCfgSave(); } else if (t.id === 'sb-tr') { sbCfg.tr = t.checked; sbCfgSave(); } });
    const cp = $('#sb-copy-worker'); if (cp) cp.addEventListener('click', async () => toast((await copyText(SB_WORKER)) ? 'Код моста скопирован' : 'Не удалось скопировать'));
    const pre = $('#sb-worker'); if (pre) pre.textContent = SB_WORKER;
    sbRenderSettings();
}

// ---------- Подключение к странице «Сценарии» ----------
function sbInit() { sbInitEvents(); }
function sbOpenTab() { sbInitEvents(); sbRender(); }
sbInitSettings();
