'use strict';
// Общий контракт браузера и сервера; разрешённые поля задаются явно.
(function(root) {
    const sections = { diary:'Дневник', mood:'Настроение', meds:'Лекарства', tasks:'Дела и встречи', shopping:'Покупки', movies:'Кино', ideas:'Идеи', habits:'Привычки', people:'Люди и даты', work:'Работа', scripts:'Сценарии', dnd:'ДНД', dnd_plot:'Сюжеты ДНД', finance:'Финансы' };
    const moods = ['joy','glad','calm','energy','inspired','love','grateful','none','tired','sleepy','sad','lonely','anxious','stress','irritated','angry','sick'];
    const fields = {
        diary_append: ['diary', {date:'date', text:'long'}],
        finance_add: ['finance', {date:'date',time:'?time',type:'fin_type',amount_minor:'minor',category:'short',note:'?long'}],
        mood_add: ['mood', {date:'date', time:'time', mood:'mood', note:'?long', score:'?score'}],
        medication_taken: ['meds', {id:'id', date:'date', time:'time'}],
        prescription_note: ['meds', {date:'date', title:'short', doctor:'?short', note:'long'}],
        doctor_order: ['meds', {date:'date', doctor:'short', clinic:'?short', note:'long'}],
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
        dnd_plot_patch: ['dnd_plot', {game_id:'id', changes:'plot'}]
    };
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
            if (['long','short','id','date','time','mood','media','status','person','fin_type'].includes(type) && typeof v === 'string') {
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
                if (type==='minor') ok=Number.isSafeInteger(v)&&v>0&&v<=1e12;
                if (type==='score') ok = Number.isInteger(v)&&v>=0&&v<=10;
                if (type==='rating') ok = Number.isInteger(v)&&v>=1&&v<=10;
                if (type==='year') ok = Number.isInteger(v)&&v>=1880&&v<=2200;
                if (type==='num') ok = v>0&&v<=100000;
            }
            if (!ok) throw Error('Неверное поле: '+key);
            result[key] = v;
        }
        return result;
    }
    const api = {sections, fields, moods, plotKinds, validate, safeId};
    if (typeof module==='object' && module.exports) module.exports=api; else root.ILBridgeSchema=api;
})(typeof globalThis==='object' ? globalThis : this);
