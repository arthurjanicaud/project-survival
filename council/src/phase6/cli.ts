import {parseArgs} from 'node:util';
import {readFileSync,writeFileSync,mkdirSync,renameSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Phase6Repository} from './repository';
import {evaluateFrame} from './orchestration';
import {publishLocal,Phase6Runtime,checkpoint,restoreCheckpoint} from './runtime';
import {collectResearch} from './collector';
import {reconcile} from './reporting';
import {Phase6Azure} from './azure';
export async function main(){
 const {values}=parseArgs({options:{command:{type:'string',default:'status'},db:{type:'string'},experiment:{type:'string',default:'survival-006-research'},input:{type:'string'},output:{type:'string'},budget:{type:'string'},council:{type:'boolean',default:false},fixture:{type:'boolean',default:false}}});
 if(!values.db)throw Error('EXPLICIT_PHASE6_DATABASE_REQUIRED');
 if(!['initialize','evaluate','collect','verify','backup','restore','status'].includes(values.command!))throw Error('NO_START_COMMAND_IN_DEVELOPMENT');
 if(values.command==='restore'){if(!values.input)throw Error('BACKUP_INPUT_REQUIRED');const key=process.env.COUNCIL_STATE_KEY||'';if(!/^[a-f0-9]{64}$/i.test(key))throw Error('STATE_KEY_REQUIRED');restoreCheckpoint(values.input,resolve(values.db),values.experiment!,Buffer.from(key,'hex'));return;}
 const repo=new Phase6Repository(resolve(values.db));try{
  let failure:unknown=null;
  const options={azure:values.budget?new Phase6Azure(repo,{endpoint:process.env.AZURE_OPENAI_ENDPOINT,key:process.env.AZURE_OPENAI_API_KEY,budget:JSON.parse(readFileSync(values.budget,'utf8'))}):undefined,council:values.council};
  if(values.command==='initialize')repo.initialize(values.experiment!,values.fixture?'FIXTURE':'RESEARCH');
  if(values.command==='evaluate'){
   if(!values.input)throw Error('INPUT_REQUIRED');const input=JSON.parse(readFileSync(values.input,'utf8'));
   const e=repo.experiment(values.experiment!);if(values.fixture&&e.mode==='FIXTURE')repo.seedFixture(e.id,'1',input.cutoff);
   console.log(JSON.stringify(await evaluateFrame(repo,e.id,input,options)));
  }
  if(values.command==='collect'){
   const runtime=new Phase6Runtime(repo,values.experiment!),slot=new Date(Math.floor(Date.now()/600000)*600000).toISOString();
   try{await runtime.cycle(slot,async()=>{const result=await collectResearch(repo,values.experiment!,fetch,options);console.log(JSON.stringify(result));if(!result.complete)throw Error('INCOMPLETE_PROVIDER_CYCLE');});}catch(error){failure=error;}
  }
  if(values.command==='verify'){const result=reconcile(repo,values.experiment!);console.log(JSON.stringify(result));if(!result.ok)throw Error('RECONCILIATION_FAILED');}
  if(values.command==='backup'){if(!values.output)throw Error('BACKUP_OUTPUT_REQUIRED');const key=process.env.COUNCIL_STATE_KEY||'';if(!/^[a-f0-9]{64}$/i.test(key))throw Error('STATE_KEY_REQUIRED');console.log(JSON.stringify(checkpoint(repo,values.experiment!,resolve(values.db),resolve(values.output),Buffer.from(key,'hex'))));return;}
  const snapshot=values.output?publishLocal(repo,values.experiment!,resolve(values.output)):repo.snapshot(values.experiment!);
  console.log(JSON.stringify({experiment:snapshot.experiment.id,status:snapshot.experiment.status,mode:snapshot.experiment.mode,main_ready:false,portfolios:snapshot.portfolios.length}));
  if(failure)throw failure;
 }finally{repo.close();}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(e=>{console.error(String(e));process.exitCode=1;});
