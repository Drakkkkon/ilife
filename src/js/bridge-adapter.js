'use strict';
// Чистые функции преобразуют проверенную команду в одну изменённую коллекцию iLife.
(function(root) {
    const S = typeof module==='object'&&module.exports ? require('./bridge-schema.js') : root.ILBridgeSchema;
    const M = typeof module==='object'&&module.exports ? require('./imoney-core.js') : root.ILMoney;
    const L = typeof module==='object'&&module.exports ? require('./life-core.js') : root.ILLife;
    const I = () => typeof module==='object'&&module.exports ? require('./money-import.js') : root.ILImport;
    const U = () => typeof module==='object'&&module.exports ? require('./subs-core.js') : root.ILSubs;
    const list=(s,k)=>Array.isArray(s[k])?s[k]:[];
    const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const norm=s=>String(s||'').trim().toLowerCase().replace(/ё/g,'е').replace(/\s+/g,' ');
    const day=ms=>new Date(ms+18000000).toISOString().slice(0,10);
    const clone=v=>JSON.parse(JSON.stringify(v));
    // только для чтения из ChatGPT: видно, что текст сокращён, а не закончился
    const cut=(v,n)=>v.length>n?v.slice(0,n)+'… [сокращено, всего знаков: '+v.length+']':v;
    const dateSpan=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/86400000);
    const active=(p,d)=>p.mode==='once'?p.date===d:!!p.from&&d>=p.from&&(!p.to||d<=p.to)&&(p.mode!=='every'||dateSpan(p.from,d)%Math.max(2,+p.every||2)===0)&&(p.mode!=='week'||(p.wd||[]).includes((new Date(d).getUTCDay()+6)%7));
    function apply(s,op,now=Date.now(),author='Александр') {
        if(!S.safeId.test(op.id)||!op.id.startsWith('mcp_'))throw Error('Неверный идентификатор');
        const d=S.validate(op.kind,op.data), id=op.id, base={id,createdAt:now,updatedAt:now,author,bridgeOps:[id]};
        let key, a; const use=k=>{key=k;a=clone(list(s,k));};
        const exists=()=>a.some(x=>x.id===id||(x.bridgeOps||[]).includes(id)||(x.bridgeEntries||[]).some(e=>e.id===id));
        const edit=(rid,kind)=>{const x=a.find(x=>x.id===rid&&(!kind||x.kind===kind));if(!x)throw Error('Карточка не найдена');return x;};
        // запись не менялась с тех пор, как её прочитал ChatGPT
        const fresh=x=>{if(x.deletedAt)throw Error('Карточка уже удалена');if((Number(x.updatedAt)||0)!==d.base_updated_at)throw Error('Карточка изменилась после запроса. Попросите ChatGPT прочитать её заново');return x;};
        const projectOf=pid=>{const p=list(s,'extra').find(x=>x.id===pid&&x.kind==='project'&&!x.deletedAt);if(!p)throw Error('Проект не найден');return p;};
        const today=day(now);
        const touch=x=>{x.bridgeOps=[...new Set([...(x.bridgeOps||[]),id])];x.updatedAt=Math.max(now,(Number(x.updatedAt)||0)+1);};
        switch(op.kind){
        case 'diary_append': {use('diary');if(exists())break;let e=a.find(x=>x.date===d.date);if(!e){e={...base,id:'dy'+d.date,date:d.date,html:'',text:'',files:[]};a.push(e);}e.bridgeEntries=[...(e.bridgeEntries||[]),{id,text:d.text,at:now}];e.html=(e.html||'')+'<p>'+escape(d.text).replace(/\r\n|\r|\n/g,'<br>')+'</p>';e.text=((e.text||'')+'\n'+d.text).slice(0,20000);touch(e);break;}
        case 'finance_add': {use('extra');if(exists())break;if(d.date>day(now))throw Error('Дата операции в будущем');a.push({...base,kind:'finance_tx',date:d.date,time:d.time||'',type:d.type,amountMinor:d.amount_minor,currency:'KZT',category:d.category,note:d.note||'',...(d.subcategory?{subcategory:d.subcategory}:{}),...(d.shop?{shop:d.shop}:{}),...(d.account_id&&a.some(x=>x.kind==='fin_account'&&x.id===d.account_id)?{accountId:d.account_id}:{}),...(d.item?{items:[M.item({name:d.item,qty:d.qty||1,unit:d.unit,totalMinor:d.amount_minor})]}:{})});break;}
        case 'finance_update': case 'finance_delete': {
            use('extra');if(exists())break;const e=edit(d.id,'finance_tx');
            if(e.deletedAt)throw Error('Операция уже удалена');
            // подтверждение относится к той версии записи, которую видел ChatGPT
            if((Number(e.updatedAt)||0)!==d.base_updated_at)throw Error('Операция изменилась после запроса. Попросите ChatGPT прочитать её заново');
            if(op.kind==='finance_delete')e.deletedAt=now;
            else{
                if(d.date&&d.date>day(now))throw Error('Дата операции в будущем');
                if(d.amount_minor!==undefined&&(e.items||[]).length)throw Error('В операции есть позиции чека. Измените сумму в iLife');
                for(const [from,to] of [['date','date'],['time','time'],['amount_minor','amountMinor'],['category','category'],['subcategory','subcategory'],['shop','shop'],['note','note']])if(d[from]!==undefined)e[to]=d[from];
            }
            touch(e);break;
        }
        case 'day_card_set':{use('extra');if(exists())break;let e=a.find(x=>x.id==='dc'+d.date);if(!e){e={...base,id:'dc'+d.date,kind:'daycard',date:d.date};a.push(e);}if(d.goal1||d.goal2||d.goal3)e.goals=[d.goal1,d.goal2,d.goal3].filter(Boolean);if(d.note!==undefined)e.note=d.note;touch(e);break;}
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
        case 'project_idea_add':{use('ideas');if(exists())break;const p=projectOf(d.project_id);if(!cleanProject(p.folder))throw Error('У проекта нет папки идей. Укажите её в карточке проекта');a.unshift({...base,text:d.text,project:cleanProject(p.folder),...(d.state&&d.state!=='idea'?{state:d.state}:{}),tags:[...new Set((d.text.match(/#[\p{L}\p{N}_]+/gu)||[]).map(x=>x.slice(1).toLowerCase()))],files:[],track:null});break;}
        case 'project_update':{use('extra');if(exists())break;const e=fresh(edit(d.id,'project')),log=[];if(d.status)e.status=d.status;if(d.progress!==undefined)e.progress=d.progress;if(d.version&&d.version!==e.version){e.version=d.version;log.push({d:today,v:d.version,t:'Новая версия'});}if(d.note)log.push({d:today,v:e.version||'',t:d.note});if(log.length)e.log=(e.log||[]).concat(log).slice(-300);touch(e);break;}
        case 'idea_update':{use('ideas');if(exists())break;const e=fresh(edit(d.id));if(d.folder!==undefined){const to=projectNames(s).find(n=>norm(n)===norm(d.folder));if(!to)throw Error('Такой папки идей нет');e.project=to;}if(d.state!==undefined){if(d.state==='idea')delete e.state;else e.state=d.state;}if(d.archived!==undefined){if(d.archived)e.archived=true;else delete e.archived;}touch(e);break;}
        case 'task_update':{use('dayplan');if(exists())break;const e=fresh(edit(d.id,'task'));if((d.date||d.time)&&!['once','someday'].includes(e.mode))throw Error('Это повторяющееся дело. Дату и время измените в iLife');if(d.text!==undefined)e.text=d.text;if(d.note!==undefined)e.note=d.note;if(d.date){e.mode='once';e.date=e.from=e.to=d.date;}if(d.time){if(!e.date)throw Error('Для времени нужна дата');e.times=[d.time];e.notify=true;}if(d.project_id){const p=projectOf(d.project_id);e.projectRef=p.block?{game:p.block.game,block:p.block.id,project:p.id}:{project:p.id};}touch(e);break;}
        case 'subscription_add':{use('extra');if(exists())break;if(a.some(x=>x.kind==='fin_sub'&&!x.deletedAt&&x.status==='active'&&(x.flow||'sub')==='sub'&&norm(x.name)===norm(d.name)&&x.currency===d.currency&&x.amountMinor===d.amount_minor))throw Error('Такая подписка уже есть');const hit=U()?.match(d.name);a.push({...base,kind:'fin_sub',name:d.name.trim(),amountMinor:d.amount_minor,currency:d.currency,period:d.period,next:d.next,anchor:d.next,status:'active',remind:d.remind_days===undefined?1:d.remind_days,category:'Подписки',...(d.note?{note:d.note}:{}),...(hit?{catalogId:hit.id}:{})});break;}
        case 'subscription_update':{use('extra');if(exists())break;const at=a.findIndex(x=>x.id===d.id&&x.kind==='fin_sub');if(at<0)throw Error('Подписка не найдена');fresh(a[at]);let e=d.amount_minor===undefined?a[at]:I().withPrice(a[at],d.amount_minor,today);if(d.note!==undefined)e.note=d.note;if(d.status&&d.status!==e.status){if(d.status==='cancelled')e.cancelledAt=today;else{delete e.cancelledAt;if(d.status==='active'&&!d.next)e.next=I().roll(e,today);}e.status=d.status;}if(d.next&&d.next!==e.next){e.next=d.next;e.anchor=d.next;}a[at]=e;touch(e);break;}
        case 'subscription_paid':{use('extra');if(exists())break;const e=edit(d.id,'fin_sub');if(e.deletedAt)throw Error('Подписка удалена');const txId='sp_'+e.id+'_'+d.due,tx=M.live(a);if(d.date>today)throw Error('Эта дата ещё не наступила');if(a.some(x=>x.id===txId)||tx.some(x=>x.subId===e.id&&x.date===d.date))throw Error('Оплата за этот срок уже записана');if(e.next!==d.due)throw Error('Срок оплаты в iLife другой. Попросите ChatGPT прочитать подписку заново');
            const sum=d.amount_minor!==undefined?d.amount_minor:e.currency==='KZT'?e.amountMinor:0;if(!sum)throw Error('Для валютной подписки нужна сумма в тенге');if(I().paidAlready(e,d.date,sum,tx))throw Error('Похожее списание уже записано. Привяжите его к подписке в iLife');
            a.push({...base,id:txId,kind:'finance_tx',type:e.flow==='income'?'income':'expense',date:d.date,time:'',amountMinor:sum,currency:'KZT',category:e.category||'Подписки',note:e.name,subId:e.id,...(e.currency==='KZT'?{}:{original:{currency:e.currency,amount:e.amountMinor/100}})});e.next=M.nextPay(e);touch(e);break;}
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
    // проект дела: прямая связь или общий блок карты
    const projectOfTask=(projects,t)=>{const r=t.projectRef;if(!r)return '';const p=projects.find(x=>x.id===r.project||x.block&&x.block.game===r.game&&x.block.id===r.block);return p?p.id:'';};
    const taskDone=t=>t.mode==='someday'?!!t.doneAt:((t.done||{})[t.date]||[]).length>=Math.max(1,(t.times||[]).length);
    const pick=(r,fields)=>Object.fromEntries(fields.filter(k=>r[k]!==undefined&&r[k]!==null).map(k=>[k,r[k]]));
    // 3.0: сводка для ChatGPT вместо полной базы: итоги по месяцам, счета, подписки, цены. Фото и номера чеков не передаются.
    function financeMeta(s){
        const extra=list(s,'extra'),of=k=>extra.filter(x=>x&&x.kind===k&&!x.deletedAt),tx=M.live(extra),months=new Map(),products=of('fin_product'),acc=of('fin_account'),bal=M.balances(acc,extra);
        tx.forEach(r=>{const k=r.date.slice(0,7);if(!months.has(k))months.set(k,[]);months.get(k).push(r);});
        const seen=new Map(),R=M.resolver(products);tx.forEach(r=>r.type==='expense'&&(r.items||[]).forEach(i=>{const p=i.productId&&R.root(i.productId);if(p&&(!seen.has(p.id)||seen.get(p.id)<r.date))seen.set(p.id,r.date);}));
        return {accounts:acc.map(a=>({id:a.id,name:a.name,type:a.type,balance_minor:bal.get(a.id)})),
            categories:[...new Set([...Object.keys(M.CATS),...of('fin_cat').map(c=>c.name),...tx.map(r=>r.category)])].filter(Boolean).slice(0,300),
            subscriptions:of('fin_sub').filter(x=>x.flow!=='income').map(x=>({id:x.id,name:x.name,amount_minor:x.amountMinor,currency:x.currency,period:x.period,next:x.next,status:x.status})),
            months:[...months].sort((a,b)=>a[0]<b[0]?1:-1).slice(0,60).map(([month,rows])=>{const t=M.totals(rows);return {month,income_minor:t.income,expense_minor:t.expense,categories:M.byCategory(rows).slice(0,40)};}),
            prices:[...seen].sort((a,b)=>a[1]<b[1]?1:-1).slice(0,300).map(([id])=>{const h=M.history(id,tx,products),st=M.priceStats(h);return st&&{id,name:R.root(id).name,per:st.per,count:st.count,first_minor:st.first,last_minor:st.last,min_minor:st.min,max_minor:st.max,avg_minor:st.avg,points:h.filter(x=>x.per===st.per).slice(-60).map(x=>({date:x.date,minor:x.perMinor,shop:x.shop}))};}).filter(Boolean)};
    }
    // opts.projects — какие проекты владелец открыл ChatGPT: массив номеров; не задано — все
    function projection(s,grants,caps=[],opts={}){const out={},fin3=caps.includes('finance3'),h2=caps.includes('health2'),live=k=>list(s,'extra').filter(r=>r&&r.kind===k&&!r.deletedAt),today=day(Date.now());const add=(sec,rows)=>{if(grants[sec]?.read)out[sec]=rows;};const f=(k,fields,filter=()=>true)=>list(s,k).filter(filter).map(r=>pick(r,['id','createdAt','updatedAt',...fields]));
        add('diary',list(s,'diary').flatMap(r=>[{...pick(r,['id','date','text','createdAt','updatedAt']),...((r.text||'').length>=20000?{text:r.text+'… [сокращено, полный текст в iLife]'}:{})},...(r.bridgeEntries||[]).map(e=>({id:e.id,date:r.date,text:e.text,createdAt:e.at,kind:'verbatim'}))]));
        add('mood',f('meds',['kind','date','time','mood','note','score'],r=>['mood','mood_event'].includes(r.kind)));
        const medRow=r=>({...pick(r,['id','kind','date','drug','dose','note','times','taken','from','to','mode','wd','every','title','doctor','clinic','createdAt','updatedAt']),...(r.kind==='order'?{text:[r.diagnosis,r.comment,...(r.drugs||[]).map(d=>[d.name,d.dose,d.how,d.days].filter(Boolean).join(' '))].filter(Boolean).join('\n')}:{} )});
        // мост 3.0 без одобренной health2: документы врача не отправляются вовсе. Прежний мост (без ttl) получает «Лекарства», как раньше
        if(!h2)add('meds',list(s,'meds').filter(r=>(caps.includes('ttl')?['plan']:['plan','rx','order']).includes(r.kind)).map(medRow));
        else{
            // график и остаток — отдельно от рецептов, диагнозов и назначений; отметки приёма только за 120 дней
            const plans=list(s,'meds').filter(r=>r.kind==='plan'),from=L.dayAdd(today,-120);
            add('meds',plans.map(r=>{const m=medRow(r),st=live('med_stock').find(x=>L.norm(x.name)===L.norm(r.drug));if(m.taken)m.taken=Object.fromEntries(Object.entries(m.taken).filter(([d])=>d>=from));if(st){const u=L.stockUntil(st,plans,today);m.left=Math.max(0,u.left/1000);if(u.need)m.days_left=u.days;}return m;}));
            add('meds_docs',list(s,'meds').filter(r=>['rx','order'].includes(r.kind)).map(medRow));
            const names=new Map(live('wellness_param').map(p=>[p.id,p.name]));
            add('wellness',live('wellness').sort((a,b)=>a.date.localeCompare(b.date)).slice(-400).map(r=>({...pick(r,['id','date','note','energy','createdAt','updatedAt']),...(r.sleepQ===undefined?{}:{sleep_quality:r.sleepQ}),...(r.sleepH===undefined?{}:{sleep_hours:r.sleepH}),...(r.params?{text:Object.entries(r.params).map(([k,v])=>(names.get(k)||'параметр')+': '+v).join('; ')}:{})})));
            add('food',live('food').sort((a,b)=>a.date.localeCompare(b.date)).slice(-1000).map(r=>({...pick(r,['id','date','time','note','createdAt','updatedAt']),kind:r.meal,text:r.meal==='water'?'Вода '+r.ml+' мл':[r.text,r.portion].filter(Boolean).join(', ')})));
            add('books',live('book').slice(0,2000).map(r=>pick(r,['id','title','author','status','rating','pages','page','year','note','createdAt','updatedAt'])));
        }
        // Старый сервер не знает новых полей и типов и отклонил бы весь снимок, поэтому новое уходит только тому, кто сообщил о поддержке
        add('finance',M.live(list(s,'extra')).filter(r=>fin3||['income','expense'].includes(r.type)).sort((a,b)=>(a.date+(a.time||'')).localeCompare(b.date+(b.time||''))).slice(-3000).map(r=>({...pick(r,['id','createdAt','updatedAt','kind','date','time','type','amountMinor','currency','category','note',...(fin3?['subcategory','shop']:[])]),...(fin3&&(r.items||[]).length?{items_text:cut(r.items.map(i=>i.name+' × '+i.qtyMilli/1000+' '+i.unit+' = '+(i.totalMinor/100)+' ₸').join('; '),4000)}:{})})));
        if(fin3&&grants.finance?.read)out.finance_meta=financeMeta(s);
        if(fin3)add('daycard',list(s,'extra').filter(r=>r.kind==='daycard'&&!r.deletedAt).slice(-400).map(r=>({...pick(r,['id','date','note','createdAt','updatedAt']),text:(r.goals||[]).filter(Boolean).join('\n')})));
        const p5=caps.includes('plan5'),projects=p5?live('project').filter(p=>!Array.isArray(opts.projects)||opts.projects.includes(p.id)):[];add('tasks',list(s,'dayplan').filter(r=>r.kind==='task').map(r=>({...pick(r,['id','createdAt','updatedAt','kind','text','date','from','to','mode','times','done','note']),...(p5&&projectOfTask(projects,r)?{project_id:projectOfTask(projects,r)}:{})})));
        add('shopping',f('todos',['name','qty','store','done','price'],r=>r.type==='buy'));
        add('movies',list(s,'movies').map(r=>({...pick(r,['id','title','year','type','status','note','updatedAt']),rating:r.myRating,createdAt:r.addedAt})));
        add('ideas',list(s,'ideas').map(r=>({...pick(r,['id','createdAt','updatedAt','text','date']),...(cleanProject(r.project)?{category:cleanProject(r.project)}:{}),...(p5?{state:r.state||'idea',...(r.archived?{archived:true}:{})}:{})})));if(grants.ideas?.read)out.idea_projects=projectNames(s);add('habits',list(s,'extra').filter(r=>['habit','mark'].includes(r.kind)).map(r=>({...pick(r,['id','kind','name','date','createdAt']),...(r.habit?{source:r.habit}:{})})));
        // plan5: без файлов, ссылок на репозитории и счетов — только то, что нужно для работы с карточкой
        if(p5){
            const ideasOf=p=>cleanProject(p.folder)?list(s,'ideas').filter(i=>!i.archived&&L.inFolder(cleanProject(i.project),p.folder)):[];
            add('projects',projects.map(p=>{const t=list(s,'dayplan').filter(r=>r.kind==='task'&&projectOfTask(projects,r)===p.id&&['once','someday'].includes(r.mode)),done=t.filter(taskDone).length;return {...pick(p,['id','name','status','version','createdAt','updatedAt']),...(p.desc?{text:cut(p.desc,4000)}:{}),...(cleanProject(p.folder)?{folder:cleanProject(p.folder)}:{}),progress:Number.isFinite(p.progress)?p.progress:t.length?Math.round(done/t.length*100):0,tasks_total:t.length,tasks_done:done,ideas_total:ideasOf(p).length};}));
            add('subs',live('fin_sub').filter(x=>(x.flow||'sub')==='sub').map(x=>({...pick(x,['id','name','amountMinor','currency','period','status','note','createdAt','updatedAt']),date:x.next})));
        }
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
