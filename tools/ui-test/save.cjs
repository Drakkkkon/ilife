// Быстрое сохранение (financeCommit) не должно ничего терять: 400 случайных действий, после каждых десяти содержимое памяти и IndexedDB
// сверяется с полным независимым пересчётом. Данные вымышленные.  node tools/ui-test/save.cjs
require('./shot.cjs')(async open=>{const p=await open({width:1200,height:800});p.setDefaultTimeout(240000);let bad=0;const A=(ok,t)=>{console.log((ok?'ok   ':'СБОЙ ')+t);if(!ok){bad++;process.exitCode=1;}};
 const r=await p.evaluate(async()=>{let q=7;const R=n=>(q=(q*48271)%2147483647)%n,T=todayKey(),out={steps:0,bad:[]};
  const tx=i=>({id:'z'+i,kind:'finance_tx',type:'expense',date:ILLife.dayAdd(T,-R(3000)),time:'',amountMinor:1+R(1e6),currency:'KZT',category:'Еда',note:'запись '+i+' '+'я'.repeat(R(200))});
  imSave(Array.from({length:9000},(_,i)=>tx(i)));await ILStore.flush();let n=9000;
  const model=()=>JSON.stringify(extra.filter(Boolean).map(x=>[x.id,JSON.stringify(x)]).sort((a,b)=>a[0]<b[0]?-1:1));
  const stored=async()=>{const hot=JSON.parse(localStorage.getItem('ilife_extra')),m=new Map(hot.map(x=>[x.id,x])),mark=LS.get('extra_cold',{del:[]});for(const x of await ILStore.tx('rows','readonly',s=>s.getAll()))if(!m.has(x.id)&&!(mark.del||[]).includes(x.id))m.set(x.id,x);return JSON.stringify([...m.values()].map(x=>[x.id,JSON.stringify(x)]).sort((a,b)=>a[0]<b[0]?-1:1));};
  for(let s=0;s<400;s++){const k=R(6),pick=()=>extra[R(extra.length)];
   if(k===0)imSave([tx(n++)]);else if(k===1){const x=pick();imSave([{...x,note:'правка '+s}]);}else if(k===2)imSave([],[pick().id]);else if(k===3)imSave(Array.from({length:1+R(30)},()=>tx(n++)));
   else if(k===4){const x=pick();x.note='изменено на месте '+s;financeCommit(extra);}                    // правка самого объекта, без копии
   else{const x=pick();x.note='на месте '+s;cloudLocalChanged();LS.set('extra',extra);}
   out.steps++;if(s%10===9){await ILStore.flush();if(await stored()!==model())out.bad.push(s);if(!(await ILStore.verify(extra)))out.bad.push('verify '+s);}}
  out.n=extra.length;out.cold=ILStore.info().cold;out.sum=ILMoney.totals(imTx()).expense;const l=['2026-01-05','2025-12-31','','undefined','2026-01-05','1999-01-01','2026-10-01'];out.sort=JSON.stringify([...l].sort((a,b)=>a<b?-1:a>b?1:0))===JSON.stringify([...l].sort((a,b)=>a.localeCompare(b)));return out;});
 A(!r.bad.length,'после '+r.steps+' действий хранилище совпадает с памятью, записей '+r.n+', из них в IndexedDB '+r.cold+(r.bad.length?': '+r.bad.join():''));A(r.sort,'порядок дат тот же');
 await p.reload();await p.waitForFunction(()=>typeof gBaseline!=='undefined'&&gBaseline);const a=await p.evaluate(()=>({n:extra.length,sum:ILMoney.totals(imTx()).expense}));A(a.n===r.n&&a.sum===r.sum,'после перезапуска всё на месте');A(!p.errs.length,'ошибок нет '+p.errs.join());console.log(bad?'Не прошло: '+bad:'Всё прошло');});
