import test from 'node:test';
import assert from 'node:assert/strict';
import L from '../../src/js/life-core.js';
import M from '../../src/js/imoney-core.js';
const plan=(o={})=>({id:'p1',kind:'plan',drug:'Витамин',from:'2026-01-01',to:'',mode:'daily',times:['08:00','20:00'],taken:{},...o});
const stock=(o={})=>({id:'s1',name:'витамин',qtyMilli:10000,unit:'таблеток',day:'2026-01-10',time:'12:00',per:{},...o});
test('остаток: вычитаются только приёмы после пересчёта, снятая отметка возвращает запас',()=>{
 const p=plan({taken:{'2026-01-09':['08:00','20:00'],'2026-01-10':['08:00','20:00'],'2026-01-11':['08:00']}});
 assert.equal(L.stockLeft(stock(),[p]),8000);p.taken['2026-01-11']=[];assert.equal(L.stockLeft(stock(),[p]),9000);
 assert.equal(L.stockLeft(stock({per:{p1:500}}),[plan({taken:{'2026-01-11':['08:00']}})]),9500);assert.equal(L.stockLeft(stock(),[plan({drug:'Другое',taken:{'2026-01-11':['08:00']}})]),10000);
});
test('на сколько хватит: день, график через день, конец курса раньше запаса',()=>{
 const u=L.stockUntil(stock(),[plan()],'2026-01-11');assert.deepEqual([u.days,u.until,u.need],[5,'2026-01-15',true]);
 assert.equal(L.stockUntil(stock(),[plan({mode:'every',every:2})],'2026-01-11').days,10);assert.equal(L.stockUntil(stock(),[plan({to:'2026-01-12'})],'2026-01-11').need,false);
 assert.equal(L.stockLow(stock({warn:5}),[plan()],'2026-01-11'),true);assert.equal(L.stockLow(stock({warn:3}),[plan()],'2026-01-11'),false);assert.equal(L.stockUntil(stock({qtyMilli:0}),[plan()],'2026-01-11').days,0);
});
test('пропуски: недавний приём ещё не пропущен, принятый не показывается, причина находится',()=>{
 const p=plan({from:'2026-01-10',taken:{'2026-01-10':['08:00']}}),sk=[{id:L.skipId('p1','2026-01-10','20:00'),reason:'забыл'}];const m=L.missed([p],sk,'2026-01-11','08:30',14);
 assert.deepEqual(m.map(x=>[x.day,x.time,x.skip&&x.skip.reason]),[['2026-01-10','20:00','забыл']]);assert.equal(L.missed([p],[],'2026-01-11','09:30',14).length,2);assert.equal(L.missed([p],[],'2026-01-11','00:10',14).length,1);
});
test('папки: дерево, счётчики, перенос, запрет вложить в себя и глубины',()=>{
 const names=['Дом','Работа / Сайт','Работа / Сайт / Иконки','Работа'],t=L.tree(names,new Map([['Работа / Сайт / Иконки',2],['Работа',1]]));assert.deepEqual(t.map(n=>[n.name,n.own,n.total]),[['Дом',0,0],['Работа',1,3]]);assert.equal(t[1].list[0].list[0].path,'Работа / Сайт / Иконки');
 const mv=L.moveFolder(names,'Работа / Сайт','Дом / Сайт');assert.deepEqual(names.map(mv),['Дом','Дом / Сайт','Дом / Сайт / Иконки','Работа']);assert.throws(()=>L.moveFolder(names,'Работа','Работа / Сайт / Х'),/саму в себя/);assert.throws(()=>L.moveFolder(names,'Работа','а / б / в / г / д'),/уровней/);
 assert.equal(L.inFolder('Работа / Сайт','работа'),true);assert.equal(L.inFolder('Работа над собой','Работа'),false);assert.equal(L.pathOf('а/б').length,1);
});
test('сравнение версий собирается обратно в оба текста',()=>{
 for(const [a,b] of [['один два три','один три четыре'],['','новое'],['было',''],['a b c d e','x b c y e'],['строка\nдва','строка\nтри']]){const d=L.diff(a,b);assert.equal(d.filter(x=>x[0]!=='+').map(x=>x[1]).join(''),a);assert.equal(d.filter(x=>x[0]!=='-').map(x=>x[1]).join(''),b);}
});
test('связь не зависит от направления и находится с обеих сторон',()=>{
 const a={t:'idea',id:'и1'},b={t:'project',game:'g',id:'b1'};assert.equal(L.linkId(a,b),L.linkId(b,a));const l=[{id:'x',a,b}];assert.deepEqual(L.linksOf(l,b)[0].other,a);assert.equal(L.linksOf(l,{t:'idea',id:'и2'}).length,0);
});
test('магазины: разные упаковки сравниваются за литр, берётся последняя цена, корзина только из общих товаров',()=>{
 const P=[{id:'m9',kind:'fin_product',name:'Молоко 900 мл',packQ:900,packU:'л'},{id:'m1',kind:'fin_product',name:'Молоко 1 л',packQ:1000,packU:'л',mergedInto:'m9'},{id:'h',kind:'fin_product',name:'Хлеб'}];
 const tx=(id,date,shop,items)=>({id,kind:'finance_tx',type:'expense',date,shop,category:'Продукты',amountMinor:1,items});const it=(productId,name,q,t)=>({productId,name,qtyMilli:q,unit:'шт',totalMinor:t,priceMinor:t});
 const list=[tx('1','2026-01-01','Магнум',[it('m9','Молоко 900 мл',1000,45000),it('h','Хлеб',1000,20000)]),tx('2','2026-02-01','магнум',[it('m9','Молоко 900 мл',2000,99000)]),tx('3','2026-02-02','Small',[it('m1','Молоко 1 л',1000,50000)])];
 const g=L.shopPrices(M,list,P,'2025-01-01'),milk=g.find(x=>x.id==='m9');assert.equal(milk.per,'л');assert.deepEqual(milk.shops.map(s=>[s.shop,s.minor]),[['Small',50000],['магнум',55000]]);assert.equal(milk.spreadPct,10);
 const b=L.basket(g,['Магнум','Small'],M.norm);assert.equal(b.count,1);assert.equal(b.rows[0].shop,'Small');assert.equal(L.shopPrices(M,list,P,'2026-02-02').find(x=>x.id==='m9').shops.length,1);
});
test('ZIP: собирается, читается, порча и обрыв обнаруживаются',async()=>{
 const f=[{name:'a.txt',blob:new Blob(['привет'])},{name:'файлы/б.bin',blob:new Blob([new Uint8Array(9e6).fill(7)])},{name:'пусто',blob:new Blob([])}],z=await L.zip(f),r=await L.unzip(z);assert.equal(r.size,3);for(const e of r.values())assert.equal(await L.checkEntry(e),true);assert.equal(await r.get('a.txt').blob().text(),'привет');
 const u=new Uint8Array(await z.arrayBuffer());u[60+5e6]^=1;assert.equal(await L.checkEntry((await L.unzip(new Blob([u]))).get('файлы/б.bin')),false);await assert.rejects(L.unzip(z.slice(0,z.size-30)),/повреждён/);await assert.rejects(L.unzip(new Blob(['xx'])),/повреждён/);
});
// ---------- iMoney: случайные проверки точности ----------
let seed=7;const rnd=n=>{seed=(seed*1103515245+12345)&0x7fffffff;return seed%n;};
test('округление совпадает с точным расчётом на 20 000 случайных значений',()=>{
 for(let i=0;i<20000;i++){const p=rnd(5e6),q=1+rnd(200000);const exact=BigInt(p)*BigInt(q),want=Number((exact*2n+1000n)/2000n);assert.equal(M.mulQty(p,q),want);}
 assert.equal(M.minor('0,005'),1);assert.equal(M.minor('0,004'),0);assert.equal(M.minor('1 234,565'),123457);assert.equal(M.minor('-0,005'),-1);
});
test('переводы и возвраты: сумма счетов меняется только на доходы и расходы',()=>{
 const acc=[{id:'a',openingMinor:100000},{id:'b',openingMinor:0},{id:'c',openingMinor:-500}],list=[];let inc=0,exp=0,ref=0;
 for(let i=0;i<4000;i++){const t=['income','expense','transfer','refund'][rnd(4)],amountMinor=1+rnd(1e6),x=acc[rnd(3)].id;let y=acc[rnd(3)].id;if(t==='transfer'&&x===y)continue;if(t==='income')inc+=amountMinor;if(t==='expense')exp+=amountMinor;if(t==='refund')ref+=amountMinor;list.push({id:'t'+i,kind:'finance_tx',type:t,date:'2026-0'+(1+rnd(9))+'-15',amountMinor,category:'К'+rnd(5),accountId:x,...(t==='transfer'?{toAccountId:y}:{})});}
 const total=[...M.balances(acc,list).values()].reduce((a,b)=>a+b,0);assert.equal(total,99500+inc-exp+ref);const t=M.totals(list);assert.deepEqual([t.income,t.expense,t.net],[inc,exp-ref,inc-exp+ref]);
 assert.equal(M.byCategory(list).reduce((n,c)=>n+c.sum,0),exp-ref);const s=M.series(list,'year','2026-01-01','2026-12-31');assert.equal(s.reduce((n,x)=>n+x.expense,0),exp-ref);
});
test('возврат не может превысить покупку, удалённый возврат не считается',()=>{const o={id:'o',kind:'finance_tx',type:'expense',amountMinor:1000};const r=(n,x={})=>({id:'r'+n,kind:'finance_tx',type:'refund',refundOf:'o',amountMinor:n,...x});assert.equal(M.refundLeft(o,[o,r(300),r(200)]),500);assert.equal(M.refundLeft(o,[o,r(300),r(200,{deletedAt:1})]),700);});
test('история цен: 900 мл → 1 л → 2×500 мл, та же цена за литр при смене упаковки не даёт роста',()=>{
 const P=[{id:'x',kind:'fin_product',name:'Сок 1 л',packQ:1000,packU:'л'},{id:'y',kind:'fin_product',name:'Сок 900 мл',packQ:900,packU:'л',mergedInto:'x'},{id:'z',kind:'fin_product',name:'Сок 2х500 мл',packQ:1000,packU:'л',mergedInto:'x'}];const t=(d,p,n,q,s)=>({id:d,kind:'finance_tx',type:'expense',date:d,category:'К',amountMinor:s,items:[{productId:p,name:n,qtyMilli:q,unit:'шт',priceMinor:s,totalMinor:s}]});
 const h=M.history('x',[t('2026-01-01','y','Сок 900 мл',1000,45000),t('2026-02-01','x','Сок 1 л',1000,50000),t('2026-03-01','z','Сок 2х500 мл',3000,180000)],P),s=M.priceStats(h);assert.deepEqual(h.map(x=>x.perMinor),[50000,50000,60000]);assert.equal(Math.round(s.changePct),20);assert.deepEqual(M.packOf('Сок 2х500 мл'),{q:1000,u:'л',raw:'2х500 мл'});
 const kg=M.unitPrice({name:'Сыр весовой',qtyMilli:350,unit:'кг',totalMinor:140000});assert.deepEqual([kg.unit,kg.minor],['кг',400000]);const g=M.unitPrice({name:'Сыр',qtyMilli:350000,unit:'г',totalMinor:140000});assert.deepEqual([g.unit,g.minor],['кг',400000]);
});
