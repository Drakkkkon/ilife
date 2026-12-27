const fs=require('fs'),M=require('../../src/js/imoney-core.js'),T=JSON.parse(fs.readFileSync('truth.json'));
const lev=(a,b)=>{let p=[...Array(b.length+1).keys()];for(let i=1;i<=a.length;i++){let q=[i];for(let j=1;j<=b.length;j++)q[j]=Math.min(p[j]+1,q[j-1]+1,p[j-1]+(a[i-1]!==b[j-1]));p=q;}return p[b.length];};
const nz=s=>s.replace(/[-—\s]+/g,' ').trim();
for(const f of fs.readdirSync('.').filter(x=>x.startsWith('out_'))){const o=JSON.parse(fs.readFileSync(f));const by={};
 o.res.forEach((x,i)=>{const t=T[i],r=M.parseReceipt(x);for(const k of['все',t.cond,t.kz?'каз':'рус']){const s=by[k]||(by[k]={n:0,cer:0,len:0,total:0,date:0,it:0,itok:0,match:0,bad:0});s.n++;s.cer+=lev(nz(x),nz(t.text));s.len+=nz(t.text).length;s.total+=r.totalMinor===t.total;s.date+=r.date===t.date&&r.time===t.time;s.it+=t.items.length;
  s.itok+=t.items.filter(a=>r.items.some(b=>b.totalMinor===a[2]&&b.qtyMilli===a[1]&&lev(M.norm(b.name),M.norm(a[0]))<=a[0].length*.2)).length;const okAll=r.items.length===t.items.length&&t.items.every((a,j)=>r.items[j].totalMinor===a[2]);s.match+=r.matches;s.bad+=r.matches&&!okAll;}});
 console.log('\n'+o.name,(o.ms|0)+' мс');for(const[k,s]of Object.entries(by))console.log(k.padEnd(6),`ошибок симв. ${(s.cer/s.len*100).toFixed(1)}%  итог ${s.total}/${s.n}  дата+время ${s.date}/${s.n}  позиции ${s.itok}/${s.it}  сошлось ${s.match}  ложно сошлось ${s.bad}`);}
