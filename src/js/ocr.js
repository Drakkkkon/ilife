'use strict';
// =====================================================================================================
// iLife 3.0 — РАСПОЗНАВАНИЕ ЧЕКОВ НА УСТРОЙСТВЕ. Tesseract (WebAssembly, Apache 2.0), языки: русский + казахский.
// Файлы движка лежат в assets/ocr (~13 МБ) и грузятся только при первом распознавании. Снимок никуда не отправляется.
// Перед распознаванием снимок готовится: выравнивается освещение, наклон и размер букв.
// =====================================================================================================
const ILOcr = (function () {
    const BASE = 'assets/ocr/';
    const SIMD = (() => { try { return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])); } catch (e) { return false; } })();
    let worker = null, idle = 0, busy = false;

    function boxBlur(src, w, h, r) {           // среднее по квадрату за один проход (интегральная сумма по строкам и столбцам)
        const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
        for (let y = 0; y < h; y++) { let s = 0; const o = y * w; for (let x = -r; x <= r; x++) s += src[o + Math.min(w - 1, Math.max(0, x))]; for (let x = 0; x < w; x++) { tmp[o + x] = s / (2 * r + 1); s += src[o + Math.min(w - 1, x + r + 1)] - src[o + Math.max(0, x - r)]; } }
        for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += tmp[Math.min(h - 1, Math.max(0, y)) * w + x]; for (let y = 0; y < h; y++) { out[y * w + x] = s / (2 * r + 1); s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x]; } }
        return out;
    }
    // Угол, при котором строки ложатся ровнее всего (резче перепады яркости между рядами)
    function skew(g, w, h) {
        const pts = [], step = Math.max(1, Math.round(w / 500));
        for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) if (g[y * w + x] < 130) pts.push(x, y);
        if (pts.length < 400) return 0;
        const score = a => { const t = Math.tan(a * Math.PI / 180), bins = new Float64Array(Math.ceil((h + w) / step) + 4), off = w / 2; for (let i = 0; i < pts.length; i += 2) bins[Math.max(0, Math.round((pts[i + 1] - pts[i] * t + off) / step))]++; let s = 0; for (let i = 1; i < bins.length; i++) { const d = bins[i] - bins[i - 1]; s += d * d; } return s; };
        let best = 0, bs = score(0); for (let a = -6; a <= 6; a += .5) { const s = score(a); if (s > bs * 1.02) { bs = s; best = a; } }
        const c = best; for (let a = c - .4; a <= c + .4; a += .1) { const s = score(a); if (s > bs) { bs = s; best = a; } }
        return best;
    }
    function draw(img, W, H, angle) {
        const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true });
        x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.imageSmoothingQuality = 'high';
        if (angle) { x.translate(W / 2, H / 2); x.rotate(-angle * Math.PI / 180); x.translate(-W / 2, -H / 2); }
        x.drawImage(img, 0, 0, W, H); return [c, x];
    }
    function flatten(x, W, H) {
        const d = x.getImageData(0, 0, W, H), p = d.data, g = new Float32Array(W * H);
        for (let i = 0; i < g.length; i++) g[i] = p[i * 4] * .299 + p[i * 4 + 1] * .587 + p[i * 4 + 2] * .114;
        const bg = boxBlur(g, W, H, Math.max(12, Math.round(W / 28))), soft = boxBlur(g, W, H, 1);
        const lv = new Float32Array(g.length), hist = new Uint32Array(256);
        for (let i = 0; i < g.length; i++) { const v = Math.min(255, Math.max(0, soft[i] / Math.max(20, bg[i]) * 215)); lv[i] = v; hist[v | 0]++; }
        let n = 0, lo = 0; for (; lo < 200; lo++) { n += hist[lo]; if (n > g.length * .025) break; }
        const hi = 205, k = 255 / Math.max(40, hi - lo);
        for (let i = 0; i < g.length; i++) { const v = Math.min(255, Math.max(0, (lv[i] - lo) * k)); g[i] = v; p[i * 4] = p[i * 4 + 1] = p[i * 4 + 2] = v; p[i * 4 + 3] = 255; }
        x.putImageData(d, 0, 0); return g;
    }
    async function prepare(blob, width) {
        const img = await createImageBitmap(blob, { imageOrientation: 'from-image' }), W = width || 1150, H = Math.min(5200, Math.round(img.height * W / img.width));
        let [c, x] = draw(img, W, H, 0); const g = flatten(x, W, H), a = skew(g, W, H);
        if (Math.abs(a) >= .2) { [c, x] = draw(img, W, H, a); flatten(x, W, H); }
        img.close && img.close(); c.skewAngle = a; return c;
    }
    async function engine(onProgress) {
        clearTimeout(idle);
        if (worker) return worker;
        await loadScriptOnce(BASE + 'tesseract.min.js');
        const abs = new URL(BASE, document.baseURI).href;
        worker = await Tesseract.createWorker('rus+kaz', 1, { workerPath: abs + 'worker.min.js', corePath: abs + (SIMD ? 'tesseract-core-simd-lstm.wasm.js' : 'tesseract-core-lstm.wasm.js'), langPath: abs, workerBlobURL: false, cacheMethod: 'none', logger: m => onProgress && m.status === 'recognizing text' && onProgress(m.progress) });
        await worker.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' });
        return worker;
    }
    async function free() { const w = worker; worker = null; if (w) await w.terminate(); }
    async function read(blob, onProgress) {
        if (busy) throw Error('Распознавание уже идёт');
        busy = true;
        try {
            const w = await engine(onProgress), c = await prepare(blob), res = (await w.recognize(c)).data;
            let text = res.text, best = ILMoney.parseReceipt(text), conf = res.confidence;
            if (!best.matches) {                  // второй проход с другим размером букв; берём тот, где чек сошёлся или найдено больше
                const r2 = (await w.recognize(await prepare(blob, 850))).data, p2 = ILMoney.parseReceipt(r2.text), rank = p => (p.matches ? 1000 : 0) + (p.totalMinor != null ? 20 : 0) + (p.date ? 5 : 0) + p.items.length;
                if (rank(p2) > rank(best)) { best = p2; text = r2.text; conf = r2.confidence; }
            }
            return { text, receipt: best, confidence: conf };
        } finally { busy = false; idle = setTimeout(free, 60000); }   // через минуту простоя движок выгружается из памяти
    }
    return { read, prepare, free };
})();
