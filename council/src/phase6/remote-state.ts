import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {github,git,seal,open,sha,snapshot} from '../node/persistence';
import {Phase6Repository} from './repository';
import {enrichSnapshot,reconcile} from './reporting';
const Hash=z.string().regex(/^[a-f0-9]{64}$/);
export const RemoteManifest=z.object({version:z.literal(1),experiment:z.string(),scope:z.string(),at:z.iso.datetime(),asset_id:z.number().int().positive(),sha256:Hash,plain_sha256:Hash,bytes:z.number().int().positive().max(50*1024*1024)}).strict();
export type Manifest=z.infer<typeof RemoteManifest>;
/** Restore bytes are authenticated before any SQLite file is created. */
export function decodeRemote(manifest:unknown,encrypted:Buffer,experiment:string,key:Buffer){
 const m=RemoteManifest.parse(manifest);if(m.experiment!==experiment||m.scope!=='phase6:'+experiment||m.bytes!==encrypted.length||sha(encrypted)!==m.sha256)throw Error('REMOTE_CHECKPOINT_MISMATCH');
 const plain=open(encrypted,m.scope,key);if(sha(plain)!==m.plain_sha256||plain.subarray(0,16).toString()!=='SQLite format 3\0')throw Error('REMOTE_SQLITE_MISMATCH');return plain;
}
export async function restoreRemote(checkout:string,path:string,experiment:string,key:Buffer,transport:typeof fetch=fetch){
 if(existsSync(path)||existsSync(path+'-wal'))throw Error('RESTORE_REQUIRES_NEW_CLOSED_DATABASE');
 const m=RemoteManifest.parse(JSON.parse(readFileSync(join(checkout,'phase6-manifest.json'),'utf8')));
 const token=process.env.GH_TOKEN;if(!token)throw Error('GH_TOKEN_REQUIRED');
 const response=await transport('https://api.github.com/repos/'+process.env.GITHUB_REPOSITORY+'/releases/assets/'+m.asset_id,{headers:{Authorization:'Bearer '+token,Accept:'application/octet-stream'},signal:AbortSignal.timeout(60000)});if(!response.ok)throw Error('REMOTE_DOWNLOAD_HTTP_'+response.status);
 const plain=decodeRemote(m,Buffer.from(await response.arrayBuffer()),experiment,key);mkdirSync(dirname(path),{recursive:true});writeFileSync(path,plain,{flag:'wx'});
 const probe=new Phase6Repository(path);try{if(probe.one('PRAGMA integrity_check').integrity_check!=='ok'||!reconcile(probe,experiment).ok)throw Error('RESTORED_ACCOUNTING_FAILED');}finally{probe.close();}return m;
}
/** The Git commit is the publication point; upload failure cannot advance a manifest. */
export async function publishRemote(repo:Phase6Repository,experiment:string,path:string,checkout:string,key:Buffer){
 if(!reconcile(repo,experiment).ok)throw Error('RECONCILIATION_FAILED');if(repo.experiment(experiment).mode==='FIXTURE')throw Error('FIXTURE_PUBLICATION_FORBIDDEN');
 const plain=snapshot(repo.db,path),encrypted=seal(plain,'phase6:'+experiment,key);if(encrypted.length>50*1024*1024)throw Error('REMOTE_CHECKPOINT_SIZE_BUDGET');
 // Test the actual encrypted payload before upload, not a separately generated sample.
 const base={version:1 as const,experiment,scope:'phase6:'+experiment,at:new Date().toISOString(),sha256:sha(encrypted),plain_sha256:sha(plain),bytes:encrypted.length};decodeRemote({...base,asset_id:1},encrypted,experiment,key);
 let release:any;const findRelease=()=>github('/releases/tags/phase6-checkpoints?at='+Date.now());
 try{release=await findRelease();}catch(error){if(!String(error).includes('HTTP_404'))throw error;
  try{release=await github('/releases','POST',{tag_name:'phase6-checkpoints',name:'Phase 6 encrypted research state',body:'Authenticated encrypted state, isolated from phases 1–5. No official START.',prerelease:true});}
  catch(error){if(!String(error).includes('HTTP_422'))throw error;release=await findRelease();}
 }
 const asset=await github(release.upload_url.replace('{?name,label}','')+'?name=phase6-'+(repo.experiment(experiment).mode==='LIVE'?'live-':'')+randomUUID()+'.enc','POST',undefined,encrypted),manifest=RemoteManifest.parse({...base,asset_id:asset.id});
 const previousPath=join(checkout,'phase6-manifest.json');
 if(existsSync(previousPath)){
  const previous=JSON.parse(readFileSync(previousPath,'utf8'));
  if(previous.experiment!==experiment){
   if(previous.experiment!=='survival-006-research'||experiment!=='survival-006-live')throw Error('UNEXPECTED_ARCHIVE_TRANSITION');
   const archive=join(checkout,'data/phase6/archive',previous.experiment);mkdirSync(archive,{recursive:true});
   writeFileSync(join(archive,'manifest.json'),JSON.stringify(previous));
   writeFileSync(join(archive,'state.json'),readFileSync(join(checkout,'data/phase6/state.json')));
  }
 }
 const destination=join(checkout,'data/phase6/state.json');mkdirSync(dirname(destination),{recursive:true});writeFileSync(destination,JSON.stringify(enrichSnapshot(repo,experiment)));writeFileSync(join(checkout,'phase6-manifest.json'),JSON.stringify(manifest));
 git(checkout,['add','data/phase6','phase6-manifest.json']);git(checkout,['commit','-m','Phase 6 durable research checkpoint [skip ci]']);git(checkout,['push','origin','HEAD:refs/heads/phase6-state']);return manifest;
}

/** Called only after downloading and validating the newly uploaded checkpoint.
 * Retain the current file, three recent predecessors and one per day for a week. */
export async function pruneRemote(verified:Manifest){
 const release=await github('/releases/tags/phase6-checkpoints?at='+Date.now());const assets:any[]=[];
 for(let page=1;page<=10;page++){const batch=await github('/releases/'+release.id+'/assets?per_page=100&page='+page+'&at='+Date.now());assets.push(...batch);if(batch.length<100)break;}
 const pattern=verified.experiment==='survival-006-live'?/^phase6-live-[a-f0-9-]+\.enc$/:/^phase6-[a-f0-9-]+\.enc$/;
 const backups=assets.filter(a=>pattern.test(a.name)).sort((a,b)=>b.id-a.id),keep=new Set<number>([verified.asset_id,...backups.slice(0,4).map(a=>a.id)]),days=new Set<string>();
 for(const a of backups){const day=a.created_at?.slice(0,10);if(day&&!days.has(day)&&Date.now()-Date.parse(a.created_at)<7*86400000){days.add(day);keep.add(a.id);}}
 let removed=0;for(const old of backups)if(!keep.has(old.id)){await github('/releases/assets/'+old.id,'DELETE');removed++;}return {retained:backups.length-removed,removed};
}
