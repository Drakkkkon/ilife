'use strict';
// Единая навигация. Старые URL, записи, облачные коллекции и формы остаются прежними.
const IL_NAV = [
 {id:'home',name:'Мой день',icon:'today',tabs:[['today','Сегодня'],['day-card','Карточка дня'],['day-food','Питание'],['timeline','Хронология'],['day-summary','Итоги дня'],['day-stats','Статистика']]},
 {id:'planning',name:'Планы',icon:'calendar_month',tabs:[['day-plan','Дела и встречи'],['day-cal','Календарь'],['day-habits','Привычки'],['day-people','Люди и даты']]},
 {id:'journal',name:'Дневники',icon:'auto_stories',tabs:[['diary-shelf','Полки дневников'],['diary','Запись дня'],['med-mood','Настроение'],['wellness','Самочувствие']]},
 {id:'health',name:'Здоровье',icon:'medication',tabs:[['med-schedule','Лекарства'],['med-stock','Остатки и пропуски'],['med-orders','Назначения врача'],['med-rx','Рецепты и документы']]},
 {id:'money',name:'iMoney',icon:'payments',tabs:[['fin-overview','Обзор'],['finance','Операции'],['fin-prices','Товары и цены'],['fin-compare','Магазины'],['fin-report','Отчёты'],['fin-inflation','Личная инфляция'],['fin-subs','Подписки'],['fin-plans','Бюджеты и цели'],['todo','Покупки']]},
 {id:'projects',name:'Проекты',icon:'folder',tabs:[['project-hub','Мои проекты'],['project-map','Карта связей'],['ideas','Идеи и заметки'],['scripts','Сценарии'],['work','Учёт работы'],['dnd-games','D&D'],['dnd-builder','Карточки'],['dnd-chars','Персонажи'],['dnd-visual','Мир'],['dnd-plot','Сюжет / карта'],['dnd-settings','Настройки D&D']]},
 {id:'library',name:'Медиатека',icon:'perm_media',tabs:[['movies','Кино'],['books','Книги'],['music','Музыка'],['comics','Комиксы'],['sovsek','Мое_совсек']]}
];
const IL_HOME_CARDS=['tasks','quick','health','dates','work','habits','mood','wellness','money','projects','diary','inbox','memories'];
const IL_HOME_NAMES={tasks:'Дела',health:'Лекарства',habits:'Привычки',dates:'Ближайшие события',quick:'Быстрая запись',work:'Работа',wellness:'Самочувствие',mood:'Настроение',money:'Финансы',projects:'Проекты',diary:'Дневник',inbox:'Входящие ChatGPT',memories:'В этот день'};
function unGroup(tab){return IL_NAV.find(g=>g.tabs.some(t=>t[0]===tab));}
function unLayout(initial, keys=IL_HOME_CARDS){
 const safe=initial&&typeof initial==='object'?initial:{},order=Array.isArray(safe.order)?safe.order.filter((v,i,a)=>keys.includes(v)&&a.indexOf(v)===i):[];
 return {order:[...order,...keys.filter(k=>!order.includes(k))],hidden:Array.isArray(safe.hidden)?safe.hidden.filter(k=>keys.includes(k)):[],large:Array.isArray(safe.large)?safe.large.filter(k=>keys.includes(k)):[]};
}
function unMenuPrefs(){const v=LS.get('unified_menu',{});return v&&typeof v==='object'?v:{};}
function unPreferred(g){const t=LS.get('unified_last_'+g.id,'');return g.tabs.some(x=>x[0]===t)?t:g.tabs[0][0];}
function unBtn(id,label,icon){return '<button type="button" data-u-tab="'+esc(id)+'">'+(icon?ic(icon):'')+'<span>'+esc(label)+'</span></button>';}
function unRenderNav(){
 const bar=$('#unified-sidebar');if(!bar)return;
 const active=settings.lastTab,g=unGroup(active),prefs=unMenuPrefs();
 if(ntOn())ntRender();else bar.innerHTML='<button type="button" data-u-add>'+ic('add')+'<span>Добавить запись</span></button><button type="button" data-search-open class="un-search">'+ic('search')+'<span>Поиск</span></button>'+
 IL_NAV.filter(x=>prefs[x.id]!=='more').map(x=>'<button type="button" data-u-group="'+x.id+'" class="'+(g===x?'active':'')+'">'+IC3D.get(x.id)+'<span>'+x.name+'</span></button>').join('')+
 '<button type="button" data-u-all>'+ic('more_horiz')+'<span>Все разделы</span></button><div class="un-spacer"></div>'+
 unBtn('messages','Сообщения и входящие','forum')+'<button type="button" data-u-inbox>'+ic('forum')+'<span>Записи от ChatGPT</span></button>'+unBtn('settings','Настройки','settings');
 const sub=$('#unified-subnav');
 sub.hidden=!g;
 if(g){const tabs=active==='dnd-plot'&&dndCur()?.id===unMap()?.id&&unMap()?g.tabs.filter(t=>!t[0].startsWith('dnd-')||t[0]==='dnd-plot'||t[0]==='dnd-games'):active.startsWith('dnd-')?g.tabs:g.tabs.filter(t=>!t[0].startsWith('dnd-')||t[0]==='dnd-games');sub.innerHTML=tabs.map(t=>unBtn(t[0],t[1])).join('');if(active==='comics')sub.innerHTML += '<div class="un-comics">'+[['home','Избранное'],['storage','Хранилище'],['categories','Категории'],['web','Telegram и интернет'],['prefs','Настройки']].map(([id,name])=>'<button type="button" data-u-comics="'+id+'">'+name+'</button>').join('')+'</div>';}
 else sub.replaceChildren();
 $$('[data-u-tab]').forEach(b=>{const on=b.dataset.uTab===active;b.classList.toggle('active',on);if(on)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
 $$('[data-u-group]').forEach(b=>{const on=b.dataset.uGroup===g?.id;b.classList.toggle('active',on);if(on)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
 if(ntOn())ntRender();const mb=$('#unified-mobile');if(mb){const sel={home:'today',money:'fin-overview',journal:'diary-shelf'}[g?.id];mb.querySelectorAll('button').forEach(b=>b.classList.toggle('active',sel?b.dataset.uTab===sel:b.hasAttribute('data-u-all')));}
 if(active==='comics'&&typeof cxTab!=='undefined')$$('[data-u-comics]').forEach(b=>b.classList.toggle('active',b.dataset.uComics===cxTab));
}
function unSheet(title,body,callback){
 const node=document.createElement('div');node.className='un-sheet';node.innerHTML=body;
 const sheet=openSheet({title,node});
 node.addEventListener('click',e=>{const b=e.target.closest('button[data-u-choice]');if(!b)return;const value=b.dataset.uChoice;sheet.close();setTimeout(()=>callback(value),230);});
}
function unAll(){
 unSheet('Все разделы',IL_NAV.map(g=>'<section class="un-sheet-group"><b>'+IC3D.get(g.id)+' '+g.name+'</b><div>'+g.tabs.map(([id,label])=>'<button type="button" class="btn" data-u-choice="'+id+'">'+esc(label)+'</button>').join('')+'</div></section>').join('')+
 '<section class="un-sheet-group"><b>Система</b><div><button type="button" class="btn" data-u-choice="messages">Сообщения</button><button type="button" class="btn" data-u-choice="inbox">Записи ChatGPT</button><button type="button" class="btn" data-u-choice="look">Персонализация</button><button type="button" class="btn" data-u-choice="settings">Настройки</button><button type="button" class="btn" data-u-choice="search">Поиск</button></div></section>',id=>{if(id==='search')openGlobalSearch();else if(id==='inbox')unInbox();else showTab(id);});
}
function unInbox(){dsDay=todayKey();showTab('day-summary');setTimeout(()=>$('#ds-pending')?.scrollIntoView({block:'center'}),180);}
function unFocus(id){const el=document.getElementById(id);if(!el)return;el.closest('.card')?.classList.remove('is-collapsed');el.scrollIntoView({block:'center'});el.focus({preventScroll:true});}
function unQuick(){
 const options=[['task','Дело','checklist'],['meet','Встреча','calendar_month'],['expense','Расход','payments'],['income','Доход','payments'],['mood','Настроение','mood'],['diary','Запись дневника','auto_stories'],['idea','Идея','lightbulb'],['med','Лекарство','medication'],['project','Проект','folder'],['buy','Покупка','shopping_cart'],['food','Еда','restaurant'],['book','Книга','menu_book'],['well','Самочувствие','mood'],['receipt','Чек','photo_camera'],['voice','Словами','mic']];
 unSheet('Добавить запись','<div class="un-add-grid">'+options.map(([id,name,icon])=>'<button type="button" data-u-choice="'+id+'">'+ic(icon)+'<span>'+name+'</span></button>').join('')+'</div>',unAdd);
}
function unAdd(id){
 if(id==='task'||id==='meet'){showTab('day-plan');wkTaskSheet(null,{date:todayKey()});}
 else if(id==='income'||id==='expense')imTxSheet({type:id});
 else if(id==='receipt')imAction('receipt');
 else if(id==='voice')vcOpen();
 else if(id==='food'){fdDay=todayKey();showTab('day-food');foodSheet();}else if(id==='book'){showTab('books');bookSheet();}else if(id==='well'){wlDay=todayKey();showTab('wellness');}
 else if(id==='diary'||id==='mood'){showTab(id==='diary'?'diary':'med-mood');if(lkLocked('diary'))return;if(id==='diary'){dyGo(todayKey());unFocus('dy-editor');}else{$('#bridge-mood-date').value=todayKey();ilBridgeMoodChart();$('#mood-add-panel').open=true;unFocus('mood-event-time');}}
 else if(id==='idea'){showTab('ideas');unFocus('idea-text');}
 else if(id==='med'){showTab('med-schedule');medPlanFormSheet(null);}
 else if(id==='buy'){showTab('todo');unFocus('todo-input');}
 else if(id==='project'){showTab('project-hub');pjSheet();}
}
// Порядок, ширина и видимость карточек: общая для «Моего дня» и стены iMoney
function unLayoutSheet(o){
 const base=()=>unLayout(o.start||{},o.keys);let cfg=LS.get(o.key,null)?unLayout(LS.get(o.key,{}),o.keys):base(),reset=false;
 const node=document.createElement('div');
 const draw=()=>{node.innerHTML=cfg.order.map((k,i)=>'<div class="un-config-row"><label><input type="checkbox" data-card-visible="'+k+'" '+(!cfg.hidden.includes(k)?'checked':'')+'> '+esc(o.names[k])+'</label><button type="button" class="btn" data-card-size="'+k+'" aria-label="Размер">'+(cfg.large.includes(k)?'Широкая':'Обычная')+'</button><button type="button" class="icon-btn" data-card-move="'+i+'|-1" '+(i===0?'disabled':'')+' aria-label="Выше">↑</button><button type="button" class="icon-btn" data-card-move="'+i+'|1" '+(i===cfg.order.length-1?'disabled':'')+' aria-label="Ниже">↓</button></div>').join('')+'<button type="button" class="btn" data-card-reset>Вернуть исходное расположение</button>'+(o.extra||'');};
 draw();openSheet({title:o.title,node,actions:[{label:'Отмена'},{label:'Сохранить',kind:'primary',onClick:()=>{if(reset&&JSON.stringify(cfg)===JSON.stringify(base())){localStorage.removeItem('ilife_'+o.key);o.after();}else if(LS.set(o.key,cfg)){o.after();}else return false;}}]});
 node.addEventListener('change',e=>{const k=e.target.dataset.cardVisible;if(!k)return;cfg.hidden=cfg.hidden.filter(v=>v!==k);if(!e.target.checked)cfg.hidden.push(k);});
 node.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if('cardReset' in b.dataset){cfg=base();reset=true;}if(b.dataset.cardSize){const k=b.dataset.cardSize;cfg.large=cfg.large.includes(k)?cfg.large.filter(v=>v!==k):cfg.large.concat(k);}if(b.dataset.cardMove){const [i,d]=b.dataset.cardMove.split('|').map(Number);const j=i+d;if(j>=0&&j<cfg.order.length)[cfg.order[i],cfg.order[j]]=[cfg.order[j],cfg.order[i]];}draw();});
}
function unCardSettings(){unLayoutSheet({title:'Карточки главной страницы',key:'unified_home',keys:IL_HOME_CARDS,names:IL_HOME_NAMES,after:renderToday});}
function unHomeArrange(){
 const host=$('#td-body');if(!host)return;const greet=$('#un-greeting');if(greet)greet.textContent='Привет, '+authorName()+'!';const cfg=unLayout(LS.get('unified_home',{}));
 const extraCards=[
 ['mood','mood','Настроение',()=>{if(lkLocked('diary'))return 'Под замком';const m=moodByKey(moodRec(todayKey())?.mood);return m?m.e+' '+m.n:'Нет наблюдения';},'med-mood'],
 ['money','payments','Финансы',()=>{const s=ILFinance.totals(financeCurrent().filter(r=>r.date===todayKey()));return 'Доходы: '+financeMoney(s.income)+' · Расходы: '+financeMoney(s.expense);},'fin-overview'],
 ['projects','folder','Проекты',()=>{const g=unMap();return g?g.title+' · '+unBlocks(g).length+' блоков':'Открыть карту и список проектов';},'project-hub'],
 ['diary','auto_stories','Дневник',()=>lkLocked('diary')?'Под замком':dyGet(todayKey())?'Запись за сегодня есть':'Нет записи за сегодня','diary'],
 ['inbox','forum','Входящие ChatGPT',()=>{const q=ilBridgeState?.queue?.filter(x=>['pending','error','claimed'].includes(x.status));return q?q.length+' на проверке':'Открыть очередь';},'day-summary']
 ];
 extraCards.forEach(([key,icon,name,get,tab])=>{const wrap=document.createElement('div');wrap.dataset.homeKey=key;wrap.innerHTML=tdCard(icon,name,'<p class="un-value">'+esc(get())+'</p>',tab);host.appendChild(wrap);});
 const block=(key,html)=>{const w=document.createElement('div');w.dataset.homeKey=key;w.innerHTML=html;host.appendChild(w);};
 const live=pjList().filter(p=>p.status==='active'),pw=host.querySelector('[data-home-key="projects"]');
 if(live.length)pw.innerHTML=tdCard('folder','Проекты',live.slice(0,5).map(p=>{const n=pjProgress(p);return '<button type="button" class="im-cat" data-home-pj="'+esc(p.id)+'"><span>'+esc(p.name)+(p.version?' <small>'+esc(p.version)+'</small>':'')+'</span><b>'+n+' %</b><i><u style="width:'+n+'%"></u></i></button>';}).join(''),'project-hub');
 const rates=wpRates();block('work',tdCard('timer','Работа',rates.length?rates.slice(0,6).map(r=>wpRow(r,todayKey())).join(''):'<p class="hint">Настройте виды работы и план на день</p>','work'));
 const well=imList('wellness').find(w=>w.date===todayKey()),wl=lkLocked('diary')?'Под замком':well?[well.energy?'энергия '+well.energy+' из 10':'',well.sleepH?'сон '+String(well.sleepH).replace('.',',')+' ч':'',well.sleepQ?'качество сна '+well.sleepQ+' из 10':''].filter(Boolean).join(' · ')||'Запись есть':'Сегодня ещё не отмечено';block('wellness',tdCard('thermostat','Самочувствие','<p class="un-value">'+esc(wl)+'</p>','wellness'));
 const draftQ=unQuickDraft;block('quick',tdCard('edit_note','Быстрая запись','<textarea id="un-quick" rows="2" maxlength="4000" placeholder="Мысль или дело" aria-label="Быстрая запись">'+esc(draftQ)+'</textarea><div class="btn-group"><button type="button" class="btn" data-un-note="idea">'+ic('lightbulb')+'В идеи</button><button type="button" class="btn" data-un-note="task">'+ic('checklist')+'В дела на сегодня</button></div>',''));
 const original=[['Дела','tasks'],['Лекарства','health'],['Привычки','habits'],['Ближайшие события','dates'],['В этот день','memories']];
 for(const card of [...host.children]){if(card.dataset.homeKey)continue;const title=card.querySelector('.ttl')?.textContent, match=original.find(x=>x[0]===title);if(match){card.dataset.homeKey=match[1];}else if(card.id==='td-add'){card.remove();}
 else if(card.classList.contains('td-progress'))card.dataset.homeKey='progress';}
 const links={tasks:'day-plan',health:'med-schedule',habits:'day-habits',dates:'day-people',memories:'diary'};
 const icons={tasks:'checklist',health:'medication',habits:'repeat_habit',dates:'cake',memories:'history'};
 original.forEach(([name,key])=>{if(!host.querySelector('[data-home-key="'+key+'"]')){const wrap=document.createElement('div');wrap.dataset.homeKey=key;wrap.innerHTML=tdCard(icons[key],name,'<p class="hint">Нет записей на сегодня</p>',links[key]);host.appendChild(wrap);}});
 for(const k of cfg.order){const item=host.querySelector('[data-home-key="'+k+'"]');if(item){item.hidden=cfg.hidden.includes(k);item.classList.toggle('un-wide',cfg.large.includes(k));host.appendChild(item);}}
}
let unQuickDraft='';
function unQuickNote(kind){
 const text=unQuickDraft.trim();if(!text){toast('Сначала напишите текст');$('#un-quick')?.focus();return;}const now=Date.now();
 if(kind==='idea'){ideas.unshift({id:uid('i'),text,tags:extractTags(text),createdAt:now,updatedAt:now,author:authorName(),files:[],track:null});if(!saveIdeas()){ideas.shift();toast('Не хватило места, запись не сохранена');return;}renderIdeas();}
 else{const d=todayKey(),next=dayplan.concat({id:uid('wt'),kind:'task',done:{},createdAt:now,author:authorName(),text:text.split('\n')[0].slice(0,300),note:text.split('\n').slice(1).join('\n').trim(),times:[],mode:'once',date:d,from:d,to:d,wd:[],every:2,notify:true,rateId:''});if(!LS.set('dayplan',next)){toast('Не хватило места, запись не сохранена');return;}dayplan=next;saveDayPlan();}
 unQuickDraft='';renderToday();toast(kind==='idea'?'Сохранено в идеи':'Добавлено в дела на сегодня');
}
function unMap(){return dndGame(LS.get('unified_project_map',''));}
function unGameList(){const map=unMap();return dndGames.filter(g=>g.id!==map?.id);}
function unBlocks(g){return (g?.plot?.items||[]).filter(x=>x.t==='block');}
function unMapPick(){
 const node=document.createElement('div');node.innerHTML='<p class="hint">Выберите свою существующую карту. Данные, соединения и ID остаются на месте. Игровые кампании не меняются.</p><label class="field-label">Карта проектов</label><select id="un-map-choice"><option value="">Не выбрана</option>'+dndGames.map(g=>'<option value="'+esc(g.id)+'" '+(g===unMap()?'selected':'')+'>'+esc(g.title)+'</option>').join('')+'</select>';
 openSheet({title:'Выбрать карту проектов',node,actions:[{label:'Отмена'},{label:'Сохранить',kind:'primary',onClick:()=>{const id=$('#un-map-choice',node).value;if(id&&!dndGame(id))return false;if(!LS.set('unified_project_map',id))return false;unRenderProjects();renderDndGames();}}]});
}
function unOpenMap(){const g=unMap();if(!g){unMapPick();return;}dndSetActive(g.id);showTab('dnd-plot');}
function unRenderProjects(){
 const g=unMap();if(!$('#un-map-name'))return;
 $('#un-map-name').textContent=g?g.title:'Карта не выбрана';
 $('#un-map-stats').textContent=g?unBlocks(g).length+' блоков · '+(g.plot?.items||[]).filter(x=>x.t==='conn').length+' связей':'Подключите уже созданную карту или создайте новую.';
}
function unProjectAdd(){
 const g=unMap();if(g){unOpenMap();toast('Добавьте блок проекта на карте');return;}
 const node=document.createElement('div');node.innerHTML='<p class="hint">Если карта уже создана — выберите её, чтобы не дублировать данные.</p><label class="field-label">Название новой карты</label><input id="un-new-map" value="Карта проектов">';
 openSheet({title:'Новая карта',node,actions:[{label:'Отмена'},{label:'Создать',kind:'primary',onClick:()=>{const name=$('#un-new-map',node).value.trim();if(!name)return false;const old=dndGames.find(x=>x.title===name);if(old){toast('Карта с таким названием существует. Выберите её.');return false;}const g=dndNewGame({title:name,system:'Проекты',status:'prep',desc:'Личные проекты'});LS.set('unified_project_map',g.id);unRenderProjects();unOpenMap();}}]});
}
function unProjectLink(block){
 const g=unMap();if(!g||!unBlocks(g).some(x=>x.id===block))return;
 const node=document.createElement('div');node.innerHTML='<label class="field-label">Существующее дело</label><select id="un-link-task"><option value="">Выберите дело</option>'+wkList('task').map(t=>'<option value="'+esc(t.id)+'">'+esc(t.text)+(t.projectRef?' · уже связано':'')+'</option>').join('')+'</select>';
 openSheet({title:'Связь с проектом',node,actions:[{label:'Отмена'},{label:'Связать',kind:'primary',onClick:()=>{const t=wkById($('#un-link-task',node).value);if(!t||t.kind!=='task'||!unBlocks(dndGame(g.id)).some(b=>b.id===block))return false;if(t.projectRef&&(t.projectRef.game!==g.id||t.projectRef.block!==block)&&!confirm('Заменить существующую связь дела?'))return false;const rec={...t,projectRef:{game:g.id,block},updatedAt:Math.max(Date.now(),(+t.updatedAt||0)+1)};const next=dayplan.map(x=>x.id===t.id?rec:x);if(!LS.set('dayplan',next))return false;dayplan=next;saveDayPlan();unRenderProjects();}}]});
}
function unCalendarExtras(){
 const host=$('#un-calendar-extra');if(!host||!wkSel)return;const day=wkSel;
 const medsRows=medDosesOn(day), people=exList('person').filter(p=>ppNext(p,day)===day), habits=exList('habit').filter(h=>!h.createdAt||dayKey(h.createdAt)<=day), financial=financeCurrent().filter(r=>r.date===day);
 let rows=medsRows.map(d=>[d.time,'Лекарства',d.plan.drug+(d.taken?' · принято':'')]).concat(people.map(p=>['','Дата',p.name+' · '+ppWhat(p,day)]),habits.map(h=>['','Привычка',h.name+(hbMarks(h.id).has(day)?' · выполнена':'')]),financial.map(r=>[r.time||'','Финансы',r.category+' · '+(r.type==='income'?'+':'−')+financeMoney(r.amountMinor)]));
 if(!lkLocked('diary')){if(dyGet(day))rows.push(['','Дневник','Есть запись']);for(const m of meds.filter(x=>x.kind==='mood_event'&&x.date===day)){rows.push([m.time,'Настроение',moodByKey(m.mood)?.n||'Наблюдение']);}}
 rows.sort((a,b)=>a[0].localeCompare(b[0]));
 const kind=$('#un-calendar-filter').value;const visible=rows.filter(r=>kind==='all'||r[1]===kind);
 $('#un-calendar-rows').innerHTML=visible.length?visible.map(r=>'<div class="un-calendar-row"><small>'+esc(r[0]||'—')+'</small><b>'+esc(r[1])+'</b><span>'+esc(r[2])+'</span></div>').join(''):'<p class="hint">Нет дополнительных событий.</p>';
}
function unRenderMenuSettings(){
 const host=$('#un-menu-settings');if(!host)return;const cfg=unMenuPrefs();host.innerHTML='<p class="hint">Закрепите разделы в боковом меню или оставьте их в «Все разделы». Настройка действует только на этом устройстве.</p>'+IL_NAV.map(g=>'<label class="mn-row"><b>'+g.name+'</b><select data-u-pref="'+g.id+'"><option value="menu" '+(cfg[g.id]!=='more'?'selected':'')+'>В меню</option><option value="more" '+(cfg[g.id]==='more'?'selected':'')+'>Все разделы</option></select></label>').join('');
}
function unInit(){
 IC3D.mount();
 // Сначала создаём новую оболочку. Если инициализация не удалась, прежнее меню остаётся доступно.
 const sidebar=$('.sidebar'),mobile=$('.mobile-nav.main-nav');if(!sidebar||!mobile)return;
 const nav=document.createElement('nav');nav.id='unified-sidebar';nav.className='sidebar-nav fluent-nav unified-sidebar';nav.setAttribute('aria-label','Основные разделы');sidebar.insertBefore(nav,$('.sidebar-foot'));
 const sub=document.createElement('nav');sub.id='unified-subnav';sub.setAttribute('aria-label','Страницы раздела');$('main').prepend(sub);
 const bar=document.createElement('nav');bar.id='unified-mobile';bar.className='mobile-nav unified-mobile';bar.setAttribute('aria-label','Основные разделы');
 bar.innerHTML=[['today','Мой день','today','home'],['fin-overview','iMoney','payments','money'],['add','Добавить','add'],['diary-shelf','Дневники','auto_stories','journal'],['all','Разделы','more_horiz']].map(([id,label,icon,d3])=>'<button type="button" '+(id==='add'?'data-u-add':id==='all'?'data-u-all':'data-u-tab="'+id+'"')+'><span class="pill">'+(d3?'<span class="un-3d">'+IC3D.get(d3)+'</span><span class="un-flat">'+ic(icon)+'</span>':ic(icon))+'</span><span>'+label+'</span></button>').join('');mobile.after(bar);
 const settingsBox=document.createElement('div');settingsBox.id='un-menu-settings';$('#menu-body').after(settingsBox);
 unRenderNav();unRenderMenuSettings();
 document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;const d=b.dataset;
 if(d.unNote){unQuickNote(d.unNote);return;}if(d.homePj){PJ.id=d.homePj;showTab('project-hub');return;}
 if(d.uTab){if(d.uTab==='dnd-games'&&unMap()&&dndCur()?.id===unMap().id)dndSetActive(unGameList()[0]?.id||'');showTab(d.uTab);return;}if(d.uGroup){const g=IL_NAV.find(x=>x.id===d.uGroup);if(g)showTab(unPreferred(g));return;}
 if('uAll'in d){unAll();return;}if('uAdd'in d){unQuick();return;}if('uInbox'in d){unInbox();return;}
 if(d.uComics){cxOpenTab(d.uComics);unRenderNav();return;}if('uCards'in d){unCardSettings();return;}
 if('uMapPick'in d){unMapPick();return;}if('uMapOpen'in d){unOpenMap();return;}if('uMapNew'in d){unProjectAdd();return;}
 if(d.uProjectTask){const g=unMap(),p=unBlocks(g).find(x=>x.id===d.uProjectTask);if(p)wkTaskSheet(null,{date:todayKey(),projectRef:{game:g.id,block:p.id},onSave:unRenderProjects});return;}
 if(d.uProjectLink){unProjectLink(d.uProjectLink);return;}if(d.uTask){const t=wkById(d.uTask);if(t)wkTaskSheet(t,{onSave:unRenderProjects});return;}
 });
 document.addEventListener('input',e=>{if(e.target.id==='un-quick')unQuickDraft=e.target.value;});
 $('#un-menu-settings').addEventListener('change',e=>{const k=e.target.dataset.uPref;if(!IL_NAV.some(g=>g.id===k))return;LS.set('unified_menu',{...unMenuPrefs(),[k]:e.target.value});unRenderNav();});
 $('#un-calendar-filter').addEventListener('change',unCalendarExtras);
 document.documentElement.dataset.unified='true';
 ntInit();
}
function unOnTab(id){if(!$('#unified-sidebar'))return;const g=unGroup(id);if(g&&!id.startsWith('dnd-'))LS.set('unified_last_'+g.id,id);unRenderNav();const sub=$('#unified-subnav'),on=sub&&$('.active,[aria-current=page]',sub);if(on)sub.scrollLeft+=on.getBoundingClientRect().left-sub.getBoundingClientRect().left-(sub.clientWidth-on.offsetWidth)/2;if(id==='project-hub'){unRenderProjects();renderProjects();}if(id==='work')renderWork();if(id==='day-cal')unCalendarExtras();}
