'use strict';
// Финансы: единый журнал iLife в штатной коллекции extra. Копии Google/аккаунта уже включают extra.
// My Money хранит amount в тенге даже для операций в другой валюте; исходную сумму сохраняем отдельно.
const ILFinance = (() => {
    const validDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s;
    const validTime = s => !s || /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
    const clean = (s, n) => String(s ?? '').trim().slice(0,n);
    function minor(amount) {
        const text = String(amount).trim().replace(/[\s\u00a0]/g,'').replace(',', '.'), n = Number(text);
        if (!Number.isFinite(n) || n <= 0 || n > 1e10 || Math.round(n*100) < 1) throw Error('Укажите положительную сумму до 10 млрд ₸');
        // 3.0: округление по десятичной записи, а не по двоичной дроби (1,005 → 1,01)
        const p = text.match(/^\+?(\d*)(?:\.(\d*))?$/); if (!p) return Math.round(n*100);
        const f = (p[2]||'').padEnd(3,'0'); return Number(p[1]||0)*100 + Number(f.slice(0,2)) + (f[2]>='5'?1:0);
    }
    function normalize(d) {
        if (!['income','expense'].includes(d.type) || !validDate(d.date) || !validTime(d.time)) throw Error('Проверьте тип, дату и время');
        const category = clean(d.category,160); if (!category) throw Error('Укажите категорию');
        const amountMinor = d.amountMinor === undefined ? minor(d.amount) : d.amountMinor;
        if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0 || amountMinor > 1e12) throw Error('Некорректная сумма');
        return {kind:'finance_tx',type:d.type,date:d.date,time:d.time||'',amountMinor,currency:'KZT',category,note:clean(d.note,2000)};
    }
    const rows = extra => extra.filter(x => x?.kind==='finance_tx' && !x.deletedAt);
    function totals(list) {
        let income=0,expense=0,transfer=0;   // 3.0: возврат уменьшает расход, перевод между счетами не считается
        for (const r of list) {
            if (r.deletedAt || !Number.isSafeInteger(r.amountMinor) || r.amountMinor<=0) continue;
            if (r.isSystem) transfer+=(r.type==='expense'?1:-1)*r.amountMinor;
            else if(r.type==='income') income+=r.amountMinor;
            else if(r.type==='expense') expense+=r.amountMinor;
            else if(r.type==='refund') expense-=r.amountMinor;
        }
        return {income,expense,transfer,net:income-expense-transfer};
    }
    function importMyMoney(data, existing, now=Date.now()) {
        if (!data || !Array.isArray(data.tx)) throw Error('Нужен JSON с резервной копией My Money (поле tx)');
        if(data.tx.length>30000) throw Error('Слишком большой файл: не более 30 000 операций за импорт');
        const seen = new Set(existing.filter(x=>x?.kind==='finance_tx'&&x.sourceId).map(x=>x.sourceId));
        const added=[],ids=new Set(existing.map(x=>x?.id)); let duplicate=0,invalid=0;
        for (const t of data.tx) {
            try {
                if(!t || !['income','expense'].includes(t.type) || !['number','string'].includes(typeof t.amount) || t.id==null || !String(t.id).trim() || String(t.id).length>100) throw Error();
                const sourceId='my-money:'+String(t.id);
                if(seen.has(sourceId)){duplicate++;continue;}
                const [date,time='']=String(t.date||'').replace(' ','T').split('T');
                const rec=normalize({type:t.type,date,time:time.slice(0,5),amount:t.amount,category:t.category||'Без категории',note:t.comment||''});
                const raw=String(t.id);let h1=2166136261,h2=5381;for(let i=0;i<raw.length;i++){h1=Math.imul(h1^raw.charCodeAt(i),16777619);h2=Math.imul(h2,33)^raw.charCodeAt(i);}const id='finmm_'+(h1>>>0).toString(16)+'_'+(h2>>>0).toString(16);
                if(ids.has(id)){invalid++;continue;}
                rec.id=id;rec.sourceId=sourceId;rec.createdAt=now;rec.updatedAt=now;rec.isSystem=!!t.isSystem;
                if(typeof t.currency==='string'&&t.currency!=='KZT'&&Number.isFinite(Number(t.origAmount))) rec.original={currency:clean(t.currency,8),amount:Number(t.origAmount)};
                added.push(rec);seen.add(sourceId);ids.add(id);
            }catch{invalid++;}
        }
        return {added,duplicate,invalid};
    }
    return {validDate,validTime,normalize,minor,rows,totals,importMyMoney};
})();
if(typeof module==='object'&&module.exports)module.exports=ILFinance;

let financeShown=100, financeEditId='', financePurchaseId='';
const FIN_FMT=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});   // один на всё приложение: создание форматтера дорого
function financeMoney(n){return FIN_FMT.format(n/100)+' ₸';}
function financeCommit(next) {
    // Две записи подряд нужны: первая проверяет, что место есть, вторая сохраняет время правки, которое ставит gStamp.
    // Между ними выполняется только gStamp, и он сам сообщает, какие записи изменил (gTouched); остальное берётся из первой записи.
    const memo={};if(!LS.set('extra',next,memo))return false;
    extra=next;gTouched.clear();cloudLocalChanged();LS.set('extra',extra,memo,gTouched);gTouched.clear();
    renderFinance();if(typeof dsRefreshOpen==='function')dsRefreshOpen();return true;
}
function financeCurrent(){return ILFinance.rows(extra);}
function financeReset(){financeEditId='';financePurchaseId='';const f=$('#finance-form');if(!f)return;f.reset();$('#finance-date').value=todayKey();$('#finance-submit').textContent='Добавить операцию';$('#finance-cancel').hidden=true;financeShowPurchase();}
function financeEdit(id){
    const r=extra.find(x=>x.id===id&&x.kind==='finance_tx'&&!x.deletedAt);if(!r)return;
    if(!r.purchaseId){imTxSheet(r);return;}   // 3.0: одна подробная форма для всех операций
    financeEditId=r.id;financePurchaseId=r.purchaseId||'';financeShowPurchase();for(const [k,v] of Object.entries({type:r.type,date:r.date,time:r.time||'',amount:r.amountMinor/100,category:r.category,note:r.note||''}))$('#finance-'+k).value=v;
    $('#finance-submit').textContent='Сохранить изменения';$('#finance-cancel').hidden=false;$('#finance-form').scrollIntoView({block:'center'});
}
function financeShowPurchase(){const el=$('#finance-linked-purchase');if(el)el.textContent=financePurchaseId?'Связано с покупкой: '+(todos.find(t=>t.id===financePurchaseId)?.name||'сохранённая покупка'):'';}
function financeChoosePurchase(){
    if(financeEditId||financePurchaseId||$('#finance-amount').value||$('#finance-note').value||$('#finance-category').value){toast('Сначала завершите открытую операцию');return;}
    const used=new Set(extra.filter(r=>r.kind==='finance_tx'&&r.purchaseId).map(r=>r.purchaseId));
    const candidates=todos.filter(t=>t.type==='buy'&&t.done&&!used.has(t.id));
    const node=document.createElement('div');node.innerHTML='<p class="hint">Выберите выполненную покупку. Сумму и дату проверьте перед сохранением.</p>'+candidates.map(t=>'<button type="button" class="chat-pick" data-fin-purchase="'+esc(t.id)+'"><span>'+esc(t.name)+'</span></button>').join('');
    if(!candidates.length)node.insertAdjacentHTML('beforeend','<p class="hint">Нет неучтённых совершённых покупок.</p>');
    const sh=openSheet({title:'Учесть покупку',node});
    node.addEventListener('click',e=>{const b=e.target.closest('[data-fin-purchase]');const t=b&&todos.find(x=>x.id===b.dataset.finPurchase&&x.done);if(!t)return;sh.close();financeReset();financePurchaseId=t.id;$('#finance-type').value='expense';$('#finance-category').value='Покупки';$('#finance-note').value=t.name;$('#finance-date').value=t.doneAt?dayKey(t.doneAt):todayKey();if((!t.currency||t.currency==='KZT')&&t.price!=null&&t.price>0)$('#finance-amount').value=t.price;$('#finance-cancel').hidden=false;financeShowPurchase();});
}
function renderFinance(){
    const host=$('#finance-list');if(!host)return;
    const all=financeCurrent(), period=$('#finance-period').value, search=normText($('#finance-query').value.trim()), filter=$('#finance-filter').value, month=$('#finance-month').value;
    const byDate=r=>period==='all'||period==='today'&&r.date===todayKey()||period==='month'&&r.date.startsWith(month);
    const periodRows=all.filter(byDate), sums=ILFinance.totals(periodRows);
    $('#finance-income').textContent=financeMoney(sums.income);$('#finance-expense').textContent=financeMoney(sums.expense);$('#finance-net').textContent=financeMoney(sums.net);
    $('#finance-transfer').textContent=sums.transfer?'Переводы в копилку: '+financeMoney(sums.transfer):'';
    $('#finance-month').disabled=period!=='month';
    const catTotals=new Map(ILMoney.byCategory(periodRows).map(c=>[c.category,c.sum]));
    $('#finance-categories').innerHTML=catTotals.size?[...catTotals.entries()].sort((a,b)=>b[1]-a[1]).map(([name,n])=>'<div class="fin-category"><span>'+esc(name)+'</span><b>'+esc(financeMoney(n))+'</b><progress max="'+Math.max(1,sums.expense)+'" value="'+n+'"></progress></div>').join(''):'<p class="hint">Нет расходов за период.</p>';
    const pool=filter==='deleted'?extra.filter(r=>r.kind==='finance_tx'&&r.deletedAt):periodRows;
    const list=pool.filter(r=>(filter==='all'||filter==='deleted'||r.type===filter)&&(!search||normText([r.category,r.subcategory,r.note,r.shop,...(r.items||[]).map(i=>i.name)].join(' ')).includes(search))).sort((a,b)=>(b.date+'T'+b.time).localeCompare(a.date+'T'+a.time)||b.createdAt-a.createdAt);
    $('#finance-count').textContent=String(list.length);
    const shown=list.slice(0,financeShown);
    host.innerHTML=list.length?shown.map(r=>'<article class="fin-row"><div class="fin-symbol '+esc(r.type)+'">'+({income:'↙',refund:'↙',transfer:'⇄'}[r.type]||'↗')+'</div><div class="fin-details"><b>'+esc(r.category)+'</b><small>'+esc([fmtDayKey(r.date,true),r.time,r.shop,r.items?'позиций: '+r.items.length:'',(r.files||[]).length?'фото: '+r.files.length:'',r.note,r.isSystem?'Перевод в копилку':'',r.original?r.original.amount+' '+r.original.currency:''].filter(Boolean).join(' · '))+'</small></div><strong class="fin-amount '+esc(r.type)+'">'+({income:'+',refund:'+',transfer:''}[r.type]??'−')+esc(financeMoney(r.amountMinor))+'</strong><div class="fin-actions">'+(r.deletedAt?'<button class="btn" data-fin-restore="'+esc(r.id)+'">Восстановить</button>':'<button class="btn" data-fin-edit="'+esc(r.id)+'">Изменить</button><button class="btn" data-fin-delete="'+esc(r.id)+'">Удалить</button>')+'</div></article>').join('')+(list.length>shown.length?'<button type="button" class="btn" data-fin-more>Показать ещё ('+(list.length-shown.length)+')</button>':''):'<p class="hint">Нет операций по выбранным условиям.</p>';
    $('#finance-category-list').replaceChildren(...[...new Set(all.map(r=>r.category))].sort().map(s=>{const o=document.createElement('option');o.value=s;return o;}));
}
function initFinance(){
    const f=$('#finance-form');if(!f)return;
    $('#finance-month').value=todayKey().slice(0,7);financeReset();
    f.addEventListener('submit',e=>{e.preventDefault();try{
        const d=ILFinance.normalize(Object.fromEntries(new FormData(f)));
        if(d.date>todayKey())throw Error('Запишите фактическую операцию, а не будущий расход');
        const old=extra.find(x=>x.id===financeEditId&&x.kind==='finance_tx'&&!x.deletedAt),now=Date.now();
        if(financeEditId&&!old)throw Error('Операция больше недоступна');
        if(financePurchaseId&&(d.type!=='expense'||extra.some(r=>r.kind==='finance_tx'&&r.purchaseId===financePurchaseId&&r.id!==old?.id)))throw Error('Покупка уже учтена или выбран не расход');
        const rec={...(old||{id:uid('fin'),createdAt:now}),...d,...(financePurchaseId?{purchaseId:financePurchaseId}:{}),updatedAt:Math.max(now,(old?.updatedAt||0)+1)};
        const next=old?extra.map(x=>x.id===old.id?rec:x):[...extra,rec];if(financeCommit(next)){financeReset();toast('Операция сохранена');}
    }catch(err){toast(err.message);}});
    $('#finance-cancel').onclick=financeReset;$('#finance-link-purchase').onclick=financeChoosePurchase;
    for(const id of ['finance-period','finance-month','finance-filter'])$('#'+id).addEventListener('change',renderFinance);
    $('#finance-query').addEventListener('input',renderFinance);
    $('#finance-list').addEventListener('click',e=>{
        const b=e.target.closest('button');if(!b)return;
        if('finMore' in b.dataset){financeShown+=300;renderFinance();return;}
        if(b.dataset.finEdit)financeEdit(b.dataset.finEdit);
        const id=b.dataset.finDelete||b.dataset.finRestore;if(!id)return;
        if(b.dataset.finDelete&&!confirm('Переместить эту операцию в удалённые? Её можно восстановить.'))return;
        const next=extra.map(x=>x.id!==id||x.kind!=='finance_tx'?x:{...x,deletedAt:b.dataset.finDelete?Date.now():null,updatedAt:Math.max(Date.now(),(x.updatedAt||0)+1)});
        if(financeCommit(next)&&financeEditId===id)financeReset();
    });
    $('#finance-export').onclick=async()=>{const records=extra.filter(x=>x.kind==='finance_tx');await deliverFile(new Blob([JSON.stringify({app:'iLife-finance',version:1,records},null,2)],{type:'application/json'}),'iLife_finance_'+todayKey()+'.json');};
    renderFinance();
}
