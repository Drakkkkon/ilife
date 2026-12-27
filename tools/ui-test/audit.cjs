// Обход всех разделов на всех размерах: что вылезает за экран, какие надписи обрезаны, слишком мелкие кнопки и слабый контраст.
//   SHOTS=папка node audit.cjs [часть имени размера]
const fs=require('fs'),out=process.env.SHOTS||'/tmp/ilife-audit';fs.mkdirSync(out,{recursive:true});
const V=[['ПК_100',1366,820,{}],['ПК_125',1093,656,{deviceScaleFactor:1.25}],['ПК_150',1280,672,{deviceScaleFactor:1.5}],['ПК_200',960,504,{deviceScaleFactor:2}],['ПК_тёмная',1366,820,{dark:'fluent-dark'}],['ПК_светлая',1366,820,{dark:'fluent-light'}],['Планшет_светлая',1366,854,{hasTouch:true,isMobile:true,dark:'fluent-light'}],['Телефон_светлая',393,851,{hasTouch:true,isMobile:true,dark:'fluent-light'}],['Планшет',1366,854,{hasTouch:true,isMobile:true}],['Планшет_книжно',854,1366,{hasTouch:true,isMobile:true}],['Телефон',393,851,{hasTouch:true,isMobile:true}],['Телефон_узкий',360,640,{hasTouch:true,isMobile:true}]];
const only=process.argv[2];const rep=[];
require('./shot.cjs')(async open=>{for(const [n,w,h,o] of V){if(only&&!n.includes(only))continue;const {dark,...ctx}=o;const p=await open({width:w,height:h},ctx);await p.addScriptTag({path:__dirname+'/seed.js'});await p.evaluate(()=>{__seed3on();return __seed()});
 if(dark)await p.evaluate(t=>applyTheme(t),dark);if(process.env.LOOK)await p.evaluate(v=>lkChange(v),JSON.parse(process.env.LOOK)); /* LOOK='{"theme":"light"}' — обход в другом оформлении Hub Tree */await p.evaluate(()=>{toast=()=>{};document.querySelectorAll('#toast-host>*').forEach(e=>e.remove())});
 for(const t of await p.evaluate(()=>TABS)){await p.evaluate(t=>showTab(t),t);await p.waitForTimeout(170);
  const r=await p.evaluate(touch=>{const W=document.documentElement.clientWidth,bad=[],seen=new Set(),add=(k,e,x)=>{const s=k+' '+e.tagName.toLowerCase()+(e.id?'#'+e.id:'')+(typeof e.className==='string'&&e.className?'.'+e.className.trim().split(/\s+/).slice(0,2).join('.'):'')+' «'+(e.innerText||e.getAttribute('aria-label')||'').trim().replace(/\s+/g,' ').slice(0,36)+'» '+(x||'');if(!seen.has(s)&&seen.size<30){seen.add(s);bad.push(s)}};
   const scroller=e=>{for(let a=e.parentElement;a;a=a.parentElement){const o=getComputedStyle(a);if(/(auto|scroll|hidden|clip)/.test(o.overflowX)&&a!==document.body&&a!==document.documentElement)return a}return null};
   if(document.documentElement.scrollWidth>W+1)bad.push('СТРАНИЦА ШИРЕ ЭКРАНА '+document.documentElement.scrollWidth);
   const lum=c=>{const v=c.map(x=>{x/=255;return x<=.03928?x/12.92:((x+.055)/1.055)**2.4});return .2126*v[0]+.7152*v[1]+.0722*v[2]},cv=document.createElement('canvas').getContext('2d',{willReadFrequently:true}),mem=window.__rgb||(window.__rgb=new Map()),rgb=s=>{if(!mem.has(s)){cv.clearRect(0,0,1,1);cv.fillStyle='#000';cv.fillStyle=s;cv.fillRect(0,0,1,1);const d=cv.getImageData(0,0,1,1).data;mem.set(s,[d[0],d[1],d[2],d[3]/255])}return mem.get(s)};
   for(const e of document.querySelectorAll('.tab.is-active *')){const b=e.getBoundingClientRect();if(!b.width||!b.height)continue;const s=getComputedStyle(e);if(s.visibility==='hidden'||s.opacity==='0')continue;
    if((b.right>W+1.5||b.left<-1.5)&&!scroller(e))add('за экраном',e,Math.round(b.right-W));
    const own=[...e.childNodes].some(x=>x.nodeType===3&&x.textContent.trim());
    if(own&&!e.closest('svg')){if(e.scrollWidth>e.clientWidth+2&&s.overflowX!=='visible'&&s.textOverflow!=='ellipsis'&&s.display!=='inline'&&!/auto|scroll/.test(s.overflowX))add('обрезано',e);
     if(parseFloat(s.fontSize)<11)add('мелко '+parseFloat(s.fontSize).toFixed(1),e);
     const f=rgb(s.color);let a=e,bg=null,img=false;for(;a;a=a.parentElement){const q=getComputedStyle(a);if(q.backgroundImage!=='none'){img=true;break}const c=rgb(q.backgroundColor);if(c&&(c.length<4||c[3]>.95)){bg=c;break}}if(f&&bg&&!img&&(f.length<4||f[3]>.95)){const x=lum(f),y=lum(bg),k=(Math.max(x,y)+.05)/(Math.min(x,y)+.05);if(k<(parseFloat(s.fontSize)>=18.5?3:4.5)&&!e.closest('button:disabled')&&!e.closest('[disabled],.is-off'))add('контраст '+k.toFixed(1),e)}}
    if(touch&&e.matches('button,a[href],select,input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range])')&&(b.height<32||b.width<28)&&!e.classList.contains('linkbtn'))add('мелкая кнопка '+Math.round(b.width)+'×'+Math.round(b.height),e)}
   const ids={};document.querySelectorAll('[id]').forEach(e=>ids[e.id]=(ids[e.id]||0)+1);for(const k in ids)if(ids[k]>1)bad.push('повтор id '+k);
   return bad},!!ctx.hasTouch);
  await p.screenshot({path:out+'/'+n+'_'+t+'.jpg',type:'jpeg',quality:70});if(r.length)rep.push([n,t,r]);}
 if(p.errs.length)rep.push([n,'ошибки',p.errs.slice(0,5)]);await p.context().close()}
 fs.writeFileSync(out+'/report.json',JSON.stringify(rep,null,1));const by=new Map();for(const [n,t,r] of rep)for(const x of r){const k=x.replace(/\s-?\d+$/,'');if(!by.has(k))by.set(k,new Set());by.get(k).add(n+'/'+t)}
 [...by].sort((a,b)=>b[1].size-a[1].size).slice(0,90).forEach(([k,s])=>console.log(s.size,k,'—',[...s].slice(0,3).join(', ')))});
