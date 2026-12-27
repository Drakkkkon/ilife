// Оформление Hub Tree: первый запуск, сохранность записей, выбор, отмена, файлы тем, дерево, общая тема, возврат к прежним темам. node look.cjs
const {chromium}=require('playwright'),http=require('http'),fs=require('fs'),path=require('path'),ROOT=path.resolve(__dirname,'../..');let bad=0,n=0;
const T={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'},sv=http.createServer((q,r)=>fs.readFile(path.join(ROOT,decodeURIComponent(q.url.split('?')[0])),(e,b)=>{r.writeHead(e?404:200,{'Content-Type':T[path.extname(q.url.split('?')[0])]||'application/octet-stream'});r.end(b)}));
const ok=(v,t,x)=>{n++;if(!v)bad++;console.log(v?'ok  ':'НЕТ ',t,v?'':JSON.stringify(x))};
(async()=>{await new Promise(r=>sv.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+sv.address().port,br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
 const ctx=async(init,x={})=>{const c=await br.newContext({viewport:{width:1366,height:820},serviceWorkers:'block',locale:'ru-RU',timezoneId:'Asia/Almaty',...x});await c.route('**/*',r=>/^(data|blob):/.test(r.request().url())||r.request().url().startsWith(base)?r.continue():r.abort());if(init)await c.addInitScript(init);c.go=async()=>{const p=await c.newPage();p.errs=[];p.on('pageerror',e=>p.errs.push(e.message));await p.goto(base+'/index.html');await p.waitForFunction(()=>typeof lkNow==='function'&&typeof ntRender==='function'&&!!document.querySelector('#unified-sidebar'));await p.waitForTimeout(250);return p};return c};
 const shown=p=>p.evaluate(()=>({look:document.documentElement.dataset.look||'',bg:getComputedStyle(document.body).backgroundColor,theme:settings.theme,before:settings.theme_before}));

 // 1. первый запуск поверх записей прежней версии
 let c=await ctx(),p=await c.go();
 const set0=await p.evaluate(()=>{localStorage.clear();const s={theme:'fluent-light',font:'onest',lastTab:'diary',v3hubless:1};localStorage.setItem('ilife_settings',JSON.stringify(s));localStorage.setItem('ilife_ideas',JSON.stringify([{id:'i1',text:'Проверка',createdAt:1}]));localStorage.setItem('ilife_unified_home',JSON.stringify({order:['diary','tasks'],hidden:['money'],large:['diary']}));return Object.keys(localStorage).length});
 await p.close();p=await c.go();let s=await shown(p);
 ok(s.look==='hub'&&s.bg==='rgb(16, 16, 17)'&&s.before&&s.before!=='hubtree','первый запуск: Neon Tangerine включена, прежняя тема запомнена',s);
 ok(await p.evaluate(()=>JSON.parse(localStorage.getItem('ilife_ideas'))[0].text==='Проверка'&&JSON.parse(localStorage.getItem('ilife_unified_home')).hidden[0]==='money'),'записи и расположение карточек на месте');
 // 2. все страницы есть в дереве, каждая открывается, строка отмечена
 const miss=await p.evaluate(()=>{const has=new Set(NT_ALL.map(t=>t[0]));return TABS.filter(t=>!has.has(t))});
 ok(!miss.length,'каждая страница есть в дереве',miss);
 const off=await p.evaluate(()=>{const o=[];for(const [id] of NT_ALL){if(id[0]==='!')continue;showTab(id);const r=[...document.querySelectorAll('.nt-row.active')];if(settings.lastTab!==id||r.length!==1||!r[0].offsetParent)o.push(id)}return o});
 ok(!off.length,'открытая страница отмечена и видна в дереве',off);
 // 3. поиск, свёрнутые группы, избранное и ширина переживают перезапуск
 await p.fill('#nt-find','лек');ok((await p.locator('.nt-row:visible').allTextContents()).join()==='Лекарства','поиск раздела',await p.locator('.nt-row:visible').allTextContents());await p.fill('#nt-find','');
 await p.evaluate(()=>showTab('today'));await p.click('[data-nt-fold="health"]');await p.click('[data-nt="day-cal"]',{button:'right'});
 const g=await p.locator('.nt-grip').boundingBox();await p.mouse.move(g.x+3,300);await p.mouse.down();await p.mouse.move(g.x+43,300,{steps:4});await p.mouse.up();
 await p.close();p=await c.go();
 let t=await p.evaluate(()=>({w:document.querySelector('.sidebar').offsetWidth,shut:document.querySelector('[data-nt-group="health"]').classList.contains('is-shut'),pin:document.querySelector('[data-nt-group="pins"]')?.textContent||''}));
 ok(t.shut&&t.pin.includes('Календарь')&&t.w>=270,'группы, избранное и ширина запомнены',t);
 // 4. выбор, отмена, перезапуск
 await p.evaluate(()=>showTab('look'));await p.click('[data-lk-theme="light"]');await p.click('[data-lk-color="#5b5bd6"], #lk-accents .lk-sw >> nth=0');s=await shown(p);ok(s.bg!=='rgb(16, 16, 17)','светлая тема применилась сразу',s);
 await p.click('#lk-undo');await p.click('#lk-undo');s=await shown(p);ok(s.bg==='rgb(16, 16, 17)','две отмены вернули прежний вид',s);
 await p.fill('#lk-hex','255, 0, 128');await p.press('#lk-hex','Enter');await p.click('#lk-density [data-v="compact"]');await p.close();p=await c.go();
 t=await p.evaluate(()=>[look.accent,look.density,settings.theme]);ok(t.join()==='#ff0080,compact,hubtree','свой цвет и плотность пережили перезапуск',t);
 // 5. файлы тем
 await p.evaluate(()=>showTab('look'));const take=raw=>p.evaluate(raw=>{const a=JSON.stringify(look),k=lkPresets().length;lkTake(raw);return{same:JSON.stringify(look)===a,add:lkPresets().length-k,note:document.querySelector('#lk-note').textContent,html:document.querySelector('#lk-presets').innerHTML}},raw);
 let r=await take('{"format":"hub-tree-theme","v":1,"name":"<img src=x onerror=window.__x=1>","look":{"theme":"oled","accent":"#1fc8c0","script":"alert(1)","custom":{"bg":"url(http://a)"}}}');
 ok(r.same&&r.add===1&&/script/.test(r.note)&&!/<img/.test(r.html)&&!await p.evaluate(()=>window.__x),'файл темы: незнакомое пропущено, код не исполнен, вид сам не меняется',r.note);
 for(const [name,raw] of [['обрывок','{"format":"hub-tree'],['чужой файл','{"a":1}'],['новый формат','{"format":"hub-tree-theme","v":99,"name":"x","look":{}}'],['слишком большой','x'.repeat(70000)]]){r=await take(raw);ok(r.same&&r.add===0,'не принят: '+name,r.note)}
 const back=await p.evaluate(()=>{const o=HubTree.unpack(HubTree.pack('Моя',look));return JSON.stringify(o.look)===JSON.stringify(HubTree.clean(look)[0])});ok(back,'сохранённая в файл тема читается такой же');
 // 6. прежние темы и обратно
 await p.click('#lk-before');s=await shown(p);ok(s.look===''&&s.theme===s.before,'прежняя тема возвращается кнопкой',s);await p.close();p=await c.go();s=await shown(p);ok(s.look==='','после перезапуска прежняя тема остаётся, повторного включения нет',s);
 await p.evaluate(()=>showTab('look'));await p.click('#lk-before');s=await shown(p);ok(s.look==='hub','Hub Tree включается снова',s);
 // 7. карточки «Моего дня»: исходное расположение
 await p.evaluate(()=>showTab('today'));await p.locator('#today button',{hasText:'Карточки'}).first().click();await p.click('[data-card-reset]');await p.locator('.sheet button',{hasText:'Сохранить'}).last().click();
 ok(await p.evaluate(()=>{const v=LS.get('unified_home',{}),d=unLayout({});return JSON.stringify(unLayout(v))===JSON.stringify(d)}),'исходное расположение карточек');
 ok(!p.errs.length,'ошибок на странице нет',p.errs);await c.close();
 // 8. испорченные настройки
 c=await ctx(()=>{if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('ilife_look','{"theme":');}});p=await c.go();s=await shown(p);
 ok(s.look==='hub'&&s.bg==='rgb(16, 16, 17)'&&await p.evaluate(()=>localStorage.getItem('ilife_look_broken')==='{"theme":'),'повреждённая настройка отложена, iLife открылась',s);await c.close();
 // 9. общая тема из программы для Windows
 const H=v=>`Object.defineProperty(window,'__HUBTREE__',{value:${JSON.stringify(v)}});window.__ILIFE_DESKTOP__=true;window.__m=[];window.chrome=window.chrome||{};window.chrome.webview={postMessage:m=>window.__m.push(m),addEventListener(){}}`;
 const theme={format:'hub-tree-theme',v:1,name:'Общая',look:{theme:'light',accent:'#614df7',density:'compact'}};
 c=await ctx(H({mode:'shared',accent:'',theme}));p=await c.go();t=await p.evaluate(()=>[lkNow().theme,lkNow().accent,document.documentElement.dataset.mode,window.__m.filter(x=>x.startsWith('look:')).pop(),look.theme]);
 ok(t[0]==='light'&&t[1]==='#614df7'&&t[2]==='light'&&/"theme":"light"/.test(t[3])&&t[4]==='custom','общая тема действует, своя сохранена, программе сообщён цвет',t);
 await p.evaluate(()=>showTab('look'));await p.click('#lk-shared');s=await shown(p);ok(s.bg==='rgb(16, 16, 17)','своё оформление поверх общей темы',s);await c.close();
 c=await ctx(H({mode:'accent',accent:'',theme}));p=await c.go();t=await p.evaluate(()=>lkNow().accent);ok(t==='#ff681d','общая тема со своим цветом',t);await c.close();
 c=await ctx(H({mode:'shared',theme:{format:'x'}}));p=await c.go();s=await shown(p);ok(s.bg==='rgb(16, 16, 17)'&&!p.errs.length,'негодная общая тема не мешает',[s,p.errs]);await c.close();
 // 10. анимации и система
 c=await ctx(null,{reducedMotion:'reduce'});p=await c.go();t=await p.evaluate(()=>getComputedStyle(document.querySelector('.tab.is-active')).animationDuration);ok(parseFloat(t)<=.001,'системный запрет анимаций соблюдается',t);await c.close();
 // 11. снимок настроек: копия содержит оформление и возвращает его
 c=await ctx();p=await c.go();t=await p.evaluate(async()=>{lkChange({theme:'oled'});const v=(await ILBackup.collect()).prefs;lkChange({theme:'warm'});ILBackup.prefsPut(v);look=lkRead();applyTheme(settings.theme);return [lkNow().theme,getComputedStyle(document.body).backgroundColor]});ok(t.join()==='oled,rgb(0, 0, 0)','оформление входит в копию и возвращается из неё',t);await c.close();
 console.log('Итого '+(n-bad)+' из '+n);await br.close();sv.close();process.exit(bad?1:0)})();
