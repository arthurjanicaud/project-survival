/** Evaluate real archived forecasts. This command never starts or funds a competition. */
import {parseArgs} from 'node:util';
import {mkdirSync,writeFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {Phase6Repository} from './repository';
import {methodDataset,buildPredictiveProof} from './proof';
import {computeQuant} from './orchestration';
import {changeMethod} from './registry';
import {digest} from './schema';
import {reconcile} from './reporting';
const {values}=parseArgs({options:{db:{type:'string'},output:{type:'string'},experiment:{type:'string',default:'survival-006-research'},'quarantine-invalid':{type:'boolean',default:false},daily:{type:'boolean',default:false}}});
if(!values.db||!values.output)throw Error('DATABASE_AND_REPORT_REQUIRED');
function alreadyScoredToday(repo:Phase6Repository,experiment:string,at:string){
 const index=repo.one("SELECT payload FROM p6_meta WHERE key='model-validation:last'");
 if(!index)return false;
 const previous=JSON.parse(index.payload),e=repo.experiment(experiment);
 return previous.at.slice(0,10)===at.slice(0,10)&&(!e.end_at||at<e.end_at||previous.at>=e.end_at)&&e.status==='RUNNING';
}
async function validate(repo:Phase6Repository,outputPath:string){
 const experiment=values.experiment!,before=digest(repo.rows('SELECT * FROM p6_ledger ORDER BY id')),at=new Date().toISOString();const results:any[]=[];
 const experimental=repo.experimentalAuthorized(experiment);
 if(repo.experiment(experiment).mode!=='RESEARCH'&&!experimental)throw Error('REAL_VALIDATION_ONLY');
 if(values.daily&&alreadyScoredToday(repo,experiment,at))return;
 for(const row of repo.rows('SELECT id FROM p6_methods ORDER BY id')){
  const method=repo.method(row.id);if(method.payload.portfolio!=='SHADOW_QUANT')continue;
  const dataset=methodDataset(repo,method.id,at),protocolRow=repo.one('SELECT payload FROM p6_meta WHERE key=?','approval-protocol:'+method.id);
  const all=dataset.rows.length?await computeQuant({task:'paired_scores',rows:dataset.rows}):null;
  let proof:any=null;
  const protocol=protocolRow?JSON.parse(protocolRow.payload):null;
  if(protocol&&protocol.test_end<=at){const p=protocol;proof=(await buildPredictiveProof(repo,experiment,method.id,{train_end:p.train_end,validation_end:p.validation_end,test_end:p.test_end},at)).evidence;}
  const reasons=proof?.reasons??[protocol?'RESERVED_TEST_IN_PROGRESS':'NO_PREREGISTERED_APPROVAL',...(dataset.rows.length?[]:['NO_RESOLVED_SUPPORTED_FORECAST'])];
  if(dataset.unsupported.length&&!reasons.includes('MODEL_APPLIED_TO_UNSUPPORTED_CONTRACT'))reasons.push('MODEL_APPLIED_TO_UNSUPPORTED_CONTRACT');
  const result={method:method.id,domain:method.payload.domain,scope:method.payload.scope,status_before:method.status,event_ids:[...dataset.rows,...dataset.pending,...dataset.voids].map(v=>v.event_id),numeric_events:dataset.rows.length+dataset.pending.length+dataset.voids.length,resolved_events:dataset.rows.length,pending_events:dataset.pending.length,void_events:dataset.voids.length,unsupported_forecasts:dataset.unsupported.length,unsupported:dataset.unsupported,
   development_diagnostic:{partition:'DEVELOPMENT_DIAGNOSTIC_ONLY',comparison:all},reserved_test:proof?{counts:proof.statistical.partition_counts,events:proof.statistical.distinct_events,comparison:proof.statistical.comparisons.quant_raw,execution:proof.execution}:null,protocol:protocolRow?JSON.parse(protocolRow.payload):null,eligible:proof?.eligible??false,reasons,report_hash:proof?.report_hash??null};
  if(values['quarantine-invalid']&&dataset.unsupported.length&&['RESEARCH','SHADOW','VALIDATING','APPROVED','DEGRADED'].includes(method.status))changeMethod(repo,method.id,'QUARANTINED',{reason:'MODEL_APPLIED_TO_UNSUPPORTED_CONTRACT',source_method:method.id,forecasts:dataset.unsupported.map(v=>v.frame),validation_at:at});
  if(proof?.eligible&&!dataset.unsupported.length&&['RESEARCH','SHADOW','VALIDATING'].includes(repo.method(method.id).status)){
   for(const stage of ['SHADOW','VALIDATING','APPROVED'] as const){const state=repo.method(method.id).status;if(state==='RESEARCH'&&stage==='SHADOW'||state==='SHADOW'&&stage==='VALIDATING'||state==='VALIDATING'&&stage==='APPROVED')changeMethod(repo,method.id,stage,stage==='APPROVED'?proof.certificate:{report_hash:proof.report_hash});}
  }
  results.push({...result,status_after:repo.method(method.id).status});
 }
 if(before!==digest(repo.rows('SELECT * FROM p6_ledger ORDER BY id'))||!reconcile(repo,experiment).ok)throw Error('VALIDATION_CHANGED_FINANCES');
 const by_domain=['weather','football','basketball','tennis','esport'].map(domain=>{const group=results.filter(r=>r.domain===domain);return {domain,methods:group.length,independent_numeric_events:new Set(group.flatMap(r=>r.event_ids)).size,resolved_events:new Set(group.flatMap(r=>r.event_ids.slice(0,r.resolved_events))).size,unsupported_forecasts:group.reduce((n,r)=>n+r.unsupported_forecasts,0),approved:group.filter(r=>r.status_after==='APPROVED').length};});
 const report={kind:'MODEL_VALIDATION_BATCH',at,experiment,code_revision:process.env.GITHUB_SHA??null,main_authorized:repo.mainReady(experiment),approved:results.filter(r=>r.status_after==='APPROVED').length,by_domain,results,ledger_unchanged:true,azure_calls_added:0};
 const hash=digest(report);repo.run('INSERT OR IGNORE INTO p6_meta VALUES(?,?)','model-validation:'+hash,JSON.stringify(report));repo.run('INSERT INTO p6_meta VALUES(?,?) ON CONFLICT(key) DO UPDATE SET payload=excluded.payload','model-validation:last',JSON.stringify({hash,at}));
 const output=resolve(outputPath);mkdirSync(dirname(output),{recursive:true});writeFileSync(output,JSON.stringify(report,null,2));
 console.log(JSON.stringify({evaluated:results.length,eligible:report.approved,unsupported_forecasts:results.reduce((n,r)=>n+r.unsupported_forecasts,0),ledger_unchanged:true,azure_calls_added:0,main_authorized:repo.mainReady(experiment)}));
}
const repo=new Phase6Repository(resolve(values.db));
try{await validate(repo,values.output);}finally{repo.close();}
