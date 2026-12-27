require('./shot.cjs')(async open=>{const p=await open({width:1366,height:850});
 const tabs=await p.evaluate(()=>TABS);for(const t of tabs){await p.evaluate(t=>showTab(t),t);await p.waitForTimeout(60);const h=await p.evaluate(t=>document.getElementById(t)?.offsetHeight,t);if(!h)console.log('пусто',t)}
 console.log(tabs.length,p.errs);});
