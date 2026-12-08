import {D} from '../finance';
import Decimal from 'decimal.js';
import {Phase6Repository} from './repository';
import {Portfolios,digest} from './schema';
import {campaignReport} from './campaign';
export function recordLabel(repo:Phase6Repository,market:string,version:string,payoutYes:string,evidence:any,at:string){
 if(!evidence?.final||evidence.market_id!==market||!/^https:\/\//.test(evidence.reference||'')||!Number.isFinite(Date.parse(evidence.available_at))||Date.parse(evidence.available_at)>Date.parse(at)||D(payoutYes).lt(0)||D(payoutYes).gt(1))throw Error('INVALID_OFFICIAL_LABEL');
 const canonical=(e:any)=>{const {available_at,observed_at,...proof}=e;return proof;};
 const old=repo.one('SELECT * FROM p6_labels WHERE market=? AND version=?',market,version);if(old){if(!D(old.payout_yes).eq(payoutYes)||digest(canonical(JSON.parse(old.evidence)))!==digest(canonical(evidence)))throw Error('RESOLUTION_VERSION_CONFLICT');return JSON.parse(old.evidence);}
 if(repo.rows('SELECT payout_yes FROM p6_labels WHERE market=?',market).some(r=>!D(r.payout_yes).eq(payoutYes)))throw Error('OFFICIAL_RESOLUTION_CHANGED_REQUIRES_REVIEW');
 repo.run('INSERT INTO p6_labels VALUES(?,?,?,?,?)',market,version,evidence.available_at,payoutYes,JSON.stringify(evidence));
 return evidence;
}
export function scores(rows:any[],field:string){
 const eligible=rows.filter(r=>typeof r[field]==='number'&&Number.isFinite(r[field])&&(r.y===0||r.y===1));
 if(!eligible.length)return {n:0,events:0,brier:null,log_loss:null,bins:[]};
 const average=(values:number[])=>values.reduce((a,b)=>a+b,0)/values.length;
 return {n:eligible.length,events:new Set(eligible.map(r=>r.event)).size,brier:average(eligible.map(r=>(r[field]-r.y)**2)),log_loss:average(eligible.map(r=>-r.y*Math.log(Math.max(1e-12,r[field]))-(1-r.y)*Math.log(Math.max(1e-12,1-r[field])))),bins:Array.from({length:10},(_,i)=>{const bin=eligible.filter(r=>Math.min(9,Math.floor(r[field]*10))===i);return {from:i/10,to:(i+1)/10,n:bin.length,predicted:bin.length?average(bin.map(r=>r[field])):null,observed:bin.length?average(bin.map(r=>r.y)):null};})};
}
export function reconcile(repo:Phase6Repository,experiment:string){
 const e=repo.experiment(experiment),issues:string[]=[];
 for(const p of Portfolios){
  const rows=repo.rows('SELECT * FROM p6_positions WHERE experiment=? AND portfolio=?',experiment,p),initial=repo.rows("SELECT amount FROM p6_ledger WHERE experiment=? AND portfolio=? AND kind='INITIAL'",experiment,p).reduce((n,r)=>n.plus(r.amount),D(0));
  const expected=rows.reduce((n,r)=>{const v=JSON.parse(r.payload);return n.minus(r.cost).plus(r.status==='SETTLED'?v.payout:'0');},initial);
  if(!expected.eq(repo.cash(experiment,p))||expected.lt(0))issues.push(p+':CASH_MISMATCH');
  const unfundedMain=e.mode==='RESEARCH'&&p==='MAIN';
  if(unfundedMain&&(!initial.eq(0)||rows.length))issues.push('MAIN:RESEARCH_FUND_MUST_STAY_EMPTY');
  if(e.started_at&&!unfundedMain&&(!initial.eq(D(e.policy.initial_eur).mul(e.fx))||repo.rows("SELECT id FROM p6_ledger WHERE experiment=? AND portfolio=? AND kind='INITIAL'",experiment,p).length!==1))issues.push(p+':INITIAL_MISMATCH');
  for(const r of rows){const fills=repo.rows('SELECT payload FROM p6_fills WHERE position=?',r.id).map(f=>JSON.parse(f.payload));if(!fills.reduce((n,f)=>n.plus(D(f.quantity).mul(f.price)).plus(f.fee),D(0)).eq(r.cost)||!fills.reduce((n,f)=>n.plus(f.quantity),D(0)).eq(r.quantity))issues.push(r.id+':FILL_MISMATCH');}
 }
 return {ok:issues.length===0,issues,checked_at:new Date().toISOString()};
}
export function enrichSnapshot(repo:Phase6Repository,id:string){
 const s=repo.snapshot(id),e=s.experiment,rows=repo.rows('SELECT d.portfolio,d.state,d.code,x.id AS frame_id,f.id,f.payload AS forecast,x.payload AS frame,x.cutoff FROM p6_decisions d JOIN p6_forecasts f ON f.frame=d.frame AND f.portfolio=d.portfolio JOIN p6_frames x ON x.id=d.frame WHERE d.experiment=?',id).map(r=>{const f=JSON.parse(r.forecast),x=JSON.parse(r.frame),labels=repo.rows('SELECT * FROM p6_labels WHERE market=? ORDER BY available_at DESC',x.market.id),l=labels[0];const {quant_result,...summary}=f;return {...summary,model_reason:quant_result?.reason??null,model_status:quant_result?.status??null,id:r.id,frame_id:r.frame_id,portfolio:r.portfolio,state:r.state,code:r.code,at:r.cutoff,event:x.event,market:x.market.id,question:x.market.question,category:x.market.category,url:x.market.url,quality:x.quality,sources:x.observations.map((o:any)=>({id:o.id,source:o.source,url:o.url,fetched_at:o.fetched_at,status:o.status})),y:l&&[0,1].includes(Number(l.payout_yes))&&Date.parse(l.available_at)>Date.parse(r.cutoff)?Number(l.payout_yes):null};});
 const cohort=(portfolio:string)=>rows.filter(r=>r.portfolio===portfolio&&r.p_yes!==null&&r.p_market!==null&&r.y!==null);
 const comparison=Portfolios.map(p=>{const paired=cohort(p);return {portfolio:p,model:scores(paired,'p_yes'),market:scores(paired,'p_market'),note:'Même cohorte par portefeuille ; observations répétées corrélées, pas une preuve de supériorité.'};});
 const valuations=repo.rows('SELECT * FROM p6_valuations WHERE experiment=? ORDER BY at',id).map(r=>({portfolio:r.portfolio,at:r.at,...JSON.parse(r.payload)}));
 const portfolios=s.portfolios.map(p=>{const fees=p.positions.reduce((n,r)=>n.plus(r.payload.fees||0),D(0)).div(e.fx||1),latest=valuations.filter(v=>v.portfolio===p.id).at(-1),fresh=latest&&Date.now()-Date.parse(latest.at)<e.policy.maximum_book_age_seconds*1000;
  const pending=p.positions.some(r=>r.status==='PENDING'),usable=fresh&&latest.cash_eur===p.cash_eur&&latest.cost_basis_eur===p.cost_basis_eur,nav=!pending?p.liquidation_value_eur:usable?latest.liquidation_value_eur:p.liquidation_value_eur;
  const history=valuations.filter(v=>v.portfolio===p.id&&v.liquidation_value_eur!==null);let peak=D(e.policy.initial_eur),drawdown=D(0);for(const v of history){const value=D(v.liquidation_value_eur);if(value.gt(peak))peak=value;if(peak.gt(0))drawdown=Decimal.max(drawdown,peak.minus(value).div(peak));}
  const funded=!!e.started_at&&!(e.mode==='RESEARCH'&&p.id==='MAIN');
  return {...p,funded,liquidation_value_eur:nav,unrealized_pnl_eur:pending&&usable?latest.unrealized_pnl_eur:p.unrealized_pnl_eur,drawdown:funded&&history.length?drawdown.toNumber():null,fees_eur:fees.toFixed(),trades:p.positions.length,pending_settlements:p.positions.filter(r=>r.status==='PENDING').length,profit_eur:nav===null||!funded?null:D(nav).minus(e.policy.initial_eur).toFixed(),roi:nav===null||!funded?null:D(nav).div(e.policy.initial_eur).minus(1).toNumber()};});
 const frameQuality=[...new Map(rows.map(r=>[r.frame_id,r.quality.status])).values()];
 const complete=s.health.cycles.filter(c=>c.status==='COMPLETE').length;
 const campaign=campaignReport(repo,id),validationIndex=repo.one("SELECT payload FROM p6_meta WHERE key='model-validation:last'"),validationRow=validationIndex&&repo.one('SELECT payload FROM p6_meta WHERE key=?','model-validation:'+JSON.parse(validationIndex.payload).hash),modelValidation=validationRow?JSON.parse(validationRow.payload):null;
 return {...s,campaign,model_validation:modelValidation,portfolios,forecasts:rows.slice(-300),prediction_lab:comparison,history:valuations.filter(v=>new Date(v.at).getUTCMinutes()===0||Date.now()-Date.parse(v.at)<3600000),reconciliation:reconcile(repo,id),reviews:repo.rows('SELECT payload FROM p6_reviews ORDER BY rowid DESC LIMIT 50').map(r=>JSON.parse(r.payload)),usage:repo.rows('SELECT * FROM p6_usage'),health:{...s.health,expected:campaign?.expected??s.health.cycles.length,complete:campaign?.complete??complete,availability:campaign?campaign.availability:s.health.cycles.length?complete/s.health.cycles.length:null,jobs:repo.rows('SELECT domain,status,COUNT(*) n FROM p6_jobs WHERE experiment=? GROUP BY domain,status',id),providers:repo.rows('SELECT provider,status,COUNT(*) n FROM p6_provider_requests GROUP BY provider,status'),heartbeat:repo.one("SELECT payload FROM p6_meta WHERE key='heartbeat'")?.payload??null},statistics:{validated_frames:frameQuality.filter(s=>s==='VALIDATED').length,unavailable_frames:frameQuality.filter(s=>s==='UNAVAILABLE').length,discovered_frames:repo.one('SELECT COUNT(DISTINCT frame) n FROM p6_decisions WHERE experiment=?',id).n,distinct_events:new Set(rows.map(r=>r.event)).size,forecasts:rows.filter(r=>r.p_yes!==null).length,decisions:rows.length}};
}
