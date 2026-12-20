import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import adapter from '../../src/js/bridge-adapter.js';
const source=fs.readFileSync(new URL('../../src/js/bridge.js',import.meta.url),'utf8');
function fixture(){
 let time=1,fail=false,send=[];
 const ctx=vm.createContext({sessionStorage:{getItem:()=> 'fake-token'},LS:{get:()=> 'https://test.example'},window:{addEventListener(){},MMAccount:{user:()=>({uid:'owner'})}},URL,Map,setTimeout,clearTimeout,
  ILBridgeAdapter:adapter,ILBridgeSchema:{fields:{}},fakeSnapshot:()=>({ideas:[{id:'old',text:'unchanged',project:'iLife'}],ideaProjects:['iLife','Empty']}),
  fakeDraw:()=>{},fakeStatus:()=>{},fmtDateTime:x=>String(x),
  fakeApi:async(path,data)=>{if(path==='state')return {enabled:true,grants:{ideas:{read:true}},syncedAt:time,queue:[]};if(path==='publish'){send.push(data.records);if(fail)throw Error('503');return {ok:true,syncedAt:++time};}throw Error('unexpected');}});
 vm.runInContext(source,ctx);vm.runInContext('ilBridgeApi=fakeApi;ilBridgeSnapshot=fakeSnapshot;ilBridgeDraw=fakeDraw;ilBridgeStatus=fakeStatus',ctx);
 return {ctx,send,fail:v=>fail=v};
}
test('manual refresh republishes unchanged snapshot; failed publish never marks it sent',async()=>{
 const f=fixture(); const run=expr=>vm.runInContext(expr,f.ctx);
 assert.equal(await run('ilBridgeSync()'),true);assert.equal(f.send.length,1);
 assert.equal(await run('ilBridgeSync()'),true);assert.equal(f.send.length,1);
 assert.equal(await run('ilBridgeManualRefresh()'),true);assert.equal(f.send.length,2);
 assert.deepEqual(f.send[1].idea_projects,['iLife','Empty']);
 f.fail(true);assert.equal(await run('ilBridgeManualRefresh()'),false);assert.equal(run('ilBridgeLastPublish'),'');
 f.fail(false);assert.equal(await run('ilBridgeSync()'),true);assert.equal(f.send.length,4);
});
test('manual refresh while busy retries rather than silently losing request',async()=>{
 const f=fixture();const run=expr=>vm.runInContext(expr,f.ctx);
 run('ilBridgeBusy=true');assert.equal(await run('ilBridgeManualRefresh()'),false);run('ilBridgeBusy=false');
 await new Promise(r=>setTimeout(r,420));assert.equal(f.send.length,1);
});
