import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Phase6Repository} from '../src/phase6/repository';
import {CANDIDATE_POLICY,Portfolios,digest,type Observation} from '../src/phase6/schema';
import {qualify,frame} from '../src/phase6/data';
import {riskCheck} from '../src/phase6/risk';
import {book} from './helpers';
import {evaluateFrame} from '../src/phase6/orchestration';
import {Phase6Azure} from '../src/phase6/azure';
import {market} from './helpers';
import {startExperimental} from '../src/phase6/launch';
import {reconcile} from '../src/phase6/reporting';
import {changeMethod} from '../src/phase6/registry';
const at='2026-12-01T10:00:00.000Z';
function fixture(){const dir=mkdtempSync(join(tmpdir(),'survival-p6-')),repo=new Phase6Repository(join(dir,'state.sqlite'));repo.initialize('p6-test','FIXTURE');repo.seedFixture('p6-test','1.0939',at);return {repo,close:()=>{repo.close();rmSync(dir,{recursive:true});}};}
function observation():Observation{return {id:'obs',source:'official',url:'https://example.org/fixture',published_at:at,available_at:at,fetched_at:at,event_at:'2026-12-02T10:00:00.000Z',event_id:'event',entities:['a','b'],version:'1',quality:1,coverage:1,status:'VALIDATED',values:{score_a:2,score_b:1},licence_reference:'fixture-only'};}
function order(repo:Phase6Repository){
 const facts=frame(at,{id:'m',category:'football'},[observation()],'event',['a','b']);repo.putFrame(facts);repo.registerMethod('model-v1',{category:'football',version:'1',kind:'quant'});repo.saveForecast(facts.id,'model-v1','SHADOW_QUANT',{p_yes:.65,uncertainty:[.55,.75],model_version:'1'});
 return {id:'order1',experiment:'p6-test',portfolio:'SHADOW_QUANT' as const,market:'m',event:'event',method:'model-v1',frame:facts.id,side:'YES' as const,stake:'10',limit:'.51',probability:.65,exposure:{cost:'10',domain:'football',event:'event',sources:['official'],method:'model-v1',model:'1'},book:{...book(),observed_at:at},at,event_end_at:'2026-12-02T10:00:00.000Z'};
}
test('Phase 6 initializes six isolated empty portfolios and cannot seed a real fund',()=>{
 const {repo,close}=fixture();try{repo.initialize('real','LIVE');const s=repo.snapshot('real');assert.equal(s.experiment.status,'READY');assert.equal(s.portfolios.length,6);assert.ok(s.portfolios.every(p=>p.cash_eur==='0'));assert.throws(()=>repo.seedFixture('real'),/FIXTURE_MODE_REQUIRED/);assert.throws(()=>repo.initialize('real','LIVE',{...CANDIDATE_POLICY,weekly_loss:'99'}),/IMMUTABLE/);}finally{close();}
});
test('Observed asks, atomic fill, FX, one payment and six independent accounts reconcile',()=>{
 const {repo,close}=fixture();try{const input=order(repo);repo.buy(input);repo.buy(input);assert.equal(repo.rows("SELECT * FROM p6_ledger WHERE kind='BUY'").length,1);assert.equal(repo.cash('p6-test','MAIN').toFixed(),'1093.9');assert.equal(repo.cash('p6-test','SHADOW_QUANT').toFixed(),'1083.9');
 const evidence={final:true,market_id:'m',reference:'fixture-final',available_at:'2026-12-02T12:00:00.000Z'};repo.settle('order1','v1','1',evidence,'2026-12-02T12:01:00.000Z');repo.settle('order1','v1','1',evidence,'2026-12-02T12:01:00.000Z');assert.equal(repo.rows("SELECT * FROM p6_ledger WHERE kind='SETTLEMENT'").length,1);assert.equal(repo.snapshot('p6-test').portfolios.find(p=>p.id==='SHADOW_QUANT')!.cost_basis_eur,'0');assert.throws(()=>repo.run("UPDATE p6_ledger SET amount='999'"),/APPEND_ONLY/);assert.throws(()=>repo.settle('order1','v1','0',evidence,'2026-12-02T12:01:00.000Z'),/CONFLICT/);
 }finally{close();}
});
test('An approved vote cannot bypass registry, frame, price or CASH protection',()=>{
 const {repo,close}=fixture();try{const input=order(repo);assert.throws(()=>repo.buy({...input,portfolio:'MAIN'}),/MODEL_UNVALIDATED/);assert.throws(()=>repo.buy({...input,portfolio:'SHADOW_CASH'}),/CASH_CANNOT_TRADE/);assert.throws(()=>repo.buy({...input,probability:.99}),/FORECAST_MISMATCH/);assert.throws(()=>repo.buy({...input,exposure:{...input.exposure,sources:['other']}}),/SOURCE_EXPOSURE/);assert.equal(repo.rows("SELECT * FROM p6_ledger WHERE kind='BUY'").length,0);}finally{close();}
});

test('A quarantined quantitative method cannot debit even a shadow wallet',()=>{
 const {repo,close}=fixture();try{const input=order(repo),before=repo.cash('p6-test','SHADOW_QUANT').toFixed();changeMethod(repo,input.method,'QUARANTINED',{reason:'UNSUPPORTED_MARKET_SCOPE'});assert.throws(()=>repo.buy(input),/METHOD_QUARANTINED/);assert.equal(repo.cash('p6-test','SHADOW_QUANT').toFixed(),before);assert.equal(repo.rows("SELECT * FROM p6_ledger WHERE kind='BUY'").length,0);}finally{close();}
});
test('A source recovered after the decision and an ambiguous identity cannot enter its frame',()=>{
 assert.equal(qualify([{...observation(),fetched_at:'2026-12-01T11:00:00.000Z'}],'event',['a','b'],at).code,'NOT_AVAILABLE_AT_DECISION');assert.equal(qualify([observation()],'event',['a','c'],at).code,'ENTITY_MISMATCH');assert.equal(qualify([{...observation(),coverage:.5}],'event',['a','b'],at).code,'SOURCE_INSUFFICIENT');assert.equal(observation().values.score_a,2);
});
test('500 financial interruption scenarios roll back both sides and preserve independent wallets',()=>{
 const {repo,close}=fixture();try{const before=repo.rows('SELECT * FROM p6_ledger');for(let i=0;i<500;i++){
  const portfolio=Portfolios[i%6];assert.throws(()=>repo.atomic(()=>{repo.run('INSERT INTO p6_ledger VALUES(?,?,?,?,?,?,?)','interrupted:'+i,'p6-test',portfolio,at,'BUY','-10','x');if(i%2===0)repo.event('interrupted:'+i,'p6-test','BUY',{id:i});throw Error('INJECTED_CRASH');}),/INJECTED/);
  assert.deepEqual(repo.rows('SELECT * FROM p6_ledger'),before);assert.equal(repo.rows('SELECT * FROM p6_events').length,0);
 }}finally{close();}
});
test('Weekly floor includes open positions, fees and pending reservations across 500 risk scenarios',()=>{
 const e={cost:'10',domain:'tennis',event:'a',sources:['source'],model:'v1',method:'elo'};
 for(let i=0;i<500;i++){const realized=-(i%100),open=i%30,reserved=i%20,cost=i%15+1;const result=riskCheck({initial:'1000',realized:String(realized),cash:String(1000+realized-open),daily_realized:'0',method_realized:'0',open:[{...e,cost:String(open)}],reserved:[{...e,cost:String(reserved)}],turnover:'0',proposed:{...e,cost:String(cost)}},CANDIDATE_POLICY);
  if(result.allowed)assert.ok(1000+realized-open-reserved-cost>=900);if(1000+realized-open-reserved-cost<900)assert.equal(result.allowed,false);
 }
});
test('Real Python-to-Node pipeline persists all six opinions and one shadow fill, never MAIN',async()=>{
 const {repo,close}=fixture();try{
  const history=Array.from({length:40},(_,i)=>({event_id:String(i),event_at:new Date(Date.UTC(2026,0,i+1)).toISOString(),available_at:new Date(Date.UTC(2026,0,i+1,2)).toISOString(),domain:'football',competition:'fixture-league',home:'a',away:'b',home_goals:2,away_goals:0,scope:'90_MINUTES'}));
  const m={...market(),id:'pipeline-market',group:'event',books:{YES:{...book(),observed_at:at},NO:{...book(),asset_id:'tokenNO',observed_at:at}},event_end_at:'2026-12-02T10:00:00.000Z'};
  const input={cutoff:at,market:m,observations:[observation()],entities:['a','b'],history,parameters:{home:'a',away:'b',competition:'fixture-league'},target:'HOME' as const,contract:{market_id:m.id,event_id:'event',yes_entity:'a',target:'HOME',scope:'90_MINUTES',evidence_ids:['obs'],station:null,timezone:null,local_day:null,unit:null}};
  await evaluateFrame(repo,'p6-test',input);await evaluateFrame(repo,'p6-test',input);
  assert.equal(repo.rows('SELECT * FROM p6_forecasts').length,6);assert.equal(repo.rows('SELECT * FROM p6_decisions').length,6);assert.equal(repo.rows('SELECT * FROM p6_positions').length,1);assert.equal(repo.cash('p6-test','MAIN').toFixed(),'1093.9');assert.equal(repo.rows("SELECT * FROM p6_positions WHERE portfolio='SHADOW_QUANT'").length,1);
 }finally{close();}
});
test('Azure forecast cache survives a repeated cycle and a timestamp-only refresh without a second paid request',async()=>{
 const {repo,close}=fixture();try{
  let calls=0;const azure=new Phase6Azure(repo,{endpoint:'https://fixture.openai.azure.com',key:'fixture-not-secret',budget:{approved_by_owner:true,total_eur:'1',daily_eur:'1',deployment:'fixture',approved_at:at}},async()=>{calls++;return Response.json({usage:{input_tokens:100,output_tokens:30},model:'fixture',output:[{content:[{type:'output_text',text:JSON.stringify({probability:.65,reason:'Prévision artificielle fondée sur les faits fournis pour le test.',source_ids:['obs'],missing:[]})}]}]});});
  const history=Array.from({length:40},(_,i)=>({event_id:String(i),event_at:new Date(Date.UTC(2026,0,i+1)).toISOString(),available_at:new Date(Date.UTC(2026,0,i+1,2)).toISOString(),domain:'football',competition:'fixture-league',home:'a',away:'b',home_goals:2,away_goals:0,scope:'90_MINUTES'}));
  const m={...market(),id:'pipeline-cache',group:'event',books:{YES:{...book(),observed_at:at},NO:{...book(),asset_id:'tokenNO',observed_at:at}},event_end_at:'2026-12-02T10:00:00.000Z'};
  const contract={market_id:m.id,event_id:'event',yes_entity:'a',target:'HOME',scope:'90_MINUTES',evidence_ids:['obs'],station:null,timezone:null,local_day:null,unit:null};
  const input={cutoff:at,market:m,observations:[observation()],entities:['a','b'],history,parameters:{home:'a',away:'b',competition:'fixture-league'},target:'HOME' as const,contract};
  await evaluateFrame(repo,'p6-test',input,{azure});await evaluateFrame(repo,'p6-test',input,{azure});
  const later='2026-12-01T10:00:30.000Z';await evaluateFrame(repo,'p6-test',{...input,cutoff:later,observations:[{...observation(),id:'obs2',fetched_at:later,available_at:later}],contract:{...contract,evidence_ids:['obs2']}},{azure});
  assert.equal(calls,1);assert.equal(repo.rows('SELECT * FROM p6_usage').length,1);assert.equal(repo.rows('SELECT * FROM p6_datasets').length,1);assert.equal(repo.rows('SELECT * FROM p6_forecasts').length,12);assert.equal(repo.cash('p6-test','MAIN').toFixed(),'1093.9');
 }finally{close();}
});


test('Explicit experimental START funds six independent LIVE accounts once for 168h without approving models',()=>{
 const {repo,close}=fixture();try{
  const id='experimental-week',budget={approved_by_owner:true,total_eur:'100',daily_eur:'20',scope:'LIVE_EXPERIMENT',credits_only:true,credit_coverage_verified:true,deployment:'fixture',approved_at:at},fx={usd_per_eur:'1.0939',reference_date:'2026-12-01',source:'fixture reference',method:'frozen reference'},owner={phrase:'START EXPERIMENTAL '+id,source:'Explicit test authorization'};
  repo.initialize(id,'LIVE');repo.registerMethod('still-research',{domain:'football'});
  assert.throws(()=>startExperimental(repo,id,{...owner,phrase:'START'},budget,fx,'a'.repeat(40),at),/EXPLICIT_OWNER/);
  assert.throws(()=>startExperimental(repo,id,owner,{...budget,total_eur:'300'},fx,'a'.repeat(40),at),/BUDGET/);
  assert.equal(repo.cash(id,'MAIN').toFixed(),'0');
  startExperimental(repo,id,owner,budget,fx,'a'.repeat(40),at);
  assert.equal(startExperimental(repo,id,owner,budget,fx,'a'.repeat(40),at).duplicate,true);
  const state=repo.snapshot(id);assert.equal(state.experiment.status,'RUNNING');assert.equal(Date.parse(state.experiment.end_at)-Date.parse(at),168*3600000);
  assert.equal(state.go_no_go.main,true);assert.equal(state.go_no_go.experimental,true);assert.equal(state.go_no_go.predictive_validated,false);
  assert.equal(repo.method('still-research').status,'RESEARCH');assert.equal(repo.one("SELECT * FROM p6_meta WHERE key LIKE 'frozen:go:%'"),undefined);
  assert.equal(repo.rows("SELECT * FROM p6_ledger WHERE experiment=?",id).length,6);assert.ok(state.portfolios.every(p=>p.cash_eur==='1000'));
  assert.equal(repo.experiment(id).policy.weekly_loss,'100');assert.equal(repo.experiment(id).policy.settlement_margin_hours,6);assert.equal(reconcile(repo,id).ok,true);
  assert.throws(()=>repo.run("UPDATE p6_meta SET payload='{}' WHERE key=?",'frozen:experimental-launch:'+id),/IMMUTABLE/);
 }finally{close();}
});

test('Experimental MAIN executes through Python and five independent votes without approving its model',async()=>{
 const {repo,close}=fixture();try{
  const id='experimental-pipeline',now=new Date().toISOString(),later=new Date(Date.now()+86400000).toISOString(),budget={approved_by_owner:true,total_eur:'100',daily_eur:'20',scope:'LIVE_EXPERIMENT',credits_only:true,credit_coverage_verified:true,deployment:'fixture',approved_at:now};
  repo.initialize(id,'LIVE');startExperimental(repo,id,{phrase:'START EXPERIMENTAL '+id,source:'Explicit test authorization'},budget,{usd_per_eur:'1',reference_date:now.slice(0,10),source:'fixture reference',method:'frozen reference'},'a'.repeat(40),now);
  const obs={...observation(),available_at:now,fetched_at:now,published_at:now,event_at:later};
  const history=Array.from({length:40},(_,i)=>({event_id:String(i),event_at:new Date(Date.UTC(2026,0,i+1)).toISOString(),available_at:new Date(Date.UTC(2026,0,i+1,2)).toISOString(),domain:'football',competition:'fixture-league',home:'a',away:'b',home_goals:2,away_goals:0,scope:'90_MINUTES'}));
  const m={...market(),id:'pipeline-experimental',group:'event',outcome_labels:{YES:'Team A',NO:'Team B'},books:{YES:{...book(),observed_at:now,fee_rate:'.02'},NO:{...book(),asset_id:'tokenNO',observed_at:now}},event_end_at:later};
  const input={cutoff:now,market:m,observations:[obs],entities:['a','b'],history,parameters:{home:'a',away:'b',competition:'fixture-league'},target:'HOME' as const,contract:{market_id:m.id,event_id:'event',yes_entity:'a',target:'HOME',scope:'90_MINUTES',evidence_ids:['obs'],station:null,timezone:null,local_day:null,unit:null}};
  let votes=0;const azure={identity:()=>({deployment:'fixture',prompt_version:'fixture'}),ask:async(_frame:string,actor:string,context:any)=>{if(actor==='SPECIALIST_FORECAST')return {probability:null,reason:'Test indépendant sans prévision IA.',source_ids:['obs'],missing:[]};assert.match(context.facts.mandate,/Expérience autorisée/);assert.equal(context.facts.market.sides[0].outcome,'Team A');assert.ok(Number(context.facts.market.sides[0].quote.fees)>0);assert.equal(context.facts.initial_risk.allowed,true);votes++;return {proposal_hash:context.proposal_hash,vote:'FOR',reason:'Données artificielles vérifiées pour cet essai de bout en bout.',fact_ids:['obs'],material_objection:null,abstention_reason:null,reconsider_if:null,amendment:null};}} as unknown as Phase6Azure;
  const options={azure,council:true,refreshMarket:async()=>({...m,books:{YES:{...m.books.YES,observed_at:new Date().toISOString()},NO:{...m.books.NO,observed_at:new Date().toISOString()}}})};
  await evaluateFrame(repo,id,input,options);await evaluateFrame(repo,id,input,options);
  assert.equal(votes,5);const position=repo.one("SELECT method FROM p6_positions WHERE experiment=? AND portfolio='MAIN'",id);assert.ok(position);assert.ok(repo.cash(id,'MAIN').lt(1000));assert.ok(repo.cash(id,'MAIN').gte(990));assert.equal(repo.method(position.method).status,'RESEARCH');assert.equal(reconcile(repo,id).ok,true);const protocol=JSON.parse(repo.one("SELECT payload FROM p6_meta WHERE key LIKE 'approval-protocol:%'").payload);assert.ok(protocol.test_start>protocol.registered_at);
 }finally{close();}
});
