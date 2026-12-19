import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const summary=fs.readFileSync(new URL('../../src/js/day-summary.js',import.meta.url),'utf8');
const bridge=fs.readFileSync(new URL('../../src/js/bridge.js',import.meta.url),'utf8');
const clone=x=>JSON.parse(JSON.stringify(x));
test('day grouping, date boundaries and finances never infer missing prices',()=>{
 const ctx=vm.createContext({dayKey:ms=>new Date(ms+5*3600000).toISOString().slice(0,10)});
 vm.runInContext(summary,ctx);
 assert.equal(vm.runInContext("dsShift('2026-12-31',1)",ctx),'2027-01-01');
 assert.equal(vm.runInContext("dsValidDate('2026-02-30')",ctx),false);
 assert.equal(vm.runInContext("dsDateOf({data:{date:'2026-12-01'},at:0})",ctx),'2026-12-01');
 assert.equal(vm.runInContext("dsDateOf({data:{},at:Date.parse('2026-12-18T20:00:00Z')})",ctx),'2026-12-19');
 assert.deepEqual(clone(vm.runInContext("dsFinance([{price:200,currency:'KZT'},{price:2,currency:'USD'},{price:0,currency:'KZT'},{price:null}])",ctx)),{totals:{KZT:200,USD:2},missing:1});
});
test('summary never exposes locked diary or mood in pending preview',()=>{
 const ctx=vm.createContext({lkLocked:()=>true,ILBridgeSchema:{fields:{diary_append:['diary'],mood_add:['mood']}}});
 vm.runInContext(summary,ctx);
 assert.equal(vm.runInContext("dsPendingLabel({kind:'diary_append',data:{text:'private'}})",ctx),'Личная запись скрыта замком');
 assert.equal(vm.runInContext("dsPendingLabel({kind:'mood_add',data:{note:'private'}})",ctx),'Личная запись скрыта замком');
});
function bridgeCtx(){
 const writes=[],requests=[],syncs=[];
 const ctx=vm.createContext({sessionStorage:{getItem:()=> 'fake-token'},LS:{get:()=> 'https://test.example'},window:{addEventListener(){},MMAccount:{user:()=>({uid:'owner'})}},URL,Map,structuredClone,lkLocked:()=>false,ILBridgeSchema:{fields:{medication_taken:['meds'],diary_append:['diary']}}});
 vm.runInContext(bridge,ctx);
 ctx.fakeApi=async(path,data)=>{requests.push([path,data.id]);return path==='claim'?{...ctx.previews.find(p=>p.id===data.id),claim:'claim'}:{}};
 ctx.fakeWrite=q=>writes.push(q.id);
 ctx.fakeSync=async()=>syncs.push(true);
 vm.runInContext('ilBridgeApi=fakeApi;ilBridgeWrite=fakeWrite;ilBridgeSync=fakeSync',ctx);
 return {ctx,writes,requests,syncs};
}
test('one batch saves only the reviewed snapshot and syncs once',async()=>{
 const {ctx,writes,requests,syncs}=bridgeCtx();
 ctx.previews=[{id:'mcp_first',kind:'medication_taken',data:{date:'2026-12-19'}},{id:'mcp_second',kind:'diary_append',data:{text:'exact'}},{id:'mcp_new',kind:'medication_taken',data:{date:'2026-12-19'}}];
 const result=await vm.runInContext('ilBridgeConfirmBatch(previews.slice(0,2))',ctx);
 assert.equal(result.filter(r=>r.ok).length,2);assert.deepEqual(writes,['mcp_first','mcp_second']);assert.equal(requests.length,4);assert.equal(syncs.length,1);
});
test('changed or protected entries are not silently applied',async()=>{
 const {ctx,writes,requests}=bridgeCtx();
 ctx.previews=[{id:'mcp_first',kind:'medication_taken',data:{date:'2026-12-19'}},{id:'mcp_second',kind:'diary_append',data:{text:'exact'}}];
 ctx.lkLocked=()=>true;
 const result=await vm.runInContext("ilBridgeConfirmBatch([{...previews[0],data:{date:'2026-12-18'}},previews[1]])",ctx);
 assert.equal(result.filter(r=>r.ok).length,0);assert.equal(writes.length,0);assert.deepEqual(requests,[['claim','mcp_first'],['settle','mcp_first']]);
});
