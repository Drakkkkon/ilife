// Замер запуска, переходов и памяти: node tools/ui-test/measure.cjs <папка сайта> [ещё папки]. Данные вымышленные (seed.js), сети нет.
const {chromium}=require('playwright'),http=require('http'),fs=require('fs'),path=require('path');const med=a=>a.sort((x,y)=>x-y)[a.length>>1];
const T={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'};const seed=fs.readFileSync(path.join(__dirname,'seed.js'),'utf8');
(async()=>{const out={};const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--js-flags=--expose-gc','--enable-precise-memory-info']});
const dirs=process.argv.slice(2);const st=dirs.map(()=>({start:[],mem:[],nodes:[],tabs:[]}));
for(let round=0;round<5;round++)for(let i=0;i<dirs.length;i++){const root=path.resolve(dirs[i]);const sv=http.createServer((q,r)=>fs.readFile(path.join(root,decodeURIComponent(q.url.split('?')[0])),(e,b)=>{r.writeHead(e?404:200,{'Content-Type':T[path.extname(q.url.split('?')[0])]||'application/octet-stream'});r.end(b)}));await new Promise(r=>sv.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+sv.address().port;
 const c=await br.newContext({viewport:{width:1366,height:860},serviceWorkers:'block',timezoneId:'Asia/Almaty',locale:'ru-RU'});await c.route('**/*',r=>/^(data|blob):/.test(r.request().url())||r.request().url().startsWith(base)?r.continue():r.abort());const p=await c.newPage();
 // первый запуск готовит записи, меряется второй (обычный)
 const ready=()=>p.waitForFunction(()=>typeof showTab==='function'&&document.readyState==='complete'&&typeof gBaseline!=='undefined'&&gBaseline);
 await p.goto(base+'/index.html');await ready();await p.waitForTimeout(300);
 await p.evaluate(()=>{const n=[];for(let i=0;i<400;i++)n.push({id:'zz'+i,text:'Вымышленная идея '+i,createdAt:1700000000000+i});localStorage.setItem('ilife_ideas',JSON.stringify(n));});
 const t0=Date.now();await p.goto(base+'/index.html');await ready();st[i].start.push(Date.now()-t0);await p.waitForTimeout(700);
 const r=await p.evaluate(async()=>{const fr=()=>new Promise(r=>requestAnimationFrame(()=>setTimeout(r,0)));const a=[];for(const x of ['ideas','timeline','finance','med-mood','settings','today','movies','dayplan'])if(document.getElementById(x)){const t=performance.now();showTab(x);await fr();a.push(performance.now()-t)}showTab('today');await fr();gc();gc();return{tabs:a.reduce((x,y)=>x+y,0)/a.length,mem:performance.memory.usedJSHeapSize/1048576,nodes:document.getElementsByTagName('*').length,n:a.length,v:APP_VERSION}});
 st[i].tabs.push(r.tabs);st[i].mem.push(r.mem);st[i].nodes.push(r.nodes);st[i].v=r.v;st[i].n=r.n;await c.close();sv.close()}
 for(const s of st)console.log(s.v,'| запуск',med(s.start),'мс | переход',med(s.tabs).toFixed(0),'мс (',s.n,'страниц ) | память JS',med(s.mem).toFixed(1),'МБ | элементов',med(s.nodes));await br.close()})();
