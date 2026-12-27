// Чеки из gen.py через распознавание самого приложения (в браузере, без интернета): node app.cjs <папка с truth.json>
const fs=require('fs'),path=require('path'),D=path.resolve(process.argv[2]||'.'),T=JSON.parse(fs.readFileSync(D+'/truth.json')),res=[];
require('../ui-test/shot.cjs')(async open=>{const p=await open({width:1200,height:800});p.setDefaultTimeout(120000);const t0=Date.now();
 for(const t of T)res.push(await p.evaluate(async b=>{const r=await ILOcr.read(b64ToBlob(b,"image/jpeg"));return {text:r.text,receipt:r.receipt}},fs.readFileSync(D+'/'+t.f).toString('base64')));
 fs.writeFileSync(D+'/out_app.json',JSON.stringify({name:'приложение',ms:(Date.now()-t0)/T.length,res}));console.log(p.errs)});
