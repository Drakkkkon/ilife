const {createWorker}=require('tesseract.js'),fs=require('fs');
(async()=>{const truth=JSON.parse(fs.readFileSync('truth.json'));fs.mkdirSync('td',{recursive:true});
 const z=require('zlib');for(const[v,d]of[['best','4.0.0_best_int'],['full','4.0.0']])for(const l of['rus','kaz']){fs.mkdirSync('td/'+v,{recursive:true});fs.copyFileSync(`node_modules/@tesseract.js-data/${l}/${d}/${l}.traineddata.gz`,`td/${v}/${l}.traineddata.gz`);}
 for(const[name,langs,v]of[['tess rus','rus','best'],['tess rus+kaz','rus+kaz','best'],['tess rus+kaz (большая)','rus+kaz','full']]){
  const w=await createWorker(langs,1,{langPath:'td/'+v,cachePath:'td/'+v+'/c',cacheMethod:'none'});await w.setParameters({tessedit_pageseg_mode:'6',preserve_interword_spaces:'1'});
  const t0=Date.now(),res=[];for(const t of truth)res.push((await w.recognize(t.f)).data.text);await w.terminate();
  fs.writeFileSync('out_'+name.replace(/\W+/g,'_')+Buffer.from(name).toString('hex').slice(-6)+'.json',JSON.stringify({name,ms:(Date.now()-t0)/truth.length,res}));console.log(name,((Date.now()-t0)/truth.length|0)+' мс/чек');}
})();
