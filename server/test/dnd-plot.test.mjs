import test from 'node:test';
import assert from 'node:assert/strict';
import schema from '../../src/js/bridge-schema.js';
import adapter from '../../src/js/bridge-adapter.js';
const state={dnd:[{id:'game',title:'Campaign',files:{asset:{name:'secret file'}},chars:[{id:'hero'}],plot:{items:[{id:'start',t:'block',title:'Start',x:0,y:0,w:240,h:150},{id:'hidden',t:'block',title:'Secret',secret:true},{id:'connection',t:'conn',from:{id:'start'},to:{id:'hidden'}}]}},{id:'other',plot:{items:[{id:'foreign',t:'block'}]}}],diary:[{id:'entry',text:'unchanged'}]};
const patch={id:'mcp_dnd_test01',kind:'dnd_plot_patch',data:{game_id:'game',changes:{blocks:[{ref:'new:forest',title:'Forest',kind:'loc'},{ref:'new:castle',title:'Castle',kind:'scene'}],links:[{from:'start',to:'new:forest',label:'go'},{from:'new:forest',to:'new:castle'}]}}};
test('atomic story additions, links and exact retry preserve other records',()=>{
 const original=structuredClone(state);const r=adapter.apply(state,patch,123,'Test');
 assert.deepEqual(state,original);assert.equal(r.key,'dnd');const g=r.records[0];
 assert.deepEqual(g.files,state.dnd[0].files);assert.deepEqual(g.chars,state.dnd[0].chars);assert.deepEqual(r.records[1],state.dnd[1]);
 assert.equal(g.plot.items.length,7);assert.equal(g.plot.items.find(n=>n.id==='mcp_dnd_test01_c0').to.id,'mcp_dnd_test01_b0');
 assert.equal(g.bridgePlotHistory[0].created.length,4);
 assert.deepEqual(adapter.apply({...state,dnd:r.records},patch,456).records,r.records);
});
test('reject invalid alias, extra properties, cross-campaign links and invalid endpoints atomically',()=>{
 const base=structuredClone(patch);base.data.changes.links[0].to='foreign';
 assert.throws(()=>adapter.apply(state,base,123));assert.equal(state.dnd[0].plot.items.length,3);
 const wrong=structuredClone(patch);wrong.data.changes.blocks[1].ref='new:forest';assert.throws(()=>schema.validate(wrong.kind,wrong.data));
 const extra=structuredClone(patch);extra.data.changes.blocks[0].danger=true;assert.throws(()=>schema.validate(extra.kind,extra.data));
 const missing=structuredClone(patch);missing.data.changes.links[0].to='new:missing';assert.throws(()=>schema.validate(missing.kind,missing.data));
});
test('explicit separate read grant, no secrets, character or file data',()=>{
 assert.equal(adapter.projection(state,{dnd:{read:true}}).dnd_plot,undefined);
 const p=adapter.projection(state,{dnd_plot:{read:true}});assert.ok(p.dnd_plot.some(x=>x.id==='start'));assert.ok(!JSON.stringify(p).includes('Secret'));assert.ok(!JSON.stringify(p).includes('secret file'));assert.ok(!JSON.stringify(p).includes('hero'));assert.ok(!p.dnd_plot.some(x=>x.id==='connection'));
});
