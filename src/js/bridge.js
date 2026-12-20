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
const IL_BRIDGE_LABELS={diary_append:'Дополнить дневник',mood_add:'Настроение',finance_add:'Финансовая операция',medication_taken:'Отметить приём',prescription_note:'Заметка о рецепте',doctor_order:'Текст назначения врача',task_add:'Новое дело или встреча',task_done:'Выполненное дело',shopping_add:'Покупка',movie_add:'Фильм в список',movie_update:'Обновить фильм',idea_add:'Идея',habit_add:'Привычка',habit_mark:'Выполнить привычку',person_add:'Памятная дата',work_log:'Учёт работы',script_add:'Сценарий',dnd_add:'Идея игры ДНД',dnd_plot_patch:'Добавление блоков и связей сюжета'};
const ilBridgeLists={diary:()=>diary,meds:()=>meds,dayplan:()=>dayplan,todos:()=>todos,movies:()=>movies,ideas:()=>ideas,extra:()=>extra,scripts:()=>scripts,dnd:()=>dndGames};
function ilBridgeSnapshot(){return {...Object.fromEntries(Object.entries(ilBridgeLists).map(([k,get])=>[k,get()])),ideaProjects:typeof ideaProjectNames==='function'?ideaProjectNames():LS.get('idea_projects',[])};}
function ilBridgeSet(k,v){switch(k){case 'diary':diary=v;break;case 'meds':meds=v;break;case 'dayplan':dayplan=v;break;case 'todos':todos=v;break;case 'movies':movies=v;break;case 'ideas':ideas=v;break;case 'extra':extra=v;break;case 'scripts':scripts=v;break;case 'dnd':dndGames=v;break;default:throw Error('Неизвестная коллекция');}}
function ilBridgeWrite(op){
    if(op.kind==='diary_append'&&dyDirty){dySaveNow();if(dyDirty)throw Error('Сначала сохраните открытый дневник');}
    const r=ILBridgeAdapter.apply(ilBridgeSnapshot(),op,Date.now(),authorName()), key=r.key==='dnd'?'dnd_games':r.key;
    if(!LS.set(key,r.records))throw Error('Нет места для сохранения');
    ilBridgeSet(r.key,r.records);cloudLocalChanged();LS.set(key,ilBridgeLists[r.key]());
    // Отрисовка не должна изменять результат подтверждённой операции.
    try{switch(r.key){case 'diary':dyAfterSync();break;case 'meds':medsAfterSync();renderMedMood();renderDyMood();ilBridgeMoodChart();break;case 'dayplan':renderDayPlan();break;case 'todos':renderTodo();break;case 'movies':renderMovies();break;case 'ideas':IX.clear();renderIdeas();break;case 'extra':extraAfterSync();break;case 'scripts':renderScripts();break;case 'dnd':dndAfterSync();break;}if(typeof homeAfterData==='function')homeAfterData();if(typeof nativeSync==='function')nativeSync();}catch(e){console.warn('iLife: обновление интерфейса',e);}
}
function ilBridgeStatus(t){const e=$('#bridge-status');if(e)e.textContent=t;}
function ilBridgeEndpoint(s){const u=new URL(s);if(u.protocol!=='https:'&&!(u.protocol==='http:'&&['127.0.0.1','localhost'].includes(u.hostname)&&location.protocol==='http:'))throw Error('Нужен HTTPS-адрес сервера');if(u.username||u.password||u.search||u.hash||u.pathname!=='/')throw Error('Нужен адрес сервера без пути');return u.origin;}
async function ilBridgeApi(path,data){if(!ilBridgeConnected()||!ilBridgeUrl)throw Error('Сначала подключите сервер');if(ilBridgeAccount&&ilBridgeAccount!==ilBridgeOwner())throw Error('Аккаунт изменился. Подключите сервер заново.');if(ilBridgeIsCloud(ilBridgeUrl))return ilBridgeCloudApi(path,data);const r=await fetch(ilBridgeUrl+'/device/'+path,{method:data===undefined?'GET':'POST',headers:{Authorization:'Bearer '+ilBridgeKey,...(data===undefined?{}:{'Content-Type':'application/json'})},body:data===undefined?undefined:JSON.stringify(data),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('Сервер отклонил запрос ('+r.status+')');return r.json();}
function ilBridgeDraw(){const s=ilBridgeState;if(!s)return;$('#bridge-enabled').checked=!!s.enabled;$$('#bridge-grants input').forEach(e=>{e.checked=!!s.grants[e.dataset.sec]?.[e.dataset.perm];});const fin=$('[data-bridge-section=finance]');if(fin)fin.hidden=ilBridgeIsCloud(ilBridgeUrl)&&!Object.prototype.hasOwnProperty.call(s.grants,'finance');const box=$('#bridge-queue');box.replaceChildren();const rows=s.queue||[];if(!rows.length){const p=document.createElement('p');p.className='hint';p.textContent='Нет ожидающих записей.';box.append(p);}for(const q of rows){const card=document.createElement('div');card.className='sync-part';const title=document.createElement('b');title.textContent=IL_BRIDGE_LABELS[q.kind]||q.kind;const body=document.createElement('pre');body.style.whiteSpace='pre-wrap';body.style.overflowWrap='anywhere';const locked=['diary','mood'].includes(ILBridgeSchema.fields[q.kind]?.[0])&&lkLocked('diary');body.textContent=locked?'Личная запись. Для просмотра откройте дневник.':Object.entries(q.data||{}).map(([k,v])=>k+' — '+(typeof v==='object'?JSON.stringify(v,null,2):v)).join('\n');const row=document.createElement('div');row.className='btn-group';for(const [action,label] of [['apply','Сохранить'],['reject','Отклонить']]){const b=document.createElement('button');b.type='button';b.className='btn'+(action==='apply'?' btn-primary':'');b.textContent=label;b.dataset.action=action;b.dataset.id=q.id;b.disabled=locked||q.status==='claimed'&&q.until>Date.now();row.append(b);}card.append(title,body,row);box.append(card);}const log=$('#bridge-log');log.textContent=(s.audit||[]).slice().reverse().map(x=>fmtDateTime(x.at)+' · '+({queued:'В очереди',applied:'Сохранено',rejected:'Отклонено',error:'Ошибка',permissions:'Доступ обновлён',revoked:'Доступ отозван'}[x.action]||x.action)+' · '+(IL_BRIDGE_LABELS[x.kind]||'')).join('\n')||'Пока нет операций.';}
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
            const records=ILBridgeAdapter.projection(ilBridgeSnapshot(),ilBridgeState.grants),key=JSON.stringify(records);
            if(force||key!==ilBridgeLastPublish||!ilBridgeState.syncedAt){
                const ack=await ilBridgeApi('publish',{records});
                if(!ack?.ok||!Number.isFinite(ack.syncedAt))throw Error('Сервер не подтвердил отправку снимка');
                ilBridgeLastPublish=key;ilBridgeState=await ilBridgeApi('state');
            }
        }
        if(draw)ilBridgeDraw();
        ok=true;ilBridgeStatus(ilBridgeState.enabled?'Подключено · '+(ilBridgeState.syncedAt?fmtDateTime(ilBridgeState.syncedAt):'Нет снимка'):'Подключено · доступ выключен');
    }catch(e){ilBridgeLastPublish='';ilBridgeStatus('Синхронизация с ChatGPT не выполнена: '+e.message);}
    finally{ilBridgeBusy=false;if(typeof dsRefreshOpen==='function')dsRefreshOpen();if(typeof nvRender==='function')nvRender();}
    const auto=ok&&allowAuto&&ilBridgeState?.enabled&&ilBridgeState.queue?.find(q=>q.status==='pending'&&!['dnd_plot_patch','finance_add'].includes(q.kind)&&ilBridgeState.grants[ILBridgeSchema.fields[q.kind]?.[0]]?.auto);
    if(auto&&!(typeof lkLocked==='function'&&['diary','mood'].includes(ILBridgeSchema.fields[auto.kind][0])&&lkLocked('diary')))await ilBridgeResolve(auto.id,'apply');
    return ok;
}
async function ilBridgeResolve(id,action){if(ilBridgeBusy)return;const preview=ilBridgeState?.queue?.find(q=>q.id===id);if(preview&&['diary','mood'].includes(ILBridgeSchema.fields[preview.kind]?.[0])&&lkLocked('diary'))return;ilBridgeBusy=true;let q=null;try{if(action==='reject'){await ilBridgeApi('reject',{id});}else{q=await ilBridgeApi('claim',{id});ilBridgeWrite(q);await ilBridgeApi('settle',{id,claim:q.claim,status:'applied'});q=null;ilBridgeLastPublish='';toast('Карточка сохранена в iLife');}}catch(e){if(q)try{await ilBridgeApi('settle',{id,claim:q.claim,status:'error'});}catch{}toast(e.message);}finally{ilBridgeBusy=false;await ilBridgeSync(true,false);}}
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
                q=await ilBridgeApi('claim',{id:preview.id});
                if(q.kind!==preview.kind||JSON.stringify(q.data)!==JSON.stringify(preview.data))throw Error('Запись изменилась — проверьте её заново');
                if(owner!==ilBridgeOwner())throw Error('Аккаунт изменился');
                ilBridgeWrite(q);
                await ilBridgeApi('settle',{id:q.id,claim:q.claim,status:'applied'});
                results.push({id:preview.id,ok:true});ilBridgeLastPublish='';q=null;
            }catch(e){
                if(q)try{await ilBridgeApi('settle',{id:q.id,claim:q.claim,status:'error'});}catch{}
                results.push({id:preview.id,ok:false,error:e.message});
            }
            if(onProgress)onProgress(results);
        }
    }finally{ilBridgeBusy=false;await ilBridgeSync(true,false);}
    return results;
}
function ilBridgeDiaryRaw(){const panel=$('#bridge-diary-raw'),box=$('#bridge-diary-originals');if(!panel||!box)return;const entries=dyGet(dyDay)?.bridgeEntries||[];panel.hidden=!entries.length;box.replaceChildren();for(const e of entries){const row=document.createElement('div');const caption=document.createElement('p');caption.className='hint';caption.textContent=fmtDateTime(e.at);const pre=document.createElement('pre');pre.textContent=e.text;row.append(caption,pre);box.append(row);}}
function ilBridgeMoodChart(){const box=$('#bridge-mood-events');if(!box)return;const date=$('#bridge-mood-date');if(!date.value)date.value=todayKey();const events=meds.filter(m=>m.kind==='mood_event'&&m.date===date.value).sort((a,b)=>a.time.localeCompare(b.time));box.innerHTML=moodTimeline(events)+(typeof dsMoodChart==='function'?dsMoodChart(events,true):'');for(const e of events){const p=document.createElement('p');const m=moodByKey(e.mood);p.textContent=e.time+' · '+(m?m.e+' '+m.n:e.mood)+(Number.isFinite(e.score)?' · '+e.score+'/10':'')+(e.note?' — '+e.note:'');box.append(p);}if(!events.length){const p=document.createElement('p');p.className='hint';p.textContent='Пока нет отдельных наблюдений за день.';box.append(p);}}
function initBridge(){const host=$('#bridge-card');if(!host)return;$('#bridge-url').value=ilBridgeUrl;const grants=$('#bridge-grants');const header=document.createElement('div');header.className='bridge-grant-row bridge-grant-head';for(const t of ['Раздел','Чтение','Запись','Авто']){const span=document.createElement('span');span.textContent=t;header.append(span);}grants.append(header);for(const [sec,name] of Object.entries(ILBridgeSchema.sections)){const line=document.createElement('div');line.className='bridge-grant-row';line.dataset.bridgeSection=sec;const label=document.createElement('span');label.textContent=name;line.append(label);for(const [perm,t] of [['read','Чтение'],['write','Запись'],...(['meds','dnd_plot','finance'].includes(sec)?[]:[['auto','Авто']])]){const l=document.createElement('label');const cb=document.createElement('input');cb.type='checkbox';cb.dataset.sec=sec;cb.dataset.perm=perm;cb.setAttribute('aria-label',name+' — '+t);l.append(cb);line.append(l);}if(['meds','dnd_plot','finance'].includes(sec)){const n=document.createElement('span');n.textContent='—';n.title='Всегда подтверждать вручную';line.append(n);}grants.append(line);}$('#bridge-connect').onclick=async()=>{try{const url=ilBridgeEndpoint($('#bridge-url').value.trim()),key=$('#bridge-key').value.trim()||(url===ilBridgeUrl?ilBridgeKey:'');if(ilBridgeIsCloud(url)){if(ilBridgePopup&&!ilBridgePopup.closed)ilBridgePopup.close();ilBridgeUrl=url;ilBridgeKey='';ilBridgeRelayReady=false;ilBridgeAccount=ilBridgeOwner();sessionStorage.removeItem('ilife_bridge_key');LS.set('bridge_url',url);ilBridgePopup=window.open(url,'_blank','popup,width=560,height=620');if(!ilBridgePopup)throw Error('Разрешите всплывающие окна');ilBridgeStatus('В открытом окне разрешите связь с iLife');return;}if(key.length<32)throw Error('Введите ключ устройства');ilBridgeUrl=url;ilBridgeKey=key;ilBridgeAccount=ilBridgeOwner();sessionStorage.setItem('ilife_bridge_account',ilBridgeAccount);LS.set('bridge_url',url);sessionStorage.setItem('ilife_bridge_key',key);$('#bridge-key').value='';ilBridgeLastPublish='';await ilBridgeSync();}catch(e){ilBridgeStatus(e.message);}};$('#bridge-save').onclick=async()=>{if(ilBridgeBusy)return;const gs={};$$('#bridge-grants input').forEach(e=>{if(e.dataset.sec==='finance'&&ilBridgeIsCloud(ilBridgeUrl)&&!Object.hasOwn(ilBridgeState?.grants||{},'finance'))return;gs[e.dataset.sec]??={};gs[e.dataset.sec][e.dataset.perm]=e.checked;});if($('#bridge-enabled').checked&&Object.values(gs).some(g=>g.read||g.write)&&!(await lkAsk()))return;ilBridgeBusy=true;try{await ilBridgeApi('settings',{enabled:$('#bridge-enabled').checked,grants:gs});ilBridgeLastPublish='';}catch(e){toast(e.message);}finally{ilBridgeBusy=false;await ilBridgeSync();}};$('#bridge-disconnect').onclick=async()=>{if(ilBridgeBusy)return;try{await ilBridgeApi('settings',{enabled:false,grants:{}});ilBridgeKey='';ilBridgeAccount=null;ilBridgeRelayReady=false;if(ilBridgePopup&&!ilBridgePopup.closed)ilBridgePopup.close();ilBridgePopup=null;sessionStorage.removeItem('ilife_bridge_key');sessionStorage.removeItem('ilife_bridge_account');ilBridgeState=null;LS.del('bridge_desktop_pair');$('#bridge-enabled').checked=false;$$('#bridge-grants input').forEach(e=>e.checked=false);$('#bridge-queue').replaceChildren();$('#bridge-log').textContent='';ilBridgeStatus('Доступ отозван');if(typeof dsRefreshOpen==='function')dsRefreshOpen();}catch(e){toast('Отозвать доступ не удалось: '+e.message);}};$('#bridge-refresh').onclick=ilBridgeManualRefresh;$('#bridge-queue').onclick=e=>{const b=e.target.closest('button[data-action]');if(b)ilBridgeResolve(b.dataset.id,b.dataset.action);};$('#bridge-mood-date').value=todayKey();$('#bridge-mood-date').onchange=ilBridgeMoodChart;ilBridgeMoodChart();setInterval(()=>{if((document.visibilityState==='visible'||window.__ILIFE_DESKTOP__)&&ilBridgeConnected()){if(document.visibilityState==='visible'&&document.activeElement?.closest('#bridge-card'))return;ilBridgeSync();}ilBridgeMoodChart();},30000);window.addEventListener('online',()=>ilBridgeSync());if(ilBridgeKey&&!ilBridgeIsCloud(ilBridgeUrl)){ilBridgeAccount=sessionStorage.getItem('ilife_bridge_account');MMAccount.whenReady().then(()=>ilBridgeSync());}}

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
