import test from 'node:test';
import assert from 'node:assert/strict';
import M from '../../src/js/imoney-core.js';
const T=(o)=>({id:o.id||Math.random().toString(36).slice(2),...M.tx({date:'2026-12-01',category:'Продукты',...o})});
test('точная арифметика: без потерь на дробях',()=>{
 assert.equal(M.minor('0,1')+M.minor('0,2'),M.minor('0,3'));
 assert.equal(M.minor('1.005'),101);assert.equal(M.minor('34 000'),3400000);assert.equal(M.minor('1 234,56'),123456);
 assert.throws(()=>M.minor('abc'));assert.throws(()=>M.minor(''));
 assert.equal(M.mulQty(M.minor('1299.99'),M.milli('0,335')),43550);   // 435,4967 → 435,50
 let s=0;for(let i=0;i<100000;i++)s+=M.minor('0.01');assert.equal(s,100000);
});
test('скидки, бонусы, итог чека',()=>{
 const t=T({type:'expense',items:[{name:'Молоко 1 л',qty:2,price:'520'},{name:'Сыр',qty:'0,350',unit:'кг',price:'4200',discount:'70'}],discountMinor:5000,bonusMinor:1000});
 assert.equal(t.items[1].totalMinor,140000);assert.equal(t.amountMinor,104000+140000-6000);assert.equal(M.checkSum(t).ok,true);
 assert.equal(M.checkSum({...t,amountMinor:t.amountMinor+1}).ok,false);
});
test('переводы — не доход и не расход; возврат уменьшает расход',()=>{
 const buy=T({id:'b',type:'expense',amount:1000,accountId:'card'});
 const l=[T({type:'income',amount:5000,accountId:'card',category:'Зарплата'}),buy,T({type:'transfer',amount:2000,accountId:'card',toAccountId:'cash'}),T({type:'refund',amount:300,refundOf:'b',accountId:'card'})];
 assert.deepEqual(M.totals(l),{income:500000,expense:70000,gross:100000,refund:30000,net:430000});
 const b=M.balances([{id:'card',openingMinor:100},{id:'cash'}],l);assert.equal(b.get('card'),100+500000-100000-200000+30000);assert.equal(b.get('cash'),200000);
 assert.equal(M.refundLeft(buy,l),70000);assert.throws(()=>T({type:'transfer',amount:1,accountId:'a',toAccountId:'a'}));
});
test('упаковка и сопоставимая цена',()=>{
 assert.deepEqual([M.packOf('Молоко 3,2% 900 мл').q,M.packOf('Вода 6х0,5 л').q,M.packOf('Гречка 0,8кг').q,M.packOf('Батарейка АА'),M.packOf('Гвозди 5 гладкие')],[900,3000,800,null,null]);
 const a=M.unitPrice({name:'Рис 900 г',unit:'шт',qtyMilli:1000,totalMinor:90000}),b=M.unitPrice({name:'Рис 1 кг',unit:'шт',qtyMilli:2000,totalMinor:200000});
 assert.equal(a.minor,100000);assert.equal(b.minor,100000);assert.equal(a.unit,'кг');
 assert.equal(M.unitPrice({name:'Яблоки',unit:'кг',qtyMilli:1500,totalMinor:150000}).minor,100000);
});
test('товары: точное совпадение, без самовольного объединения, ручное объединение',()=>{
 const P=[{id:'p1',name:'Молоко Луговое 3,2% 1 л'},{id:'p2',name:'Молоко Луговое 2,5% 1 л'},{id:'p3',name:'МОЛОКО "Луговое" 3.2% 1л'}];
 const R=M.resolver(P);assert.equal(R.find('молоко луговое 3,2% 1 л').id,'p1');assert.equal(R.find('Молоко Луговое 3,2% 900 мл'),null);assert.equal(R.find('Молоко Луговое 2,5% 1 л').id,'p2');
 assert.ok(M.similar('Молоко Луговое 3,2% 900 мл',P)[0].score<1);
 P[1].mergedInto='p1';assert.equal(M.resolver(P).root('p2').id,'p1');P[0].mergedInto='p2';assert.ok(M.resolver(P).root('p1'));   // цикл не вешает расчёт
});
test('история цен за несколько лет',()=>{
 const P=[{id:'p',name:'Рис 1 кг',packQ:1000,packU:'кг'},{id:'q',name:'Рис 900 г',packQ:900,packU:'кг',mergedInto:'p'}];
 const l=[['2024-01-10','p','Рис 1 кг',500],['2025-01-10','p','Рис 1 кг',600],['2026-01-10','q','Рис 900 г',630]].map(([date,productId,name,total])=>T({type:'expense',date,shop:'S'+date.slice(0,4),items:[{name,productId,total}]}));
 const s=M.priceStats(M.history('p',l,P));assert.deepEqual([s.first,s.last,s.min,s.max,s.count,s.shops.length],[50000,70000,50000,70000,3,3]);assert.ok(Math.abs(s.changePct-40)<1e-9);assert.equal(s.avg,60000);
});
test('личная инфляция отделяет цену от объёма и признаёт нехватку данных',()=>{
 const P=['a','b','c'].map(id=>({id,name:'Товар '+id}));
 const buy=(date,k,q)=>T({type:'expense',date,items:P.map((p,i)=>({name:p.name,productId:p.id,qty:q,price:100*(i+1)*k}))});
 const A=['2025-01-01','2025-01-31'],B=['2026-01-01','2026-01-31'];
 const r=M.inflation([buy('2025-01-05',1,2),buy('2026-01-05',1.1,4)],P,A,B);
 assert.ok(r.enough);assert.ok(Math.abs(r.index.pricePct-10)<1e-6);assert.ok(Math.abs(r.index.volumePct-100)<1e-6);assert.ok(Math.abs(r.index.spendPct-120)<1e-6);
 const few=M.inflation([buy('2026-01-05',1,1)],P,A,B);assert.equal(few.enough,false);assert.equal(few.index,null);
});
test('подписки: конец месяца, суммы, валюты',()=>{
 assert.equal(M.nextPay({next:'2026-01-31',anchor:'2026-01-31',period:'month'}),'2026-02-28');assert.equal(M.nextPay({next:'2026-02-28',anchor:'2026-01-31',period:'month'}),'2026-03-31');assert.equal(M.nextPay({next:'2024-02-29',period:'year'}),'2025-02-28');
 assert.deepEqual(M.subsTotal([{status:'active',period:'month',amountMinor:2000,currency:'USD'},{status:'active',period:'year',amountMinor:1200000,currency:'KZT'},{status:'paused',period:'month',amountMinor:9,currency:'USD'}]),{USD:{year:24000,month:2000},KZT:{year:1200000,month:100000}});
});
test('разбор чека, проверка суммы, повтор',()=>{
 const txt='ТОО "ПРИМЕР МАРКЕТ"\nБИН 123456789012\nЧек № 4821\n1. Молоко 3,2% 1 л\n2 x 520,00 = 1 040,00\n2. Сыр Голландский\n0,350 кг x 4 200,00 = 1 470,00\nСкидка 70,00\nХлеб белый 180,00\nИТОГО: 2 620,00\nБанковская карта 2 620,00\nв т.ч. НДС 280,71\n23.12.2026 13:05:44\nФП: 9876543210';
 const r=M.parseReceipt(txt);assert.equal(r.items.length,3);assert.equal(r.totalMinor,262000);assert.equal(r.matches,true);assert.equal(r.date,'2026-12-23');assert.equal(r.time,'13:05');assert.equal(r.fiscal,'9876543210');assert.equal(r.pay,'Карта');assert.equal(r.items[1].qtyMilli,350);
 const bad=M.parseReceipt(txt.replace('1 040,00','1 940,00'));assert.equal(bad.matches,false);assert.ok(bad.warnings.length);
 const t=T({id:'x',type:'expense',amount:2620,receiptKey:M.receiptKey(r)});assert.equal(M.findDuplicate({...t,id:'y'},[t]).level,'exact');assert.equal(M.findDuplicate({...t,id:'y',receiptKey:'other'},[t]).level,'similar');assert.equal(M.findDuplicate(t,[t]),null);
});
test('выгрузка: формулы в тексте не исполняются, суммы сходятся',()=>{
 const l=[T({type:'expense',note:'=HYPERLINK("x")',items:[{name:'A',total:100},{name:'B',total:50}],amountMinor:14000})];const rows=M.exportRows(l,[]);
 assert.equal(rows.reduce((n,r)=>n+Math.round(r[11]*100),0),-14000);assert.match(M.csv(rows),/'=HYPERLINK/);
 assert.ok(M.xlsxFiles([{name:'Тест',rows:[M.EXPORT_HEAD,...rows]}]).length===6);
});
test('категории позиций чека и регулярные платежи',()=>{
 const t=T({type:'expense',discountMinor:1000,items:[{name:'A',total:100},{name:'Мыло',total:50,category:'Бытовые товары'}]});assert.deepEqual(M.byCategory([t]),[{category:'Продукты',sum:9000},{category:'Бытовые товары',sum:5000}]);
 const l=['2026-01-05','2026-02-05','2026-03-05'].map(date=>T({type:'expense',date,amount:5000,note:'Интернет',category:'Жильё'}));assert.equal(M.regular(l).length,1);assert.equal(M.regular(l.slice(1)).length,0);
});
// Независимая модель: 40 случайных журналов по 500 операций считаются вторым способом, на BigInt
test('случайные журналы: итоги, остатки, категории, графики и выгрузка сходятся с независимой моделью',()=>{
 let q=20261223;const R=n=>(q=(q*48271)%2147483647)%n,cats=['Продукты','Жильё','Транспорт'],acc=[{id:'a',openingMinor:123456},{id:'b',openingMinor:-500},{id:'c',openingMinor:0}];
 for(let k=0;k<40;k++){const list=[];let inc=0n,exp=0n,ref=0n;const bal={a:123456n,b:-500n,c:0n},by={};
  for(let i=0;i<500;i++){const type=['expense','expense','expense','income','refund','transfer'][R(6)],date=M.dayAdd('2024-01-01',R(900)),A='abc'[R(3)];let d={type,date,category:cats[R(3)],accountId:A};
   if(type==='transfer'){d.toAccountId='abc'['abc'.indexOf(A)+1]||'a';d.amountMinor=1+R(1e7);}
   else if(type==='expense'&&R(2)){d.items=Array.from({length:1+R(5)},(_,j)=>({name:'Т'+j,priceMinor:1+R(500000),qtyMilli:1+R(5000),unit:'кг',category:R(3)?undefined:cats[R(3)]})).filter(x=>(BigInt(x.priceMinor)*BigInt(x.qtyMilli)+500n)/1000n>0n);if(!d.items.length)d.amountMinor=7;}else d.amountMinor=1+R(1e8);
   const t={...M.tx(d),id:'t'+i};if(R(20)===0)t.deletedAt=1;list.push(t);
   if(t.items)assert.equal(BigInt(t.amountMinor),t.items.reduce((n,x)=>n+(BigInt(x.priceMinor)*BigInt(x.qtyMilli)+500n)/1000n,0n));if(t.deletedAt)continue;const v=BigInt(t.amountMinor);
   if(type==='income'){inc+=v;bal[A]+=v}else if(type==='expense'){exp+=v;bal[A]-=v}else if(type==='refund'){ref+=v;bal[A]+=v}else{bal[A]-=v;bal[d.toAccountId]+=v}
   if(type==='expense'||type==='refund'){const s=type==='refund'?-1n:1n;if(t.items)for(const x of t.items){const c=x.category||t.category;by[c]=(by[c]||0n)+s*BigInt(x.totalMinor)}else by[t.category]=(by[t.category]||0n)+s*v;}}
  const T=M.totals(list);assert.deepEqual([T.income,T.expense,T.net].map(BigInt),[inc,exp-ref,inc-exp+ref]);const b=M.balances(acc,list);for(const a of acc)assert.equal(BigInt(b.get(a.id)),bal[a.id]);
  assert.equal([...b.values()].reduce((x,y)=>x+y,0),122956+T.net,'переводы не меняют общую сумму');for(const c of M.byCategory(list))assert.equal(BigInt(c.sum),by[c.category]||0n);assert.equal(M.byCategory(list).reduce((n,c)=>n+c.sum,0),T.expense);
  const s=M.series(list,'all','0000-01-01','9999-12-31');assert.equal(s.reduce((n,x)=>n+x.expense,0),T.expense);assert.equal(s.reduce((n,x)=>n+x.income,0),T.income);
  const rows=M.exportRows(list,acc);assert.equal(rows.reduce((n,r)=>n+Math.round((Number(r[11])||0)*100),0),T.net,'сумма колонки «Сумма» равна итогу, переводы в неё не входят');
 }});
test('округление, скидки, бонусы и предел возврата',()=>{
 assert.equal(M.mulQty(100,5),1);assert.equal(M.mulQty(100,4),0);assert.equal(M.mulQty(99999,333),33300);assert.equal(M.minor('1 234,565'),123457);assert.equal(M.minor('0,1')+M.minor('0,2'),30);
 const t=M.tx({type:'expense',date:'2026-01-01',category:'К',items:[{name:'А',price:'1000',qty:2,discount:'150'},{name:'Б',price:'333,33',qty:'0,333',unit:'кг'}],discountMinor:5000,bonusMinor:2500});assert.equal(t.items[0].totalMinor,185000);assert.equal(t.items[1].totalMinor,11100);assert.equal(t.amountMinor,185000+11100-7500);assert.ok(M.checkSum(t).ok);
 const o={...t,id:'o'},r=n=>({...M.tx({type:'refund',date:'2026-01-02',category:'К',amountMinor:n,refundOf:'o'}),id:'r'+n});assert.equal(M.refundLeft(o,[o,r(100000),{...r(5),deletedAt:1}]),188600-100000);
});
test('цена за килограмм, литр и штуку сопоставима для разных упаковок',()=>{const u=(name,total,qty=1000,unit='шт')=>{const x=M.unitPrice({name,qtyMilli:qty,unit,totalMinor:total});return x.unit+':'+x.minor};assert.equal(u('Рис 900 г',81000),'кг:90000');assert.equal(u('Рис',90000,1000,'кг'),'кг:90000');assert.equal(u('Вода 6х0,5 л',60000),'л:20000');assert.equal(u('Молоко 950 мл',47500),'л:50000');assert.equal(u('Яйцо',5000,10000),'шт:500');assert.equal(u('Сыр 200 г',129000,2000),'кг:322500');});
