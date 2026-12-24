import {z} from 'zod';
import {D} from '../finance';
import {Phase6Repository} from './repository';
import {Portfolios,digest} from './schema';
import {reconcile} from './reporting';
const Hash=z.string().regex(/^[a-f0-9]{64}$/);
/** Explicit paper-only launch. This never approves a model or creates a GO certificate. */
export function startExperimental(repo:Phase6Repository,id:string,owner:{phrase:string;source:string},budget:any,fx:{usd_per_eur:string;reference_date:string;source:string;method:string},codeHash:string,at=new Date().toISOString()){
 return repo.atomic(()=>{
  const e=repo.experiment(id),key='frozen:experimental-launch:'+id,prior=repo.one('SELECT payload FROM p6_meta WHERE key=?',key);
  if(owner.phrase!=='START EXPERIMENTAL '+id||!owner.source.trim())throw Error('EXPLICIT_OWNER_START_REQUIRED');
  if(e.mode!=='LIVE')throw Error('OFFICIAL_LIVE_DATABASE_REQUIRED');
  if(e.started_at){if(!prior)throw Error('OTHER_LAUNCH_ALREADY_EXISTS');return {duplicate:true,started_at:e.started_at,end_at:e.end_at};}
  if(e.status!=='READY'||repo.one('SELECT id FROM p6_ledger WHERE experiment=?',id))throw Error('FUND_NOT_EMPTY');
  if(budget.scope!=='LIVE_EXPERIMENT'||!budget.approved_by_owner||!budget.credits_only||!budget.credit_coverage_verified||budget.total_eur!=='100'||budget.daily_eur!=='20')throw Error('OFFICIAL_BUDGET_NOT_APPROVED');
  const rate=D(fx.usd_per_eur),age=Date.parse(at)-Date.parse(fx.reference_date);if(!rate.isFinite()||rate.lte(0)||!Number.isFinite(age)||age<0||age>5*86400000||!fx.source||!fx.method)throw Error('FX_UNAVAILABLE_OR_STALE');
  const existingBudget=repo.one("SELECT payload FROM p6_meta WHERE key='azure-budget'");if(existingBudget&&digest(JSON.parse(existingBudget.payload))!==digest(budget))throw Error('IMMUTABLE_AZURE_BUDGET');
  repo.run('INSERT OR IGNORE INTO p6_meta VALUES(?,?)','azure-budget',JSON.stringify(budget));
  const end_at=new Date(Date.parse(at)+168*3600000).toISOString();
  repo.run('INSERT INTO p6_meta VALUES(?,?)',key,JSON.stringify({kind:'EXPERIMENTAL',paper_only:true,predictive_validation:false,owner,at,code_hash:codeHash,policy_hash:e.policy_hash,budget_hash:digest(budget),fx,prior_research:'survival-006-research',method_policy:'Raw quantitative candidates with verified source/contract, independent council and unchanged risk limits; no predictive certification.'}));
  repo.run("UPDATE p6_experiments SET status='RUNNING',started_at=?,end_at=?,fx=? WHERE id=?",at,end_at,rate.toFixed(),id);
  for(const p of Portfolios)repo.run('INSERT INTO p6_ledger VALUES(?,?,?,?,?,?,?)',id+':'+p+':initial',id,p,at,'INITIAL',D(e.policy.initial_eur).mul(rate).toFixed(),id);
  repo.event(id+':start',id,'START',{experimental:true,predictive_validation:false,portfolios:Portfolios,initial_eur:'1000',official:'MAIN',end_at},at);
  return {started_at:at,end_at,experimental:true};
 });
}
export const GoCertificate=z.object({
 experiment:z.string(),code_hash:Hash,policy_hash:Hash,created_at:z.iso.datetime(),
 financial_tests:z.literal(true),backup_restore:z.literal(true),temporal_leakage_tests:z.literal(true),dashboard_connected:z.literal(true),
 fault_cases:z.number().int().min(500),endurance_hours:z.number().min(48).max(72),endurance_availability:z.number().min(.99).max(1),endurance_representative:z.literal(true),
 predictive_report_hash:Hash,technical_report_hash:Hash,budget_hash:Hash,
 champions:z.record(z.string(),z.string()).refine(v=>Object.keys(v).length>0),
}).strict();
/** No caller is wired to this function during development. Merely writing an APPROVED row is insufficient. */
export function startCertified(repo:Phase6Repository,id:string,certificate:unknown,owner:{phrase:string;certificate_hash:string},fx:{usd_per_eur:string;reference_date:string;source:string;method:string},codeHash:string,at=new Date().toISOString()){
 return repo.atomic(()=>{
  const c=GoCertificate.parse(certificate),e=repo.experiment(id),certificateHash=digest(c);
  if(owner.phrase!=='START '+id||owner.certificate_hash!==certificateHash)throw Error('EXPLICIT_OWNER_START_REQUIRED');
  if(c.experiment!==id||c.code_hash!==codeHash||c.policy_hash!==e.policy_hash||Date.parse(c.created_at)>Date.parse(at)||Date.parse(at)-Date.parse(c.created_at)>86400000)throw Error('GO_CERTIFICATE_MISMATCH_OR_STALE');
  if(e.mode!=='LIVE')throw Error('OFFICIAL_LIVE_DATABASE_REQUIRED');
  if(e.started_at){const stored=repo.one('SELECT payload FROM p6_meta WHERE key=?','frozen:go:'+id);if(!stored||JSON.parse(stored.payload).certificate_hash!==certificateHash)throw Error('START_ALREADY_BOUND_TO_OTHER_CERTIFICATE');return {duplicate:true};}
  if(e.status!=='READY'||repo.rows('SELECT id FROM p6_ledger WHERE experiment=?',id).length)throw Error('FUND_NOT_EMPTY');
  const proofs=[c.predictive_report_hash,c.technical_report_hash].map(hash=>repo.one('SELECT payload FROM p6_meta WHERE key=?','verified-report:'+hash));if(proofs.some(p=>!p))throw Error('UNVERIFIED_GO_EVIDENCE');
  const [predictive,technical]=proofs.map(p=>JSON.parse(p.payload));
  if(predictive.kind!=='PREDICTIVE'||!predictive.eligible||technical.kind!=='TECHNICAL'||!technical.eligible||technical.code_hash!==codeHash||technical.fault_cases!==c.fault_cases||technical.endurance_hours!==c.endurance_hours||technical.endurance_availability!==c.endurance_availability||technical.endurance_representative!==true)throw Error('GO_EVIDENCE_NOT_MEASURED_OR_MISMATCHED');
  const budget=repo.one("SELECT payload FROM p6_meta WHERE key='azure-budget'");if(!budget||digest(JSON.parse(budget.payload))!==c.budget_hash||JSON.parse(budget.payload).scope!=='LIVE_EXPERIMENT')throw Error('OFFICIAL_BUDGET_NOT_APPROVED');
  for(const [domain,method] of Object.entries(c.champions)){const m=repo.method(method);if(!['weather','football','basketball','tennis','esport'].includes(domain)||m.status!=='APPROVED'||m.payload.domain!==domain||!m.payload.validation_certificate||!m.payload.calibrator)throw Error('CHAMPION_UNVALIDATED');}
  const rate=D(fx.usd_per_eur),age=Date.parse(at)-Date.parse(fx.reference_date);if(!rate.isFinite()||rate.lte(0)||!Number.isFinite(age)||age<0||age>5*86400000||!fx.source||!fx.method)throw Error('FX_UNAVAILABLE_OR_STALE');
  repo.run('INSERT INTO p6_meta VALUES(?,?)','frozen:champions:'+id,JSON.stringify(c.champions));repo.run('INSERT INTO p6_meta VALUES(?,?)','frozen:go:'+id,JSON.stringify({certificate_hash:certificateHash,certificate:c,owner_phrase:owner.phrase,at,fx}));
  repo.run("UPDATE p6_experiments SET status='RUNNING',started_at=?,end_at=?,fx=? WHERE id=?",at,new Date(Date.parse(at)+168*3600000).toISOString(),rate.toFixed(),id);
  for(const p of Portfolios)repo.run('INSERT INTO p6_ledger VALUES(?,?,?,?,?,?,?)',id+':'+p+':initial',id,p,at,'INITIAL',D(e.policy.initial_eur).mul(rate).toFixed(),id);
  repo.event(id+':start',id,'START',{certificate_hash:certificateHash,portfolios:Portfolios,initial_eur:'1000',official:'MAIN'},at);return {started_at:at,end_at:new Date(Date.parse(at)+168*3600000).toISOString()};
 });
}
export function closeCalendar(repo:Phase6Repository,id:string,at=new Date().toISOString()){
 const e=repo.experiment(id);if(!e.started_at||Date.parse(at)<Date.parse(e.end_at))return;
 if(e.status==='RUNNING'){repo.run("UPDATE p6_experiments SET status='CLOSING' WHERE id=?",id);repo.event(id+':calendar-end',id,'CALENDAR_END',{new_risk_blocked:true},at);}
 if(!repo.one("SELECT id FROM p6_positions WHERE experiment=? AND status='PENDING'",id)){
  if(!reconcile(repo,id).ok)throw Error('FINAL_RECONCILIATION_FAILED');repo.run("UPDATE p6_experiments SET status='FINISHED' WHERE id=?",id);repo.event(id+':accounting-end',id,'ACCOUNTING_END',{all_positions_settled:true},at);
 }
}
export function calibrated(model:any,p:number|null){
 if(p===null)return null;if(model?.kind==='identity')return p;
 if(model?.kind!=='logistic'||!Number.isFinite(model.a)||model.a<0||!Number.isFinite(model.b))return null;
 const x=Math.max(1e-9,Math.min(1-1e-9,p)),z=Math.max(-40,Math.min(40,model.a*Math.log(x/(1-x))+model.b));return 1/(1+Math.exp(-z));
}
