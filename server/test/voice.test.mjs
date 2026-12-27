import test from 'node:test';
import assert from 'node:assert/strict';
import V from '../../src/js/voice.js';
const ctx={projects:['Фотопочта','iLife','Hub Studio']};
test('суммы словами и цифрами',()=>{for(const [t,v] of [['34 тысячи тенге',34000],['три тысячи пятьсот тенге',3500],['3 500 тенге',3500],['2,5 тысячи',2500],['сто двадцать тысяч триста',120300],['тысячу',1000],['1 200 000 тенге',1200000]])assert.equal(V.amount(t).best?.value,v,t);assert.equal(V.amount('2 хлеба по 180').best,null);assert.equal(V.amount('2 хлеба за 360 тенге').best.value,360);});
test('примеры владельца',()=>{
 const a=V.intent('Сегодня купил зимние кроссовки за 34 тысячи тенге',ctx);assert.deepEqual([a.type,a.amount,a.category,a.note],['expense',34000,'Одежда и обувь','зимние кроссовки']);
 assert.equal(V.intent('Запиши расход 3500 тенге',ctx).amount,3500);
 assert.deepEqual(V.intent('Добавь идею в проект Фотопочта: выбор бумаги',ctx),{type:'idea',project:'Фотопочта',text:'выбор бумаги'});
 assert.equal(V.intent('Покажи мои дела на сегодня').type,'show_tasks');assert.equal(V.intent('Покажи идеи проекта iLife',ctx).project,'iLife');
 const t=V.intent('Добавь дело завтра в 10:30 позвонить в типографию');assert.deepEqual([t.day,t.time,t.text],[1,'10:30','позвонить в типографию']);
});
test('неоднозначное не выполняется',()=>{for(const t of ['Запиши расход','купил 2 хлеба и 3 молока','получил и потратил 500','Добавь идею в проект Неизвестный: x','абракадабра'])assert.equal(V.intent(t,ctx).type,'unclear',t);});
test('дневник: дословно между командами',()=>{
 const x='Начали. Ну вот  сегодня я эээ ходил в парк, запись там понравилась. Конец записи.';const d=V.dictation(x);assert.equal(d.text,'Ну вот  сегодня я эээ ходил в парк, запись там понравилась.');assert.ok(d.started&&d.closed);
 assert.equal(V.intent(x).type,'diary');assert.equal(V.dictation('запись без конца').closed,false);assert.equal(V.dictation('Записывать лень').text,'Записывать лень');
});
