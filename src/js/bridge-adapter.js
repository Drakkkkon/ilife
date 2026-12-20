'use strict';
// Чистые функции преобразуют проверенную команду в одну изменённую коллекцию iLife.
(function(root) {
    const S = typeof module==='object'&&module.exports ? require('./bridge-schema.js') : root.ILBridgeSchema;
    const list=(s,k)=>Array.isArray(s[k])?s[k]:[];
    const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const norm=s=>String(s||'').trim().toLowerCase().replace(/ё/g,'е').replace(/\s+/g,' ');
    const day=ms=>new Date(ms+18000000).toISOString().slice(0,10);
    const clone=v=>JSON.parse(JSON.stringify(v));
    const dateSpan=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/86400000);
    const active=(p,d)=>p.mode==='once'?p.date===d:!!p.from&&d>=p.from&&(!p.to||d<=p.to)&&(p.mode!=='every'||dateSpan(p.from,d)%Math.max(2,+p.every||2)===0)&&(p.mode!=='week'||(p.wd||[]).includes((new Date(d).getUTCDay()+6)%7));
    function apply(s,op,now=Date.now(),author='Александр') {
        if(!S.safeId.test(op.id)||!op.id.startsWith('mcp_'))throw Error('Неверный идентификатор');
        const d=S.validate(op.kind,op.data), id=op.id, base={id,createdAt:now,updatedAt:now,author,bridgeOps:[id]};
        let key, a; const use=k=>{key=k;a=clone(list(s,k));};
        const exists=()=>a.some(x=>x.id===id||(x.bridgeOps||[]).includes(id)||(x.bridgeEntries||[]).some(e=>e.id===id));
        const edit=(rid,kind)=>{const x=a.find(x=>x.id===rid&&(!kind||x.kind===kind));if(!x)throw Error('Карточка не найдена');return x;};
        const touch=x=>{x.bridgeOps=[...new Set([...(x.bridgeOps||[]),id])];x.updatedAt=Math.max(now,(Number(x.updatedAt)||0)+1);};
        switch(op.kind){
        case 'diary_append': {use('diary');if(exists())break;let e=a.find(x=>x.date===d.date);if(!e){e={...base,id:'dy'+d.date,date:d.date,html:'',text:'',files:[]};a.push(e);}e.bridgeEntries=[...(e.bridgeEntries||[]),{id,text:d.text,at:now}];e.html=(e.html||'')+'<p>'+escape(d.text).replace(/\r\n|\r|\n/g,'<br>')+'</p>';e.text=((e.text||'')+'\n'+d.text).slice(0,20000);touch(e);break;}
        case 'finance_add': {use('extra');if(exists())break;if(d.date>day(now))throw Error('Дата операции в будущем');a.push({...base,kind:'finance_tx',date:d.date,time:d.time||'',type:d.type,amountMinor:d.amount_minor,currency:'KZT',category:d.category,note:(d.note||'').slice(0,2000)});break;}
        case 'mood_add': {use('meds');if(exists())break;a.push({...base,kind:'mood_event',date:d.date,time:d.time,mood:d.mood,note:d.note||'',...(d.score===undefined?{}:{score:d.score})});let e=a.find(x=>x.kind==='mood'&&x.date===d.date);if(!e){e={...base,id:'mood'+d.date,kind:'mood',date:d.date,mood:'',color:'',note:''};a.push(e);}if(!e.bridgeMoodTime||d.time>=e.bridgeMoodTime){e.mood=d.mood;e.color='';e.bridgeMoodTime=d.time;}if(d.note)e.note=[e.note,d.time+' — '+d.note].filter(Boolean).join('\n');touch(e);break;}
        case 'medication_taken': {use('meds');if(exists())break;const e=edit(d.id,'plan');if(d.date>day(now)||!active(e,d.date)||!(e.times||[]).includes(d.time))throw Error('Нет такого запланированного приёма');e.taken=e.taken||{};e.taken[d.date]=[...new Set([...(e.taken[d.date]||[]),d.time])].sort();touch(e);break;}
        case 'prescription_note':use('meds');if(!exists())a.unshift({...base,kind:'rx',type:'recipe',date:d.date,title:d.title,doctor:d.doctor||'',note:d.note,files:[],bridgeTextOnly:true});break;
        case 'doctor_order':use('meds');if(!exists())a.unshift({...base,kind:'order',date:d.date,doctor:d.doctor,clinic:d.clinic||'',diagnosis:'',drugs:[],comment:d.note,extra:[],rxIds:[],bridgeTextOnly:true});break;
        case 'task_add':use('dayplan');if(!exists())a.push({...base,kind:'task',text:d.text,note:d.note||'',times:d.date&&d.time?[d.time]:[],mode:d.date?'once':'someday',date:d.date||'',from:d.date||'',to:d.date||'',wd:[],every:2,notify:!!(d.date&&d.time),rateId:'',done:{}});break;
        case 'task_done':{use('dayplan');if(exists())break;const e=edit(d.id,'task');if(d.date>day(now))throw Error('Дата в будущем');if(e.mode==='someday')e.doneAt=now;else{if(!active(e,d.date))throw Error('Дело не запланировано на эту дату');const slots=(e.times||[]).length?e.times:['*'];const t=d.time|| (slots.length===1?slots[0]:'');if(!slots.includes(t))throw Error('Уточните время дела');e.done=e.done||{};e.done[d.date]=[...new Set([...(e.done[d.date]||[]),t])].sort();}touch(e);break;}
        case 'shopping_add':use('todos');if(!exists())a.push({...base,type:'buy',name:d.name,qty:d.qty||'',price:null,currency:'KZT',store:d.store||'',done:false,addedAt:now});break;
        case 'movie_add':{use('movies');if(exists())break;const old=a.find(m=>norm(m.title)===norm(d.title)&&(m.type||'movie')===(d.type||'movie')&&(!m.year||!d.year||m.year===d.year));if(old){touch(old);break;}a.unshift({...base,title:d.title,origTitle:'',status:'queue',type:d.type||'movie',year:d.year||null,tmdbId:null,posterPath:'',overview:'',ratings:{},myRating:null,note:'',src:'chatgpt',addedAt:now});break;}
        case 'movie_update':{use('movies');if(exists())break;const e=edit(d.id);e.status=d.status;if(d.status==='watching')e.startedAt=now;if(d.status==='watched')e.watchedAt=now;if(d.note!==undefined)e.note=d.note;if(d.rating!==undefined)e.myRating=d.rating;touch(e);break;}
        case 'idea_add':use('ideas');if(!exists())a.unshift({...base,text:d.text,...(d.project?{project:d.project.trim()}:{}),tags:[...new Set((d.text.match(/#[\p{L}\p{N}_]+/gu)||[]).map(x=>x.slice(1).toLowerCase()))],files:[],track:null});break;
        case 'habit_add':use('extra');if(!exists())a.push({...base,kind:'habit',name:d.name});break;
        case 'habit_mark':{use('extra');if(exists())break;edit(d.id,'habit');if(d.date>day(now))throw Error('Дата в будущем');const mid='hm'+d.id+'_'+d.date;const old=a.find(x=>x.id===mid);if(old)touch(old);else a.push({...base,id:mid,kind:'mark',habit:d.id,date:d.date});break;}
        case 'person_add':use('extra');if(!exists())a.push({...base,kind:'person',name:d.name,date:d.date,type:d.type,noYear:false,remind:7,gifts:d.note||''});break;
        case 'work_log':{use('dayplan');if(exists())break;const r=edit(d.id,'rate');if(d.date>day(now))throw Error('Дата в будущем');a.push({...base,kind:'log',date:d.date,rateId:r.id,name:r.name,per:r.per,unit:r.per==='hour'?'ч':r.unit,price:+r.price||0,qty:d.qty,note:d.note||''});break;}
        case 'script_add':use('scripts');if(!exists())a.unshift({...base,title:d.title,kind:'film',status:'idea',logline:d.text.slice(0,300),genre:'',theme:'',els:[],chars:{},beats:[],notes:d.text});break;
        case 'dnd_add':use('dnd');if(!exists())a.unshift({...base,title:d.title,system:'ДНД',status:'idea',desc:d.text,hue:210,source:'created',files:{},board:{items:[],grid:24,snap:true},plot:{items:[]},chars:[]});break;
        case 'dnd_plot_patch': {
            use('dnd');if(exists())break;
            const g=edit(d.game_id);g.plot=g.plot||{items:[]};if(!Array.isArray(g.plot.items))throw Error('Повреждённая доска');
            const items=g.plot.items, aliases=new Map(), created=[];
            let right=items.reduce((m,b)=>b.t==='block'?Math.max(m,(Number(b.x)||0)+(Number(b.w)||240)):m,0);
            let z=items.reduce((m,b)=>Math.max(m,Number(b.z)||0),0);
            const blockId=ref=>aliases.get(ref)||ref;
            for(const [n,b] of d.changes.blocks.entries()){
                const bid=id+'_b'+n;if(items.some(x=>x.id===bid))throw Error('Конфликт ID блока');
                aliases.set(b.ref,bid);
                const pos=b.x===undefined?{x:right+100+Math.floor(n/4)*320,y:(n%4)*200}:{x:b.x,y:b.y};
                items.push({id:bid,t:'block',...pos,w:250,h:150,z:++z,kind:b.kind,title:b.title,text:b.text,intro:[],tags:[],chars:[],status:'plan'});created.push(bid);
            }
            for(const [n,l] of d.changes.links.entries()){
                const from=blockId(l.from),to=blockId(l.to);
                if(!items.some(x=>x.id===from&&x.t==='block')||!items.some(x=>x.id===to&&x.t==='block'))throw Error('Блок связи не найден в выбранной кампании');
                if(items.some(x=>x.t==='conn'&&x.from?.id===from&&x.to?.id===to&&String(x.label||'')===l.label))continue;
                const cid=id+'_c'+n;if(items.some(x=>x.id===cid))throw Error('Конфликт ID связи');
                items.push({id:cid,t:'conn',x:0,y:0,z:0,from:{id:from,side:'auto'},to:{id:to,side:'auto'},style:'curve',head:'end',dash:false,color:'#6ea6d8',width:2,label:l.label});created.push(cid);
            }
            g.bridgePlotHistory=[...(g.bridgePlotHistory||[]),{id,created,at:now,originals:items.filter(x=>created.includes(x.id)).map(x=>JSON.stringify(x))}];touch(g);break;
        }
        default:throw Error('Операция не поддерживается');
        }
        return {key,records:a};
    }
    const cleanProject=value=>typeof value==='string'?value.trim().slice(0,160):'';
    function projectNames(s){
        const names=new Map();
        for(const value of [...list(s,'ideaProjects'),...list(s,'ideas').map(r=>r.project)]){
            const name=cleanProject(value), key=name.toLowerCase().replace(/ё/g,'е');
            if(name&&!names.has(key))names.set(key,name);
        }
        return [...names.values()];
    }
    const pick=(r,fields)=>Object.fromEntries(fields.filter(k=>r[k]!==undefined&&r[k]!==null).map(k=>[k,r[k]]));
    function projection(s,grants){const out={};const add=(sec,rows)=>{if(grants[sec]?.read)out[sec]=rows;};const f=(k,fields,filter=()=>true)=>list(s,k).filter(filter).map(r=>pick(r,['id','createdAt','updatedAt',...fields]));
        add('diary',list(s,'diary').flatMap(r=>[{...pick(r,['id','date','text','createdAt','updatedAt'])},...(r.bridgeEntries||[]).map(e=>({id:e.id,date:r.date,text:e.text,createdAt:e.at,kind:'verbatim'}))]));
        add('mood',f('meds',['kind','date','time','mood','note','score'],r=>['mood','mood_event'].includes(r.kind)));
        add('meds',list(s,'meds').filter(r=>['plan','rx','order'].includes(r.kind)).map(r=>({...pick(r,['id','kind','date','drug','dose','note','times','taken','from','to','mode','wd','every','title','doctor','clinic','createdAt','updatedAt']),...(r.kind==='order'?{text:[r.diagnosis,r.comment,...(r.drugs||[]).map(d=>[d.name,d.dose,d.how,d.days].filter(Boolean).join(' '))].filter(Boolean).join('\n')}:{} )})));
        add('finance',f('extra',['kind','date','time','type','amountMinor','currency','category','note'],r=>r.kind==='finance_tx'&&!r.deletedAt));
        add('tasks',f('dayplan',['kind','text','date','from','to','mode','times','done','note'],r=>r.kind==='task'));
        add('shopping',f('todos',['name','qty','store','done','price'],r=>r.type==='buy'));
        add('movies',list(s,'movies').map(r=>({...pick(r,['id','title','year','type','status','note','updatedAt']),rating:r.myRating,createdAt:r.addedAt})));
        add('ideas',list(s,'ideas').map(r=>({...pick(r,['id','createdAt','updatedAt','text','date']),...(cleanProject(r.project)?{category:cleanProject(r.project)}:{})})));if(grants.ideas?.read)out.idea_projects=projectNames(s);add('habits',list(s,'extra').filter(r=>['habit','mark'].includes(r.kind)).map(r=>({...pick(r,['id','kind','name','date','createdAt']),...(r.habit?{source:r.habit}:{})})));
        add('people',list(s,'extra').filter(r=>r.kind==='person').map(r=>({...pick(r,['id','kind','name','date','type','createdAt']),note:r.gifts||''})));
        add('work',f('dayplan',['kind','name','date','qty','price','per','unit','note'],r=>['rate','log'].includes(r.kind)));
        add('scripts',list(s,'scripts').map(r=>({...pick(r,['id','title','status','createdAt','updatedAt']),text:r.notes||r.logline||''})));
        add('dnd',list(s,'dnd').map(r=>({...pick(r,['id','title','status','createdAt','updatedAt']),text:r.desc||''})));
        add('dnd_plot',list(s,'dnd').flatMap(g=>[{
            id:g.id,kind:'campaign',title:g.title,updatedAt:g.updatedAt
        },...(g.plot?.items||[]).filter(b=>['block','conn'].includes(b.t)&&!b.secret).map(b=>b.t==='block'?{id:b.id,game_id:g.id,kind:'block',node_kind:b.kind,title:b.title||'',text:b.text||'',x:b.x||0,y:b.y||0,status:b.status||'plan'}:{id:b.id,game_id:g.id,kind:'connection',from_id:b.from?.id||'',to_id:b.to?.id||'',text:b.label||''}).filter(b=>b.kind!=='connection'||(g.plot.items.some(n=>n.id===b.from_id&&n.t==='block'&&!n.secret)&&g.plot.items.some(n=>n.id===b.to_id&&n.t==='block'&&!n.secret)))]));return out;
    }
    const api={apply,projection};if(typeof module==='object'&&module.exports)module.exports=api;else root.ILBridgeAdapter=api;
})(typeof globalThis==='object'?globalThis:this);
