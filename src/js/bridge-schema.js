'use strict';
// Общий контракт браузера и сервера; разрешённые поля задаются явно.
(function(root) {
    const sections = { diary:'Дневник', mood:'Настроение', meds:'Лекарства', tasks:'Дела и встречи', shopping:'Покупки', movies:'Кино', ideas:'Идеи', habits:'Привычки', people:'Люди и даты', work:'Работа', scripts:'Сценарии', dnd:'ДНД', dnd_plot:'Сюжеты ДНД', finance:'Финансы', daycard:'Карточка дня', meds_docs:'Рецепты и назначения врача', wellness:'Самочувствие и сон', food:'Питание', books:'Книги', projects:'Проекты', subs:'Подписки' };
    // 3.0 (health2): медицинские документы отделены от графика приёма, новые разделы только для чтения
    const readOnly = ['wellness','food','books'], health2 = ['meds_docs',...readOnly], sensitive = ['diary','mood','meds','meds_docs','wellness'];
    // 3.0 (plan5): проекты, подписки, изменение дел и идей. Новые разделы закрыты, пока владелец не откроет их сам
    const plan5 = ['projects','subs'];
    const enums = { idea_state:['idea','review','planned','dev','done','later'], pj_status:['plan','active','paused','done','archive'], sub_status:['active','paused','cancelled'], period:['week','month','quarter','year'], currency:['KZT','USD','EUR','RUB'] };
    const moods = ['joy','glad','calm','energy','inspired','love','grateful','none','tired','sleepy','sad','lonely','anxious','stress','irritated','angry','sick'];
    const fields = {
        diary_append: ['diary', {date:'date', text:'long'}],
        finance_add: ['finance', {date:'date',time:'?time',type:'fin_type',amount_minor:'minor',category:'short',note:'?long',subcategory:'?short',shop:'?short',account_id:'?id',item:'?short',qty:'?num',unit:'?short'}],
        // 3.0: третий элемент — нужное право: write (создание), edit (изменение), delete (удаление)
        finance_update: ['finance', {id:'id',base_updated_at:'stamp',date:'?date',time:'?time',amount_minor:'?minor',category:'?short',subcategory:'?short',shop:'?short',note:'?long'}, 'edit'],
        finance_delete: ['finance', {id:'id',base_updated_at:'stamp'}, 'delete'],
        day_card_set: ['daycard', {date:'date',goal1:'?short',goal2:'?short',goal3:'?short',note:'?long'}],
        mood_add: ['mood', {date:'date', time:'time', mood:'mood', note:'?long', score:'?score'}],
        medication_taken: ['meds', {id:'id', date:'date', time:'time'}],
        prescription_note: ['meds_docs', {date:'date', title:'short', doctor:'?short', note:'long'}],
        doctor_order: ['meds_docs', {date:'date', doctor:'short', clinic:'?short', note:'long'}],
        task_add: ['tasks', {text:'short', date:'?date', time:'?time', note:'?long'}],
        task_done: ['tasks', {id:'id', date:'date', time:'?time'}],
        shopping_add: ['shopping', {name:'short', qty:'?short', store:'?short'}],
        movie_add: ['movies', {title:'short', year:'?year', type:'?media'}],
        movie_update: ['movies', {id:'id', status:'status', note:'?long', rating:'?rating'}],
        idea_add: ['ideas', {text:'long',project:'?short'}],
        habit_add: ['habits', {name:'short'}],
        habit_mark: ['habits', {id:'id', date:'date'}],
        person_add: ['people', {name:'short', date:'date', type:'person', note:'?long'}],
        work_log: ['work', {id:'id', date:'date', qty:'num', note:'?long'}],
        script_add: ['scripts', {title:'short', text:'long'}],
        dnd_add: ['dnd', {title:'short', text:'long'}],
        dnd_plot_patch: ['dnd_plot', {game_id:'id', changes:'plot'}],
        project_idea_add: ['ideas', {project_id:'id', text:'long', state:'?idea_state'}],
        project_update: ['projects', {id:'id',base_updated_at:'stamp',status:'?pj_status',version:'?short',progress:'?percent',note:'?long'}, 'edit'],
        idea_update: ['ideas', {id:'id',base_updated_at:'stamp',state:'?idea_state',archived:'?bool',folder:'?short'}, 'edit'],
        task_update: ['tasks', {id:'id',base_updated_at:'stamp',text:'?short',date:'?date',time:'?time',note:'?long',project_id:'?id'}, 'edit'],
        subscription_add: ['subs', {name:'short',amount_minor:'minor',currency:'currency',period:'period',next:'date',remind_days:'?remind',note:'?long'}],
        subscription_update: ['subs', {id:'id',base_updated_at:'stamp',amount_minor:'?minor',next:'?date',status:'?sub_status',note:'?long'}, 'edit'],
        subscription_paid: ['subs', {id:'id',due:'date',date:'date',amount_minor:'?minor'}]
    };
    const plan5Kinds = ['project_idea_add','project_update','idea_update','task_update','subscription_add','subscription_update','subscription_paid'];
    // второе право, без которого операция недоступна: чужой раздел не открывается заодно
    const needs = { project_idea_add:['projects','read'], subscription_paid:['finance','write'] };
    const plotKinds=['start','scene','event','choice','combat','loc','npc','reward','end','note'];
    const safeId = /^[a-zA-Z0-9_:-]{1,150}$/;
    function plotChanges(v) {
        if (!v || typeof v!=='object' || Array.isArray(v) || Object.keys(v).some(k=>!['blocks','links'].includes(k))) throw Error('Неверная схема сюжета');
        const blocks=v.blocks||[], links=v.links||[];
        if(!Array.isArray(blocks)||!Array.isArray(links)||blocks.length+links.length<1||blocks.length>30||links.length>60)throw Error('Неверное число блоков или связей');
        const aliases=new Set();
        const cleanBlocks=blocks.map(b=>{
            if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).some(k=>!['ref','title','text','kind','x','y'].includes(k))||typeof b.ref!=='string'||!/^new:[a-zA-Z0-9_-]{1,40}$/.test(b.ref)||aliases.has(b.ref)||typeof b.title!=='string'||!b.title.trim()||b.title.length>160||!plotKinds.includes(b.kind)||b.text!==undefined&&(typeof b.text!=='string'||b.text.length>8000)||((b.x===undefined)!==(b.y===undefined))||b.x!==undefined&&(!Number.isInteger(b.x)||!Number.isInteger(b.y)||Math.abs(b.x)>100000||Math.abs(b.y)>100000))throw Error('Неверный блок сюжета');
            aliases.add(b.ref);return {ref:b.ref,title:b.title,kind:b.kind,text:b.text||'',...(b.x===undefined?{}:{x:b.x,y:b.y})};
        });
        const validEnd=x=>typeof x==='string'&&safeId.test(x)&&(!x.startsWith('new:')||aliases.has(x));
        const cleanLinks=links.map(l=>{if(!l||typeof l!=='object'||Array.isArray(l)||Object.keys(l).some(k=>!['from','to','label'].includes(k))||!validEnd(l.from)||!validEnd(l.to)||l.from===l.to||l.label!==undefined&&(typeof l.label!=='string'||l.label.length>160))throw Error('Неверная связь');return {from:l.from,to:l.to,label:l.label||''};});
        return {blocks:cleanBlocks,links:cleanLinks};
    }
    function validate(kind, data) {
        if (!Object.prototype.hasOwnProperty.call(fields, kind) || !data || typeof data !== 'object' || Array.isArray(data)) throw Error('Неизвестная операция или поля');
        const spec = fields[kind][1], result = {};
        if (Object.keys(data).some(k => !Object.prototype.hasOwnProperty.call(spec,k))) throw Error('Лишние поля');
        for (const [key, raw] of Object.entries(spec)) {
            const optional = raw[0] === '?', type = optional ? raw.slice(1) : raw, v = data[key];
            if (v == null || (optional && v === '')) { if (optional) continue; throw Error('Обязательное поле: '+key); }
            if(type==='plot'){result[key]=plotChanges(v);continue;}
            let ok = false;
            if (type==='bool') ok = typeof v === 'boolean';
            else if (enums[type]) ok = enums[type].includes(v);
            else if (['long','short','id','date','time','mood','media','status','person','fin_type'].includes(type) && typeof v === 'string') {
                if (type==='long') ok = v.length <= 80000 && !!v.trim();
                if (type==='short') ok = v.length <= 160 && !!v.trim();
                if (type==='id') ok = safeId.test(v);
                if (type==='date') ok = /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0,10)===v;
                if (type==='time') ok = /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
                if (type==='mood') ok = moods.includes(v);
                if (type==='media') ok = ['movie','tv'].includes(v);
                if (type==='status') ok = ['queue','watching','watched'].includes(v);
                if (type==='fin_type') ok=['income','expense'].includes(v);
                if (type==='person') ok = ['birthday','anniversary','other'].includes(v);
            } else if (typeof v==='number' && Number.isFinite(v)) {
                if (type==='stamp') ok=Number.isSafeInteger(v)&&v>=0;
                if (type==='minor') ok=Number.isSafeInteger(v)&&v>0&&v<=1e12;
                if (type==='score') ok = Number.isInteger(v)&&v>=0&&v<=10;
                if (type==='rating') ok = Number.isInteger(v)&&v>=1&&v<=10;
                if (type==='year') ok = Number.isInteger(v)&&v>=1880&&v<=2200;
                if (type==='num') ok = v>0&&v<=100000;
                if (type==='percent') ok = Number.isInteger(v)&&v>=0&&v<=100;
                if (type==='remind') ok = [-1,0,1,3,7].includes(v);
            }
            if (!ok) throw Error('Неверное поле: '+key);
            result[key] = v;
        }
        if (plan5Kinds.includes(kind) && permOf(kind)==='edit' && !Object.keys(result).some(k => !['id','base_updated_at'].includes(k))) throw Error('Нет ни одного изменения');
        return result;
    }
    const permOf = kind => fields[kind]?.[2] || 'write';
    const manualOnly = sec => ['meds','meds_docs','dnd_plot','finance','daycard',...plan5].includes(sec);   // никогда не применяются без подтверждения
    const manualOp = kind => plan5Kinds.includes(kind) || permOf(kind)!=='write' || manualOnly(fields[kind]?.[0]);
    // Раздел операции. Пока клиент или сервер не знает health2, документы врача относятся к «Лекарствам», как в 2.x
    const sectionOf = (kind, modern) => !modern && fields[kind]?.[0]==='meds_docs' ? 'meds' : fields[kind]?.[0];
    const TTL = { write: 7*86400000, edit: 86400000, delete: 86400000 };                 // срок, в который запрос можно подтвердить
    // Предварительный просмотр: что было и что станет. rows — строки снимка по разделам (adapter.projection), одни и те же на сервере и в iLife.
    const money = (n, c) => (n/100).toFixed(2).replace(/\.00$/,'').replace(/\B(?=(\d{3})+(?!\d))/g,' ')+' '+(c||'KZT');
    function preview(kind, data, rows = {}) {
        const sec = fields[kind][0], find = (s, id) => (rows[s]||[]).find(r => r.id===id), out = { action: permOf(kind)==='write'?'add':permOf(kind)==='edit'?'change':'delete', title:'', changes:[], warnings:[] };
        const put = (field, from, to) => { if (to!==undefined && from!==to) out.changes.push({ field, ...(from===undefined||from===''?{}:{ from }), to }); };
        const cur = data.id && kind!=='subscription_paid' ? find(sec==='meds_docs'?'meds':sec, data.id) : null;
        if (data.id && permOf(kind)!=='write' && rows[sec] && !cur) out.missing = true;
        if (cur && data.base_updated_at!==undefined && (Number(cur.updatedAt)||0)!==data.base_updated_at) out.stale = true;
        const c = cur || {}, name = c.name || c.title || String(c.text||'').split('\n')[0].slice(0,160);
        switch (kind) {
        case 'project_idea_add': { const p = find('projects', data.project_id); if (rows.projects && !p) out.missing = true; out.title = 'Идея в проект «'+(p?p.name:data.project_id)+'»'; if (p && !p.folder) out.warnings.push('У проекта нет папки идей'); put('Папка', undefined, p && p.folder || undefined); put('Идея', undefined, data.text); put('Состояние', undefined, data.state); break; }
        case 'project_update': out.title = 'Проект «'+(name||data.id)+'»'; put('Статус', c.status, data.status); put('Версия', c.version, data.version); put('Прогресс, %', c.progress, data.progress); put('Запись в историю', undefined, data.note); break;
        case 'idea_update': out.title = 'Идея «'+(name||data.id)+'»'; put('Состояние', c.state||(cur?'idea':undefined), data.state); put('В архиве', cur?!!c.archived:undefined, data.archived); put('Папка', c.category, data.folder); break;
        case 'task_update': { out.title = 'Дело «'+(name||data.id)+'»'; put('Текст', c.text, data.text); put('Дата', c.date, data.date); put('Время', (c.times||[]).join(', ')||undefined, data.time); put('Комментарий', c.note, data.note); const p = data.project_id && find('projects', data.project_id), was = c.project_id && find('projects', c.project_id); put('Проект', was?was.name:c.project_id, p?p.name:data.project_id); if (cur && !['once','someday'].includes(c.mode) && (data.date||data.time)) out.warnings.push('Это повторяющееся дело: дату и время меняют в iLife'); break; }
        case 'subscription_add': { out.title = 'Подписка «'+data.name+'»'; put('Сумма', undefined, money(data.amount_minor, data.currency)); put('Период', undefined, data.period); put('Следующая оплата', undefined, data.next); put('Комментарий', undefined, data.note); const n = s => String(s||'').trim().toLowerCase(); if ((rows.subs||[]).some(r => n(r.name)===n(data.name) && r.status==='active')) out.warnings.push('Действующая подписка с таким названием уже есть'); break; }
        case 'subscription_update': out.title = 'Подписка «'+(name||data.id)+'»'; put('Сумма', cur?money(c.amountMinor, c.currency):undefined, data.amount_minor===undefined?undefined:money(data.amount_minor, c.currency)); put('Следующая оплата', c.date, data.next); put('Состояние', c.status, data.status); put('Комментарий', c.note, data.note); break;
        case 'subscription_paid': { const s = find('subs', data.id); if (rows.subs && !s) out.missing = true; out.title = 'Оплата подписки «'+(s?s.name:data.id)+'»'; put('Срок', undefined, data.due); put('Дата оплаты', undefined, data.date); put('Сумма', undefined, data.amount_minor!==undefined?money(data.amount_minor):s?money(s.amountMinor, s.currency):undefined); if (s && s.date!==data.due) out.warnings.push('В iLife следующий срок другой: '+s.date); if (s && s.currency!=='KZT' && data.amount_minor===undefined) out.warnings.push('Для валютной подписки нужна сумма в тенге'); break; }
        case 'day_card_set': { const d = (rows.daycard||[]).find(r => r.date===data.date); out.title = 'Карточка дня '+data.date; const goals = [data.goal1,data.goal2,data.goal3].filter(Boolean); put('Главное', d?d.text:undefined, goals.length?goals.join('\n'):undefined); put('Заметка', d?d.note:undefined, data.note); if (d && d.text && goals.length) out.warnings.push('Прежний список главных дел будет заменён'); out.action = d?'change':'add'; break; }
        default: out.title = kind+(name?' «'+name+'»':''); for (const [k, v] of Object.entries(data)) if (!['id','base_updated_at'].includes(k)) put(k, undefined, typeof v==='object'?JSON.stringify(v).slice(0,2000):v);
        }
        return out;
    }
    const api = {plan5, plan5Kinds, enums, needs, manualOp, preview, sectionOf, readOnly, health2, sensitive, permOf, manualOnly, TTL, sections, fields, moods, plotKinds, validate, safeId};
    if (typeof module==='object' && module.exports) module.exports=api; else root.ILBridgeSchema=api;
})(typeof globalThis==='object' ? globalThis : this);
