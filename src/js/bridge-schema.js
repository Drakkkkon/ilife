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
    // Сколько знаков iLife хранит в поле. Длиннее — отказ с понятным текстом до подтверждения: адаптер ничего не обрезает.
    // note: столько же помещается в форме операции, истории проекта и подписки; история проекта (до 300 записей) лежит в памяти браузера вместе со всем остальным.
    const fieldNames = { note:'Комментарий', text:'Текст', name:'Название', title:'Название', category:'Категория', subcategory:'Подкатегория', shop:'Магазин', store:'Магазин', item:'Товар', unit:'Единица', qty:'Количество', doctor:'Врач', clinic:'Клиника', version:'Версия', folder:'Папка', project:'Папка', goal1:'Цель 1', goal2:'Цель 2', goal3:'Цель 3' };
    const limits = { note: 2000, short: 160, long: 80000, unit: 10 };
    const fields = {
        diary_append: ['diary', {date:'date', text:'long'}],
        finance_add: ['finance', {date:'date',time:'?time',type:'fin_type',amount_minor:'minor',category:'short',note:'?note',subcategory:'?short',shop:'?short',account_id:'?id',item:'?short',qty:'?num',unit:'?unit'}],
        // 3.0: третий элемент — нужное право: write (создание), edit (изменение), delete (удаление)
        finance_update: ['finance', {id:'id',base_updated_at:'stamp',date:'?date',time:'?time',amount_minor:'?minor',category:'?short',subcategory:'?short',shop:'?short',note:'?note'}, 'edit'],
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
        project_update: ['projects', {id:'id',base_updated_at:'stamp',status:'?pj_status',version:'?short',progress:'?percent',note:'?note'}, 'edit'],
        idea_update: ['ideas', {id:'id',base_updated_at:'stamp',state:'?idea_state',archived:'?bool',folder:'?short'}, 'edit'],
        task_update: ['tasks', {id:'id',base_updated_at:'stamp',text:'?short',date:'?date',time:'?time',note:'?long',project_id:'?id'}, 'edit'],
        subscription_add: ['subs', {name:'short',amount_minor:'minor',currency:'currency',period:'period',next:'date',remind_days:'?remind',note:'?note'}],
        subscription_update: ['subs', {id:'id',base_updated_at:'stamp',amount_minor:'?minor',next:'?date',status:'?sub_status',note:'?note'}, 'edit'],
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
            else if (['long','short','note','unit','id','date','time','mood','media','status','person','fin_type'].includes(type) && typeof v === 'string') {
                if (limits[type]) {
                    if (v.length > limits[type]) throw Error((fieldNames[key]||'Поле')+' ('+key+'): '+v.length+' знаков, а iLife хранит не больше '+limits[type]+'. Сократите текст или разделите его на несколько записей');
                    // однострочные поля правятся в iLife в поле ввода, а оно молча склеивает строки
                    if ((type==='short'||type==='unit') && /[\r\n]/.test(v)) throw Error((fieldNames[key]||'Поле')+' ('+key+'): нужна одна строка, без переносов');
                    ok = !!v.trim();
                }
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
        // время без даты iLife не сохраняет: лучше отказ, чем молчаливая потеря
        if (kind==='task_add' && result.time && !result.date) throw Error('Для времени нужна дата');
        if (kind==='finance_add' && !result.item && (result.qty!==undefined || result.unit!==undefined)) throw Error('Количество и единица записываются только вместе с товаром (item)');
        if (kind==='finance_add' && result.qty!==undefined && Math.abs(result.qty*1000-Math.round(result.qty*1000))>1e-6) throw Error('Количество товара хранится с точностью до трёх знаков после запятой');
        if (permOf(kind)==='edit' && !Object.keys(result).some(k => !['id','base_updated_at'].includes(k))) throw Error('Нет ни одного изменения');
        return result;
    }
    const permOf = kind => fields[kind]?.[2] || 'write';
    const manualOnly = sec => ['meds','meds_docs','dnd_plot','finance','daycard',...plan5].includes(sec);   // никогда не применяются без подтверждения
    const manualOp = kind => plan5Kinds.includes(kind) || permOf(kind)!=='write' || manualOnly(fields[kind]?.[0]);
    // Раздел операции. Пока клиент или сервер не знает health2, документы врача относятся к «Лекарствам», как в 2.x
    const sectionOf = (kind, modern) => !modern && fields[kind]?.[0]==='meds_docs' ? 'meds' : fields[kind]?.[0];
    const TTL = { write: 7*86400000, edit: 86400000, delete: 86400000 };                 // срок, в который запрос можно подтвердить
    // Предварительный просмотр: что было и что станет. rows — строки снимка по разделам (adapter.projection), одни и те же на сервере и в iLife.
    // Правило: всё, что записывает bridge-adapter.js и что видно человеку, перечислено здесь — и заданное, и значения по умолчанию.
    // Проверяет это server/test/preview.test.mjs: сравнивает предпросмотр с настоящей записью каждой операции.
    // ctx — то, что знает только само устройство: nextPay(id), resume(id) — новый срок подписки; history(id) — длина истории проекта; category(id).
    const money = (n, c) => (n/100).toFixed(2).replace(/\.00$/,'').replace(/\B(?=(\d{3})+(?!\d))/g,' ')+' '+(c||'KZT');
    const remindText = n => ({ '-1':'не напоминать', 0:'в день оплаты', 1:'за день', 3:'за 3 дня', 7:'за 7 дней' })[n];
    const plotNames = { start:'начало', scene:'сцена', event:'событие', choice:'выбор', combat:'бой', loc:'место', npc:'персонаж', reward:'награда', end:'финал', note:'заметка' };
    function preview(kind, data, rows = {}, ctx = {}) {
        const sec = fields[kind][0], find = (s, id) => (rows[s]||[]).find(r => r.id===id), out = { action: permOf(kind)==='write'?'add':permOf(kind)==='edit'?'change':'delete', title:'', changes:[], warnings:[] };
        const put = (field, from, to) => { if (to!==undefined && from!==to) out.changes.push({ field, ...(from===undefined||from===''?{}:{ from }), to }); }, add = (field, to) => put(field, undefined, to);
        const ref = { medication_taken:'meds', task_done:'tasks', movie_update:'movies', habit_mark:'habits', work_log:'work' }[kind];
        const cur = data.id && kind!=='subscription_paid' ? find(ref||(sec==='meds_docs'?'meds':sec), data.id) : null;
        if (data.id && permOf(kind)!=='write' && rows[sec] && !cur) out.missing = true;
        if (cur && data.base_updated_at!==undefined && (Number(cur.updatedAt)||0)!==data.base_updated_at) out.stale = true;
        const c = cur || {}, name = c.name || c.title || c.drug || String(c.text||'').split('\n')[0].slice(0,160), called = name || data.id, same = s => String(s||'').trim().toLowerCase();
        switch (kind) {
        case 'diary_append': out.title = 'Дневник за '+data.date; add('Дописать в конец', data.text); break;
        case 'mood_add': out.title = 'Настроение'; add('Дата', data.date); add('Время', data.time); add('Настроение', data.mood); add('Оценка', data.score); add('Комментарий', data.note);
            out.warnings.push('Настроение дня станет таким же, если за этот день нет более поздней отметки'+(data.note?'; комментарий допишется к заметке дня':'')); break;
        case 'medication_taken': out.title = 'Приём «'+called+'»'; add('Доза', c.dose); add('Дата', data.date); add('Время по графику', data.time); break;
        case 'prescription_note': out.title = 'Рецепт «'+data.title+'»'; add('Дата', data.date); add('Врач', data.doctor); add('Текст', data.note); break;
        case 'doctor_order': out.title = 'Назначение врача'; add('Дата', data.date); add('Врач', data.doctor); add('Клиника', data.clinic); add('Текст', data.note); break;
        case 'task_add': out.title = 'Дело «'+data.text+'»'; add('Дата', data.date||'без срока'); add('Время', data.time); if (data.time) add('Напоминание', 'в указанное время'); add('Комментарий', data.note); break;
        case 'task_done': out.title = 'Выполнено: «'+called+'»'; if (c.mode==='someday') add('Отметка', 'дело без срока закроется сегодняшним днём'); else { add('Дата', data.date); add('Время', data.time||((c.times||[]).length===1?c.times[0]:undefined)); } break;
        case 'shopping_add': out.title = 'Покупка «'+data.name+'»'; add('Количество', data.qty); add('Магазин', data.store); break;
        case 'movie_add': out.title = 'В список «Посмотреть»: «'+data.title+'»'; add('Тип', data.type||'movie'); add('Год', data.year); if ((rows.movies||[]).some(m => same(m.title)===same(data.title) && (m.type||'movie')===(data.type||'movie') && (!m.year||!data.year||m.year===data.year))) out.warnings.push('Такая карточка уже есть, вторая не появится'); break;
        case 'movie_update': out.title = 'Кино «'+called+'»'; put('Статус', c.status, data.status); put('Оценка', c.rating, data.rating); put('Отзыв', c.note, data.note); if (data.note!==undefined && c.note && c.note!==data.note) out.warnings.push('Прежний отзыв будет заменён'); break;
        case 'idea_add': out.title = 'Новая идея'; add('Идея', data.text); add('Папка', (data.project||'').trim()||'без папки'); break;
        case 'habit_add': out.title = 'Привычка «'+data.name+'»'; add('Отмечать', 'каждый день'); break;
        case 'habit_mark': out.title = 'Привычка «'+called+'»'; add('Выполнено', data.date); break;
        case 'person_add': out.title = 'Дата: «'+data.name+'»'; add('Дата', data.date); add('Повод', data.type); add('Идеи подарков', data.note); add('Напомнить', remindText(7)); break;
        case 'work_log': out.title = 'Работа «'+called+'»'; add('Дата', data.date); add('Количество', data.qty+(cur?' '+(c.per==='hour'?'ч':c.unit||''):'')); if (cur) add('Сумма', Math.round((+c.price||0)*data.qty*100)/100+' ₸'); add('Комментарий', data.note); break;
        case 'script_add': out.title = 'Сценарий «'+data.title+'»'; add('Текст', data.text); break;
        case 'dnd_add': out.title = 'Игра ДНД «'+data.title+'»'; add('Описание', data.text); break;
        case 'dnd_plot_patch': { const g = find('dnd_plot', data.game_id), known = new Map([...(rows.dnd_plot||[]).filter(r => r.kind==='block').map(r => [r.id, r.title]), ...data.changes.blocks.map(b => [b.ref, b.title])]), nm = x => '«'+(known.get(x)||x)+'»'; out.title = 'Сюжет «'+(g?g.title:data.game_id)+'»: блоков '+data.changes.blocks.length+', связей '+data.changes.links.length;
            data.changes.blocks.forEach((b, i) => add('Блок '+(i+1)+', '+plotNames[b.kind], b.title+(b.text?'\n'+b.text:''))); data.changes.links.forEach((l, i) => add('Связь '+(i+1), nm(l.from)+' → '+nm(l.to)+(l.label?': '+l.label:''))); break; }
        case 'finance_add': { out.title = (data.type==='income'?'Доход ':'Расход ')+money(data.amount_minor); add('Сумма', money(data.amount_minor)); add('Дата', data.date); add('Время', data.time); add('Категория', data.category); add('Подкатегория', data.subcategory); add('Магазин', data.shop);
            if (data.account_id) { const acc = ctx.accounts && ctx.accounts.find(a => a.id===data.account_id); if (ctx.accounts && !acc) out.warnings.push('Такого счёта в iLife нет: операция запишется без счёта'); else add('Счёт', acc?acc.name:data.account_id); }
            if (data.item) add('Товар', data.item+' × '+(data.qty===undefined?1:data.qty)+' '+(data.unit||'шт')); add('Комментарий', data.note); break; }
        case 'finance_update': out.title = 'Операция '+(cur?money(c.amountMinor)+' от '+c.date:data.id); put('Дата', c.date, data.date); put('Время', c.time, data.time); put('Сумма', cur?money(c.amountMinor):undefined, data.amount_minor===undefined?undefined:money(data.amount_minor)); put('Категория', c.category, data.category); put('Подкатегория', c.subcategory, data.subcategory); put('Магазин', c.shop, data.shop); put('Комментарий', c.note, data.note); break;
        case 'finance_delete': out.title = 'Удалить операцию '+(cur?money(c.amountMinor)+' от '+c.date:data.id); if (cur) { add('Что удаляется', [{income:'доход',expense:'расход',refund:'возврат',transfer:'перевод'}[c.type], c.category, c.shop, c.note].filter(Boolean).join(', ')); } break;
        case 'project_idea_add': { const p = find('projects', data.project_id); if (rows.projects && !p) out.missing = true; out.title = 'Идея в проект «'+(p?p.name:data.project_id)+'»'; if (p && !p.folder) out.warnings.push('У проекта нет папки идей'); add('Папка', p && p.folder || undefined); add('Идея', data.text); add('Состояние', data.state||'idea'); break; }
        case 'project_update': { out.title = 'Проект «'+called+'»'; put('Статус', c.status, data.status); put('Версия', c.version, data.version); put('Прогресс, %', c.progress, data.progress); const fresh = data.version!==undefined && data.version!==c.version; if (fresh) add('Запись в историю', data.version+': Новая версия'); add('Запись в историю', data.note);
            const n = (ctx.history?ctx.history(data.id):0)+(fresh?1:0)+(data.note?1:0)-300; if (n>0) out.warnings.push('В истории помещается 300 записей: самых старых удалится '+n); break; }
        case 'idea_update': out.title = 'Идея «'+called+'»'; put('Состояние', c.state||(cur?'idea':undefined), data.state); put('В архиве', cur?!!c.archived:undefined, data.archived); put('Папка', c.category, data.folder); break;
        case 'task_update': { out.title = 'Дело «'+called+'»'; put('Текст', c.text, data.text); put('Дата', c.date||(c.mode==='someday'?'без срока':undefined), data.date); put('Время', (c.times||[]).join(', ')||undefined, data.time); if (data.time) add('Напоминание', 'в указанное время'); put('Комментарий', c.note, data.note); const p = data.project_id && find('projects', data.project_id), was = c.project_id && find('projects', c.project_id); put('Проект', was?was.name:c.project_id, p?p.name:data.project_id); if (cur && !['once','someday'].includes(c.mode) && (data.date||data.time)) out.warnings.push('Это повторяющееся дело: дату и время меняют в iLife'); if (cur && data.time && !data.date && !c.date) out.warnings.push('Для времени нужна дата'); break; }
        case 'subscription_add': { out.title = 'Подписка «'+data.name.trim()+'»'; add('Сумма', money(data.amount_minor, data.currency)); add('Период', data.period); add('Следующая оплата', data.next); add('Напомнить', remindText(data.remind_days===undefined?1:data.remind_days)); add('Состояние', 'active'); add('Категория', 'Подписки'); add('Комментарий', data.note); if ((rows.subs||[]).some(r => same(r.name)===same(data.name) && r.status==='active')) out.warnings.push('Действующая подписка с таким названием уже есть'); break; }
        case 'subscription_update': { out.title = 'Подписка «'+called+'»'; put('Сумма', cur?money(c.amountMinor, c.currency):undefined, data.amount_minor===undefined?undefined:money(data.amount_minor, c.currency)); if (cur && data.amount_minor!==undefined && data.amount_minor!==c.amountMinor) add('История цены', 'добавится новая цена');
            const back = data.status==='active' && c.status!=='active' && !data.next, to = back && ctx.resume ? ctx.resume(data.id) : data.next; put('Следующая оплата', c.date, to); if (back && !ctx.resume) out.warnings.push('Если срок оплаты уже прошёл, iLife перенесёт его на ближайший следующий');
            put('Состояние', c.status, data.status); if (data.status==='cancelled') out.warnings.push('Отмена только в iLife: сам сервис продолжит списывать, пока вы не отмените подписку у него'); put('Комментарий', c.note, data.note); break; }
        case 'subscription_paid': { const s = find('subs', data.id); if (rows.subs && !s) out.missing = true; out.title = 'Оплата подписки «'+(s?s.name:data.id)+'»'; add('Срок', data.due); add('Дата оплаты', data.date); add('Сумма', data.amount_minor!==undefined?money(data.amount_minor):s?money(s.amountMinor, s.currency):undefined); add('Запись в финансах', 'расход'+(ctx.category?', категория «'+ctx.category(data.id)+'»':'')); if (ctx.nextPay && s) put('Следующая оплата', s.date, ctx.nextPay(data.id)); else out.warnings.push('Срок следующей оплаты сдвинется на один период'); if (s && s.date!==data.due) out.warnings.push('В iLife следующий срок другой: '+s.date); if (s && s.currency!=='KZT' && data.amount_minor===undefined) out.warnings.push('Для валютной подписки нужна сумма в тенге'); break; }
        case 'day_card_set': { const d = (rows.daycard||[]).find(r => r.date===data.date); out.title = 'Карточка дня '+data.date; const goals = [data.goal1,data.goal2,data.goal3].filter(Boolean); put('Главное', d?d.text:undefined, goals.length?goals.join('\n'):undefined); put('Заметка', d?d.note:undefined, data.note); if (d && d.text && goals.length) out.warnings.push('Прежний список главных дел будет заменён'); if (d && d.note && data.note!==undefined && d.note!==data.note) out.warnings.push('Прежняя заметка будет заменена'); out.action = d?'change':'add'; break; }
        default: throw Error('Нет предпросмотра: '+kind);   // новая операция без предпросмотра не должна дойти до подтверждения
        }
        return out;
    }
    const api = {limits, plan5, plan5Kinds, enums, needs, manualOp, preview, sectionOf, readOnly, health2, sensitive, permOf, manualOnly, TTL, sections, fields, moods, plotKinds, validate, safeId};
    if (typeof module==='object' && module.exports) module.exports=api; else root.ILBridgeSchema=api;
})(typeof globalThis==='object' ? globalThis : this);
