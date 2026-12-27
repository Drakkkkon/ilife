'use strict';
// Проверка APK на эмуляторе Android: обновление поверх, записи, напоминания при закрытой iLife и после перезагрузки, виджет, возврат, память, экраны.
// node tools/android-test/run.cjs <папка с APK> <папка для отчёта>   APK подписаны ВРЕМЕННЫМ проверочным ключом: это не ключ iLife и не выпуск.
//   old.apk (опубликованная оболочка), new.apk (3.0.0), back.apk (возврат, 30010), other.apk (3.0.0 чужим ключом)
const cp = require('child_process'), fs = require('fs'), path = require('path'), [dir, out] = process.argv.slice(2), PKG = 'kz.drakkkkon.ilife', ACT = PKG + '/.MainActivity';
const sleep = ms => new Promise(r => setTimeout(r, ms)), sh = (...a) => { const r = cp.spawnSync('adb', a, { encoding: 'utf8', timeout: 240000, maxBuffer: 5e7 }); return ((r.stdout || '') + (r.stderr || '')).trim(); }, ash = c => sh('shell', c);
const log = []; let bad = 0; const say = t => { console.log(t); log.push(t); }, A = (ok, t, more) => { if (!ok) { bad++; process.exitCode = 1; } say((ok ? 'ok    ' : 'СБОЙ  ') + t + (more !== undefined ? ': ' + more : '')); }, med = a => [...a].sort((x, y) => x - y)[a.length >> 1];
const shot = n => { const b = cp.spawnSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 5e7 }).stdout; fs.writeFileSync(path.join(out, n + '.png'), b); };
let ws, id = 0; const wait = new Map();
async function page(sec = 120) {
  if (ws) { try { ws.close(); } catch { } ws = null; } const end = Date.now() + sec * 1000; let why = '';
  while (Date.now() < end) {
    try {
      const pid = ash('pidof ' + PKG).split(' ')[0]; if (!pid) throw Error('процесса нет');
      sh('forward', 'tcp:9222', 'localabstract:webview_devtools_remote_' + pid);
      const l = await (await fetch('http://127.0.0.1:9222/json')).json(), t = l.find(x => x.type === 'page' && /drakkkkon\.github\.io\/ilife/.test(x.url)); if (!t) throw Error('страницы нет');
      ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r, n) => { ws.onopen = r; ws.onerror = () => n(Error('связь')); });
      ws.onmessage = e => { const m = JSON.parse(e.data), w = wait.get(m.id); if (w) { wait.delete(m.id); m.error ? w[1](Error(m.error.message)) : w[0](m.result); } };
      while (Date.now() < end) { if (await js("return document.readyState==='complete'&&typeof APP_VERSION==='string'&&typeof gBaseline!=='undefined'&&!!gBaseline")) return; await sleep(200); }
    } catch (e) { why = e.message; await sleep(700); }
  }
  throw Error('iLife не открылась: ' + why);
}
const cdp = (method, params) => new Promise((r, n) => { const i = ++id; wait.set(i, [r, n]); ws.send(JSON.stringify({ id: i, method, params })); setTimeout(() => { if (wait.delete(i)) n(Error('нет ответа ' + method)); }, 120000).unref(); });
async function js(code) { const r = await cdp('Runtime.evaluate', { expression: '(async()=>{' + code + '})()', awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; }
const start = () => ash('am start -W -n ' + ACT), install = f => sh('install', '-r', path.join(dir, f)), ver = () => (ash('dumpsys package ' + PKG).match(/versionCode=(\d+)/) || [])[1];
const look = "return JSON.stringify({v:APP_VERSION,i:ideas.filter(x=>/^pa\\d+$/.test(x.id)&&x.text.startsWith('Вымышленная')).length,t:extra.filter(x=>/^pt\\d+$/.test(x.id)).reduce((a,x)=>a+x.amountMinor,0),l:localStorage.getItem('proverka_metka')})";
async function whole(what, want) { start(); await page(); const r = JSON.parse(await js(look)); A(want.test(r.v), what + ': внутри версия', r.v); A(r.i === 40 && r.t === 61770 && r.l === 'цел', what + ': записи и профиль на месте', 'идей ' + r.i + ', сумма ' + r.t + ', метка ' + r.l); }
const almaty = ms => new Date(ms + 5 * 3600000).toISOString();   // iLife живёт по времени Алматы
async function remind(name, min) {
  const at = almaty(Date.now() + min * 60000 + 30000), d = at.slice(0, 10), t = at.slice(11, 16);
  await js(`dayplan.push({id:'pr${Date.now()}',kind:'task',text:${JSON.stringify(name)},note:'',times:['${t}'],mode:'once',date:'${d}',from:'${d}',to:'${d}',wd:[],every:2,notify:true,rateId:'',done:{},createdAt:Date.now(),updatedAt:Date.now()});saveDayPlan();nativeSync();await new Promise(r=>setTimeout(r,1500))`); return t;
}
const shown = n => ash('dumpsys notification --noredact').includes(n);
async function until(f, sec) { const s = Date.now(); while (Date.now() - s < sec * 1000) { if (f()) return Math.round((Date.now() - s) / 1000); await sleep(3000); } return -1; }
const part = async (n, f) => { say('\n' + n); try { await f(); } catch (e) { bad++; process.exitCode = 1; say('СБОЙ  ' + n + ': ' + e.message.split('\n')[0]); shot('sboj_' + bad); } };
(async () => {
  fs.mkdirSync(out, { recursive: true }); const sdk = +ash('getprop ro.build.version.sdk');
  say('Android ' + ash('getprop ro.build.version.release') + ' (API ' + sdk + '), эмулятор. WebView ' + ((ash('dumpsys webviewupdate').match(/Current WebView package[^\n]*\(([^)]*)\)/) || [])[1] || '?'));
  await part('1. Опубликованное приложение и вымышленные записи', async () => {
    A(/Success/.test(install('old.apk')), 'прежний APK установлен', ver()); if (sdk >= 33) ash('pm grant ' + PKG + ' android.permission.POST_NOTIFICATIONS'); start(); await page(180);
    say('      внутри ' + await js("const n=Date.now();for(let i=0;i<40;i++)ideas.push({id:'pa'+i,text:'Вымышленная идея '+i,tags:[],createdAt:n+i,updatedAt:n+i,author:'Проверка',files:[],track:null});saveIdeas();for(let i=0;i<60;i++)extra.push({id:'pt'+i,kind:'finance_tx',type:'expense',date:'2026-12-01',time:'',amountMinor:1000+i,currency:'KZT',category:'Еда',note:'вымышленная',createdAt:n,updatedAt:n});LS.set('extra',extra);localStorage.setItem('proverka_metka','цел');if(typeof ILStore!=='undefined'&&ILStore.flush)await ILStore.flush();await new Promise(r=>setTimeout(r,2500));return APP_VERSION"));
  });
  await part('2. Обновление поверх', async () => {
    A(/INSTALL_FAILED_UPDATE_INCOMPATIBLE|signatures do not match/i.test(install('other.apk')), 'APK с чужим ключом Android отклоняет, записи не трогает');
    A(/Success/.test(install('new.apk')) && ver() === '30000', '3.0.0 встала поверх без удаления', ver()); await whole('после обновления', /^3\.0\.0$/); shot('telefon_3.0.0');
    A(/Success/.test(install('new.apk')), 'повторная установка 3.0.0'); await whole('после повторной установки', /^3\.0\.0$/);
  });
  await part('3. Напоминание при закрытом приложении', async () => {
    say('      назначено на ' + await remind('Проверка напоминания раз', 2)); ash('input keyevent HOME'); await sleep(4000);
    for (let i = 0; i < 10 && ash('pidof ' + PKG); i++) { ash('am kill ' + PKG); await sleep(2000); }
    A(!ash('pidof ' + PKG), 'процесс iLife закрыт'); A(!shown('Проверка напоминания раз'), 'раньше времени не показано');
    const s = await until(() => shown('Проверка напоминания раз'), 300); A(s >= 0, 'уведомление пришло, секунд ожидания', s); ash('cmd statusbar expand-notifications'); await sleep(1500); shot('uvedomlenie'); ash('cmd statusbar collapse');
  });
  await part('4. Перезагрузка', async () => {
    start(); await page(); await remind('Проверка после перезагрузки', 7); ash('input keyevent HOME'); await sleep(2000); sh('reboot'); await sleep(8000); sh('wait-for-device');
    A(await until(() => ash('getprop sys.boot_completed') === '1', 300) >= 0, 'эмулятор перезагрузился'); await sleep(5000); ash('input keyevent 82');
    const back = await until(() => ash('dumpsys alarm').includes(PKG), 180); A(back >= 0, 'будильник восстановлен после загрузки, iLife не открывали; секунд ожидания', back); const n = await until(() => shown('Проверка после перезагрузки'), 540); A(n >= 0, 'напоминание пришло после перезагрузки, секунд ожидания', n);
  });
  await part('5. Виджет', async () => {
    A(ash('dumpsys appwidget').includes('MoneyWidget'), 'виджет iMoney есть в списке Android'); start(); await page();
    await js("imSave([{id:'w1',kind:'finance_tx',type:'expense',date:todayKey(),time:'',amountMinor:123400,currency:'KZT',category:'Еда',note:''}]);nativeSync();await new Promise(r=>setTimeout(r,1500))");
    sh('root'); await sleep(3000); sh('wait-for-device'); A(/123400/.test(ash('cat /data/data/' + PKG + '/shared_prefs/*.xml')), 'данные виджета обновились после операции'); sh('unroot'); await sleep(3000); sh('wait-for-device');
  });
  await part('6. Экраны телефона и планшета', async () => {
    for (const [n, size, dpi, rot] of [['Huawei, стоя', '1080x2400', 420, 0], ['Redmi Pad Pro, стоя', '1600x2560', 320, 0], ['Redmi Pad Pro, лёжа', '1600x2560', 320, 1]]) {
      ash('wm size ' + size); ash('wm density ' + dpi); ash('settings put system accelerometer_rotation 0'); ash('settings put system user_rotation ' + rot); await sleep(2500); start(); await page();
      const r = JSON.parse(await js("const fr=()=>new Promise(r=>setTimeout(r,120)),o=[];for(const t of ['today','day-card','ideas','finance','fin-overview','fin-subs','med-mood','project-hub','work','settings'])if(document.getElementById(t)){showTab(t);await fr();if(document.documentElement.scrollWidth>innerWidth+1)o.push(t)}showTab('today');await fr();return JSON.stringify({o,w:innerWidth,h:innerHeight})"));
      A(!r.o.length, n + ' (' + r.w + '×' + r.h + '): страницы не вылезают за экран', r.o.join(', ') || 'да'); await sleep(800); shot('ekran_' + size + '_' + rot);
    }
    ash('wm size reset'); ash('wm density reset'); ash('settings put system user_rotation 0');
  });
  await part('7. Запуск и память', async () => {
    const t = [], full = [], m = [];
    for (let i = 0; i < 5; i++) { ash('am force-stop ' + PKG); await sleep(1500); const a = Date.now(), r = start(); t.push(+(r.match(/TotalTime: (\d+)/) || [])[1]); await page(); full.push(Date.now() - a); await sleep(6000); m.push(Math.round(+(ash('dumpsys meminfo ' + PKG).match(/TOTAL(?: PSS)?:?\s+(\d+)/) || [])[1] / 1024)); }
    say('      окно, мс: медиана ' + med(t) + ' (' + t + ')'); say('      готовая страница, мс: медиана ' + med(full) + ' (' + full + ')'); say('      память приложения, МБ: медиана ' + med(m) + ' (' + m + ')');
  });
  await part('8. Возврат на 2.23.5 (сборка 30010)', async () => {
    A(/Success/.test(install('back.apk')) && ver() === '30010', 'возвратный APK встал поверх 3.0.0', ver()); await whole('после возврата', /^2\.23\.5/);
    A(/DOWNGRADE/i.test(install('new.apk')), '3.0.0 (30000) поверх 30010 Android не ставит: следующий номер должен быть больше');
  });
  say('\n' + (bad ? 'Не прошло: ' + bad : 'Всё прошло')); fs.writeFileSync(path.join(out, 'Otchet_Android_API' + sdk + '.txt'), log.join('\n') + '\n'); process.exit();
})();
