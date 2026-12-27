// Вымышленные записи для проверки моста настоящим ChatGPT. Ничего личного здесь нет и быть не должно.
const D=n=>new Date(Date.now()+18e6+n*864e5).toISOString().slice(0,10);
export const make=()=>{const t=(i,type,n,sum,category,shop,items)=>({id:'demo-tx'+i,kind:'finance_tx',type,date:D(n),time:'12:00',amountMinor:sum,currency:'KZT',category,shop,note:'',accountId:'demo-card',updatedAt:1000+i,...(items?{items}:{})}),it=(name,productId,p,q=1000)=>({name,productId,qtyMilli:q,unit:'шт',priceMinor:p,totalMinor:p*q/1000});
 return {diary:[{id:'dy'+D(-1),date:D(-1),text:'ДЕМО. Проверял мост, погода ясная.',html:'<p>ДЕМО. Проверял мост, погода ясная.</p>'}],
 meds:[{id:'demo-plan',kind:'plan',drug:'ДЕМО Витамин',dose:'1 капсула',times:['09:00'],from:D(-30),mode:'daily',taken:{}},{id:'demo-rx',kind:'rx',type:'recipe',date:D(-3),title:'ДЕМО документ врача',note:'Этот текст ChatGPT видеть не должен, пока health2 выключена. Контрольное слово: ЛАНДЫШ'}],
 dayplan:[{id:'demo-task',kind:'task',text:'ДЕМО Купить лампу',mode:'once',date:D(0),from:D(0),to:D(0),times:[],wd:[],every:2,done:{}}],todos:[{id:'demo-buy',text:'ДЕМО Молоко',done:false}],movies:[],scripts:[],dnd:[],
 ideas:[{id:'demo-idea',text:'ДЕМО Идея: полка из дуба',project:'Дом',createdAt:Date.now(),files:[]}],ideaProjects:['Дом','iLife'],
 extra:[{id:'demo-card',kind:'fin_account',name:'ДЕМО Карта',type:'card',openingMinor:50000000},{id:'demo-rice',kind:'fin_product',name:'ДЕМО Рис 1 кг',packQ:1000,packU:'кг',aliases:[]},
  t(1,'income',-20,30000000,'Зарплата',''),t(2,'expense',-15,84000,'Продукты','ДЕМО Магазин',[it('ДЕМО Рис 1 кг','demo-rice',84000)]),t(3,'expense',-2,90000,'Продукты','ДЕМО Магазин',[it('ДЕМО Рис 1 кг','demo-rice',90000)]),t(4,'refund',-1,10000,'Продукты','ДЕМО Магазин'),
  {id:'demo-sub',kind:'fin_sub',name:'ДЕМО Музыка',amountMinor:199000,currency:'KZT',period:'month',next:D(3),status:'active',remind:1},{id:'demo-hb',kind:'habit',name:'ДЕМО Зарядка',createdAt:1}]};};
