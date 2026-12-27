import json,time
from rapidocr import RapidOCR,LangRec,OCRVersion,ModelType
T=json.load(open('truth.json'))
for nm,lang,ver in [('Paddle v5 eslav',LangRec.ESLAV,OCRVersion.PPOCRV5),('Paddle v5 cyrillic',LangRec.CYRILLIC,OCRVersion.PPOCRV5)]:
    try:
        o=RapidOCR(params={'Rec.lang_type':lang,'Rec.ocr_version':ver,'Rec.model_type':ModelType.MOBILE,'Global.log_level':'error'});r=[];t0=time.time()
        for t in T:
            x=o(t['f']);rows=[]
            for b,s in zip(x.boxes if x.boxes is not None else [],x.txts or []): rows.append((float(b[:,1].mean()),float(b[:,0].min()),float(b[:,1].max()-b[:,1].min()),s))
            rows.sort();L=[]
            for y,xx,h,s in rows:
                if L and abs(L[-1][0]-y)<h*.5: L[-1][1].append((xx,s))
                else: L.append([y,[(xx,s)]])
            r.append('\n'.join(' '.join(s for _,s in sorted(l[1])) for l in L))
        json.dump(dict(name=nm,ms=(time.time()-t0)/len(T)*1000,res=r),open('out_'+nm.replace(' ','_')+'.json','w'),ensure_ascii=False);print(nm,int((time.time()-t0)/len(T)*1000),'мс/чек')
    except Exception as e: print(nm,'ОШИБКА',str(e)[:300])
