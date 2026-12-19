import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
export const random = () => crypto.randomBytes(32).toString('base64url');
export const digest = s => crypto.createHash('sha256').update(String(s)).digest('hex');
export const same = (a,b) => crypto.timingSafeEqual(Buffer.from(digest(a)),Buffer.from(digest(b)));
export class Store {
  constructor(file,key) {
    if(!/^[a-f0-9]{64}$/i.test(key)) throw Error('ILIFE_ENCRYPTION_KEY: требуется 32 байта в hex');
    this.file=file; this.key=Buffer.from(key,'hex');
    this.state={enabled:false, grants:{}, clients:{}, codes:{}, tokens:{}, refresh:{}, pending:{}, queue:{}, projection:{}, syncedAt:null, audit:[]};
    if(fs.existsSync(file)) {
      const x=JSON.parse(fs.readFileSync(file,'utf8')); const decipher=crypto.createDecipheriv('aes-256-gcm',this.key,Buffer.from(x.iv,'hex')); decipher.setAuthTag(Buffer.from(x.tag,'hex'));
      this.state=JSON.parse(Buffer.concat([decipher.update(Buffer.from(x.data,'base64')),decipher.final()]).toString());
    }
  }
  update(fn) {
    const next=structuredClone(this.state); const result=fn(next); const iv=crypto.randomBytes(12); const cipher=crypto.createCipheriv('aes-256-gcm',this.key,iv);
    const data=Buffer.concat([cipher.update(JSON.stringify(next)),cipher.final()]); const body=JSON.stringify({iv:iv.toString('hex'),tag:cipher.getAuthTag().toString('hex'),data:data.toString('base64')});
    fs.mkdirSync(path.dirname(this.file),{recursive:true,mode:0o700}); const tmp=this.file+'.tmp'; fs.writeFileSync(tmp,body,{mode:0o600}); fs.renameSync(tmp,this.file); this.state=next; return result;
  }
}
