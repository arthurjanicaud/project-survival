import {D} from '../finance';
import {Phase6Repository} from './repository';
import {digest} from './schema';
import {computeQuant} from './orchestration';
import {ValidationEvidence,approvalProtocol} from './registry';
import {basketballWinnerScope} from './market-scope';

/** Use every first forecast per event, including unbet events. Later forecasts
 * cannot retrospectively replace a poor first forecast in the reserved TEST. */
export function methodDataset(repo:Phase6Repository,method:string,at=new Date().toISOString(),since?:string){
 const m=repo.method(method);if(m.payload.portfolio!=='SHADOW_QUANT')throw Error('QUANT_PROOF_REQUIRES_QUANT_METHOD');
 const rows:any[]=[],pending:any[]=[],voids:any[]=[],unsupported:any[]=[],seen=new Set<string>();
 for(const r of repo.rows('SELECT f.*,x.payload AS facts,x.cutoff FROM p6_forecasts f JOIN p6_frames x ON x.id=f.frame WHERE f.method=? ORDER BY x.cutoff,f.id',method)){
  const forecast=JSON.parse(r.payload),facts=JSON.parse(r.facts);if(r.hash!==digest(forecast)||facts.features.quant_code!==m.payload.quant_code)throw Error('PROOF_PROVENANCE_MISMATCH');
  if(forecast.p_yes===null||forecast.p_market===null||Date.parse(r.cutoff)>Date.parse(at))continue;
  if(facts.market.category==='basketball'&&!basketballWinnerScope(facts.market)){unsupported.push({frame:r.frame,market_id:facts.market.id,event_id:facts.event,at:r.cutoff,question:facts.market.question,reason:'BASKETBALL_OUTCOME_SCOPE_MISMATCH'});continue;}
  if(since&&Date.parse(r.cutoff)<Date.parse(since))continue;
  if(seen.has(facts.event))continue;
  if(facts.quality.status!=='VALIDATED')throw Error('UNQUALIFIED_PROOF_FORECAST');seen.add(facts.event);
  const base={event_id:facts.event,market_id:facts.market.id,at:r.cutoff,p_model:forecast.p_yes,p_market:forecast.p_market,p_llm:forecast.p_llm_raw??null,frame:r.frame};
  const label=repo.one('SELECT * FROM p6_labels WHERE market=? AND available_at<=? ORDER BY available_at LIMIT 1',facts.market.id,at);
  if(!label){pending.push(base);continue;}if(Date.parse(label.available_at)<=Date.parse(r.cutoff))throw Error('LABEL_KNOWN_BEFORE_FORECAST');
  if(!['0','1'].includes(D(label.payout_yes).toFixed())){voids.push({...base,payout:label.payout_yes});continue;}
  rows.push({...base,resolved_at:label.available_at,label_available_at:label.available_at,outcome:Number(label.payout_yes)});
 }
 return {historical_development_archives:false,method,quant_code:m.payload.quant_code,rows,pending,voids,unsupported,as_of:at,selection:'First supported numeric forecast per event, chronological; all unbet events included; nonbinary settlements and unsupported contracts separately disclosed.'};
}

/** This creates evidence from immutable database facts and actual executions,
 * never from supplied score assertions. It does not promote or start MAIN. */
export async function buildPredictiveProof(repo:Phase6Repository,experiment:string,method:string,windows:{train_end:string;validation_end:string;test_end:string},at=new Date().toISOString()){
 const e=repo.experiment(experiment);if(e.mode!=='RESEARCH'&&!repo.experimentalAuthorized(experiment))throw Error('REAL_RESEARCH_PROOF_REQUIRED');
 const protocol=approvalProtocol(repo,method);if(!protocol)throw Error('NO_PREREGISTERED_APPROVAL');
 if(!Object.entries(windows).every(([key,value])=>protocol[key]===value))throw Error('UNRESERVED_VALIDATION_WINDOW');
 if(!(Date.parse(windows.train_end)<Date.parse(windows.validation_end)&&Date.parse(windows.validation_end)<=Date.parse(protocol.test_start)&&Date.parse(protocol.test_start)<Date.parse(windows.test_end)&&Date.parse(windows.test_end)<=Date.parse(at)))throw Error('INVALID_VALIDATION_WINDOW');
 const dataset=methodDataset(repo,method,at,protocol.revision===2?protocol.test_start:undefined),testStart=Date.parse(protocol.test_start),testEnd=Date.parse(windows.test_end);
 // When validation ends before TEST starts, deliberately purge the gap.
 dataset.rows=dataset.rows.filter(r=>Date.parse(r.at)<Date.parse(windows.validation_end)||Date.parse(r.at)>=testStart);
 const statistical=await computeQuant({task:'validation',dataset,...windows}),selected=statistical.comparisons.quant_raw;
 const testPending=[...dataset.pending,...dataset.rows.filter(r=>Date.parse(r.label_available_at)>=testEnd)].filter(r=>Date.parse(r.at)>=testStart&&Date.parse(r.at)<testEnd);
 const positions=repo.rows('SELECT * FROM p6_positions WHERE experiment=? AND method=?',experiment,method).filter(r=>{const p=JSON.parse(r.payload);return Date.parse(p.at)>=testStart&&Date.parse(p.at)<testEnd;});
 const unsettled=positions.filter(p=>p.status!=='SETTLED'||Date.parse(JSON.parse(p.payload).settled_at)>Date.parse(at));
 const pnl=positions.filter(p=>p.status==='SETTLED').reduce((n,p)=>n.plus(JSON.parse(p.payload).payout).minus(p.cost),D(0)).div(e.fx||1);
 const costs=positions.reduce((n,p)=>n.plus(p.cost),D(0)).div(e.fx||1),fees=positions.reduce((n,p)=>n.plus(JSON.parse(p.payload).fees),D(0)).div(e.fx||1);
 const missingBooks=dataset.rows.filter(r=>Date.parse(r.at)>=testStart&&Date.parse(r.at)<testEnd).filter(r=>{const f=JSON.parse(repo.one('SELECT payload FROM p6_frames WHERE id=?',r.frame).payload);return !['YES','NO'].every(side=>{const b=f.market.books?.[side];return b?.evidence&&Date.parse(b.observed_at)<=Date.parse(r.at)&&Date.parse(r.at)-Date.parse(b.observed_at)<=e.policy.maximum_book_age_seconds*1000;});}).length;
 const report={kind:'PREDICTIVE',method,dataset_hash:digest(dataset),statistical,windows,protocol,execution:{trades:positions.length,unsettled:unsettled.length,net_profit_eur:pnl.toFixed(),stake_cost_eur:costs.toFixed(),fees_eur:fees.toFixed(),scope:'Actual chronological SHADOW_QUANT executions under the frozen research risk policy; all observed forecasts scored separately.'},pending_test_events:testPending.length,missing_books:missingBooks,void_events:dataset.voids.length,as_of:at};
 const reportHash=digest(report),improvement=selected.improvement,reasons:string[]=[];
 if(!improvement||selected.model.events<protocol.minimum_events)reasons.push('INSUFFICIENT_INDEPENDENT_TEST_EVENTS');
 if(!improvement||improvement.lower95<=0||selected.model.brier>=selected.market.brier||selected.model.log_loss>selected.market.log_loss)reasons.push('NO_DEMONSTRATED_PREDICTIVE_IMPROVEMENT');
 if(testPending.length||unsettled.length||missingBooks)reasons.push('INCOMPLETE_TEST_EVIDENCE');
 if(dataset.unsupported.length)reasons.push('MODEL_APPLIED_TO_UNSUPPORTED_CONTRACT');
 if(positions.length<(protocol.minimum_trades||10)||pnl.div(e.policy.initial_eur).lt(protocol.minimum_net_return))reasons.push('INSUFFICIENT_NET_EXECUTION_EVIDENCE');
 let certificate:any=null;
 if(!reasons.length){certificate=ValidationEvidence.parse({partition:'TEST',independent_events:selected.model.events,...windows,dataset_hash:report.dataset_hash,code_hash:dataset.quant_code,model_brier:selected.model.brier,market_brier:selected.market.brier,model_log_loss:selected.model.log_loss,market_log_loss:selected.market.log_loss,improvement_lower95:improvement.lower95,improvement_upper95:improvement.upper95,net_return:pnl.div(e.policy.initial_eur).toNumber(),missing_books:missingBooks,event_purged:true,label_availability_checked:true,development_archives:false,report_hash:reportHash});}
 const calibrator={kind:'identity',selection:'Preregistered raw model, matching the actual SHADOW_QUANT executions. Calibration is a diagnostic candidate requiring its own execution validation.'};
 const evidence={...report,report_hash:reportHash,calibrator,certificate,certificate_hash:certificate?digest(certificate):null,eligible:!!certificate,reasons,main_authorized:false};
 repo.run('INSERT OR IGNORE INTO p6_meta VALUES(?,?)','verified-report:'+reportHash,JSON.stringify(evidence));return {dataset,evidence};
}
