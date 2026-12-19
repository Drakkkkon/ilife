'use strict';
// iLife 2.23 — presentation only. This layer never reads/writes record collections,
// changes IDs, recreates forms, or calls cloud synchronization. Existing nodes and
// handlers are retained and restored when the viewport returns to mobile size.
function initLifeDashboard() {
    const mq = matchMedia('(min-width: 1000px)');
    const q = (s,p=document)=>p.querySelector(s);
    let undo = [], active = false;
    const el=(tag,cls)=>Object.assign(document.createElement(tag),{className:cls});
    function insert(node,parent,before=null) {
        parent.insertBefore(node,before);
        undo.push(()=>node.remove());
        return node;
    }
    function move(node,parent,before=null) {
        if(!node||!parent)return;
        const mark=document.createComment('dashboard');
        node.before(mark);
        parent.insertBefore(node,before);
        undo.push(()=>mark.replaceWith(node));
    }
    function mark(node, cls) {
        if(!node||node.classList.contains(cls))return;
        node.classList.add(cls);undo.push(()=>node.classList.remove(cls));
    }
    function grid(tab,groups) {
        const root=q('#'+tab);
        if(!root)return;
        const nodes=groups.map(group=>group.map(s=>q(s,root)).filter(Boolean));
        const first=nodes.flat()[0];if(!first)return;
        const wrap=insert(el('div','life-grid '+tab+'-grid'),root,first);
        for(const ns of nodes){
            const col=insert(el('div','life-col'),wrap);
            for(const node of ns)move(node,col);
        }
    }
    // Defaults are presentation preferences only; never overwrite previously saved
    // collapsed state. Remember explicit toggles independently for this desktop layout.
    const defaultCollapsed=new Set(['movies-queue-card','movies-watched-card','movies-scan-card','songs-card','tg-card','med-notify-card','dnd-import-card','dnd-data-card']);
    const savedExpanded=LS.get('dashboard_expanded',[]);
    const expanded=new Set(Array.isArray(savedExpanded)?savedExpanded:[]);
    let defaulted=[];
    document.addEventListener('click', e=>{
        const card=e.target.closest('.card-toggle')?.closest('.card');
        if(!active||!card||!defaultCollapsed.has(card.id))return;
        if(card.classList.contains('is-collapsed'))expanded.delete(card.id);else expanded.add(card.id);
        LS.set('dashboard_expanded',Array.from(expanded));
    });
    function enable(){
        if(active)return;
        active=true;undo=[];
        const f=q('#finance');
        const [summary,form,categories,journal,imp]=f.querySelectorAll(':scope > .card');
        if(summary&&form&&categories&&journal&&imp){
            mark(summary,'fin-summary');mark(form,'dash-form');mark(categories,'dash-cats');mark(journal,'dash-journal');
            const tools=insert(el('div','dash-period'),q('.page-head',f));
            move(q('.fin-controls',summary),tools);
            const layout=insert(el('div','dash-fin'),f,summary.nextSibling);
            move(journal,layout);move(form,layout);
            const rail=insert(el('div','dash-fin-rail'),layout);
            move(categories,rail);
            const details=insert(el('details','card dash-import'),rail);
            const title=el('summary','');title.textContent='Импорт и экспорт';details.append(title);
            move(imp,details);
        }
        const m=q('#movies'),head=q('.page-head',m),add=q('#mv-add'),hint=q('.mv-add-hint',m);
        move(head,m,m.firstChild);
        const previousHint=hint.textContent;hint.textContent='Источники: Кинопоиск · IMDb · TMDB · TVMaze';undo.push(()=>hint.textContent=previousHint);
        const search=insert(el('div','dash-search'),m,head.nextSibling);
        move(add,search);move(hint,search);
        const wrap=insert(el('div','dash-movies'),m,search.nextSibling);
        move(q('#movies-all-card'),wrap);
        const right=insert(el('aside','dash-movie-rail'),wrap);
        for(const id of ['movies-watching-card','movies-queue-card','movies-watched-card','movies-scan-card','movies-banner'])move(q('#'+id),right);
        const todo=q('#todo-card .card-body'),todoList=q('#todo-list');
        if(todo&&todoList){
            const children=Array.from(todo.children),w=insert(el('div','life-grid todo-grid'),todo);
            const list=insert(el('div','life-col todo-rows'),w),entry=insert(el('div','life-col todo-entry'),w);
            for(const c of children)move(c,c===todoList||c.id==='todo-summary'||c.classList.contains('btn-group')?list:entry);
        }
        grid('day-plan',[['#wk-now','#wk-tasks-card'],['#wk-notify-card']]);
        grid('work',[['#wk-rates-card'],['#wk-hours-card']]);
        grid('day-cal',[[':scope > .card'],['#wk-day','#un-calendar-extra']]);
        grid('med-schedule',[['#med-cal-card'],['#med-now','#med-plans-card','#med-notify-card']]);
        grid('med-mood',[['#mood-card'],[':scope > .list-head','#mood-stats',':scope > .card:last-child']]);
        grid('ideas',[['#ideas-browser'],['#composer','#songs-card','#tg-card']]);
        grid('sovsek',[['#sov-switch','#sov-photo','#sov-video'],['#xb-host']]);
        grid('day-summary',[['#ds-body'],['.ds-inbox']]);
        grid('dnd-settings',[['#dnd-board-card','#dnd-tags-card'],['#dnd-chars-card','#dnd-export-card','#dnd-import-card','#dnd-data-card','#dnd-about-card']]);
        for(const id of ['wk-tasks','wk-day','un-calendar-rows','med-plans','med-day','todo-list','ideas-browser','mu-body','med-rx-list','med-orders-list','un-project-list','hb-list','pp-list','dnd-games-body','dnd-chars-body','dy-shelves','ds-body','st-body'])mark(q('#'+id),'life-scroll');
        for(const tab of document.querySelectorAll('section.tab'))mark(tab,'life-compact');
        const ideas=q('#ideas');move(q('.page-head',ideas),ideas,ideas.firstChild);
        defaulted=[];
        for(const id of defaultCollapsed){
            const card=q('#'+id);
            if(card&&!expanded.has(id)&&!card.classList.contains('is-collapsed')){
                card.classList.add('is-collapsed');defaulted.push(card);
            }
        }
    }
    function disable(){
        if(!active)return;
        active=false;
        for(const card of defaulted)if(!collapsedCards.has(card.id))card.classList.remove('is-collapsed');
        defaulted=[];
        while(undo.length)undo.pop()();
    }
    function sync(){
        if(mq.matches)enable();else disable();
        if(q('#med-mood.is-active')&&typeof renderMedMood==='function')renderMedMood();
    }
    sync();if(mq.addEventListener)mq.addEventListener('change',sync);else mq.addListener(sync);
}
