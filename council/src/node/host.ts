import {createServer} from 'node:http';
import {timingSafeEqual,createHash,randomUUID} from 'node:crypto';
import {existsSync,readFileSync,mkdirSync,writeFileSync,rmSync,renameSync,openSync,closeSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {parseEnv} from 'node:util';
import {fileURLToPath} from 'node:url';
import {storage} from './storage';
import {stages,persist} from './persistence';
import {ids,engineStage,newScopes} from './scopes';
import {beginSmoke,smokeStep,startOfficial,finalReport} from './launch';
import {ReformRuntime} from '../reform/runtime';
import type {Env} from '../domain';
const root=resolve(fileURLToPath(new URL('../../..',import.meta.url)));
if(existsSync(join(root,'.env'))){const local=parseEnv(readFileSync(join(root,'.env'),'utf8'));for(const [k,v] of Object.entries(local))if(process.env[k]===undefined)process.env[k]=v;}
const sleep=(n:number)=>new Promise(r=>setTimeout(r,n));
type HostOptions={dataDir:string;stateDir?:string;port?:number;seconds?:number;publish?:boolean};
export async function host(options:HostOptions){
 const dir=resolve(options.dataDir);mkdirSync(dir,{recursive:true});const lock=join(dir,'host.lock'),fd=openSync(lock,'wx');
 const runner_id=process.env.COUNCIL_RUNNER_ID||randomUUID(),path=join(dir,'runner-status.json');
 const receipt=(status:string)=>{writeFileSync(path+'.tmp',JSON.stringify({runner_id,status,at:new Date().toISOString(),published:!!options.publish}));renameSync(path+'.tmp',path);};
 try{receipt('INITIALIZING');return await runHost(options,receipt);}catch(error){receipt('FAILED');throw error;}
 finally{closeSync(fd);rmSync(lock,{force:true});}
}
async function runHost(options:HostOptions,receipt:(status:string)=>void){
 const dir=resolve(options.dataDir);mkdirSync(dir,{recursive:true});
 // O_EXCL protects against two local processes. Hosted runs are also serialized by workflow concurrency.

 const dbs:Record<string,ReturnType<typeof storage>&{path:string;readonly?:boolean}>={},runtimes:Record<string,ReformRuntime>={};let closing=false,publicationError:unknown=null,lastPublish=0,chain=Promise.resolve(),adminBusy=false;
 const configured:Partial<Env>={STORAGE_BACKEND:'github-sqlite',REFORM_ACTIVE_MODE:'true',REFORM_IMPROVEMENTS:'true',REFORM_FULL_ID:'survival-004-active',REFORM_SHADOW_ID:'survival-004-shadow',REFORM_PILOT_ID:'survival-005-actions-pilot',EXPERIMENT_ID:'survival-004-active',AZURE_DEPLOYMENT:process.env.COUNCIL_AZURE_DEPLOYMENT||process.env.AZURE_OPENAI_DEPLOYMENT_PHASE3||'gpt-6.1-sol-3',AZURE_ENDPOINT:process.env.AZURE_OPENAI_ENDPOINT,AZURE_KEY:process.env.COUNCIL_NO_LLM==='true'?undefined:process.env.AZURE_OPENAI_API_KEY,PUBLIC_ORIGIN:'https://project-survival.pages.dev',NTFY_DELIVERY:'github-relay',NTFY_TOPIC:process.env.COUNCIL_NTFY_TOPIC,CF_VERSION_METADATA:{id:process.env.COUNCIL_CODE_VERSION?'github-sqlite:'+process.env.COUNCIL_CODE_VERSION+':'+(process.env.COUNCIL_AZURE_DEPLOYMENT||process.env.AZURE_OPENAI_DEPLOYMENT_PHASE3||'gpt-6.1-sol-3'):process.env.GITHUB_SHA||'github-node-local'}};
 try{
 for(const stage of stages){const path=join(dir,stage+'.sqlite');if(!existsSync(path)&&newScopes.includes(stage as any)&&process.env.COUNCIL_ALLOW_NEW_SCOPES!=='true')throw Error('NEW_SCOPE_REQUIRES_EXPLICIT_INITIALIZATION');const s=storage(path);dbs[stage]={...s,path};let alarm:number|null=null;
  const ctx={storage:{sql:s.sql,transactionSync:s.atomic,getAlarm:async()=>alarm,setAlarm:async(n:number)=>{alarm=n;},deleteAlarm:async()=>{alarm=null;}},waitUntil:(p:Promise<unknown>)=>p.catch(e=>console.error(String(e)))} as unknown as DurableObjectState;
  const local={...configured} as Env;if(newScopes.includes(stage as any)){local.REFORM_FULL_ID=ids[stage];local.PUBLIC_PHASE='5';local.PUBLIC_STAGE=stage;}
  const runtime=new ReformRuntime(ctx,local);runtime.initialize();const run=runtime.engine.run();dbs[stage].readonly=!!run&&(run.status==='FINISHED'||!!run.stopped_at);
  if(run){if(run.stage!==engineStage(stage)||newScopes.includes(stage as any)&&run.id!==ids[stage])throw Error('STATE_STAGE_MISMATCH');(local as any)['REFORM_'+engineStage(stage)+'_ID']=run.id;}
  runtimes[stage]=runtime;
 }
 const ns={idFromName:(id:string)=>id,get:(id:string)=>({fetch:(r:Request)=>{const target=Object.values(runtimes).find(x=>x.engine.run()?.id===id);if(!target)throw Error('LOCAL_PEER_NOT_FOUND');return target.fetch(r);}})};
 for(const rt of Object.values(runtimes))rt.env.REFORM=ns as any;
 for(const stage of stages){const rt=runtimes[stage];rt.repo.run("DELETE FROM meta WHERE key='r4:backup_lock'");rt.repo.set('runtime:backend','github-sqlite');if(!dbs[stage].readonly)rt.repo.set('r4:research_pacing',{mode:'NORMAL',backend:'github-sqlite',at:new Date().toISOString()});await rt.engine.prepare((rt.env as any)['REFORM_'+engineStage(stage)+'_ID'],engineStage(stage));}
 function clean(value:any){let text=JSON.stringify(value);for(const [name,v]of Object.entries(process.env)){if(typeof v==='string'&&v.length>=8&&/(?:_KEY|TOKEN|PASSWORD|SECRET|DATABASE_URL|NTFY_TOPIC)$/.test(name))text=text.replaceAll(JSON.stringify(v).slice(1,-1),'[REDACTED]');}return JSON.parse(text);}

 const archivedFiles:Record<string,Record<string,unknown>>={};
 function publicFiles(){const out:Record<string,unknown>={};for(const stage of stages){const rt=runtimes[stage],prefix='data/'+stage+'/';if(archivedFiles[stage]){Object.assign(out,archivedFiles[stage]);continue;}const state={...rt.engine.summary(),generated_at:new Date().toISOString(),transport:{scope:stage,backend:'github-actions',delivery:'published-snapshots',poll_seconds:15,continuous_connection:false}};out[prefix+'state.json']=clean(state);out[prefix+'events.json']=clean({events:rt.repo.rows('SELECT * FROM events ORDER BY seq DESC LIMIT 500').reverse().map(e=>({...e,details:JSON.parse(e.details)})),scope:'latest 500 events; complete meeting replays and encrypted archive retain history'});const meetings=rt.repo.rows('SELECT id FROM r4_agendas ORDER BY at');out[prefix+'meetings.json']=meetings;
   if(rt.repo.get('report:final'))out[prefix+'report.json']=clean(rt.repo.get('report:final'));
   for(const m of meetings)out[prefix+'meeting-'+createHash('sha256').update(m.id).digest('hex')+'.json']=clean({meeting:rt.engine.meetingRow(m.id),events:rt.repo.events(0,m.id,100000)});
   for(const d of rt.repo.rows('SELECT id,payload FROM r4_evidence'))out[prefix+'document-'+createHash('sha256').update(d.id).digest('hex')+'.json']=clean(JSON.parse(d.payload));
   if(rt.engine.run().status==='FINISHED'||rt.engine.run().stopped_at)archivedFiles[stage]=Object.fromEntries(Object.entries(out).filter(([k])=>k.startsWith(prefix)));
  }return out;}
 async function checkpoint(force=false){if(!options.publish||(!force&&Date.now()-lastPublish<30000))return;chain=chain.then(async()=>{if(!force&&Date.now()-lastPublish<30000)return;await persist(options.stateDir!,dbs,publicFiles());lastPublish=Date.now();});try{await chain;}catch(e){publicationError=e;closing=true;throw e;}}
 function authorized(value:string|undefined){const expected='Bearer '+(process.env.COUNCIL_ADMIN_TOKEN||'');return !!process.env.COUNCIL_ADMIN_TOKEN&&!!value&&Buffer.byteLength(value)===Buffer.byteLength(expected)&&timingSafeEqual(Buffer.from(value),Buffer.from(expected));}
 const server=createServer(async(req,res)=>{try{
  const u=new URL(req.url||'/','http://127.0.0.1'),stage=u.searchParams.get('stage')||'full';if(!stages.includes(stage as any)){res.writeHead(400).end();return;}
  if(!(req.method==='GET'&&u.pathname.startsWith('/api/'))&&!authorized(req.headers.authorization)){res.writeHead(401).end();return;}
  if(closing){res.writeHead(503).end();return;}
  const chunks:Buffer[]=[];let bytes=0;for await(const chunk of req){bytes+=chunk.length;if(bytes>4500000)throw Error('BODY_TOO_LARGE');chunks.push(chunk);}
  const headers=new Headers({'x-reform-stage':engineStage(stage).toLowerCase(),'content-type':'application/json'});const request=new Request(u,{method:req.method,headers,body:chunks.length?Buffer.concat(chunks):undefined});let r:Response;
  if(u.pathname==='/admin/start'){
   if(req.method!=='POST'||process.env.COUNCIL_ACTION!=='start'||stage!=='active'){res.writeHead(403).end(JSON.stringify({error:'EXPLICIT_LAUNCH_WORKFLOW_REQUIRED'}));return;}
   if(Object.values(runtimes).some(rt=>rt.processing)){res.writeHead(409).end();return;}adminBusy=true;try{const body:any=await request.json();r=Response.json(await startOfficial(runtimes.active,runtimes.smoke,body.confirm));await checkpoint(true);}finally{adminBusy=false;}
  }
  else if(u.pathname==='/admin/smoke'){
   if(req.method!=='POST'||process.env.COUNCIL_ACTION!=='smoke'||stage!=='smoke'){res.writeHead(403).end();return;}
   if(Object.values(runtimes).some(rt=>rt.processing)){res.writeHead(409).end();return;}adminBusy=true;try{r=Response.json(await beginSmoke(runtimes.smoke,runtimes.active));await checkpoint(true);}finally{adminBusy=false;}
  }
  else if(u.pathname==='/admin/stop-runner'&&req.method==='POST'){
   if(Object.values(runtimes).some(rt=>rt.processing)){res.writeHead(409).end();return;}closing=true;r=Response.json({stopping:true,competition_status_unchanged:true});
  }
  else if(u.pathname==='/admin/launch-health')r=Response.json({active:runtimes.active.engine.run(),smoke:runtimes.smoke.repo.get('smoke:report'),readiness:runtimes.active.engine.readiness(),final_report:runtimes.active.repo.get('report:final')});
  else if(u.pathname==='/api/health')r=Response.json({state:runtimes[stage].repo.state(),run:runtimes[stage].engine.run(),research_collector:runtimes[stage].repo.get('research_collector'),backend:'github-sqlite'});
  else if(u.pathname==='/admin/research-demands')r=Response.json({requests:[...new Map(Object.values(runtimes).filter(rt=>rt.engine.run().status!=='FINISHED'&&!rt.engine.run().stopped_at).flatMap(rt=>rt.repo.sourceDemands()).map(x=>[x.url,x])).values()]});
  else if(u.pathname==='/admin/research'&&req.method==='POST'){for(const [s,rt] of Object.entries(runtimes)){if(dbs[s].readonly)continue;const copy=request.clone();copy.headers.set('x-reform-stage',engineStage(s).toLowerCase());const x=await rt.fetch(copy);if(!x.ok)throw Error('RESEARCH_IMPORT_FAILED');}r=Response.json({stored:true});}
  else if(u.pathname==='/admin/notification-outbox'){const notifications:any[]=[];for(const [s,rt]of Object.entries(runtimes)){if(dbs[s].readonly)continue;const r=await rt.fetch(new Request('http://localhost/admin/notification-outbox',{headers:{'x-reform-stage':engineStage(s).toLowerCase()}}));notifications.push(...(await r.json() as any).notifications.map((n:any)=>({...n,stage:s})));}r=Response.json({topic:process.env.COUNCIL_NTFY_TOPIC,notifications});}
  else r=await runtimes[stage].fetch(request);
  res.writeHead(r.status,{'content-type':'application/json','cache-control':'no-store'});res.end(await r.text());
 }catch(e){res.writeHead(500,{'content-type':'application/json'}).end(JSON.stringify({error:String(e)}));}});
 await new Promise<void>((r,reject)=>{server.once('error',reject);server.listen(options.port||8790,'127.0.0.1',()=>{server.removeListener('error',reject);r();});});console.log(JSON.stringify({host:'github-sqlite',port:options.port||8790,started_competition:false}));receipt('RUNNING');
 const until=Date.now()+(options.seconds??240)*1000;
 try{await checkpoint(true);while(!closing&&Date.now()<until){if(adminBusy){await sleep(200);continue;}let work=false;for(const stage of stages){if(closing||Date.now()>=until)break;const rt=runtimes[stage];if(dbs[stage].readonly)continue;rt.engine.tick();const next=rt.repo.nextJobAt();if(rt.engine.run().status!=='FINISHED'&&!rt.engine.run().stopped_at&&next&&Date.parse(next)<=Date.now()){work=true;await rt.alarm();await checkpoint();}}await smokeStep(runtimes.smoke);await finalReport(runtimes.active);if(!work)await sleep(1000);}if(publicationError)throw publicationError;receipt('DRAINING');writeFileSync(join(dir,'validation.json'),JSON.stringify({at:new Date().toISOString(),readiness:runtimes[process.env.COUNCIL_PREFLIGHT_SCOPE||'pilot'].engine.readiness(),launch:{active:runtimes.active.engine.run(),smoke:runtimes.smoke.repo.get('smoke:report')},no_start:runtimes.active.engine.run().started_at===null,azure_disabled:process.env.COUNCIL_NO_LLM==='true'}));await checkpoint(true);receipt('CHECKPOINTED');}
 finally{closing=true;await new Promise<void>(r=>server.close(()=>r()));}
 }finally{for(const s of Object.values(dbs))s.db.close();}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))host({dataDir:process.env.COUNCIL_DATA_DIR||join(root,'data/actions'),stateDir:process.env.COUNCIL_STATE_DIR,seconds:Number(process.env.COUNCIL_RUN_SECONDS||240),publish:process.env.COUNCIL_PUBLISH==='true'}).catch(e=>{console.error(String(e));process.exitCode=1;});
