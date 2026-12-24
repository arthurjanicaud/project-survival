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
import {prepareCampaign,campaignReport} from './campaign';
import {Markets} from '../markets';
import type {Repository} from '../repository';
import {PublicDataStore,providerTransport} from './providers';
import {notifyLater,deliverNotifications} from './outbox';
import {buildPredictiveProof,methodDataset} from './proof';
import {startExperimental} from './launch';
import {execFileSync} from 'node:child_process';
import {registerProtocol,changeMethod} from './registry';
export async function main(){
 const {values}=parseArgs({options:{command:{type:'string',default:'status'},db:{type:'string'},experiment:{type:'string',default:'survival-006-research'},input:{type:'string'},output:{type:'string'},budget:{type:'string'},council:{type:'boolean',default:false},fixture:{type:'boolean',default:false}}});
 if(!values.db)throw Error('EXPLICIT_PHASE6_DATABASE_REQUIRED');
 if(!['initialize','start-experimental','prepare-validation','register-protocol','predictive-proof','approve-proof','evaluate','collect','verify','backup','restore','status'].includes(values.command!))throw Error('NO_START_COMMAND_IN_DEVELOPMENT');
 if(values.command==='restore'){if(!values.input)throw Error('BACKUP_INPUT_REQUIRED');const key=process.env.COUNCIL_STATE_KEY||'';if(!/^[a-f0-9]{64}$/i.test(key))throw Error('STATE_KEY_REQUIRED');restoreCheckpoint(values.input,resolve(values.db),values.experiment!,Buffer.from(key,'hex'));return;}
 const repo=new Phase6Repository(resolve(values.db));try{
  let failure:unknown=null;
  if(values.command==='start-experimental'){
   if(!values.input||!values.budget)throw Error('EXPLICIT_START_AND_BUDGET_REQUIRED');
   const owner=JSON.parse(readFileSync(values.input,'utf8')),budget=JSON.parse(readFileSync(values.budget,'utf8'));
   repo.initialize(values.experiment!,'LIVE');const market=new Markets(new PublicDataStore(repo) as unknown as Repository,providerTransport(repo));
   console.log(JSON.stringify(startExperimental(repo,values.experiment!,owner,budget,await market.fx(),execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim())));
   notifyLater(repo,values.experiment!,'MEETING_START','experimental-start','Phase 6 lancée : sept jours, MAIN 1 000 € fictifs. Modèles expérimentaux, non validés. Budget Azure 100 € / 20 € par jour.');
  }
  if(values.command==='prepare-validation'){
   if(!values.input)throw Error('CAMPAIGN_CONFIGURATION_REQUIRED');
   const prior=repo.one('SELECT payload FROM p6_meta WHERE key=?','frozen:research:'+values.experiment),configuration=JSON.parse(readFileSync(values.input,'utf8'));
   const market=new Markets(new PublicDataStore(repo) as unknown as Repository,providerTransport(repo));
   const prepared=prepareCampaign(repo,values.experiment!,configuration,prior?JSON.parse(prior.payload).fx:await market.fx());console.log(JSON.stringify(prepared));
   notifyLater(repo,values.experiment!,'MEETING_START','validation-start','Validation technique phase 6 : campagne SHADOW de 48 heures préparée. Les sept jours officiels ne sont pas lancés. MAIN reste sans mise.');
  }
  const campaign=campaignReport(repo,values.experiment!),budget=values.budget?JSON.parse(readFileSync(values.budget,'utf8')):campaign&&!campaign.finished?campaign.campaign.configuration.budget:undefined;
  const options={azure:budget?new Phase6Azure(repo,{endpoint:process.env.AZURE_OPENAI_ENDPOINT,key:process.env.AZURE_OPENAI_API_KEY,budget}):undefined,council:values.council};
  if(values.command==='initialize')repo.initialize(values.experiment!,values.fixture?'FIXTURE':'RESEARCH');
  if(values.command==='register-protocol'){
   if(!values.input)throw Error('PROTOCOL_INPUT_REQUIRED');const {method,...protocol}=JSON.parse(readFileSync(values.input,'utf8'));repo.method(method);registerProtocol(repo,method,protocol);if(repo.method(method).status==='RESEARCH')changeMethod(repo,method,'SHADOW',{preregistered:true});
  }
  if(values.command==='predictive-proof'){
   if(!values.input||!values.output)throw Error('PROOF_INPUT_AND_OUTPUT_REQUIRED');const {method,...windows}=JSON.parse(readFileSync(values.input,'utf8')),proof=await buildPredictiveProof(repo,values.experiment!,method,windows);
   mkdirSync(dirname(resolve(values.output)),{recursive:true});writeFileSync(values.output,JSON.stringify(proof,null,2));console.log(JSON.stringify({eligible:proof.evidence.eligible,reasons:proof.evidence.reasons,main_authorized:false}));return;
  }
  if(values.command==='approve-proof'){
   if(!values.input)throw Error('PROOF_REFERENCE_REQUIRED');const input=JSON.parse(readFileSync(values.input,'utf8')),row=repo.one('SELECT payload FROM p6_meta WHERE key=?','verified-report:'+input.report_hash),evidence=row&&JSON.parse(row.payload);
   if(!evidence?.eligible||evidence.method!==input.method||!evidence.certificate)throw Error('NO_ELIGIBLE_VERIFIED_PROOF');
   for(const stage of ['SHADOW','VALIDATING','APPROVED'] as const){const status=repo.method(input.method).status;if(status==='RESEARCH'&&stage==='SHADOW'||status==='SHADOW'&&stage==='VALIDATING'||status==='VALIDATING'&&stage==='APPROVED')changeMethod(repo,input.method,stage,stage==='APPROVED'?evidence.certificate:{report_hash:input.report_hash});}
   if(repo.method(input.method).status!=='APPROVED')throw Error('METHOD_CANNOT_BE_PROMOTED');
  }
  if(values.command==='evaluate'){
   if(!values.input)throw Error('INPUT_REQUIRED');const input=JSON.parse(readFileSync(values.input,'utf8'));
   const e=repo.experiment(values.experiment!);if(values.fixture&&e.mode==='FIXTURE')repo.seedFixture(e.id,'1',input.cutoff);
   console.log(JSON.stringify(await evaluateFrame(repo,e.id,input,options)));
  }
  if(values.command==='collect'){
   const runtime=new Phase6Runtime(repo,values.experiment!),slot=new Date(Math.floor(Date.now()/600000)*600000).toISOString();
   try{await runtime.cycle(slot,async()=>{const result=await collectResearch(repo,values.experiment!,fetch,options);console.log(JSON.stringify(result));if(!result.complete)throw Error('INCOMPLETE_PROVIDER_CYCLE');});}catch(error){failure=error;notifyLater(repo,values.experiment!,'INCIDENT','validation-cycle:'+slot.slice(0,13),'Phase 6 : un cycle technique a échoué. Les données et la cause sont conservées ; aucune estimation manquante n’est inventée.');}
   if(campaign?.finished)notifyLater(repo,values.experiment!,'MEETING_END','validation-end','La période de validation SHADOW est terminée. Les résultats et les créneaux manqués sont conservés. MAIN reste en attente de validation prédictive.');
  }
  if(values.command==='verify'){const result=reconcile(repo,values.experiment!);console.log(JSON.stringify(result));if(!result.ok)throw Error('RECONCILIATION_FAILED');}
  if(values.command==='backup'){if(!values.output)throw Error('BACKUP_OUTPUT_REQUIRED');const key=process.env.COUNCIL_STATE_KEY||'';if(!/^[a-f0-9]{64}$/i.test(key))throw Error('STATE_KEY_REQUIRED');console.log(JSON.stringify(checkpoint(repo,values.experiment!,resolve(values.db),resolve(values.output),Buffer.from(key,'hex'))));return;}
  await deliverNotifications(repo,{topic:process.env.COUNCIL_NTFY_TOPIC});
  const snapshot=values.output?publishLocal(repo,values.experiment!,resolve(values.output)):repo.snapshot(values.experiment!);
  console.log(JSON.stringify({experiment:snapshot.experiment.id,status:snapshot.experiment.status,mode:snapshot.experiment.mode,main_ready:snapshot.go_no_go.main,portfolios:snapshot.portfolios.length}));
  if(failure)throw failure;
 }finally{repo.close();}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(e=>{console.error(String(e));process.exitCode=1;});
