# Искусственные чеки: выдуманные магазины и товары
import random,json,os,cv2,numpy as np
from PIL import Image,ImageDraw,ImageFont
random.seed(7);np.random.seed(7);os.makedirs('img',exist_ok=True)
F=['/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf','/usr/share/fonts/truetype/liberation/LiberationMono-Bold.ttf']
RU=[('Молоко Луговое 3,2% 1 л','шт'),('Хлеб Бородинский 400 г','шт'),('Сыр Голландский','кг'),('Яблоки красные','кг'),('Гречка ядрица 900 г','шт'),('Масло сливочное 200 г','шт'),('Средство для посуды 500 мл','шт'),('Кефир 2,5% 900 мл','шт'),('Рис длиннозерный 800 г','шт'),('Бумага туалетная 4 рул','шт'),('Картофель','кг'),('Чай черный 100 пак','шт')]
KZ=[('Сүт 3,2% 1 л','шт'),('Нан ақ 500 г','шт'),('Ірімшік','кг'),('Қызыл алма','кг'),('Қарақұмық 900 г','шт'),('Сары май 200 г','шт'),('Айран 900 мл','шт'),('Күріш 800 г','шт')]
f=lambda n:f'{n/100:,.2f}'.replace(',',' ').replace('.',',')
out=[]
for k in range(30):
    kz=k%3==2;pool=KZ+RU[:4] if kz else RU;its=random.sample(pool,random.randint(3,8));w=40
    d=(random.randint(1,28),random.randint(1,12),2026);tm=(random.randint(8,22),random.randint(0,59),random.randint(0,59))
    L=['ТОО "ПРИМЕР МАРКЕТ"' if not kz else 'ЖШС "МЫСАЛ ДҮКЕН"','БИН 123456789012','г. Алматы, ул. Тестовая 1',f'Чек № {1000+k}','-'*w];T=[]
    s=0
    for i,(n,u) in enumerate(its):
        q=random.randint(1,4)*1000 if u=='шт' else random.randint(200,2500);p=random.randint(120,4800)*100;t=(p*q+500)//1000
        L.append(f'{i+1}. {n}');qs=str(q//1000) if u=='шт' else f'{q/1000:.3f}'.replace('.',',')
        L.append((f'   {qs}{" кг" if u=="кг" else ""} x {f(p)}').ljust(24)+('= '+f(t)).rjust(w-24))
        if random.random()<.2: dd=random.randint(10,60)*100; L.append('   Скидка'.ljust(24)+('-'+f(dd)).rjust(w-24)); t-=dd
        s+=t;T.append([n,q,t])
    L+=['-'*w,('ИТОГО:' if not kz else 'БАРЛЫҒЫ:').ljust(20)+f(s).rjust(w-20),'Банковская карта'.ljust(20)+f(s).rjust(w-20),f'{d[0]:02}.{d[1]:02}.{d[2]} {tm[0]:02}:{tm[1]:02}:{tm[2]:02}',f'ФП: {random.randint(10**9,10**10-1)}','Спасибо за покупку!' if not kz else 'Рахмет!']
    ft=ImageFont.truetype(F[k%2],30);im=Image.new('L',(w*18+70,len(L)*41+80),250);dr=ImageDraw.Draw(im)
    for i,l in enumerate(L): dr.text((35,40+i*41),l,font=ft,fill=random.randint(20,70))
    a=np.array(im);cond=['clean','photo','hard'][ (k//3)%3 ]
    if cond!='clean':
        h=cond=='hard';ang=random.uniform(-3,3)*(1.3 if h else .6);H,W=a.shape
        a=cv2.warpAffine(cv2.copyMakeBorder(a,60,60,60,60,cv2.BORDER_CONSTANT,value=150),cv2.getRotationMatrix2D((W/2+60,H/2+60),ang,1),(W+120,H+120),borderValue=150)
        H,W=a.shape;g=np.linspace(1,.55 if h else .75,W)[None,:]*np.linspace(1,.85,H)[:,None];b=a*g+np.random.normal(0,14 if h else 6,a.shape)
        a=np.clip(cv2.GaussianBlur(b,(0,0),1.5 if h else .8),0,255).astype('uint8')
        if h:a=cv2.resize(a,None,fx=.72,fy=.72,interpolation=cv2.INTER_AREA)
    fn=f'img/r{k:02}.jpg';cv2.imwrite(fn,a,[1,60 if cond=='hard' else 85])
    out.append(dict(f=fn,cond=cond,kz=kz,items=T,total=s,date=f'2026-{d[1]:02}-{d[0]:02}',time=f'{tm[0]:02}:{tm[1]:02}',text='\n'.join(L)))
json.dump(out,open('truth.json','w'),ensure_ascii=False)
