'use strict';
// Подключение личного MCP-сервера. Ключ устройства остаётся на этом устройстве, в облачные снимки не входит.
let ilBridgeKey = sessionStorage.getItem('ilife_bridge_key') || '';
let ilBridgeUrl = LS.get('bridge_url','');
let ilBridgePopup=null, ilBridgeRelayReady=false, ilBridgeRequests=new Map();
const ilBridgeIsCloud=url=>{try{return new URL(url).hostname.endsWith('.chatgpt.site');}catch{return false;}};
const ilBridgeConnected=()=>ilBridgeIsCloud(ilBridgeUrl)?!!(ilBridgeRelayReady&&ilBridgePopup&&!ilBridgePopup.closed):!!ilBridgeKey;
window.addEventListener('message',e=>{
    if(!ilBridgePopup||e.source!==ilBridgePopup||e.origin!==ilBridgeUrl)return;
    if(e.data?.type==='ilife-cloud-ready'){ilBridgeRelayReady=true;ilBridgeLastPublish='';if(window.__ILIFE_DESKTOP__)LS.set('bridge_desktop_pair',{url:ilBridgeUrl,owner:ilBridgeOwner()});ilBridgeSync();return;}
    if(e.data?.type!=='ilife-cloud-response')return;
    const p=ilBridgeRequests.get(e.data.id);if(!p)return;ilBridgeRequests.delete(e.data.id);clearTimeout(p.timer);
    if(e.data.error)p.reject(Error(e.data.error));else p.resolve(e.data.value);
});
function ilBridgeCloudApi(path,data){
    if(!ilBridgeConnected())throw Error('Откройте приватное окно сервера и разрешите связь');
    return new Promise((resolve,reject)=>{const id=crypto.randomUUID(),timer=setTimeout(()=>{ilBridgeRequests.delete(id);reject(Error('Нет ответа от облачного окна'));},15000);ilBridgeRequests.set(id,{resolve,reject,timer});ilBridgePopup.postMessage({type:'ilife-cloud-request',id,path,data},ilBridgeUrl);});
}
let ilBridgeState = null, ilBridgeBusy = false, ilBridgeLastPublish = '', ilBridgeAccount = null;
function ilBridgeOwner(){return window.MMAccount?.user()?.uid||'local';}
const IL_BRIDGE_LABELS={diary_append:'Дополнить дневник',mood_add:'Настроение',finance_add:'Финансовая операция',finance_update:'Изменить операцию',finance_delete:'Удалить операцию',day_card_set:'Карточка дня',medication_taken:'Отметить приём',prescription_note:'Заметка о рецепте',doctor_order:'Текст назначения врача',task_add:'Новое дело или встреча',task_done:'Выполненное дело',shopping_add:'Покупка',movie_add:'Фильм в список',movie_update:'Обновить фильм',idea_add:'Идея',habit_add:'Привычка',habit_mark:'Выполнить привычку',person_add:'Памятная дата',work_log:'Учёт работы',script_add:'Сценарий',dnd_add:'Идея игры ДНД',dnd_plot_patch:'Добавление блоков и связей сюжета',project_idea_add:'Идея в проект',project_update:'Изменить проект',idea_update:'Изменить идею',task_update:'Изменить дело',subscription_add:'Новая подписка',subscription_update:'Изменить подписку',subscription_paid:'Оплата подписки'};
const ilBridgeLists={diary:()=>diary,meds:()=>meds,dayplan:()=>dayplan,todos:()=>todos,movies:()=>movies,ideas:()=>ideas,extra:()=>extra,scripts:()=>scripts,dnd:()=>dndGames};
function ilBridgeSnapshot(){return {...Object.fromEntries(Object.entries(ilBridgeLists).map(([k,get])=>[k,get()])),ideaProjects:typeof ideaProjectNames==='function'?ideaProjectNames():LS.get('idea_projects',[])};}
function ilBridgeSet(k,v){switch(k){case 'diary':diary=v;break;case 'meds':meds=v;break;case 'dayplan':dayplan=v;break;case 'todos':todos=v;break;case 'movies':movies=v;break;case 'ideas':ideas=v;break;case 'extra':extra=v;break;case 'scripts':scripts=v;break;case 'dnd':dndGames=v;break;default:throw Error('Неизвестная коллекция');}}
function ilBridgeWrite(op){
    if(op.kind==='diary_append'&&dyDirty){dySaveNow();if(dyDirty)throw Error('Сначала сохраните открытый дневник');}
    const pid=op.kind==='project_update'?op.data?.id:op.data?.project_id;if(pid&&!ilBridgeProjectOpen(pid))throw Error('Этот проект не открыт для ChatGPT');
    const r=ILBridgeAdapter.apply(ilBridgeSnapshot(),op,Date.now(),authorName()), key=r.key==='dnd'?'dnd_games':r.key;
    if(!LS.set(key,r.records))throw Error('Нет места для сохранения');
    ilBridgeSet(r.key,r.records);cloudLocalChanged();LS.set(key,ilBridgeLists[r.key]());
    // Отрисовка не должна изменять результат подтверждённой операции.
    try{switch(r.key){case 'diary':dyAfterSync();break;case 'meds':medsAfterSync();renderMedMood();renderDyMood();ilBridgeMoodChart();break;case 'dayplan':renderDayPlan();break;case 'todos':renderTodo();break;case 'movies':renderMovies();break;case 'ideas':IX.clear();renderIdeas();break;case 'extra':extraAfterSync();break;case 'scripts':renderScripts();break;case 'dnd':dndAfterSync();break;}if(typeof homeAfterData==='function')homeAfterData();if(typeof nativeSync==='function')nativeSync();}catch(e){console.warn('iLife: обновление интерфейса',e);}
}
// Что будет записано, изменено или удалено. Для всех операций одно правило: показывается ровно то, что запишет bridge-adapter.js,
// считает та же функция, что и предпросмотр в ChatGPT, но по записям этого устройства.
function ilBridgeDescribe(q){return ilBridgePreviewText(q)+(q.expiresAt?'\nПодтвердить до '+fmtDateTime(q.expiresAt):'');}
const IL_BRIDGE_WORDS={...{plan:'планируется',active:'действует',paused:'на паузе',archive:'в архиве',cancelled:'отменена'},...{idea:'идея',review:'на рассмотрении',planned:'запланировано',dev:'в разработке',later:'отложено'},week:'раз в неделю',month:'раз в месяц',quarter:'раз в 3 месяца',year:'раз в год',true:'да',false:'нет',movie:'фильм',tv:'сериал',queue:'посмотреть',watching:'смотрю',watched:'просмотрено',birthday:'день рождения',anniversary:'годовщина',other:'другое'};
// Какие проекты владелец открыл ChatGPT. Право «Проекты» само по себе не открывает ни одного
const ilBridgeProjects=()=>{const v=LS.get('bridge_projects',null);if(v&&(v.owner||'local')!==ilBridgeOwner())return [];return v&&v.all===true?undefined:Array.isArray(v?.ids)?v.ids:[];};
const ilBridgeProjectOpen=id=>{const l=ilBridgeProjects();return !l||l.includes(id);};
function ilBridgePreview(q){
    const s=ILBridgeSchema,data=s.validate(q.kind,q.data||{}),read=Object.fromEntries(Object.keys(s.sections).filter(k=>!['finance','diary'].includes(k)).map(k=>[k,{read:true}]));
    const rows=s.fields[q.kind][0]==='finance'?{finance:extra.filter(x=>x&&x.id===data.id&&x.kind==='finance_tx'&&!x.deletedAt)}:ILBridgeAdapter.projection(ilBridgeSnapshot(),read,['finance3','ttl','plan5'],{projects:ilBridgeProjects()});
    if(s.fields[q.kind][0]==='meds')rows.meds=meds.filter(m=>m.kind==='plan');
    const sub=id=>extra.find(x=>x&&x.id===id&&x.kind==='fin_sub'&&!x.deletedAt);
    return s.preview(q.kind,data,rows,{nextPay:id=>sub(id)&&ILMoney.nextPay(sub(id)),resume:id=>sub(id)&&ILImport.roll(sub(id),todayKey()),category:id=>sub(id)?.category||'Подписки',history:id=>(extra.find(x=>x&&x.id===id)?.log||[]).length,accounts:imList('fin_account')});
}
// Запрос, который iLife не сможет сохранить без потерь (например, комментарий длиннее допустимого): причина до подтверждения
function ilBridgeRefusal(q){try{ILBridgeSchema.validate(q.kind,q.data||{});return '';}catch(e){return e.message;}}
function ilBridgePreviewText(q){
    const no=ilBridgeRefusal(q);if(no)return 'Сохранить нельзя. '+no;
    let p;try{p=ilBridgePreview(q);}catch(e){return 'Не удалось показать изменения: '+e.message;}
    const word=(f,v)=>f==='Настроение'?moodByKey(v)?.n||v:['Статус','Состояние','Период','В архиве','Тип','Повод'].includes(f)?q.kind==='project_update'&&v==='active'?'в работе':v==='done'?q.kind==='project_update'?'завершён':'реализовано':IL_BRIDGE_WORDS[v]||String(v):/^\d{4}-\d{2}-\d{2}$/.test(v)?fmtDayKey(v,true):String(v);
    return [p.title,...p.changes.map(c=>c.field+': '+(p.action==='change'?(c.from===undefined?'—':word(c.field,c.from))+' → ':'')+word(c.field,c.to)),...(p.missing?['Внимание: карточка на этом устройстве не найдена или проект не открыт для ChatGPT']:[]),...(p.stale?['Внимание: карточка изменилась после запроса, сохранить не получится']:[]),...p.warnings.map(w=>'Внимание: '+w)].join('\n');
}
const ilBridgeShown=q=>{try{return ilBridgeDescribe(q);}catch{return '';}};
// причина отказа уходит в ChatGPT только для новых операций: их тексты ошибок не содержат записей
const ilBridgeReason=(q,e)=>ILBridgeSchema.plan5Kinds?.includes(q.kind)?e.message:undefined;
// Журнал на устройстве: что показали владельцу и чем закончилось. В облако и на сервер моста не отправляется.
function ilBridgeNote(q,result){try{const was=LS.get('bridge_journal',[]),l=Array.isArray(was)?was:[];l.push({at:Date.now(),id:q.id,kind:q.kind,result,text:['diary','mood','meds','meds_docs'].includes(ILBridgeSchema.fields[q.kind]?.[0])?'':(q.shown||'').length>600?q.shown.slice(0,600)+'…':q.shown||''});LS.set('bridge_journal',l.slice(-200));}catch(e){console.warn('iLife: журнал моста',e);}}
// 3.0: что умеет этот клиент. Сервер с health2 после этого отделяет рецепты и назначения от графика приёма
// Включается только владельцем: переключатель «Раздел здоровья» в карточке моста. Сервер тоже должен это разрешить (ILIFE_HEALTH2=on)
const ilBridgeHealth=()=>LS.get('bridge_health2',false)===true;
const ilBridgeCaps=()=>(ilBridgeState?.caps||[]).filter(c=>c!=='health2'||ilBridgeHealth());
const ilBridgeClient=()=>({caps:ilBridgeHealth()?['health2']:[]});
// Доступ к личным разделам можно дать на время: сервер сам закроет его и сотрёт снимок
const BR_TERMS=[['1','на сутки'],['7','на неделю'],['30','на месяц'],['0','пока не отзову']];
function ilBridgeTerms(){const box=$('#bridge-terms'),s=ilBridgeState;if(!box||!s)return;const can=(s.caps||[]).includes('health2'),sw='<label class="im-inline"><input type="checkbox" id="bridge-health2"'+(ilBridgeHealth()?' checked':'')+(can?'':' disabled')+'> Разрешать отдельный доступ к документам врача, самочувствию, питанию и книгам</label><p class="hint">'+(can?ilBridgeHealth()?'Включено вами. Каждый раздел открывается отдельной строкой в таблице выше. Снимите галочку, и сервер сразу закроет эти разделы.':'Выключено, пока вы не поставите галочку. После неё появятся отдельные строки разрешений, все они тоже выключены.':'Сервер эту возможность не включал: документы врача и самочувствие ChatGPT не видны.')+'</p>';if(!can||!ilBridgeHealth()){box.innerHTML=sw;return;}const now=Date.now(),on=ILBridgeSchema.sensitive.filter(k=>{const g=s.grants[k];return g&&(g.read||g.write);});box.innerHTML=sw+'<label class="im-inline">Личное и здоровье открывать <select id="bridge-term">'+imOpt(BR_TERMS,String(LS.get('bridge_term',7)))+'</select></label><p class="hint">Действует на дневник, настроение, лекарства, документы врача и самочувствие. По окончании срока сервер удалит их снимок. Каждое чтение попадает в журнал.</p>'+on.filter(k=>s.grants[k].until).map(k=>'<p class="hint">'+esc(ILBridgeSchema.sections[k])+': открыто до '+esc(fmtDateTime(s.grants[k].until))+'</p>').join('');$('#bridge-term').onchange=e=>LS.set('bridge_term',+e.target.value);}
// Сервер без plan5 новых разделов не знает: ему они не отправляются, а в таблице прав скрыты
const ilBridgePlan5=()=>ilBridgeCaps().includes('plan5');
function ilBridgePlan5Only(gs){if(ilBridgePlan5())return gs;const r=Object.fromEntries(Object.entries(gs).filter(([k])=>!ILBridgeSchema.plan5.includes(k)));for(const k of ['tasks','ideas'])if(r[k])r[k]={...r[k],edit:false};return r;}
function ilBridgeGrantsFor(gs){if(!ilBridgeCaps().includes('health2'))return Object.fromEntries(Object.entries(ilBridgePlan5Only(gs)).filter(([k])=>!ILBridgeSchema.health2.includes(k)));gs=ilBridgePlan5Only(gs);const days=LS.get('bridge_term',7);if(days)for(const k of ILBridgeSchema.sensitive)if(gs[k]&&(gs[k].read||gs[k].write))gs[k].until=Date.now()+days*86400000;return gs;}
function ilBridgeProjectBox(){
    let box=$('#bridge-projects');const terms=$('#bridge-terms');if(!terms)return;if(!box){box=document.createElement('div');box.id='bridge-projects';terms.before(box);
        box.addEventListener('change',()=>{LS.set('bridge_projects',{owner:ilBridgeOwner(),all:$('#bridge-projects-all').checked,ids:$$('[data-bridge-project]:checked',box).map(e=>e.dataset.bridgeProject)});ilBridgeProjectBox();ilBridgeSchedulePublish(true);});}
    const on=ilBridgePlan5()&&$$('#bridge-grants [data-sec=projects]').some(e=>e.checked);box.hidden=!on;if(!on)return;
    const list=imList('project').sort((a,b)=>a.name.localeCompare(b.name,'ru')),open=ilBridgeProjects(),n=open?list.filter(p=>open.includes(p.id)).length:list.length;
    box.innerHTML='<h4 class="opt-h">Какие проекты открыты ChatGPT · '+n+' из '+list.length+'</h4><p class="hint">Остальные он не увидит и не сможет изменить. Новые проекты закрыты, пока вы их не отметите.</p><label class="im-inline"><input type="checkbox" id="bridge-projects-all"'+(open?'':' checked')+'> Все проекты, в том числе будущие</label>'+list.map(p=>'<label class="im-inline bridge-project"><input type="checkbox" data-bridge-project="'+esc(p.id)+'"'+(!open||open.includes(p.id)?' checked':'')+(open?'':' disabled')+'> '+esc(p.name)+'</label>').join('')+(list.length?'':'<p class="hint">Проектов пока нет.</p>');
}
function ilBridgeStatus(t){const e=$('#bridge-status');if(e)e.textContent=t;}
function ilBridgeEndpoint(s){const u=new URL(s);if(u.protocol!=='https:'&&!(u.protocol==='http:'&&['127.0.0.1','localhost'].includes(u.hostname)&&location.protocol==='http:'))throw Error('Нужен HTTPS-адрес сервера');if(u.username||u.password||u.search||u.hash||u.pathname!=='/')throw Error('Нужен адрес сервера без пути');return u.origin;}
async function ilBridgeApi(path,data){if(!ilBridgeConnected()||!ilBridgeUrl)throw Error('Сначала подключите сервер');if(ilBridgeAccount&&ilBridgeAccount!==ilBridgeOwner())throw Error('Аккаунт изменился. Подключите сервер заново.');if(ilBridgeIsCloud(ilBridgeUrl))return ilBridgeCloudApi(path,data);const r=await fetch(ilBridgeUrl+'/device/'+path,{method:data===undefined?'GET':'POST',headers:{Authorization:'Bearer '+ilBridgeKey,...(data===undefined?{}:{'Content-Type':'application/json'})},body:data===undefined?undefined:JSON.stringify(data),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('Сервер отклонил запрос ('+r.status+')');return r.json();}
function ilBridgeDraw(){const s=ilBridgeState;if(!s)return;$('#bridge-enabled').checked=!!s.enabled;$$('#bridge-grants input').forEach(e=>{e.checked=!!s.grants[e.dataset.sec]?.[e.dataset.perm];});const caps=ilBridgeCaps();for(const sec of ILBridgeSchema.health2){const row=$('[data-bridge-section='+sec+']');if(row)row.hidden=!caps.includes('health2');}for(const sec of ILBridgeSchema.plan5){const row=$('[data-bridge-section='+sec+']');if(row)row.hidden=!caps.includes('plan5');}ilBridgeTerms();ilBridgeProjectBox();for(const sec of ['finance','daycard']){const row=$('[data-bridge-section='+sec+']');if(row)row.hidden=sec==='daycard'?!caps.includes('finance3'):ilBridgeIsCloud(ilBridgeUrl)&&!Object.prototype.hasOwnProperty.call(s.grants,sec);}$$('#bridge-grants [data-perm=edit],#bridge-grants [data-perm=delete]').forEach(e=>{const can=caps.includes('perms4')&&(!['tasks','ideas'].includes(e.dataset.sec)||caps.includes('plan5'));e.closest('label').classList.toggle('is-off',!can);e.disabled=!can;});const old=$('#bridge-old');if(old)old.hidden=caps.includes('finance3');const box=$('#bridge-queue');box.replaceChildren();const rows=s.queue||[];if(!rows.length){const p=document.createElement('p');p.className='hint';p.textContent='Нет ожидающих записей.';box.append(p);}for(const q of rows){const card=document.createElement('div');card.className='sync-part';const title=document.createElement('b');title.textContent=IL_BRIDGE_LABELS[q.kind]||q.kind;const body=document.createElement('pre');body.style.whiteSpace='pre-wrap';body.style.overflowWrap='anywhere';const locked=['diary','mood'].includes(ILBridgeSchema.fields[q.kind]?.[0])&&lkLocked('diary');body.textContent=locked?'Личная запись. Для просмотра откройте дневник.':ilBridgeDescribe(q);const row=document.createElement('div');row.className='btn-group';for(const [action,label] of [['apply','Сохранить'],['reject','Отклонить']]){const b=document.createElement('button');b.type='button';b.className='btn'+(action==='apply'?' btn-primary':'');b.textContent=label;b.dataset.action=action;b.dataset.id=q.id;b.disabled=locked||q.status==='claimed'&&q.until>Date.now()||action==='apply'&&!!ilBridgeRefusal(q);row.append(b);}card.append(title,body,row);box.append(card);}const log=$('#bridge-log');log.textContent=(s.audit||[]).slice().reverse().map(x=>fmtDateTime(x.at)+' · '+({queued:'В очереди',applied:'Сохранено',rejected:'Отклонено',error:'Ошибка',permissions:'Доступ обновлён',revoked:'Доступ отозван'}[x.action]||{expired:'Срок вышел',tampered:'Запрос изменён, отклонён',access_expired:'Срок доступа вышел',read:'Прочитано'}[x.action]||x.action)+' · '+(IL_BRIDGE_LABELS[x.kind]||'')).join('\n')||'Пока нет операций.';const mine=LS.get('bridge_journal',[]);if(Array.isArray(mine)&&mine.length)log.textContent+='\n\nНа этом устройстве\n'+mine.slice(-40).reverse().map(x=>fmtDateTime(x.at)+' · '+({applied:'Сохранено',rejected:'Отклонено'}[x.result]||'Ошибка: '+x.result)+' · '+(IL_BRIDGE_LABELS[x.kind]||x.kind)+(x.text?'\n'+x.text:'')).join('\n');}
// Do not drop manual refresh requests arriving while another sync is in flight.
let ilBridgePublishTimer=0,ilBridgeForcePending=false;
function ilBridgeSchedulePublish(force=false){
    ilBridgeForcePending ||= force;
    clearTimeout(ilBridgePublishTimer);
    ilBridgePublishTimer=setTimeout(()=>{
        if(ilBridgeBusy){ilBridgeSchedulePublish(ilBridgeForcePending);return;}
        const forced=ilBridgeForcePending;ilBridgeForcePending=false;
        if(ilBridgeConnected())void ilBridgeSync(true,false,forced);
    },300);
}
function ilBridgeManualRefresh(){
    if(!ilBridgeConnected()){
        if(typeof ilBridgeDesktopReconnect==='function')ilBridgeDesktopReconnect();
        if(!ilBridgeConnected())ilBridgeStatus('Нет связи с ChatGPT. Откройте приватный мост и разрешите связь.');
        return;
    }
    return ilBridgeSync(true,true,true);
}
async function ilBridgeSync(draw=true,allowAuto=true,force=false){
    if(ilBridgeBusy){if(force)ilBridgeSchedulePublish(true);return false;}
    if(!ilBridgeConnected())return false;
    ilBridgeBusy=true;let ok=false;
    try{
        ilBridgeState=await ilBridgeApi('state');
        if(ilBridgeState.enabled){
            const records=ILBridgeAdapter.projection(ilBridgeSnapshot(),ilBridgeState.grants,ilBridgeCaps(),{projects:ilBridgeProjects()}),key=JSON.stringify(records);
            if(force||key!==ilBridgeLastPublish||!ilBridgeState.syncedAt){
                const ack=await ilBridgeApi('publish',{records,client:ilBridgeClient()});
                if(!ack?.ok||!Number.isFinite(ack.syncedAt))throw Error('Сервер не подтвердил отправку снимка');
                ilBridgeLastPublish=key;ilBridgeState=await ilBridgeApi('state');
            }
        }
        if(draw)ilBridgeDraw();
        ok=true;ilBridgeStatus(ilBridgeState.enabled?'Подключено · '+(ilBridgeState.syncedAt?fmtDateTime(ilBridgeState.syncedAt):'Нет снимка'):'Подключено · доступ выключен');
    }catch(e){ilBridgeLastPublish='';ilBridgeStatus('Синхронизация с ChatGPT не выполнена: '+e.message);}
    finally{ilBridgeBusy=false;if(typeof dsRefreshOpen==='function')dsRefreshOpen();if(typeof nvRender==='function')nvRender();}
    const auto=ok&&allowAuto&&ilBridgeState?.enabled&&ilBridgeState.queue?.find(q=>q.status==='pending'&&ILBridgeSchema.fields[q.kind]&&!ILBridgeSchema.manualOp(q.kind)&&ilBridgeState.grants[ILBridgeSchema.fields[q.kind]?.[0]]?.auto);
    if(auto&&!(typeof lkLocked==='function'&&['diary','mood'].includes(ILBridgeSchema.fields[auto.kind][0])&&lkLocked('diary')))await ilBridgeResolve(auto.id,'apply');
    return ok;
}
async function ilBridgeResolve(id,action){if(ilBridgeBusy)return;const preview=ilBridgeState?.queue?.find(q=>q.id===id);if(preview&&['diary','mood'].includes(ILBridgeSchema.fields[preview.kind]?.[0])&&lkLocked('diary'))return;ilBridgeBusy=true;let q=null;try{if(action==='reject'){await ilBridgeApi('reject',{id});if(preview)ilBridgeNote({...preview,shown:ilBridgeShown(preview)},'rejected');}else{q=await ilBridgeApi('claim',{id,...(preview?.digest?{digest:preview.digest}:{})});if(preview&&(q.kind!==preview.kind||JSON.stringify(q.data)!==JSON.stringify(preview.data)))throw Error('Запрос отличается от показанного. Обновите очередь');q.shown=ilBridgeShown(q);ilBridgeWrite(q);ilBridgeNote(q,'applied');await ilBridgeApi('settle',{id,claim:q.claim,status:'applied'});q=null;ilBridgeLastPublish='';toast('Карточка сохранена в iLife');}}catch(e){if(q){ilBridgeNote(q,e.message);try{await ilBridgeApi('settle',{id,claim:q.claim,status:'error',reason:ilBridgeReason(q,e)});}catch{}}toast(e.message);}finally{ilBridgeBusy=false;await ilBridgeSync(true,false);}}
// A single explicit review confirms the exact visible queue snapshot, never newly arrived operations.
async function ilBridgeConfirmBatch(previews,onProgress){
    if(ilBridgeBusy||!ilBridgeConnected())throw Error('Подключите облачный сервер и дождитесь обновления');
    if(!Array.isArray(previews)||!previews.length)throw Error('Нет записей для подтверждения');
    const owner=ilBridgeOwner(), results=[];
    ilBridgeBusy=true;
    try{
        for(const preview of previews){
            if(owner!==ilBridgeOwner()||!ilBridgeConnected())break;
            if(['diary','mood'].includes(ILBridgeSchema.fields[preview.kind]?.[0])&&lkLocked('diary')){results.push({id:preview.id,ok:false,error:'Дневник под замком'});continue;}
            let q=null;
            try{
                q=await ilBridgeApi('claim',{id:preview.id,...(preview.digest?{digest:preview.digest}:{})});
                if(q.kind!==preview.kind||JSON.stringify(q.data)!==JSON.stringify(preview.data))throw Error('Запись изменилась — проверьте её заново');
                if(owner!==ilBridgeOwner())throw Error('Аккаунт изменился');
                q.shown=ilBridgeShown(q);ilBridgeWrite(q);ilBridgeNote(q,'applied');
                await ilBridgeApi('settle',{id:q.id,claim:q.claim,status:'applied'});
                results.push({id:preview.id,ok:true});ilBridgeLastPublish='';q=null;
            }catch(e){
                if(q){ilBridgeNote(q,e.message);try{await ilBridgeApi('settle',{id:q.id,claim:q.claim,status:'error',reason:ilBridgeReason(q,e)});}catch{}}
                results.push({id:preview.id,ok:false,error:e.message});
            }
            if(onProgress)onProgress(results);
        }
    }finally{ilBridgeBusy=false;await ilBridgeSync(true,false);}
    return results;
}
function ilBridgeDiaryRaw(){const panel=$('#bridge-diary-raw'),box=$('#bridge-diary-originals');if(!panel||!box)return;const entries=dyGet(dyDay)?.bridgeEntries||[];panel.hidden=!entries.length;box.replaceChildren();for(const e of entries){const row=document.createElement('div');const caption=document.createElement('p');caption.className='hint';caption.textContent=fmtDateTime(e.at);const pre=document.createElement('pre');pre.textContent=e.text;row.append(caption,pre);box.append(row);}}
function ilBridgeMoodChart(){const box=$('#bridge-mood-events');if(!box)return;const date=$('#bridge-mood-date');if(!date.value)date.value=todayKey();const events=meds.filter(m=>m.kind==='mood_event'&&m.date===date.value).sort((a,b)=>a.time.localeCompare(b.time));box.innerHTML=moodTimeline(events)+(typeof dsMoodChart==='function'?dsMoodChart(events,true):'');for(const e of events){const p=document.createElement('p');const m=moodByKey(e.mood);p.textContent=e.time+' · '+(m?m.e+' '+m.n:e.mood)+(Number.isFinite(e.score)?' · '+e.score+'/10':'')+(e.note?' — '+e.note:'');box.append(p);}if(!events.length){const p=document.createElement('p');p.className='hint';p.textContent='Пока нет отдельных наблюдений за день.';box.append(p);}}
function initBridge(){const host=$('#bridge-card');if(!host)return;$('#bridge-url').value=ilBridgeUrl;const grants=$('#bridge-grants');const header=document.createElement('div');header.className='bridge-grant-row bridge-grant-head';for(const t of ['Раздел','Чтение','Создание','Изменение','Удаление','Без вопроса']){const span=document.createElement('span');span.textContent=t;header.append(span);}grants.append(header);for(const [sec,name] of Object.entries(ILBridgeSchema.sections)){const line=document.createElement('div');line.className='bridge-grant-row';const ro=ILBridgeSchema.readOnly.includes(sec);line.dataset.bridgeSection=sec;line.hidden=ILBridgeSchema.health2.includes(sec);const label=document.createElement('span');label.textContent=name;line.append(label);for(const [perm,t] of [['read','Чтение'],...(ro?[['','—']]:[['write','Создание']]),...(['edit','delete'].map(p=>Object.values(ILBridgeSchema.fields).some(f=>f[0]===sec&&(f[2]||'write')===p)?[p,p==='edit'?'Изменение':'Удаление']:['','—'])),...(ILBridgeSchema.manualOnly(sec)||ro?[]:[['auto','Без вопроса']])]){if(!perm){const n=document.createElement('span');n.textContent='—';line.append(n);continue;}const l=document.createElement('label');const cb=document.createElement('input');cb.type='checkbox';cb.dataset.sec=sec;cb.dataset.perm=perm;cb.setAttribute('aria-label',name+' — '+t);l.append(cb);line.append(l);}if(ILBridgeSchema.manualOnly(sec)||ro){const n=document.createElement('span');n.textContent='—';n.title='Всегда подтверждать вручную';line.append(n);}grants.append(line);}{const t=document.createElement('div');t.id='bridge-terms';grants.after(t);grants.addEventListener('change',e=>{if(e.target.dataset.sec==='projects')ilBridgeProjectBox();});}$('#bridge-card').addEventListener('change',async e=>{
        if(e.target.id!=='bridge-health2')return;const on=e.target.checked;
        if(on&&!(await lkAsk())){e.target.checked=false;return;}
        LS.set('bridge_health2',on);
        // выключение действует сразу: сервер закрывает эти разделы, стирает их снимок и ожидающие запросы
        if(!on&&ilBridgeState?.enabled&&!ilBridgeBusy){try{await ilBridgeApi('settings',{enabled:true,grants:Object.fromEntries(Object.entries(ilBridgeState.grants).filter(([k])=>!ILBridgeSchema.health2.includes(k))),client:ilBridgeClient()});toast('Доступ к разделам здоровья закрыт');}catch(x){toast('Закрыть доступ не удалось: '+x.message);}}
        ilBridgeLastPublish='';await ilBridgeSync();
    });$('#bridge-connect').onclick=async()=>{try{const url=ilBridgeEndpoint($('#bridge-url').value.trim()),key=$('#bridge-key').value.trim()||(url===ilBridgeUrl?ilBridgeKey:'');if(ilBridgeIsCloud(url)){if(ilBridgePopup&&!ilBridgePopup.closed)ilBridgePopup.close();ilBridgeUrl=url;ilBridgeKey='';ilBridgeRelayReady=false;ilBridgeAccount=ilBridgeOwner();sessionStorage.removeItem('ilife_bridge_key');LS.set('bridge_url',url);ilBridgePopup=window.open(url,'_blank','popup,width=560,height=620');if(!ilBridgePopup)throw Error('Разрешите всплывающие окна');ilBridgeStatus('В открытом окне разрешите связь с iLife');return;}if(key.length<32)throw Error('Введите ключ устройства');ilBridgeUrl=url;ilBridgeKey=key;ilBridgeAccount=ilBridgeOwner();sessionStorage.setItem('ilife_bridge_account',ilBridgeAccount);LS.set('bridge_url',url);sessionStorage.setItem('ilife_bridge_key',key);$('#bridge-key').value='';ilBridgeLastPublish='';await ilBridgeSync();}catch(e){ilBridgeStatus(e.message);}};$('#bridge-save').onclick=async()=>{if(ilBridgeBusy)return;const gs={};$$('#bridge-grants input').forEach(e=>{if(e.dataset.sec==='finance'&&ilBridgeIsCloud(ilBridgeUrl)&&!Object.hasOwn(ilBridgeState?.grants||{},'finance'))return;gs[e.dataset.sec]??={};gs[e.dataset.sec][e.dataset.perm]=e.checked;});if($('#bridge-enabled').checked&&Object.values(gs).some(g=>g.read||g.write)&&!(await lkAsk()))return;ilBridgeBusy=true;try{await ilBridgeApi('settings',{enabled:$('#bridge-enabled').checked,grants:ilBridgeGrantsFor(gs),client:ilBridgeClient()});ilBridgeLastPublish='';}catch(e){toast(e.message);}finally{ilBridgeBusy=false;await ilBridgeSync();}};$('#bridge-disconnect').onclick=async()=>{if(ilBridgeBusy)return;try{await ilBridgeApi('settings',{enabled:false,grants:{}});ilBridgeKey='';ilBridgeAccount=null;ilBridgeRelayReady=false;if(ilBridgePopup&&!ilBridgePopup.closed)ilBridgePopup.close();ilBridgePopup=null;sessionStorage.removeItem('ilife_bridge_key');sessionStorage.removeItem('ilife_bridge_account');ilBridgeState=null;LS.del('bridge_desktop_pair');$('#bridge-enabled').checked=false;$$('#bridge-grants input').forEach(e=>e.checked=false);$('#bridge-queue').replaceChildren();$('#bridge-log').textContent='';ilBridgeStatus('Доступ отозван');if(typeof dsRefreshOpen==='function')dsRefreshOpen();}catch(e){toast('Отозвать доступ не удалось: '+e.message);}};$('#bridge-refresh').onclick=ilBridgeManualRefresh;$('#bridge-queue').onclick=e=>{const b=e.target.closest('button[data-action]');if(b)ilBridgeResolve(b.dataset.id,b.dataset.action);};$('#bridge-mood-date').value=todayKey();$('#bridge-mood-date').onchange=ilBridgeMoodChart;ilBridgeMoodChart();setInterval(()=>{if((document.visibilityState==='visible'||window.__ILIFE_DESKTOP__)&&ilBridgeConnected()){if(document.visibilityState==='visible'&&document.activeElement?.closest('#bridge-card'))return;ilBridgeSync();}ilBridgeMoodChart();},30000);window.addEventListener('online',()=>ilBridgeSync());if(ilBridgeKey&&!ilBridgeIsCloud(ilBridgeUrl)){ilBridgeAccount=sessionStorage.getItem('ilife_bridge_account');MMAccount.whenReady().then(()=>ilBridgeSync());}}

// The native window keeps the relay open while minimized to the tray. Reopen only
// a previously explicitly paired origin under the same iLife account. Server still
// enforces authorization and may require sign-in/consent again.
function ilBridgeDesktopReconnect(){
    if(!window.__ILIFE_DESKTOP__||ilBridgeConnected()||ilBridgePopup&&!ilBridgePopup.closed)return;
    const pair=LS.get('bridge_desktop_pair',null);
    if(!pair||pair.owner!==ilBridgeOwner()||pair.url!==ilBridgeUrl||!ilBridgeIsCloud(pair.url))return;
    ilBridgeAccount=pair.owner;ilBridgeRelayReady=false;
    ilBridgePopup=window.open(pair.url,'_blank','popup,width=560,height=620');
    ilBridgeStatus('Восстанавливаем связь с ChatGPT…');
}
if(window.__ILIFE_DESKTOP__){window.addEventListener('online',ilBridgeDesktopReconnect);window.addEventListener('load',()=>MMAccount.whenReady().then(ilBridgeDesktopReconnect));setInterval(ilBridgeDesktopReconnect,60000);}
