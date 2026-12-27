// Искусственные данные. Проверяется живой HTTP-сервер: права, подтверждение, срок, отпечаток, совместимость со старым мостом.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {createHash,randomBytes} from 'node:crypto';import {pathToFileURL,fileURLToPath} from 'node:url';
import adapter from '../../src/js/bridge-adapter.js';
const root=fileURLToPath(new URL('../..',import.meta.url));
import {boot,oldFile} from './helpers.mjs';
const now=Date.now(),D=new Date(now+18e6).toISOString().slice(0,10);
const db=()=>({extra:[{id:'a1',kind:'fin_account',name:'Карта',type:'card',openingMinor:1000},{id:'p1',kind:'fin_product',name:'Рис 1 кг',packQ:1000,packU:'кг'},{id:'s1',kind:'fin_sub',name:'ChatGPT',amountMinor:2000,currency:'USD',period:'month',next:D,status:'active'},{id:'t1',kind:'finance_tx',type:'expense',date:D,time:'',amountMinor:90000,currency:'KZT',category:'Продукты',shop:'Пример',accountId:'a1',items:[{name:'Рис 1 кг',productId:'p1',qtyMilli:1000,unit:'шт',priceMinor:90000,totalMinor:90000}],files:[{id:'SECRET_FILE'}],receiptKey:'fp:SECRET_KEY',updatedAt:50},{id:'t2',kind:'finance_tx',type:'refund',date:D,amountMinor:100,currency:'KZT',category:'Продукты',updatedAt:3}]});
test('MCP 3.0',async t=>{
 const mod=await import('../index.mjs'),{Store}=await import('../store.mjs');const{store,d,mcp}=await boot(mod,Store,t);
 const grant=g=>d('settings',{enabled:true,grants:g});const state=async()=>(await d('state')).json();
 await grant({finance:{read:true,write:true,auto:true},daycard:{write:true,auto:true}});let s=await state();assert.ok(s.caps.includes('finance3'));assert.equal(s.grants.finance.auto,false);assert.equal(s.grants.daycard.auto,false);assert.equal(s.grants.finance.delete,false);
 const rec=adapter.projection(db(),s.grants,s.caps);assert.ok(!JSON.stringify(rec).includes('SECRET'));assert.equal((await d('publish',{records:rec})).status,200);
 assert.equal((await mcp('finance_accounts')).accounts[0].balance_minor,1000-90000);assert.ok((await mcp('finance_categories')).categories.includes('Одежда и обувь'));assert.equal((await mcp('finance_stats')).months[0].expense_minor,89900);assert.equal((await mcp('finance_subscriptions')).subscriptions[0].name,'ChatGPT');assert.equal((await mcp('finance_price_history',{query:'рис'})).products[0].last_minor,90000);
 assert.match((await mcp('read_entries',{section:'finance',query:'рис'})).records[0].items_text,/Рис/);
 // пример владельца: кроссовки
 const buy={request_id:'sneakers-1',date:D,type:'expense',amount_minor:3400000,category:'Одежда и обувь',item:'Зимние кроссовки',confirmed:true};let q=await mcp('finance_add',buy);assert.equal(q.status,'pending');assert.equal((await mcp('finance_add',buy)).id,q.id,'повтор не создаёт вторую');assert.equal((await state()).queue.length,1);assert.equal((await mcp('finance_add',{...buy,amount_minor:1})).isError,true);
 assert.equal((await mcp('queue_status',{id:q.id})).status,'pending','confirmed=true ничего не подтверждает');
 const claim=await(await d('claim',{id:q.id})).json();let r=adapter.apply(db(),claim,now,'Тест');const n=r.records.at(-1);assert.deepEqual([n.amountMinor,n.items[0].name,n.date],[3400000,'Зимние кроссовки',D]);assert.equal((await d('settle',{id:q.id,claim:claim.claim,status:'applied'})).status,200);assert.equal(adapter.apply({extra:r.records},claim,now,'Тест').records.length,r.records.length,'повторное применение не дублирует');
 // изменение и удаление: отдельные права
 const del={request_id:'delete-0001',id:'t1',base_updated_at:50};assert.equal((await mcp('finance_delete',del)).isError,true);await grant({finance:{read:true,write:true,edit:true}});assert.equal((await mcp('finance_delete',del)).isError,true,'право изменения не даёт удалять');await grant({finance:{read:true,write:true,edit:true,delete:true}});q=await mcp('finance_delete',del);assert.equal(q.status,'pending');
 assert.equal((await d('claim',{id:q.id})).status,409,'без отпечатка нельзя');assert.equal((await d('claim',{id:q.id,digest:'другой'})).status,409);const item=(await state()).queue.find(x=>x.id===q.id);const c2=await(await d('claim',{id:q.id,digest:item.digest})).json();
 r=adapter.apply(db(),c2,now,'Тест');assert.ok(r.records.find(x=>x.id==='t1').deletedAt,'мягкое удаление, можно вернуть');const moved=db();moved.extra[3].updatedAt=51;assert.throws(()=>adapter.apply(moved,c2,now,'Тест'),/изменилась/);
 const up=adapter.apply({extra:[{...db().extra[4],id:'t9'}]},{id:'mcp_upd00001',kind:'finance_update',data:{id:'t9',base_updated_at:3,category:'Транспорт'}},now,'Т');assert.equal(up.records[0].category,'Транспорт');assert.throws(()=>adapter.apply(db(),{id:'mcp_upd00002',kind:'finance_update',data:{id:'t1',base_updated_at:50,amount_minor:5}},now,'Т'),/позиции/);
 // срок действия
 q=await mcp('finance_add',{...buy,request_id:'expire-0001'});store.update(s=>{s.queue[q.id].expiresAt=Date.now()-1;});assert.equal((await mcp('queue_status',{id:q.id})).status,'expired');assert.equal((await d('claim',{id:q.id})).status,409);assert.equal(store.state.queue[q.id].data,undefined);
 // отзыв права гасит ожидающее и сводку
 q=await mcp('finance_update',{request_id:'update-0001',id:'t1',base_updated_at:50,note:'x'});await grant({finance:{write:true}});assert.equal(store.state.queue[q.id].status,'rejected');assert.equal(store.state.projection.finance_meta,undefined);assert.equal((await mcp('finance_stats')).isError,true);
 assert.equal((await d('publish',{records:{finance:[]}})).status,200);await grant({finance:{read:true}});const bad=adapter.projection(db(),{finance:{read:true}},s.caps);bad.finance_meta.secret=1;assert.equal((await d('publish',{records:bad})).status,400,'лишние поля отклоняются');
});
test('новый iLife со старым мостом 2.23: снимок принимается, новые типы не отправляются',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'il-old-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));let ok=true;
 try{for(const f of ['server/index.mjs','server/store.mjs','server/oauth.mjs','server/package.json','src/js/bridge-schema.js']){fs.mkdirSync(path.dirname(path.join(dir,f)),{recursive:true});fs.writeFileSync(path.join(dir,f),oldFile(root,f));}}catch{ok=false;}
 if(!ok)return t.skip('нет истории Git');fs.symlinkSync(path.join(root,'server/node_modules'),path.join(dir,'server/node_modules'));
 const mod=await import(pathToFileURL(path.join(dir,'server/index.mjs'))),{Store}=await import(pathToFileURL(path.join(dir,'server/store.mjs')));const{d,mcp}=await boot(mod,Store,t);
 await d('settings',{enabled:true,grants:{finance:{read:true,write:true,edit:true,delete:true},daycard:{read:true}}});const s=await(await d('state')).json();const rec=adapter.projection(db(),{finance:{read:true}},s.caps||[]);assert.equal(rec.finance_meta,undefined);assert.equal(rec.finance.length,1);assert.equal((await d('publish',{records:rec})).status,200);
 const q=await mcp('finance_add',{request_id:'old-00001',date:D,type:'expense',amount_minor:100,category:'Тест'});assert.equal(q.status,'pending');const c=await(await d('claim',{id:q.id,digest:'любое'})).json();assert.equal(adapter.apply(db(),c,now,'Т').records.at(-1).amountMinor,100);
});
