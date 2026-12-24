import {DatabaseSync} from 'node:sqlite';
import {readFileSync,mkdirSync,existsSync} from 'node:fs';
import {dirname} from 'node:path';
import {D,execute,type Execution} from '../finance';
import type {Book} from '../domain';
import {Portfolios,Policy,CANDIDATE_POLICY,digest,type Portfolio,type State} from './schema';
import {riskCheck,type Exposure} from './risk';
import {qualify} from './data';
import {basketballWinnerScope} from './market-scope';

export class Phase6Repository {
 readonly db:DatabaseSync;
 constructor(path:string){mkdirSync(dirname(path),{recursive:true});if(existsSync(path)){const probe=new DatabaseSync(path,{readOnly:true});try{if(probe.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('ledger','agents','positions')").all().length)throw Error('LEGACY_DATABASE_ISOLATION_REQUIRED');}finally{probe.close();}}this.db=new DatabaseSync(path);this.db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');for(const file of ['001.sql','002.sql','003.sql','004.sql','005.sql'])this.db.exec(readFileSync(new URL('./migrations/'+file,import.meta.url),'utf8'));}
 rows(q:string,...args:any[]):any[]{return this.db.prepare(q).all(...args);}
 one(q:string,...args:any[]):any{return this.db.prepare(q).get(...args);}
 run(q:string,...args:any[]){return this.db.prepare(q).run(...args);}
 atomic<T>(fn:()=>T):T{this.db.exec('BEGIN IMMEDIATE');try{const result=fn();this.db.exec('COMMIT');return result;}catch(e){this.db.exec('ROLLBACK');throw e;}}
 initialize(id:string,mode:'RESEARCH'|'FIXTURE'|'LIVE'='RESEARCH',policy:Policy=CANDIDATE_POLICY){
  Policy.parse(policy);const prior=this.one('SELECT * FROM p6_experiments WHERE id=?',id);
  if(prior){if(prior.policy_hash!==digest(policy)||prior.mode!==mode)throw Error('IMMUTABLE_EXPERIMENT');return;}
  this.atomic(()=>{this.run("INSERT INTO p6_experiments VALUES(?,?,'READY',?,?,NULL,NULL,NULL)",id,mode,JSON.stringify(policy),digest(policy));for(const p of Portfolios)this.run('INSERT INTO p6_portfolios VALUES(?,?)',id,p);});
 }
 /** This explicit fixture-only seed is never available to a LIVE/RESEARCH fund. */
 seedFixture(id:string,fx='1',at=new Date().toISOString()){
  const exp=this.experiment(id);if(exp.mode!=='FIXTURE')throw Error('FIXTURE_MODE_REQUIRED');if(exp.status!=='READY')return;
  if(D(fx).lte(0))throw Error('INVALID_FX');this.atomic(()=>{this.run("UPDATE p6_experiments SET status='RUNNING',started_at=?,end_at=?,fx=? WHERE id=?",at,new Date(Date.parse(at)+168*3600000).toISOString(),fx,id);for(const p of Portfolios)this.run('INSERT INTO p6_ledger VALUES(?,?,?,?,?,?,?)',id+':'+p+':initial',id,p,at,'INITIAL',D(exp.policy.initial_eur).mul(fx).toFixed(),id);});
 }
 experiment(id:string){const row=this.one('SELECT * FROM p6_experiments WHERE id=?',id);if(!row)throw Error('UNKNOWN_EXPERIMENT');if(digest(JSON.parse(row.policy))!==row.policy_hash)throw Error('POLICY_TAMPERED');return {...row,policy:Policy.parse(JSON.parse(row.policy))};}
 cash(exp:string,portfolio:Portfolio){return this.rows('SELECT amount FROM p6_ledger WHERE experiment=? AND portfolio=?',exp,portfolio).reduce((n,r)=>n.plus(r.amount),D(0));}
 method(id:string){const row=this.one('SELECT * FROM p6_methods WHERE id=?',id);if(!row)throw Error('UNKNOWN_METHOD');const payload=JSON.parse(row.payload);if(row.hash!==digest(payload))throw Error('MODEL_TAMPERED');return {...row,payload};}
 registerMethod(id:string,payload:Record<string,unknown>){const expected=digest(payload),definitionKey='frozen:method-definition:'+id,definition=this.one('SELECT payload FROM p6_meta WHERE key=?',definitionKey),existing=this.one('SELECT * FROM p6_methods WHERE id=?',id);if(existing){this.method(id);if((definition?JSON.parse(definition.payload).hash:existing.hash)!==expected)throw Error('IMMUTABLE_MODEL_VERSION');if(!definition)this.run('INSERT INTO p6_meta VALUES(?,?)',definitionKey,JSON.stringify({hash:expected}));return;}this.atomic(()=>{this.run("INSERT INTO p6_methods VALUES(?,'RESEARCH',?,?)",id,JSON.stringify(payload),expected);this.run('INSERT INTO p6_meta VALUES(?,?)',definitionKey,JSON.stringify({hash:expected}));});}
 putDataset(payload:unknown,at:string){const id=digest(payload);this.run('INSERT OR IGNORE INTO p6_datasets VALUES(?,?,?,?)',id,at,JSON.stringify(payload),id);return id;}
 saveForecast(frame:string,method:string,portfolio:Portfolio,payload:{p_yes:number|null;uncertainty:[number,number]|null;model_version:string;[key:string]:unknown}){
  if(payload.p_yes!==null&&(!Number.isFinite(payload.p_yes)||payload.p_yes<0||payload.p_yes>1))throw Error('INVALID_FORECAST');
  const id=digest({frame,method,portfolio}),hash=digest(payload),prior=this.one('SELECT hash FROM p6_forecasts WHERE id=?',id);if(prior&&prior.hash!==hash)throw Error('IMMUTABLE_FORECAST');
  this.run('INSERT OR IGNORE INTO p6_forecasts VALUES(?,?,?,?,?,?)',id,frame,method,portfolio,JSON.stringify(payload),hash);
 }
 event(key:string,experiment:string,kind:string,payload:any,at=new Date().toISOString()){this.run('INSERT OR IGNORE INTO p6_events(key,experiment,at,kind,payload) VALUES(?,?,?,?,?)',key,experiment,at,kind,JSON.stringify(payload));}
 putFrame(value:any){if(value.id!==digest(value.payload))throw Error('FRAME_HASH_MISMATCH');const p=value.payload,q=qualify(p.observations,p.event,p.entities,p.cutoff);if(digest(q)!==digest(p.quality))throw Error('FORGED_DATA_QUALITY');this.atomic(()=>{for(const o of p.observations){const hash=digest(o),old=this.one('SELECT hash FROM p6_observations WHERE id=?',o.id);if(old&&old.hash!==hash)throw Error('OBSERVATION_VERSION_CONFLICT');this.run('INSERT OR IGNORE INTO p6_observations VALUES(?,?,?,?)',o.id,o.available_at,JSON.stringify(o),hash);}this.run('INSERT OR IGNORE INTO p6_frames VALUES(?,?,?,?)',value.id,value.payload.cutoff,JSON.stringify(value.payload),value.id);});}
 transition(id:string,exp:string,portfolio:Portfolio,frame:string,state:State,code:string|null,payload:any){
  const terminal=['EXECUTED','OBSERVATION_ONLY','REJECTED','EXPIRED','QUARANTINED'];const old=this.one('SELECT * FROM p6_decisions WHERE id=?',id);
  if(old){if(old.experiment!==exp||old.portfolio!==portfolio||old.frame!==frame)throw Error('DECISION_ID_COLLISION');if(terminal.includes(old.state)){if(old.state===state&&old.code===code)return;throw Error('TERMINAL_DECISION');}}
  const order=['DISCOVERED','DATA_PENDING','DATA_VALIDATED','FORECAST_COMPUTED','CALIBRATION_CHECKED','PROPOSAL_READY','REVIEWED','RISK_CHECKED','EXECUTION_CHECKED','EXECUTED'];
  if(!old&&state!=='DISCOVERED'||old&&!terminal.includes(state)&&order.indexOf(state)!==order.indexOf(old.state)+1)throw Error('INVALID_TRANSITION');
  this.run('INSERT INTO p6_decisions VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET state=excluded.state,code=excluded.code,payload=excluded.payload',id,exp,portfolio,frame,state,code,JSON.stringify(payload));this.event(id+':'+state,exp,'TRANSITION',{id,portfolio,state,code});
 }
 exposure(exp:string,p:Portfolio,method:string,at:string,proposed:Exposure){
  const e=this.experiment(exp),fx=D(e.fx),open=this.rows("SELECT * FROM p6_positions WHERE experiment=? AND portfolio=? AND status='PENDING'",exp,p).map(r=>({...JSON.parse(r.payload).exposure,cost:D(r.cost).div(fx).toFixed()}));
  const reserved=this.rows('SELECT * FROM p6_reservations WHERE experiment=? AND portfolio=?',exp,p).map(r=>({...JSON.parse(r.payload),cost:D(r.amount).div(fx).toFixed()}));
  const settled=this.rows("SELECT * FROM p6_positions WHERE experiment=? AND portfolio=? AND status='SETTLED'",exp,p).map(r=>({...r,payload:JSON.parse(r.payload)}));
  const pnl=(r:any)=>D(r.payload.payout).minus(r.cost).div(fx);
  return riskCheck({initial:e.policy.initial_eur,realized:settled.reduce((n,r)=>n.plus(pnl(r)),D(0)).toFixed(),cash:this.cash(exp,p).div(fx).toFixed(),daily_realized:settled.filter(r=>r.payload.settled_at.slice(0,10)===at.slice(0,10)).reduce((n,r)=>n.plus(pnl(r)),D(0)).toFixed(),method_realized:settled.filter(r=>r.method===method).reduce((n,r)=>n.plus(pnl(r)),D(0)).toFixed(),open,reserved,turnover:this.rows("SELECT amount FROM p6_ledger WHERE experiment=? AND portfolio=? AND kind='BUY'",exp,p).reduce((n,r)=>n.minus(r.amount),D(0)).div(fx).toFixed(),proposed:{...proposed,cost:D(proposed.cost).div(fx).toFixed()}},e.policy);
 }
 buy(input:{id:string;experiment:string;portfolio:Portfolio;market:string;event:string;method:string;frame:string;side:'YES'|'NO';stake:string;limit:string;probability:number;exposure:Exposure;book:Book;at:string;event_end_at:string}){
  return this.atomic(()=>{
   const old=this.one('SELECT * FROM p6_positions WHERE id=?',input.id);if(old){const payload=JSON.parse(old.payload);if(old.experiment!==input.experiment||old.portfolio!==input.portfolio||payload.order_hash!==digest(input))throw Error('ORDER_ID_COLLISION');return {duplicate:true,position:old};}
   const e=this.experiment(input.experiment);if(e.status!=='RUNNING')throw Error('NOT_RUNNING');if(!Number.isFinite(Date.parse(input.at))||!Number.isFinite(Date.parse(input.event_end_at))||Date.parse(input.at)<Date.parse(e.started_at)||Date.parse(input.at)>=Date.parse(e.end_at)||Date.parse(input.event_end_at)>Date.parse(e.end_at)-e.policy.settlement_margin_hours*3600000||Date.parse(input.event_end_at)<=Date.parse(input.at))throw Error('OUTSIDE_WINDOW');
   if(input.portfolio==='SHADOW_CASH')throw Error('CASH_CANNOT_TRADE');
   if(input.portfolio==='MAIN'&&e.mode==='RESEARCH')throw Error('MAIN_RESEARCH_FORBIDDEN');
   const method=this.method(input.method);if(['QUARANTINED','DISABLED','DEGRADED'].includes(method.status))throw Error('METHOD_'+method.status);if(input.portfolio==='MAIN'&&!this.experimentalAuthorized(e.id)&&(method.status!=='APPROVED'||!method.payload.validation_certificate))throw Error('MODEL_UNVALIDATED');
   if(!Number.isFinite(input.probability)||input.probability<0||input.probability>1)throw Error('UNKNOWN_PROBABILITY');
   const frame=this.one('SELECT * FROM p6_frames WHERE id=?',input.frame);if(!frame||Date.parse(frame.cutoff)>Date.parse(input.at))throw Error('INVALID_FRAME');
   if(Date.parse(input.at)-Date.parse(frame.cutoff)>e.policy.maximum_book_age_seconds*1000)throw Error('STALE_PROPOSAL');
   const facts=JSON.parse(frame.payload);if(facts.event!==input.event||facts.market.id!==input.market||input.exposure.event!==input.event||input.exposure.domain!==facts.market.category||input.exposure.method!==input.method)throw Error('ENTITY_MISMATCH');
   if(e.mode!=='FIXTURE'&&facts.market.category==='basketball'&&!basketballWinnerScope(facts.market))throw Error('BASKETBALL_OUTCOME_SCOPE_MISMATCH');
   if(facts.market.active===false||facts.market.resolved===true)throw Error('MARKET_ALREADY_DECIDED');
   if(facts.market.assets&&facts.market.assets[input.side]!==input.book.asset_id)throw Error('ORDERBOOK_ASSET_MISMATCH');
   if(facts.market.event_end_at&&facts.market.event_end_at!==input.event_end_at)throw Error('TIMING_MISMATCH');
   const bookAge=(Date.parse(input.at)-Date.parse(input.book.observed_at))/1000;if(!Number.isFinite(bookAge)||bookAge<0||bookAge>e.policy.maximum_book_age_seconds||!input.book.evidence)throw Error('STALE_ORDERBOOK');
   if(digest(facts)!==frame.hash)throw Error('FRAME_TAMPERED');
   if(input.portfolio==='MAIN'&&facts.quality?.status!=='VALIDATED')throw Error('SOURCE_INSUFFICIENT');
   const sources=[...new Set<string>((facts.observations||[]).map((o:any)=>o.source))].sort();if(!sources.length||digest(sources)!==digest([...new Set(input.exposure.sources)].sort()))throw Error('SOURCE_EXPOSURE_MISMATCH');
   const saved=this.one('SELECT * FROM p6_forecasts WHERE id=?',digest({frame:input.frame,method:input.method,portfolio:input.portfolio}));if(!saved)throw Error('MISSING_REGISTERED_FORECAST');const forecast=JSON.parse(saved.payload);
   if(saved.hash!==digest(forecast)||forecast.p_yes===null||forecast.model_version!==input.exposure.model)throw Error('FORECAST_MISMATCH');
   const chosen=input.side==='YES'?forecast.p_yes:1-forecast.p_yes;if(Math.abs(chosen-input.probability)>1e-12)throw Error('FORECAST_MISMATCH');
   if(this.one('SELECT id FROM p6_positions WHERE experiment=? AND portfolio=? AND (market=? OR event=?)',e.id,input.portfolio,input.market,input.event))throw Error('DUPLICATE_EVENT');
   const result:Execution=execute(input.book,input.stake,input.limit,input.at);
   if(!result.fills.length)return result;
   const edge=D(input.probability).minus(D(result.spent).div(result.quantity));if(edge.lt(e.policy.minimum_edge))throw Error('NO_DEMONSTRATED_EDGE');
   const risk=this.exposure(e.id,input.portfolio,input.method,input.at,{...input.exposure,cost:result.spent});if(!risk.allowed)throw Error(risk.code!);
   const payload={side:input.side,frame:input.frame,question:facts.market.question??null,url:facts.market.url??null,exposure:{...input.exposure,cost:result.spent},probability:input.probability,fees:result.fees,book:input.book,at:input.at,order_hash:digest(input)};
   this.run('INSERT INTO p6_positions VALUES(?,?,?,?,?,?,\'PENDING\',?,?,?)',input.id,e.id,input.portfolio,input.event,input.market,input.method,result.spent,result.quantity,JSON.stringify(payload));
   this.run('INSERT INTO p6_ledger VALUES(?,?,?,?,?,?,?)',input.id+':buy',e.id,input.portfolio,input.at,'BUY',D(result.spent).negated().toFixed(),input.id);
   result.fills.forEach((f,i)=>this.run('INSERT INTO p6_fills VALUES(?,?,?)',input.id+':'+i,input.id,JSON.stringify(f)));this.event(input.id+':buy',e.id,'BUY',{position:input.id,portfolio:input.portfolio,spent:result.spent},input.at);return result;
  });
 }
 settle(position:string,version:string,payoutPerShare:string,evidence:any,at:string){
  return this.atomic(()=>{const p=this.one('SELECT * FROM p6_positions WHERE id=?',position);if(!p)throw Error('UNKNOWN_POSITION');const hash=digest({payoutPerShare,evidence}),old=this.one('SELECT * FROM p6_settlements WHERE position=? AND version=?',position,version);if(old){if(old.hash!==hash)throw Error('RESOLUTION_VERSION_CONFLICT');return {duplicate:true};}
   if(!evidence?.final||evidence.market_id!==p.market||!evidence.reference||!Number.isFinite(Date.parse(evidence.available_at))||Date.parse(evidence.available_at)>Date.parse(at)||D(payoutPerShare).lt(0)||D(payoutPerShare).gt(1))throw Error('INVALID_OFFICIAL_RESOLUTION');
   if(p.status==='SETTLED')throw Error('RESOLUTION_CORRECTION_REQUIRES_REVIEW');
   const payout=D(p.quantity).mul(payoutPerShare).toFixed();this.run('INSERT INTO p6_settlements VALUES(?,?,?,?)',position,version,hash,payout);this.run('INSERT INTO p6_ledger VALUES(?,?,?,?,?,?,?)',position+':settlement:'+version,p.experiment,p.portfolio,at,'SETTLEMENT',payout,position);this.run("UPDATE p6_positions SET status='SETTLED',payload=? WHERE id=?",JSON.stringify({...JSON.parse(p.payload),payout,settled_at:at,evidence}),position);this.event(position+':settlement:'+version,p.experiment,'SETTLEMENT',{position,payout},at);return {payout};});
 }
 experimentalAuthorized(id:string){const e=this.experiment(id),row=this.one('SELECT payload FROM p6_meta WHERE key=?','frozen:experimental-launch:'+id);if(e.mode!=='LIVE'||!e.started_at||!row)return false;const record=JSON.parse(row.payload);return record.kind==='EXPERIMENTAL'&&record.paper_only===true&&record.predictive_validation===false&&record.policy_hash===e.policy_hash;}
 mainReady(id:string){if(this.experimentalAuthorized(id))return this.experiment(id).status==='RUNNING';const e=this.experiment(id),go=this.one('SELECT payload FROM p6_meta WHERE key=?','frozen:go:'+id),champions=this.one('SELECT payload FROM p6_meta WHERE key=?','frozen:champions:'+id);if(e.mode!=='LIVE'||e.status!=='RUNNING'||!go||!champions)return false;const methods=Object.values(JSON.parse(champions.payload));return methods.length>0&&methods.every((id:any)=>{const m=this.method(id);return m.status==='APPROVED'&&!!m.payload.validation_certificate&&!!m.payload.calibrator;});}
 snapshot(id:string){const e=this.experiment(id),fx=D(e.fx||1);return {schema_version:1,experiment:e,generated_at:new Date().toISOString(),portfolios:Portfolios.map(p=>{const ps=this.rows('SELECT * FROM p6_positions WHERE experiment=? AND portfolio=?',id,p).map(r=>({...r,payload:JSON.parse(r.payload)})),open=ps.filter(x=>x.status==='PENDING'),cost=open.reduce((n,r)=>n.plus(r.cost),D(0)),cash=this.cash(id,p);return {id:p,official:p==='MAIN',cash_eur:cash.div(fx).toFixed(),cost_basis_eur:cost.div(fx).toFixed(),realized_pnl_eur:ps.filter(x=>x.status==='SETTLED').reduce((n,r)=>n.plus(D(r.payload.payout).minus(r.cost)),D(0)).div(fx).toFixed(),unrealized_pnl_eur:open.length?null:'0',liquidation_value_eur:open.length?null:cash.div(fx).toFixed(),maximum_open_loss_eur:cost.div(fx).toFixed(),positions:ps};}),methods:this.rows('SELECT id,status,payload FROM p6_methods').map(x=>({...x,payload:JSON.parse(x.payload)})),activity:this.rows('SELECT * FROM p6_events WHERE experiment=? ORDER BY seq DESC LIMIT 100',id).map(x=>({...x,payload:JSON.parse(x.payload)})),health:{cycles:this.rows('SELECT * FROM p6_cycles ORDER BY expected_at DESC LIMIT 100')},go_no_go:{main:this.mainReady(id),experimental:this.experimentalAuthorized(id),predictive_validated:this.mainReady(id)&&!this.experimentalAuthorized(id),reason:this.experimentalAuthorized(id)?'Experimental paper fund authorized; models NOT predictively validated':this.mainReady(id)?'Certified official fund running':'Validation and explicit owner authorization required'}};}
 close(){this.db.close();}
}
