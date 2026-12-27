'use strict';
// Desktop shell and explicit story proposals. No demo or account migration.
function nvRender(){
    const status=$('#dc-status'), connected=ilBridgeConnected()&&ilBridgeState?.enabled;
    if(status){status.classList.toggle('is-connected',!!connected);status.querySelector('b').textContent=connected?'Подключено':ilBridgeConnected()?'Доступ выключен':'Не подключено';}
    const box=$('#nv-queue'), hint=$('#nv-hint'), count=$('#nv-count'), undo=$('#nv-undo');if(!box||!hint)return;
    const g=dndCur(), rows=(ilBridgeState?.queue||[]).filter(q=>q.kind==='dnd_plot_patch'&&q.data?.game_id===g?.id);
    count.textContent=rows.length?String(rows.length):'';hint.textContent=!connected?'Подключите iLife к ChatGPT в настройках.':!g?'Выберите кампанию.':rows.length?'Проверьте блоки и связи перед сохранением.':'Нет предложений для этой кампании.';
    box.replaceChildren();
    for(const q of rows){
        const wrap=document.createElement('div');wrap.className='nv-op';
        const content=document.createElement('div');
        const title=document.createElement('b');title.textContent='Новые блоки: '+q.data.changes.blocks.length+' · Связи: '+q.data.changes.links.length;
        content.append(title);
        const name=ref=>q.data.changes.blocks.find(b=>b.ref===ref)?.title||g.plot?.items?.find(b=>b.id===ref)?.title||ref;
        for(const b of q.data.changes.blocks){const p=document.createElement('p');p.textContent=b.title+(b.text?' — '+b.text:'');content.append(p);}
        for(const l of q.data.changes.links){const p=document.createElement('small');p.textContent=name(l.from)+' → '+name(l.to)+(l.label?' · '+l.label:'');content.append(p);}
        const row=document.createElement('div');row.className='nv-queue-actions';
        for(const [action,label] of [['apply','Сохранить'],['reject','Отклонить']]){
            const b=document.createElement('button');b.type='button';b.className='btn'+(action==='apply'?' btn-primary':'');b.textContent=label;b.disabled=ilBridgeBusy||(q.status==='claimed'&&q.until>Date.now());
            b.onclick=async()=>{b.disabled=true;await ilBridgeResolve(q.id,action);nvRender();};row.append(b);
        }
        content.append(row);wrap.append(content);box.append(wrap);
    }
    undo.hidden=!g?.bridgePlotHistory?.length;
}
function nvUndo(){
    const g=dndCur(), h=g?.bridgePlotHistory?.at(-1);if(!h)return;
    const items=g.plot?.items||[], created=new Set(h.created);
    // Never remove manually edited blocks or later user-created edges.
    const current=items.filter(b=>created.has(b.id)).map(b=>JSON.stringify(b));
    if(current.length!==h.originals?.length||current.some(x=>!h.originals.includes(x))||items.some(b=>!created.has(b.id)&&b.t==='conn'&&(created.has(b.from?.id)||created.has(b.to?.id)))){toast('Блоки уже изменены вручную. Отмените их в редакторе.');return;}
    if(!confirm('Удалить только блоки и связи, добавленные последней подтверждённой операцией ChatGPT?'))return;
    const next=JSON.parse(JSON.stringify(dndGames)), campaign=next.find(x=>x.id===g.id);
    campaign.plot.items=campaign.plot.items.filter(b=>!created.has(b.id));campaign.bridgePlotHistory.pop();campaign.updatedAt=Math.max(Date.now(),(+campaign.updatedAt||0)+1);
    if(!LS.set('dnd_games',next)){toast('Не удалось сохранить');return;}dndGames=next;cloudLocalChanged();dndAfterSync();ilBridgeLastPublish='';ilBridgeSync();nvRender();toast('Добавление отменено');
}
window.addEventListener('load',()=>{
    $('#dc-theme').onclick=()=>{if(settings.theme==='hubtree'){if(document.documentElement.dataset.mode==='dark'){LS.set('look_dark',{theme:look.theme,custom:look.custom});lkChange({theme:'light',schedule:{on:false}});}else{const d=LS.get('look_dark',null)||{theme:'custom',custom:LK_TANGERINE.custom};const l=lkCopy(look);l.theme=d.theme;if(d.custom)l.custom=d.custom;l.schedule.on=false;lkPut(l);}return;}applyTheme(settings.theme==='fluent-dark'?'fluent-light':'fluent-dark');saveSettings();};
    $('#dc-connect').onclick=()=>{showTab('settings');if(typeof sgReveal==='function')sgReveal('bridge-card');};
    $('#nv-refresh').onclick=ilBridgeManualRefresh;$('#nv-undo').onclick=nvUndo;
    const observe=new MutationObserver(()=>{nvRender();if(window.__ILIFE_DESKTOP__&&window.chrome?.webview)window.chrome.webview.postMessage(document.documentElement.dataset.mode==='dark'?'theme-dark':'theme-light');});
    observe.observe(document.documentElement,{attributes:true,attributeFilter:['data-mode','data-tab']});nvRender();if(window.__ILIFE_DESKTOP__&&window.chrome?.webview)window.chrome.webview.postMessage(document.documentElement.dataset.mode==='dark'?'theme-dark':'theme-light');
});
