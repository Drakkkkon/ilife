// Готовит состояние моста к возврату на 2.23.2. Запускать при остановленном сервере, с тем же .env:
//   node --env-file=.env rollback-prepare.mjs
// Прежний мост не знает новых операций, раздела документов врача и сроков доступа: с ними он отвечает ошибкой даже на отзыв доступа.
import fs from 'node:fs';import {fileURLToPath} from 'node:url';import {Store} from './store.mjs';
// перечислено то, что прежний мост умеет: любая операция, добавленная позже, убирается из очереди сама
const SECTIONS=['diary','mood','meds','tasks','shopping','movies','ideas','habits','people','work','scripts','dnd','dnd_plot','finance'],KNOWN=['diary_append','finance_add','mood_add','medication_taken','prescription_note','doctor_order','task_add','task_done','shopping_add','movie_add','movie_update','idea_add','habit_add','habit_mark','person_add','work_log','script_add','dnd_add','dnd_plot_patch'],HEALTH=['meds','mood','diary'];
export function prepare(store){const n={queue:0};store.update(s=>{
 for(const [id,q] of Object.entries(s.queue)){if(!KNOWN.includes(q.kind)){delete s.queue[id];n.queue++;}else if(['prescription_note','doctor_order'].includes(q.kind)&&q.data){q.status='rejected';delete q.data;delete q.claim;}}
 // личные разделы закрываются: прежний мост не отделяет документы врача и не соблюдает срок. Владелец откроет их заново сам
 const g={};for(const k of SECTIONS){const x=s.grants[k]||{};g[k]=HEALTH.includes(k)?{read:false,write:false,auto:false}:{read:x.read===true,write:x.write===true,auto:x.auto===true&&k!=='finance'&&k!=='dnd_plot'};}
 s.grants=g;for(const k of Object.keys(s.projection))if(!SECTIONS.includes(k)&&k!=='idea_projects'||HEALTH.includes(k))delete s.projection[k];
 for(const q of Object.values(s.queue))if(q.data&&['diary_append','mood_add','medication_taken'].includes(q.kind)){q.status='rejected';delete q.data;delete q.claim;}
 delete s.health2;});return n;}
if(process.argv[1]===fileURLToPath(import.meta.url)){const f=process.env.ILIFE_DATA_FILE||'./private/bridge.enc';if(!fs.existsSync(f)){console.error('Файл состояния не найден: '+f);process.exit(1);}
 const copy=f+'.before-rollback-'+Date.now();fs.copyFileSync(f,copy);const n=prepare(new Store(f,process.env.ILIFE_ENCRYPTION_KEY||''));console.log('Готово. Новых запросов удалено: '+n.queue+'. Дневник, настроение и лекарства закрыты. Копия состояния: '+copy);}
