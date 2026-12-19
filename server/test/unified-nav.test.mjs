import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const source=fs.readFileSync(new URL('../../src/js/unified-nav.js',import.meta.url),'utf8');
const html=fs.readFileSync(new URL('../../index.html',import.meta.url),'utf8');
const ctx=vm.createContext({});
vm.runInContext(source,ctx);
test('seven sections cover every original page without duplicates',()=>{
 const tabs=JSON.parse(vm.runInContext('JSON.stringify(IL_NAV.flatMap(g=>g.tabs.map(t=>t[0])))',ctx));
 assert.equal(vm.runInContext('IL_NAV.length',ctx),7);
 assert.equal(new Set(tabs).size,tabs.length);
 for(const name of ['today','day-summary','day-stats','day-plan','day-cal','day-habits','day-people','diary','diary-shelf','med-mood','med-schedule','med-rx','med-orders','finance','todo','ideas','scripts','dnd-games','dnd-builder','dnd-chars','dnd-visual','dnd-plot','dnd-settings','movies','music','comics','sovsek','work','project-hub']){
 assert.ok(tabs.includes(name),name);assert.ok(html.includes('id="'+name+'"'),name);
 }
});
test('old or malformed home preferences do not hide new cards',()=>{
 const cfg=JSON.parse(vm.runInContext('JSON.stringify(unLayout({order:["tasks","missing","tasks"],hidden:["mood","missing"],large:["money"]}))',ctx));
 assert.equal(cfg.order.length,10);assert.equal(cfg.order[0],'tasks');assert.deepEqual(cfg.hidden,['mood']);assert.deepEqual(cfg.large,['money']);
 assert.equal(vm.runInContext('unLayout(null).order.length',ctx),10);
});
test('map selection is a view filter, never a write or migration',()=>{
 vm.runInContext('const dndGames=[{id:"map",plot:{items:[{id:"b",t:"block"},{id:"c",t:"conn"}]}},{id:"game"}];const LS={get:()=>"map"};const dndGame=id=>dndGames.find(x=>x.id===id)',ctx);
 assert.equal(vm.runInContext('unGameList().length',ctx),1);
 assert.equal(vm.runInContext('unBlocks(unMap()).length',ctx),1);
 assert.equal(vm.runInContext('dndGames.length',ctx),2);
 assert.equal(vm.runInContext('unMap().plot.items.length',ctx),2);
});
