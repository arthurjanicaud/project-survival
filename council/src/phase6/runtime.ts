import {randomUUID} from 'node:crypto';
import {mkdirSync,writeFileSync,renameSync,readFileSync,existsSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {Phase6Repository} from './repository';
import {snapshot,seal,open,sha} from '../node/persistence';
import {enrichSnapshot,reconcile} from './reporting';
export class Phase6Runtime{
 constructor(readonly repo:Phase6Repository,readonly experiment:string){}
 enqueue(domain:string,kind:string,payload:unknown,key:string,at=new Date().toISOString()){
  this.repo.run("INSERT OR IGNORE INTO p6_jobs VALUES(?,?,?,?,?,'READY',0,?,NULL,NULL)",key,this.experiment,domain,kind,JSON.stringify(payload),at);
 }
 claim(at=new Date().toISOString(),options:{excludeDomains?:string[];suffix?:string}={}){
  return this.repo.atomic(()=>{this.repo.run("UPDATE p6_jobs SET status='READY',lease_until=NULL WHERE status='RUNNING' AND lease_until<?",at);
   // Least recently served domain first: an abundant sport cannot starve the others.
   const excluded=options.excludeDomains||[],filters=(options.suffix?' AND substr(j.id,-?)=?':'')+(excluded.length?' AND j.domain NOT IN ('+excluded.map(()=>'?').join(',')+')':''),args=[this.experiment,at,...(options.suffix?[options.suffix.length,options.suffix]:[]),...excluded];
   const row=this.repo.one("SELECT j.* FROM p6_jobs j WHERE j.experiment=? AND j.status='READY' AND j.available_at<=?"+filters+" ORDER BY (SELECT COUNT(*) FROM p6_jobs p WHERE p.experiment=j.experiment AND p.domain=j.domain AND p.status='COMPLETE'),j.available_at,j.id LIMIT 1",...args);
   if(!row)return null;const lease=new Date(Date.parse(at)+120000).toISOString();this.repo.run("UPDATE p6_jobs SET status='RUNNING',attempts=attempts+1,lease_until=? WHERE id=?",lease,row.id);return {...row,attempts:row.attempts+1,payload:JSON.parse(row.payload)};
  });
 }
 async process(handler:(job:any)=>Promise<void>,limit=20,options:{onePerDomain?:boolean;suffix?:string}={}){let processed=0;const served:string[]=[];while(processed<limit){const job=this.claim(new Date().toISOString(),{suffix:options.suffix,excludeDomains:options.onePerDomain?served:[]});if(!job)break;served.push(job.domain);const renewal=setInterval(()=>{this.repo.run("UPDATE p6_jobs SET lease_until=? WHERE id=? AND status='RUNNING'",new Date(Date.now()+120000).toISOString(),job.id);this.heartbeat();},30000);try{await handler(job);this.repo.run("UPDATE p6_jobs SET status='COMPLETE',lease_until=NULL WHERE id=?",job.id);}catch(error){const retry=job.attempts<3;this.repo.run('UPDATE p6_jobs SET status=?,available_at=?,lease_until=NULL,error=? WHERE id=?',retry?'READY':'FAILED',new Date(Date.now()+Math.min(300000,1000*2**job.attempts)).toISOString(),String(error).slice(0,200),job.id);}finally{clearInterval(renewal);}processed++;this.heartbeat();}return processed;}
 heartbeat(){this.repo.run('INSERT INTO p6_meta VALUES(?,?) ON CONFLICT(key) DO UPDATE SET payload=excluded.payload','heartbeat',JSON.stringify({at:new Date().toISOString(),pid:process.pid}));}
 async cycle(expected:string,handler:()=>Promise<void>){const id=this.experiment+':'+expected,owner=randomUUID();
  const prior=this.repo.one('SELECT * FROM p6_cycles WHERE id=?',id);if(prior?.status==='COMPLETE')return {duplicate:true};
  // SQLite serializes the lease acquisition; a stale writer is reclaimed only after expiry.
  this.repo.atomic(()=>{const key='cycle-lease',row=this.repo.one('SELECT payload FROM p6_meta WHERE key=?',key),lease=row&&JSON.parse(row.payload);if(lease&&Date.parse(lease.until)>Date.now())throw Error('CYCLE_CONCURRENT');this.repo.run('INSERT INTO p6_meta VALUES(?,?) ON CONFLICT(key) DO UPDATE SET payload=excluded.payload',key,JSON.stringify({owner,until:new Date(Date.now()+180000).toISOString()}));this.repo.run("INSERT INTO p6_cycles VALUES(?,?,?,NULL,'RUNNING',NULL) ON CONFLICT(id) DO UPDATE SET status='RUNNING',started_at=excluded.started_at,completed_at=NULL",id,expected,new Date().toISOString());});
  const renewal=setInterval(()=>{const row=this.repo.one("SELECT payload FROM p6_meta WHERE key='cycle-lease'");if(row&&JSON.parse(row.payload).owner===owner)this.repo.run("UPDATE p6_meta SET payload=? WHERE key='cycle-lease'",JSON.stringify({owner,until:new Date(Date.now()+180000).toISOString()}));this.heartbeat();},30000);
  try{await handler();const check=reconcile(this.repo,this.experiment);if(!check.ok)throw Error('RECONCILIATION_FAILED');this.repo.run("UPDATE p6_cycles SET status='COMPLETE',completed_at=? WHERE id=?",new Date().toISOString(),id);return {complete:true};}
  catch(error){this.repo.run("UPDATE p6_cycles SET status='FAILED',completed_at=?,cause=? WHERE id=?",new Date().toISOString(),String(error).slice(0,200),id);throw error;}
  finally{clearInterval(renewal);const lease=this.repo.one("SELECT payload FROM p6_meta WHERE key='cycle-lease'");if(lease&&JSON.parse(lease.payload).owner===owner)this.repo.run("DELETE FROM p6_meta WHERE key='cycle-lease'");this.heartbeat();}
 }
}
/** Durable verified local backup. Publishing must commit its manifest only after upload. */
export function checkpoint(repo:Phase6Repository,experiment:string,dbPath:string,destination:string,key:Buffer){
 const check=reconcile(repo,experiment);if(!check.ok)throw Error('RECONCILIATION_FAILED');
 const bytes=snapshot(repo.db,dbPath),encrypted=seal(bytes,'phase6:'+experiment,key);if(encrypted.length>50*1024*1024)throw Error('CHECKPOINT_SIZE_BUDGET');
 const plain=open(encrypted,'phase6:'+experiment,key);if(sha(plain)!==sha(bytes))throw Error('CHECKPOINT_ROUNDTRIP_FAILED');
 mkdirSync(dirname(resolve(destination)),{recursive:true});writeFileSync(destination+'.tmp',encrypted);renameSync(destination+'.tmp',destination);
 const manifest={scope:'phase6:'+experiment,sha256:sha(encrypted),plain_sha256:sha(bytes),bytes:encrypted.length,at:new Date().toISOString(),experiment,accounting:check};writeFileSync(destination+'.manifest.json.tmp',JSON.stringify(manifest));renameSync(destination+'.manifest.json.tmp',destination+'.manifest.json');return manifest;
}
export function restoreCheckpoint(source:string,destination:string,experiment:string,key:Buffer){
 if(existsSync(destination)||existsSync(destination+'-wal'))throw Error('RESTORE_REQUIRES_NEW_CLOSED_DATABASE');const manifest=JSON.parse(readFileSync(source+'.manifest.json','utf8')),bytes=readFileSync(source);if(manifest.scope!=='phase6:'+experiment||sha(bytes)!==manifest.sha256)throw Error('CHECKPOINT_HASH_MISMATCH');const plain=open(bytes,manifest.scope,key);if(sha(plain)!==manifest.plain_sha256)throw Error('CHECKPOINT_HASH_MISMATCH');
 mkdirSync(dirname(resolve(destination)),{recursive:true});writeFileSync(destination+'.tmp',plain);const probe=new DatabaseSync(destination+'.tmp');try{if(probe.prepare('PRAGMA integrity_check').get()!.integrity_check!=='ok')throw Error('SQLITE_INTEGRITY_FAILED');}finally{probe.close();}renameSync(destination+'.tmp',destination);
}
export function publishLocal(repo:Phase6Repository,experiment:string,path:string){const value=enrichSnapshot(repo,experiment);mkdirSync(dirname(resolve(path)),{recursive:true});writeFileSync(path+'.tmp',JSON.stringify(value));renameSync(path+'.tmp',path);return value;}
