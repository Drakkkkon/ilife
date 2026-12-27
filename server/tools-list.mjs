// Печатает инструменты моста и их схемы так, как их видит ChatGPT (tools/list на живом сервере с временными ключами).
//   node tools-list.mjs [--md]
import {boot} from './test/helpers.mjs';import {createApp} from './index.mjs';import {Store} from './store.mjs';import schema from '../src/js/bridge-schema.js';
const off=[],t={after:f=>off.push(f)},{list}=await boot({createApp},Store,t);const {tools}=await list();for(const f of off)f();
if(process.argv[2]!=='--md'){console.log(JSON.stringify(tools,null,1));process.exit(0);}
const {fields,permOf,manualOnly,TTL,sectionOf,sections}=schema,ty=p=>p.enum?p.enum.join(' \\| '):(Array.isArray(p.type)?p.type.join('/'):p.type||'—')+(p.pattern?' `'+p.pattern.replace(/\|/g,'\\|')+'`':'');
console.log('| Инструмент | Раздел | Право | Подтверждение | Срок | Поля (* обязательное) |\n|---|---|---|---|---|---|');
for(const x of tools){const k=fields[x.name],p=k&&permOf(x.name),sec=k&&sectionOf(x.name,true),req=x.inputSchema.required||[];const f=Object.entries(x.inputSchema.properties||{}).map(([n,v])=>n+(req.includes(n)?'*':'')+': '+ty(v)).join('; ')||'нет';
 console.log('| `'+x.name+'` | '+(k?sections[sec]?.name||sections[sec]||sec:x.name.startsWith('finance_')?'Финансы':'любой разрешённый')+' | '+({read:'чтение',write:'добавление',edit:'изменение',delete:'удаление'}[p||'read'])+' | '+(!k?'не нужно, только чтение':p!=='write'||manualOnly(sec)?'всегда вручную':'вручную или «Без вопроса»')+' | '+(k?Math.round(TTL[p]/3600000)+' ч':'—')+' | '+f+' |');}
