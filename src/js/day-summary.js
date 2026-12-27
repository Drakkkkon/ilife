'use strict';
// «Итоги дня»: текущие карточки iLife, без отдельной копии данных. Черновики MCP не считаются сохранёнными.
let dsDay='', dsReview=[], dsBusy=false;
function dsDateOf(q){return q.data?.date||dayKey(q.at);}
function dsShift(date,n){const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
function dsValidDate(s){return /^\d{4}-\d{2}-\d{2}$/.test(s)&&!isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;}
function dsSection(icon,title,body,sub=''){return '<div class="ds-panel"><div class="ds-panel-head"><span class="ds-icon">'+ic(icon)+'</span><div><h3>'+esc(title)+'</h3>'+(sub?'<small>'+esc(sub)+'</small>':'')+'</div></div>'+body+'</div>';}
function dsEmpty(text){return '<p class="ds-empty">'+esc(text)+'</p>';}
function dsRow(main,sub='',flag=''){return '<div class="ds-line"><span><b>'+esc(main)+'</b>'+(sub?'<small>'+esc(sub)+'</small>':'')+'</span>'+(flag?'<span class="ds-state '+(flag==='Принято'||flag==='Готово'?'ds-ok':'')+'">'+esc(flag)+'</span>':'')+'</div>';}
function dsProgress(ok,total){return '<div class="ds-progress" role="progressbar" aria-valuenow="'+ok+'" aria-valuemax="'+(total||1)+'" aria-valuemin="0" aria-label="Выполнено"><span style="width:'+Math.round(total?100*ok/total:0)+'%"></span></div>';}
function dsMetric(label,num,extra,ok,total){return '<div class="ds-metric"><span>'+esc(label)+'</span><strong>'+esc(num)+'</strong><small>'+esc(extra)+'</small>'+(total?dsProgress(ok,total):'')+'</div>';}
function dsFinance(purchases){
    const totals=Object.create(null);let missing=0;
    for(const p of purchases){if(p.price==null||p.price===''||!Number.isFinite(Number(p.price))||Number(p.price)<0){missing++;continue;}const code=p.currency||'KZT';totals[code]=(totals[code]||0)+Number(p.price);}
    return {totals,missing};
}
function dsMoodChart(events, numericOnly=false){
    const rated=events.filter(e=>Number.isFinite(e.score)&&e.score>=0&&e.score<=10&&/^\d{2}:\d{2}$/.test(e.time));
    if(!rated.length)return numericOnly?'':moodTimeline(events);
    const dots=rated.map(e=>{const [h,m]=e.time.split(':').map(Number);return [24+(h*60+m)/1440*276,98-e.score*8];});
    return (numericOnly?'':moodTimeline(events))+'<svg class="ds-chart" viewBox="0 0 320 124" role="img" aria-label="Самооценка настроения в течение дня от 0 до 10"><g class="ds-grid"><path d="M24 18H300 M24 58H300 M24 98H300"/></g><g class="ds-axis"><text x="2" y="21">10</text><text x="8" y="61">5</text><text x="8" y="101">0</text><text x="24" y="116">00:00</text><text x="145" y="116">12:00</text><text x="272" y="116">24:00</text></g><polyline class="ds-curve" points="'+dots.map(p=>p.join(',')).join(' ')+'"/>'+dots.map(p=>'<circle class="ds-dot" cx="'+p[0]+'" cy="'+p[1]+'" r="4"/>').join('')+'</svg>';
}
function renderDaySummary(){
    if(!dsDay||!$('#ds-body'))return;
    const locked=lkLocked('diary'), day=dsDay, future=day>todayKey();
    $('#ds-date').value=day;$('#ds-date-label').textContent=capitalizeFirst(medDayFull(day));
    const doses=medDosesOn(day),taken=doses.filter(d=>d.taken).length;
    const tasks=wkItemsOn(day).map(r=>({name:r.task.text,sub:r.time==='*'?'':r.time,done:r.done}));
    wkList('task').filter(t=>t.mode==='someday'&&t.doneAt&&dayKey(t.doneAt)===day).forEach(t=>tasks.push({name:t.text,sub:'Без срока',done:true}));
    const completed=tasks.filter(t=>t.done).length;
    const habits=exList('habit').filter(h=>!h.createdAt||dayKey(h.createdAt)<=day).map(h=>({name:h.name,done:hbMarks(h.id).has(day)})),habitDone=habits.filter(h=>h.done).length;
    const logs=wkLogsOn(day),purchases=todos.filter(t=>t.type==='buy'&&t.done&&t.doneAt&&dayKey(t.doneAt)===day),fin=dsFinance(purchases);
    const financial=typeof financeCurrent==='function'?financeCurrent().filter(r=>r.date===day):[], actual=ILFinance.totals(financial);
    const spent=Object.entries(fin.totals).map(([c,n])=>fmtCur(n,c)).join(' · ');
    const mood=locked?null:moodRec(day),events=locked?[]:meds.filter(m=>m.kind==='mood_event'&&m.date===day).sort((a,b)=>a.time.localeCompare(b.time)),di=locked?null:dyGet(day);
    const movieRows=movies.filter(m=>[m.addedAt,m.watchedAt,m.startedAt].some(t=>t&&dayKey(t)===day));
    const ideaRows=ideas.filter(i=>i.createdAt&&dayKey(i.createdAt)===day);
    let html='<article class="card ds-overview"><div class="card-body"><div class="ds-overview-top"><div><span class="ds-eyebrow">Сводка за день</span><h2>'+esc(capitalizeFirst(medDayFull(day)))+'</h2></div><span class="ds-daytag">'+(future?'План':day===todayKey()?'Сегодня':'Архив')+'</span></div>';
    html+='<div class="ds-metrics">'+dsMetric('Лекарства',taken+' / '+doses.length,'Отмечено по графику',taken,doses.length)+dsMetric('Дела',completed+' / '+tasks.length,'Выполнено',completed,tasks.length)+dsMetric('Привычки',habitDone+' / '+habits.length,'Отмечено',habitDone,habits.length)+'</div>';
    html+='<div class="ds-money"><div><span>Стоимость работы</span><strong>'+esc(logs.length?wkMoney(wkSum(logs)):'—')+'</strong><small>Начислено по расценкам</small></div><div><span>Покупки с ценой</span><strong>'+esc(spent||'—')+'</strong><small>'+esc(fin.missing?fin.missing+' без указанной цены':'Не все расходы')+'</small></div></div>';
    html+='<div class="ds-panel-grid">';
    html+=dsSection('bar_chart','Финансы',(financial.length?dsRow('Доходы',financeMoney(actual.income))+dsRow('Расходы',financeMoney(actual.expense))+dsRow('Итог операций',financeMoney(actual.net)):'<p class="ds-empty">Нет зарегистрированных операций.</p>')+'<button type="button" class="btn" data-finance-open>Открыть финансы</button>','Только финансовый журнал. Покупки и начисления работы не дублируются.');

    html+=dsSection('medication','Лекарства',doses.length?doses.map(d=>dsRow(d.plan.drug,[d.time,d.plan.dose].filter(Boolean).join(' · '),d.taken?'Принято':'Не отмечено')).join(''):dsEmpty('Нет приёмов по графику.'),'Время — из расписания, не фактическое время приёма.');
    html+=dsSection('task_alt','Дела',tasks.length?tasks.map(t=>dsRow(t.name,t.sub,t.done?'Готово':'Не отмечено')).join(''):dsEmpty('Нет дел на выбранную дату.'));
    html+=dsSection('repeat_habit','Привычки',habits.length?habits.map(h=>dsRow(h.name,'',h.done?'Готово':'Не отмечено')).join(''):dsEmpty('Нет привычек.'));
    html+=dsSection('mood','Настроение',locked?dsEmpty('Дневник под замком. Откройте его, чтобы увидеть записи.'):events.length?dsMoodChart(events)+events.map(e=>{const m=moodByKey(e.mood);return dsRow((m?m.e+' '+m.n:e.mood)+(Number.isFinite(e.score)?' · '+e.score+'/10':''),[e.time,e.note].filter(Boolean).join(' — '));}).join(''):mood?dsRow(moodByKey(mood.mood)?.n||'Настроение',mood.note||''):dsEmpty('Настроение не записано.'));
    html+=dsSection('auto_stories','Дневник',locked?dsEmpty('Личные записи скрыты замком.'):di&&(di.text||(di.bridgeEntries||[]).length)?'<div class="ds-diary">'+esc(di.text||(di.bridgeEntries||[]).map(e=>e.text).join('\n'))+'</div>'+((di.bridgeEntries||[]).length?'<details class="ds-originals"><summary>Дословные записи ChatGPT</summary>'+di.bridgeEntries.map(e=>'<div class="ds-diary">'+esc(e.text)+'</div>').join('')+'</details>':''):dsEmpty('Записей нет.'));
    html+=dsSection('checklist','Покупки',purchases.length?purchases.map(p=>dsRow(p.name,[p.qty,p.store].filter(Boolean).join(' · '),p.price==null?'Без цены':fmtCur(p.price,p.currency||'KZT'))).join(''):dsEmpty('Нет отмеченных покупок.'),'Только купленное из списка iLife.');
    html+=dsSection('bar_chart','Работа',logs.length?logs.map(l=>dsRow(l.name,[wkNum(l.qty)+' '+(l.unit||''),l.note].filter(Boolean).join(' · '),wkMoney((+l.qty||0)*(+l.price||0)))).join(''):dsEmpty('Работа не зарегистрирована.'),'Расчёт по журналу, не банковские поступления.');
    if(movieRows.length)html+=dsSection('movie','Кино',movieRows.map(m=>dsRow(m.title,'',m.watchedAt&&dayKey(m.watchedAt)===day?'Просмотрено':m.startedAt&&dayKey(m.startedAt)===day?'Начат просмотр':'Добавлено')).join(''));
    if(ideaRows.length)html+=dsSection('lightbulb','Идеи',ideaRows.map(i=>dsRow(i.text||'Вложение')).join(''));
    html+='</div></div></article>';$('#ds-body').innerHTML=html;$('#ds-body [data-finance-open]')?.addEventListener('click',()=>showTab('finance'));
    dsRenderQueue();
}
function dsPendingLabel(q){
    const d=q.data||{},s=ILBridgeSchema.fields[q.kind]?.[0];
    if(['diary','mood'].includes(s)&&lkLocked('diary'))return 'Личная запись скрыта замком';
    const own=ilBridgeDescribe(q);if(own)return own+(ILBridgeSchema.permOf(q.kind)==='write'?'':'\nПодтвердите отдельно: «Настройки → ChatGPT · iLife MCP».');
    const id=d.id, ref=q.kind==='medication_taken'?medById(id):q.kind==='task_done'||q.kind==='work_log'?wkById(id):q.kind==='habit_mark'?exList('habit').find(x=>x.id===id):q.kind==='movie_update'?movies.find(x=>x.id===id):null;
    const vals=Object.entries(d).filter(([k])=>k!=='id').map(([k,v])=>({text:'Текст',date:'Дата',time:'Время по графику',mood:'Настроение',score:'Оценка',note:'Комментарий',name:'Название',title:'Название',qty:'Количество',doctor:'Врач',clinic:'Клиника',status:'Статус',type:'Тип',year:'Год',rating:'Оценка',store:'Магазин'}[k]||k)+': '+(k==='mood'?(moodByKey(v)?.n||v):v));
    if(ref)vals.unshift(ref.drug||ref.text||ref.name||ref.title||id,...(q.kind==='medication_taken'?[ref.dose||'']:[]));else if(id)vals.unshift('Карточка: '+id);
    return vals.filter(Boolean).join('\n');
}
function dsRenderQueue(){
    if(!$('#ds-pending'))return;
    if(dsBusy){if(lkLocked('diary'))$('#ds-pending').replaceChildren();return;}
    const active=ilBridgeConnected()&&(!ilBridgeAccount||ilBridgeAccount===ilBridgeOwner());
    const list=active&&ilBridgeState?.enabled?(ilBridgeState.queue||[]):[];
    const pending=list.filter(q=>dsDateOf(q)===dsDay);
    const locked=lkLocked('diary');
    const eligible=pending.filter(q=>ILBridgeSchema.fields[q.kind]&&ILBridgeSchema.permOf(q.kind)==='write'&&['pending','error','claimed'].includes(q.status)&&!(q.status==='claimed'&&q.until>Date.now())&&!(locked&&['diary','mood'].includes(ILBridgeSchema.fields[q.kind][0])));
    dsReview=eligible.map(q=>structuredClone(q));
    $('#ds-status').textContent=!active?'Откройте окно подключения в настройках iLife.':!ilBridgeState?'Обновляем список…':!ilBridgeState.enabled?'Доступ ChatGPT выключен.':pending.length?'Проверьте записи перед сохранением. Они ещё не внесены в журнал.':'На этот день нет ожидающих записей.';
    const groups={};list.forEach(q=>{const date=dsDateOf(q);if(date!==dsDay)groups[date]=(groups[date]||0)+1;});
    $('#ds-backlog').innerHTML=Object.keys(groups).length?'<div class="ds-backlog"><span>Другие даты:</span>'+Object.entries(groups).sort(([a],[b])=>a.localeCompare(b)).map(([d,n])=>'<button type="button" class="chip" data-ds-day="'+esc(d)+'">'+esc(fmtDayKey(d,true))+' · '+n+'</button>').join('')+'</div>':'';
    $('#ds-pending').innerHTML=pending.map(q=>'<div class="ds-pending-row"><div><b>'+esc(IL_BRIDGE_LABELS[q.kind]||q.kind)+'</b><span class="ds-pending-tag">'+(q.status==='error'?'Повторить':q.status==='claimed'&&q.until>Date.now()?'Обработка':'На проверке')+'</span></div><pre>'+esc(dsPendingLabel(q))+'</pre></div>').join('');
    const confirm=$('#ds-confirm');confirm.disabled=!dsReview.length||!active||ilBridgeBusy;confirm.querySelector('span').textContent=dsReview.length?'Подтвердить '+dsReview.length+' записей':'Подтвердить записи';
    $('#ds-confirm-note').textContent=pending.length!==dsReview.length?'Сохраняются только доступные для подтверждения записи. Закрытые или занятые записи останутся в очереди.':'Будут сохранены только показанные записи выбранного дня. Другие дни не меняются.';
}
function dsRefreshOpen(){if(settings.lastTab==='day-summary')renderDaySummary();}
function dsSelect(d){if(!dsValidDate(d)||dsBusy)return;dsDay=d;$('#ds-result').textContent='';renderDaySummary();}
function dsOpened(){if(!dsDay)dsDay=todayKey();renderDaySummary();ilBridgeSync();}
function initDaySummary(){
    if(!$('#ds-body'))return;
    $('#td-summary').onclick=()=>{dsDay=todayKey();showTab('day-summary');};
    $('#ds-prev').onclick=()=>dsSelect(dsShift(dsDay,-1));$('#ds-next').onclick=()=>dsSelect(dsShift(dsDay,1));$('#ds-today').onclick=()=>dsSelect(todayKey());$('#ds-date').onchange=e=>dsSelect(e.target.value);
    $('#ds-refresh').onclick=ilBridgeManualRefresh;$('#ds-backlog').onclick=e=>{const b=e.target.closest('[data-ds-day]');if(b)dsSelect(b.dataset.dsDay);};
    $('#ds-confirm').onclick=async()=>{
        if(dsBusy||!dsReview.length)return;
        const frozen=dsReview.map(q=>structuredClone(q));dsBusy=true;$('#ds-confirm').disabled=true;
        const status=$('#ds-result');status.textContent='Сохраняем 0 из '+frozen.length+'…';
        try{const results=await ilBridgeConfirmBatch(frozen,r=>{status.textContent='Обработано '+r.length+' из '+frozen.length+'…';});const ok=results.filter(r=>r.ok).length;status.textContent='Сохранено '+ok+' из '+frozen.length+(ok===frozen.length?'. Все записи подтверждены.':'. Остальные остаются в очереди. '+(results.find(r=>!r.ok)?.error||''));}
        catch(e){status.textContent=e.message;}finally{dsBusy=false;renderDaySummary();}
    };
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&settings.lastTab==='day-summary')dsOpened();});
}
