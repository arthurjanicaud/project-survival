import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {existsSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {D,execute} from '../finance';
import type {Market} from '../domain';
import {frame} from './data';
import {Portfolios,digest,type Observation} from './schema';
import {Phase6Repository} from './repository';
import {matchContract} from './identity';
import {Phase6Azure,ForecastOpinion} from './azure';
import {Review,reviewWithAmendment,Arbitration,arbitrateDossier} from './council';
import {independentContext,councilForecast,councilMarket} from './context';
import {calibrated} from './launch';
import {registerProtocol,changeMethod} from './registry';
import {BASKETBALL_SCOPE_VERSION} from './market-scope';

const root=fileURLToPath(new URL('../../../',import.meta.url));
const quantCode=digest(readFileSync(join(root,'quant/models.py'),'utf8').replace(/\r\n/g,'\n'));
export async function computeQuant(request:unknown,timeout=30000){
 const python=process.env.SURVIVAL_PYTHON||(process.platform==='win32'&&existsSync(join(root,'.venv/Scripts/python.exe'))?join(root,'.venv/Scripts/python.exe'):'python3');
 // Bound argv/context size; no secrets are sent to the model process.
 const input=JSON.stringify(request);if(input.length>500000)throw Error('QUANT_INPUT_TOO_LARGE');
 const env=Object.fromEntries(Object.entries(process.env).filter(([k,v])=>typeof v==='string'&&!/(TOKEN|PASSWORD|SECRET|API_KEY|STATE_KEY)/.test(k))) as Record<string,string>;
 return await new Promise<any>((resolve,reject)=>{
  const child=spawn(python,['-m','quant.cli'],{cwd:root,env,windowsHide:true,stdio:['pipe','pipe','pipe']});let stdout='',stderr='';const timer=setTimeout(()=>{child.kill();reject(Error('QUANT_TIMEOUT'));},timeout);
  child.stdout.on('data',chunk=>{stdout+=chunk;if(stdout.length>1000000){child.kill();reject(Error('QUANT_OUTPUT_TOO_LARGE'));}});child.stderr.on('data',chunk=>{stderr=(stderr+chunk).slice(-2000);});child.stdin.on('error',()=>{});
  child.on('error',e=>{clearTimeout(timer);reject(e);});child.on('close',code=>{clearTimeout(timer);try{if(!stdout.trim())throw Error('QUANT_EMPTY_RESPONSE:exit='+code);const result=JSON.parse(stdout);if(code!==0||!result.ok)throw Error('QUANT_REJECTED_INPUT:'+String(result.code||code));resolve(result.result);}catch(error){reject(error);}});child.stdin.end(input);
 });
}
export type FrameInput={cutoff:string;market:Market;observations:Observation[];entities:string[];history:any[];parameters:Record<string,unknown>;target?:'HOME'|'DRAW'|'AWAY'|number;contract?:unknown};
export type EvaluationOptions={azure?:Phase6Azure;council?:boolean;refreshMarket?:(id:string)=>Promise<Market>};
export async function evaluateFrame(repo:Phase6Repository,experiment:string,input:FrameInput,options:EvaluationOptions={}){
 const e=repo.experiment(experiment);if(e.mode!=='FIXTURE'&&Date.parse(input.cutoff)>Date.now())throw Error('FUTURE_DECISION_CUTOFF');
 const contract=matchContract(input.market,input.entities,input.observations,input.contract,input.parameters,input.target);
 const historyHash=repo.putDataset(input.history,input.cutoff);
 const f=frame(input.cutoff,input.market,input.observations,input.market.group,input.entities,{history_hash:historyHash,quant_code:quantCode,parameters:input.parameters,target:input.target??null,contract:input.contract??null});repo.putFrame(f);
 const finished=repo.rows("SELECT portfolio,state,code FROM p6_decisions WHERE experiment=? AND frame=? AND state IN ('EXECUTED','OBSERVATION_ONLY','REJECTED','EXPIRED','QUARANTINED')",experiment,f.id);if(finished.length===6)return {frame:f.id,quality:f.payload.quality,outputs:finished.map(p=>({...p,duplicate:true}))};
 const baselineBook=input.market.books.YES;
 const baselineAge=baselineBook?(Date.parse(input.cutoff)-Date.parse(baselineBook.observed_at))/1000:null;
 const pMarket=baselineBook?.asks[0]&&baselineBook?.bids[0]&&baselineAge!==null&&baselineAge>=0&&baselineAge<=e.policy.maximum_book_age_seconds&&D(baselineBook.bids[0].price).lte(baselineBook.asks[0].price)?D(baselineBook.asks[0].price).plus(baselineBook.bids[0].price).div(2).toNumber():null;
 let result:any={probability:null,reason:'SOURCE_INSUFFICIENT',registry_status:'RESEARCH'};
 if(f.payload.quality.status==='VALIDATED'&&contract.ok)result=await computeQuant({domain:input.market.category,history:input.history,parameters:input.parameters,cutoff:input.cutoff});
 let pQuant:number|null=typeof result.probability==='number'?result.probability:null;
 if(result.probabilities&&input.target!==undefined)pQuant=result.probabilities[input.target]??null;
 let llm:any=null,llmStatus=options.azure?'NOT_REQUESTED_INSUFFICIENT_EVIDENCE':'AZURE_BUDGET_NOT_APPROVED',llmOrigin:any=null;
 if(options.azure&&contract.ok&&f.payload.quality.status==='VALIDATED'){
  const packed=independentContext(input),cacheKey='llm-material:'+digest({material:packed.material,model:options.azure.identity()}),pending=JSON.stringify({status:'PENDING',owner:crypto.randomUUID(),frame:f.id,at:input.cutoff});let acquired=false;
  try{
   const prior=repo.atomic(()=>{const row=repo.one('SELECT payload FROM p6_meta WHERE key=?',cacheKey);if(row)return JSON.parse(row.payload);repo.run('INSERT INTO p6_meta VALUES(?,?)',cacheKey,pending);acquired=true;return null;});
   if(prior){if(!prior.value)throw Error('AZURE_MATERIAL_RESPONSE_UNKNOWN');llm=prior.value;llmOrigin={frame:prior.frame,at:prior.at};llmStatus=prior.frame===f.id?'MEASURED':'REUSED_UNCHANGED_FACTS';}
   else{llm=await options.azure.ask(f.id,'SPECIALIST_FORECAST',packed.context,ForecastOpinion);if(llm.source_ids.some((id:string)=>!input.observations.some(o=>o.id===id)))throw Error('UNKNOWN_CITATION');llmStatus='MEASURED';llmOrigin={frame:f.id,at:input.cutoff};repo.run('UPDATE p6_meta SET payload=? WHERE key=? AND payload=?',JSON.stringify({status:'SUCCESS',value:llm,...llmOrigin}),cacheKey,pending);}
  }catch(error){llm=null;llmStatus=String(error).replace(/^Error: /,'');if(acquired){const call=repo.one("SELECT status FROM p6_calls WHERE frame=? AND actor='SPECIALIST_FORECAST' ORDER BY at DESC LIMIT 1",f.id);if(call){llmStatus='AZURE_MATERIAL_RESPONSE_UNKNOWN';repo.run('UPDATE p6_meta SET payload=? WHERE key=? AND payload=?',JSON.stringify({...JSON.parse(pending),status:'UNKNOWN'}),cacheKey,pending);}else repo.run('DELETE FROM p6_meta WHERE key=? AND payload=?',cacheKey,pending);}}
 }
 const hybridRow=repo.one("SELECT payload FROM p6_meta WHERE key=?",'validated-hybrid:'+input.market.category),hybrid=hybridRow?JSON.parse(hybridRow.payload):null;
 const pHybrid=hybrid?.status==='VALIDATED'&&pQuant!==null&&llm?.probability!==null&&llm?.probability!==undefined&&pMarket!==null&&Array.isArray(hybrid.weights)&&hybrid.weights.length===3&&hybrid.weights.every((w:number)=>Number.isFinite(w)&&w>=0)&&Math.abs(hybrid.weights.reduce((a:number,b:number)=>a+b,0)-1)<1e-10?hybrid.weights[0]*pMarket+hybrid.weights[1]*pQuant+hybrid.weights[2]*llm.probability:null;
 const scope={...Object.fromEntries(['competition','surface','best_of','game_version','model'].filter(k=>input.parameters[k]!==undefined).map(k=>[k,input.parameters[k]])),...(input.market.category==='basketball'?{market_contract_version:BASKETBALL_SCOPE_VERSION}:{})};
 const modelVersion=digest({domain:input.market.category,quant_code:quantCode,scope});
 const championRow=repo.one('SELECT payload FROM p6_meta WHERE key=?','frozen:champions:'+experiment),championId=championRow?JSON.parse(championRow.payload)[input.market.category]:null;
 const champion=championId?repo.method(championId):null;
 const mainQualified=!!champion&&champion.status==='APPROVED'&&champion.payload.quant_code===quantCode&&digest(champion.payload.scope)===digest(scope)&&!!champion.payload.validation_certificate;
 const experimental=repo.experimentalAuthorized(experiment);
 const pCalibrated=mainQualified?calibrated(champion.payload.calibrator,pQuant):null;
 const outputs=[];
 for(const portfolio of Portfolios){
  const method=portfolio==='MAIN'&&championId?championId:input.market.category+':'+portfolio+':'+modelVersion.slice(0,16);if(!(portfolio==='MAIN'&&championId))repo.registerMethod(method,{domain:input.market.category,portfolio,version:modelVersion,quant_code:quantCode,scope,status_note:'No approval by implementation'});
  const probability=portfolio==='MAIN'?(mainQualified?pCalibrated:experimental?pQuant:null):portfolio==='SHADOW_QUANT'?pQuant:portfolio==='SHADOW_BASELINE'?pMarket:portfolio==='SHADOW_LLM'?llm?.probability??null:portfolio==='SHADOW_HYBRID'?pHybrid:null;
  if(portfolio==='SHADOW_QUANT'&&probability!==null&&experimental&&!repo.one('SELECT payload FROM p6_meta WHERE key=?','approval-protocol:'+method)){
   const registeredAt=new Date();
   const testStart=new Date(Math.ceil((registeredAt.getTime()+60000)/3600000)*3600000).toISOString();
   if(testStart<e.end_at){
    registerProtocol(repo,method,{registered_at:registeredAt.toISOString(),train_end:e.started_at,validation_end:testStart,test_start:testStart,test_end:e.end_at,minimum_events:100,minimum_trades:10,minimum_net_return:0,owner_authorized:true});
    if(repo.method(method).status==='RESEARCH')changeMethod(repo,method,'SHADOW',{preregistered:true,experiment});
   }
  }
  if(portfolio==='SHADOW_QUANT'&&probability!==null&&e.mode==='RESEARCH'){
   const campaign=repo.one('SELECT payload FROM p6_meta WHERE key=?','frozen:research:'+experiment),protocol=campaign&&JSON.parse(campaign.payload).validation_protocol;
   if(protocol&&Date.now()<Date.parse(protocol.test_start)&&!repo.one('SELECT payload FROM p6_meta WHERE key=?','approval-protocol:'+method)){
    registerProtocol(repo,method,{...protocol,registered_at:new Date().toISOString(),owner_authorized:true});if(repo.method(method).status==='RESEARCH')changeMethod(repo,method,'SHADOW',{preregistered:true,experiment});
   }
  }
  const values={experimental,predictive_validated:mainQualified,p_market:pMarket,p_model_raw:pQuant,p_model_calibrated:pCalibrated,p_llm_raw:llm?.probability??null,p_hybrid:pHybrid,p_yes:probability,uncertainty:null,model_version:modelVersion,quant_result:result,hybrid_weights:hybrid?.weights??null,hybrid_note:'Combination requires an imported validation artifact; no fabricated hybrid forecast.',llm_status:llmStatus,llm_reason:llm?.reason??null,llm_origin:llmOrigin,llm_model:options.azure?.identity()??null};
  repo.saveForecast(f.id,method,portfolio,values);const id=digest({experiment,portfolio,frame:f.id});
  const previous=repo.one('SELECT state FROM p6_decisions WHERE id=?',id);if(previous&&['EXECUTED','OBSERVATION_ONLY','REJECTED','EXPIRED','QUARANTINED'].includes(previous.state)){outputs.push({portfolio,state:previous.state,duplicate:true});continue;}
  const sequence=['DISCOVERED','DATA_PENDING','DATA_VALIDATED','FORECAST_COMPUTED','CALIBRATION_CHECKED','PROPOSAL_READY','REVIEWED','RISK_CHECKED','EXECUTION_CHECKED','EXECUTED'];
  const advance=(state:any,payload:any=values)=>{const old=repo.one('SELECT state FROM p6_decisions WHERE id=?',id);if(!old||sequence.indexOf(old.state)<sequence.indexOf(state))repo.transition(id,experiment,portfolio,f.id,state,null,payload);};
  if(repo.one('SELECT id FROM p6_positions WHERE id=?',id)){for(const state of sequence)advance(state,{recovered_position:id});outputs.push({portfolio,state:'EXECUTED',recovered:true});continue;}
  advance('DISCOVERED');
  const end=(code:string)=>{repo.transition(id,experiment,portfolio,f.id,'OBSERVATION_ONLY',code,values);outputs.push({portfolio,code});};
  advance('DATA_PENDING');
  if(f.payload.quality.status!=='VALIDATED'){end(f.payload.quality.code||'SOURCE_INSUFFICIENT');continue;}
  if(!contract.ok){end(contract.code!);continue;}
  advance('DATA_VALIDATED');
  if(portfolio==='MAIN'&&!mainQualified&&!experimental){end('MODEL_UNVALIDATED');continue;}
  if(portfolio==='SHADOW_CASH'){end('CASH_REFERENCE');continue;}
  if(probability===null){end(portfolio==='SHADOW_LLM'?llmStatus:'NO_SUPPORTED_FORECAST');continue;}
  if(repo.one('SELECT id FROM p6_positions WHERE experiment=? AND portfolio=? AND (market=? OR event=?)',experiment,portfolio,input.market.id,input.market.group)){end('DUPLICATE_EVENT');continue;}
  advance('FORECAST_COMPUTED');advance('CALIBRATION_CHECKED');
  const choices=(['YES','NO'] as const).flatMap(side=>{const b=input.market.books[side];if(!b?.asks.length)return [];const price=D(b.asks[0].price),p=side==='YES'?probability:1-probability,fee=D(b.fee_rate).mul(price.mul(D(1).minus(price)).pow(b.fee_exponent));return [{side,book:b,price,p,edge:D(p).minus(price).minus(fee)}];}).sort((a,b)=>b.edge.cmp(a.edge));
  const choice=choices[0];if(!choice||choice.edge.lt(e.policy.minimum_edge)){end('NO_DEMONSTRATED_EDGE');continue;}
  const shadowCampaign=e.mode==='RESEARCH'&&portfolio!=='MAIN'&&!!repo.one('SELECT payload FROM p6_meta WHERE key=?','frozen:research:'+experiment);
  if((!['FIXTURE','LIVE'].includes(e.mode)&&!shadowCampaign)||e.status!=='RUNNING'){end('RESEARCH_UNFUNDED');continue;}
  if(portfolio==='MAIN'&&(!options.council||!options.azure)){end('COUNCIL_UNAVAILABLE');continue;}
  advance('PROPOSAL_READY');
  let executionChoice=choice,executionStake=D('10').mul(e.fx).toFixed(),executionLimit=choice.price.toFixed();
  if(portfolio==='SHADOW_QUANT'){
   const preview=execute(choice.book,executionStake,executionLimit,input.cutoff);if(!preview.fills.length){end(preview.reason);continue;}
   const risk=repo.exposure(experiment,portfolio,method,input.cutoff,{cost:preview.spent,domain:input.market.category,event:input.market.group,sources:[...new Set(input.observations.map(o=>o.source))],model:modelVersion,method});if(!risk.allowed){end(risk.code!);continue;}
  }
  const auditOnly=shadowCampaign&&portfolio==='SHADOW_QUANT',needsCouncil=portfolio==='MAIN'||portfolio==='SHADOW_HYBRID'||auditOnly;
  if(options.council&&options.azure&&needsCouncil){
   const proposal={market:input.market.id,side:choice.side,amount:D('10').mul(e.fx).toFixed(),limit:choice.price.toFixed(),version:1,model_probability:probability};
   const marketPacket=councilMarket(input,proposal.amount,probability);
   const quoted=marketPacket.sides.find(side=>side.side===proposal.side)?.quote;
   const initialRisk=quoted&&D(quoted.total).gt(0)?repo.exposure(experiment,portfolio,method,input.cutoff,{cost:quoted.total,domain:input.market.category,event:input.market.group,sources:[...new Set(input.observations.map(o=>o.source))],model:modelVersion,method}):null;
   let reviewed=await reviewWithAmendment(repo,f.id,proposal,{mandate:experimental?'Expérience autorisée en argent fictif. La validation hors échantillon et la calibration sont encore inconnues. Ce statut est une limite commune connue et ne suffit pas à justifier une abstention. Évalue les faits et les coûts du dossier. Vote FOR ou AGAINST si tu peux juger, avec une raison spécifique. ABSTAIN seulement si une donnée indispensable manque et empêche de te prononcer.':null,market:marketPacket,initial_risk:initialRisk,observations:input.observations,forecast:councilForecast(values),exposure:Object.fromEntries(Object.entries(repo.snapshot(experiment).portfolios.find(p=>p.id===portfolio)!).filter(([key])=>key!=='positions'))},(actor,context)=>options.azure!.ask(f.id,actor,context,Review));if(reviewed.tally.decision==='CHAIR_REVIEW')reviewed=await arbitrateDossier(repo,reviewed.id,context=>options.azure!.ask(f.id,'CHAIR',context,Arbitration));if(auditOnly){repo.event(id+':council-ablation',experiment,'COUNCIL_RESEARCH_REVIEW',{review:reviewed.id,decision:reviewed.tally.decision,quant_execution_independent:true});advance('REVIEWED',{audit_only:true,review:reviewed.id});}else{if(reviewed.tally.decision!=='APPROVE'){end('COUNCIL_'+reviewed.tally.decision);continue;}const side=reviewed.proposal.side as 'YES'|'NO',book=input.market.books[side];if(!book){end('INSUFFICIENT_LIQUIDITY');continue;}executionChoice={...choice,side,book,p:side==='YES'?probability:1-probability};executionStake=reviewed.proposal.amount;executionLimit=reviewed.proposal.limit;advance('REVIEWED',reviewed);}}
  else advance('REVIEWED',{...values,review:'Deterministic comparator path; no fabricated council speeches or votes.'});
  try{
   let executionAt=input.cutoff;
   if(e.mode!=='FIXTURE'){
    if(!options.refreshMarket)throw Error('FRESH_EXECUTION_QUOTE_REQUIRED');const fresh=await options.refreshMarket(input.market.id);executionAt=new Date().toISOString();
    if(!fresh.active||fresh.resolved||fresh.group!==input.market.group||fresh.event_end_at!==input.market.event_end_at)throw Error('MARKET_CHANGED_AFTER_REVIEW');
    const book=fresh.books[executionChoice.side];if(!book||book.asset_id!==executionChoice.book.asset_id)throw Error('ORDERBOOK_ASSET_MISMATCH');executionChoice={...executionChoice,book};
   }
   const preview=execute(executionChoice.book,executionStake,executionLimit,executionAt);if(!preview.fills.length){end(preview.reason);continue;}
   const exposure={cost:preview.spent,domain:input.market.category,event:input.market.group,sources:[...new Set(input.observations.map(o=>o.source))],model:modelVersion,method};
   const risk=repo.exposure(experiment,portfolio,method,executionAt,exposure);if(!risk.allowed)throw Error(risk.code!);advance('RISK_CHECKED',risk);advance('EXECUTION_CHECKED',preview);
   const execution=repo.buy({id,experiment,portfolio,market:input.market.id,event:input.market.group,method,frame:f.id,side:executionChoice.side,stake:executionStake,limit:executionLimit,probability:executionChoice.p,exposure:{cost:'0',domain:input.market.category,event:input.market.group,sources:[...new Set(input.observations.map(o=>o.source))],model:modelVersion,method},book:executionChoice.book,at:executionAt,event_end_at:input.market.event_end_at});
   if('fills' in execution&&execution.fills.length){repo.transition(id,experiment,portfolio,f.id,'EXECUTED',null,execution);outputs.push({portfolio,execution});}else end('INSUFFICIENT_LIQUIDITY');
  }catch(error){repo.transition(id,experiment,portfolio,f.id,'REJECTED',String(error).replace(/^Error: /,''),values);outputs.push({portfolio,error:String(error)});}
 }
 return {frame:f.id,quality:f.payload.quality,outputs};
}
