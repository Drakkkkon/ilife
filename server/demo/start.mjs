// Отдельная тестовая среда моста: свои ключи, свой файл состояния, вымышленные записи. С рабочим мостом и iLife не связана.
//   node demo/start.mjs --url https://адрес-туннеля [--redirect URI] [--health2] [--port 8788]
// В этом окне владелец видит каждый запрос ChatGPT и решает: д — записать, н — отклонить. Ctrl+C останавливает и стирает среду.
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import readline from 'node:readline';import {randomBytes} from 'node:crypto';import {pathToFileURL} from 'node:url';
import {createApp,readConfig} from '../index.mjs';import {Store} from '../store.mjs';import {make} from './data.mjs';
import adapter from '../../src/js/bridge-adapter.js';import schema from '../../src/js/bridge-schema.js';
export const DEMO_GRANTS=()=>{const g={};for(const k of Object.keys(schema.sections))if(!schema.health2.includes(k))g[k]={read:true,write:true,edit:true,delete:true};return g;};   // «без вопроса» не включено нигде
export async function startDemo({url='http://127.0.0.1:8788',redirect='https://chatgpt.com/connector_platform_oauth_redirect',health2=false,port=8788}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ilife-demo-')),key=()=>randomBytes(32).toString('hex'),owner=key(),device=key();
 const config=readConfig({ILIFE_PUBLIC_URL:url,ILIFE_OWNER_SECRET:owner,ILIFE_DEVICE_KEY:device,ILIFE_OAUTH_REDIRECTS:redirect,ILIFE_HEALTH2:health2?'on':'off',PORT:String(port)});
 const store=new Store(path.join(dir,'demo.enc'),key()),srv=createApp(config,store).listen(port,'127.0.0.1');await new Promise((r,j)=>{srv.once('listening',r);srv.once('error',j);});
 const base='http://127.0.0.1:'+srv.address().port;let data=make();const client={caps:health2?['health2']:[]};
 const api=async(p,b)=>{const r=await fetch(base+'/device/'+p,{method:b?'POST':'GET',headers:{Authorization:'Bearer '+device,'Content-Type':'application/json'},body:b&&JSON.stringify(b)});if(!r.ok)throw Error(p+': '+r.status+' '+(await r.text()));return r.json();};
 const publish=async()=>{const s=await api('state');await api('publish',{records:adapter.projection(data,s.grants,s.caps),client});};
 const grants=DEMO_GRANTS();if(health2)for(const k of schema.health2)grants[k]={read:true};await api('settings',{enabled:true,grants,client});await publish();
 return {base,owner,store,srv,publish,data:()=>data,state:()=>api('state'),
  async decide(q,yes){if(!yes)return api('reject',{id:q.id});const c=await api('claim',{id:q.id,digest:q.digest});try{if(JSON.stringify(c.data)!==JSON.stringify(q.data))throw Error('запрос отличается от показанного');const r=adapter.apply(data,c,Date.now(),'Демо');data={...data,[r.key]:r.records};await api('settle',{id:q.id,claim:c.claim,status:'applied'});await publish();}catch(e){await api('settle',{id:q.id,claim:c.claim,status:'error'}).catch(()=>{});throw e;}},
  async revoke(){await api('settings',{enabled:false,grants:{}});},
  stop(){srv.close();srv.closeAllConnections?.();fs.rmSync(dir,{recursive:true,force:true});}};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const arg=n=>{const i=process.argv.indexOf('--'+n);return i<0?undefined:process.argv[i+1];},url=arg('url');
 if(!url){console.log('Нужен адрес HTTPS-туннеля: node demo/start.mjs --url https://…');process.exit(1);}
 const d=await startDemo({url,redirect:arg('redirect'),health2:process.argv.includes('--health2'),port:Number(arg('port')||8788)});
 console.log('\nТЕСТОВАЯ СРЕДА iLife MCP. Все записи вымышленные.\nАдрес для ChatGPT: '+new URL('/mcp',url)+'\nКод владельца (вводится на странице подключения): '+d.owner+'\nЗдоровье и документы врача: '+(process.argv.includes('--health2')?'открыты для чтения':'закрыты')+'\n\nЖду запросы. Отозвать доступ: введите «стоп».\n');
 const rl=readline.createInterface({input:process.stdin,output:process.stdout});let shown=null;
 const next=async()=>{if(shown)return;const q=(await d.state()).queue.find(x=>x.status!=='claimed');if(!q)return;shown=q;console.log('\nЗапрос «'+q.kind+'» ('+q.id+')\n'+JSON.stringify(q.data,null,1));rl.setPrompt('Записать? д/н: ');rl.prompt();};
 rl.on('line',async l=>{const a=l.trim().toLowerCase();if(a==='стоп'){await d.revoke();console.log('Доступ отозван: ChatGPT больше ничего не прочитает.');return;}if(!shown||!['д','н','y','n'].includes(a))return;const q=shown;try{await d.decide(q,a==='д'||a==='y');console.log(a==='д'||a==='y'?'Записано.':'Отклонено.');}catch(e){console.log('Не записано: '+e.message);}shown=null;});
 setInterval(()=>next().catch(e=>console.log(e.message)),1500);const end=()=>{d.stop();process.exit(0);};process.on('SIGINT',end);rl.on('close',end);
}
