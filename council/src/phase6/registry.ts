import {z} from 'zod';
import {Phase6Repository} from './repository';
import {digest} from './schema';
export const MethodState=z.enum(['RESEARCH','SHADOW','VALIDATING','APPROVED','DEGRADED','QUARANTINED','DISABLED']);
export const ValidationEvidence=z.object({
 partition:z.literal('TEST'),independent_events:z.number().int().positive(),
 train_end:z.iso.datetime(),validation_end:z.iso.datetime(),test_end:z.iso.datetime(),
 dataset_hash:z.string().regex(/^[a-f0-9]{64}$/),code_hash:z.string().regex(/^[a-f0-9]{40,64}$/),
 model_brier:z.number().nonnegative(),market_brier:z.number().nonnegative(),model_log_loss:z.number().nonnegative(),market_log_loss:z.number().nonnegative(),
 improvement_lower95:z.number().finite(),improvement_upper95:z.number().finite(),
 net_return:z.number().finite(),missing_books:z.number().int().nonnegative(),
 event_purged:z.literal(true),label_availability_checked:z.literal(true),
 development_archives:z.literal(false),report_hash:z.string().regex(/^[a-f0-9]{64}$/),
}).strict();
const edges:Record<string,string[]>={RESEARCH:['SHADOW','QUARANTINED','DISABLED'],SHADOW:['VALIDATING','QUARANTINED','DISABLED'],VALIDATING:['APPROVED','SHADOW','QUARANTINED','DISABLED'],APPROVED:['DEGRADED','QUARANTINED','DISABLED'],DEGRADED:['QUARANTINED','DISABLED'],QUARANTINED:['DISABLED'],DISABLED:[]};
export function approvalProtocol(repo:Phase6Repository,id:string){
 const row=repo.one('SELECT payload FROM p6_meta WHERE key=?','approval-protocol:v2:'+id)
  ??repo.one('SELECT payload FROM p6_meta WHERE key=?','approval-protocol:'+id);
 return row?JSON.parse(row.payload):null;
}

/** Fresh NBA cohort based on the observed schedule, independent of forecast scores. */
export function reserveWeeklyNBA(repo:Phase6Repository,id:string,experiment:string,at:string){
 const e=repo.experiment(experiment),method=repo.method(id),key='approval-protocol:v2:'+id;
 if(!repo.experimentalAuthorized(experiment)||e.status!=='RUNNING'||method.status!=='SHADOW'||
    method.payload.portfolio!=='SHADOW_QUANT'||method.payload.scope?.competition!=='basketball/nba'||
    method.payload.scope?.market_contract_version!=='full-game-winner-v2'||repo.one('SELECT key FROM p6_meta WHERE key=?',key))return;
 const start=new Date(Math.ceil((Date.parse(at)+60000)/600000)*600000).toISOString();
 const end=new Date(Date.parse(e.end_at)-6*3600000).toISOString();
 if(start>=end||Math.abs(Date.now()-Date.parse(at))>60000)return;
 const prior=approvalProtocol(repo,id);
 repo.run('INSERT INTO p6_meta VALUES(?,?)',key,JSON.stringify({revision:2,registered_at:at,
  train_end:e.started_at,validation_end:start,test_start:start,test_end:end,minimum_events:24,
  minimum_trades:prior?.minimum_trades??10,minimum_net_return:prior?.minimum_net_return??0,
  rationale:'38 distinct compatible NBA games observed in the initial seven-day calendar. Precommit 24 scored games on fresh forecasts, reserving six hours for reporting. No historical replay games count toward 24.',
  owner_authorized:true}));
}
/** Approval protocol is preregistered once, before its test interval; never selected on results. */
export function registerProtocol(repo:Phase6Repository,id:string,value:{registered_at:string;test_start:string;minimum_events:number;minimum_net_return:number;owner_authorized:boolean;train_end?:string;validation_end?:string;test_end?:string;minimum_trades?:number}){
 if(!value.owner_authorized||!Number.isInteger(value.minimum_events)||value.minimum_events<30||Date.parse(value.registered_at)>=Date.parse(value.test_start)||!Number.isFinite(Date.parse(value.test_start)))throw Error('INVALID_PREREGISTRATION');
 const key='approval-protocol:'+id,old=repo.one('SELECT payload FROM p6_meta WHERE key=?',key),payload=JSON.stringify(value);if(old){if(digest(JSON.parse(old.payload))!==digest(value))throw Error('IMMUTABLE_APPROVAL_PROTOCOL');return;}
 if(repo.one("SELECT id FROM p6_experiments WHERE mode!='FIXTURE'")){
  if(Math.abs(Date.now()-Date.parse(value.registered_at))>60000)throw Error('PREREGISTRATION_CANNOT_BE_BACKDATED');
  if(!(Date.parse(value.train_end||'')<Date.parse(value.validation_end||'')&&Date.parse(value.validation_end!)<=Date.parse(value.test_start)&&Date.parse(value.test_start)<Date.parse(value.test_end||''))||!Number.isInteger(value.minimum_trades)||value.minimum_trades!<10)throw Error('FULL_RESERVED_PROTOCOL_REQUIRED');
 }
 repo.run('INSERT INTO p6_meta VALUES(?,?)',key,payload);
}
export function changeMethod(repo:Phase6Repository,id:string,state:z.infer<typeof MethodState>,evidence:unknown,at=new Date().toISOString()){
 MethodState.parse(state);return repo.atomic(()=>{const m=repo.method(id);if(!edges[m.status]?.includes(state))throw Error('REGISTRY_TRANSITION_DENIED');
 if(state==='APPROVED'){
  const certificate=ValidationEvidence.parse(evidence),p=approvalProtocol(repo,id);if(!p)throw Error('NO_PREREGISTERED_APPROVAL');
  if(!['train_end','validation_end','test_end'].every(k=>p[k]===certificate[k as keyof typeof certificate]))throw Error('UNRESERVED_VALIDATION_WINDOW');
  if(!(Date.parse(certificate.train_end)<Date.parse(certificate.validation_end)&&Date.parse(certificate.validation_end)<=Date.parse(p.test_start)&&Date.parse(p.test_start)<Date.parse(certificate.test_end)&&Date.parse(certificate.test_end)<=Date.parse(at)))throw Error('INVALID_VALIDATION_WINDOW');
  if(certificate.independent_events<p.minimum_events||certificate.improvement_lower95<=0||certificate.improvement_upper95<certificate.improvement_lower95||certificate.model_brier>=certificate.market_brier||certificate.model_log_loss>certificate.market_log_loss||certificate.missing_books!==0||certificate.net_return<p.minimum_net_return)throw Error('INSUFFICIENT_VALIDATION_EVIDENCE');
  // The actual reports/data must be imported and verified, not merely asserted in a certificate.
  const verified=repo.one('SELECT payload FROM p6_meta WHERE key=?','verified-report:'+certificate.report_hash),report=verified&&JSON.parse(verified.payload);if(!report||report.dataset_hash!==certificate.dataset_hash||report.method!==id||report.certificate_hash!==digest(certificate)||report.kind!=='PREDICTIVE')throw Error('UNVERIFIED_REPORT');
  const payload={...m.payload,calibrator:report.calibrator,validation_certificate:certificate};repo.run('UPDATE p6_methods SET status=?,payload=?,hash=? WHERE id=?',state,JSON.stringify(payload),digest(payload),id);
 }else repo.run('UPDATE p6_methods SET status=? WHERE id=?',state,id);
 repo.run('INSERT INTO p6_registry_history(method,at,status,evidence) VALUES(?,?,?,?)',id,at,state,JSON.stringify(evidence));
 });
}
export function monitorMethod(repo:Phase6Repository,id:string,window:{events:number;minimum_events:number;improvement_upper95:number;data_quality_failure:boolean}){
 const method=repo.method(id);if(!['APPROVED','SHADOW','VALIDATING'].includes(method.status))return;
 if(window.data_quality_failure)changeMethod(repo,id,'QUARANTINED',{reason:'DATA_QUALITY_FAILURE',window});
 else if(method.status==='APPROVED'&&window.events>=window.minimum_events&&window.improvement_upper95<0)changeMethod(repo,id,'DEGRADED',{reason:'OUT_OF_SAMPLE_DEGRADATION',window});
}
