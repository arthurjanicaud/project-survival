import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Phase6Repository} from '../src/phase6/repository';
import {Phase6Runtime,checkpoint,restoreCheckpoint,publishLocal} from '../src/phase6/runtime';
import {reconcile} from '../src/phase6/reporting';
import {tallyReview,Review,reviewDossier,arbitrateDossier,reviewWithAmendment} from '../src/phase6/council';
import {Phase6Azure} from '../src/phase6/azure';
import {changeMethod,registerProtocol} from '../src/phase6/registry';
import {frame} from '../src/phase6/data';
import {liquidateValue} from '../src/phase6/valuation';
import {notifyLater,deliverNotifications} from '../src/phase6/outbox';
import {book} from './helpers';
import {digest} from '../src/phase6/schema';
import {recordLabel} from '../src/phase6/reporting';
import {closeCalendar,startCertified} from '../src/phase6/launch';
import {researchSelection,settlementSelection,incrementalHistory,sportsFrame,modelCompatible,collectResearch,discoveryOpen,expireOldCollections} from '../src/phase6/collector';
import {market} from './helpers';
import {providerTransport,PublicDataStore} from '../src/phase6/providers';
import {decodeRemote} from '../src/phase6/remote-state';
import {seal,sha,snapshot} from '../src/node/persistence';
import {prepareCampaign,campaignReport} from '../src/phase6/campaign';
import {evaluateFrame} from '../src/phase6/orchestration';
import {councilForecast} from '../src/phase6/context';
import {buildPredictiveProof,methodDataset} from '../src/phase6/proof';
import {Markets} from '../src/markets';
import {basketballWinnerScope} from '../src/phase6/market-scope';
import {matchContract} from '../src/phase6/identity';
const at='2026-12-01T10:00:00.000Z';
const proposal={market:'m',side:'YES' as const,amount:'10',limit:'0.5',version:1,model_probability:.65};
const opinion=(actor:string,vote:'FOR'|'AGAINST'|'ABSTAIN'='FOR')=>({actor,amendment:null,proposal_hash:digest(proposal),vote,reason:'Argument vérifiable et indépendant à partir du dossier.',fact_ids:[],material_objection:null,abstention_reason:vote==='ABSTAIN'?'Une donnée essentielle reste indisponible pour conclure.':null,reconsider_if:vote==='ABSTAIN'?'Après vérification de la donnée manquante.':null});
function local(){const dir=mkdtempSync(join(tmpdir(),'survival-p6-services-')),path=join(dir,'state.sqlite'),repo=new Phase6Repository(path);repo.initialize('services','FIXTURE');repo.seedFixture('services','1.1',at);return {dir,path,repo,close:()=>{repo.close();rmSync(dir,{recursive:true,force:true});}};}
test('A disk reopen and authenticated encrypted restore retain all six exact balances',()=>{
 const f=local();try{const key=Buffer.alloc(32,13),backup=join(f.dir,'backup.enc');checkpoint(f.repo,'services',f.path,backup,key);const restored=join(f.dir,'restored.sqlite');restoreCheckpoint(backup,restored,'services',key);let copy=new Phase6Repository(restored);assert.equal(reconcile(copy,'services').ok,true);assert.ok(copy.snapshot('services').portfolios.every(p=>p.cash_eur==='1000'));copy.close();copy=new Phase6Repository(restored);assert.equal(copy.rows('SELECT * FROM p6_ledger').length,6);copy.close();assert.throws(()=>restoreCheckpoint(backup,join(f.dir,'bad.sqlite'),'services',Buffer.alloc(32,14)));const b=readFileSync(backup);b[b.length-1]^=1;writeFileSync(backup,b);assert.throws(()=>restoreCheckpoint(backup,join(f.dir,'tampered.sqlite'),'services',key),/HASH/);}finally{f.close();}
});
test('Durable domain queues reclaim expired leases; a completed cycle cannot execute twice',async()=>{
 const f=local();try{const r=new Phase6Runtime(f.repo,'services');for(const domain of ['tennis','football','basketball','esport','weather'])r.enqueue(domain,'RESEARCH',{domain},domain,at);const job=r.claim();assert.ok(job);f.repo.run("UPDATE p6_jobs SET lease_until='2000-01-01' WHERE id=?",job.id);assert.equal(r.claim()!.id,job.id);f.repo.run("UPDATE p6_jobs SET status='READY',lease_until=NULL");let calls=0;await r.cycle(at,async()=>{await r.process(async()=>{calls++;});});await r.cycle(at,async()=>{calls+=100;});assert.equal(calls,5);const out=publishLocal(f.repo,'services',join(f.dir,'state.json'));assert.equal(out.health.complete,1);assert.equal(out.portfolios.length,6);}finally{f.close();}
});
test('Configured council accepts 3 FOR / 2 abstentions, handles missing chair and does not default to abstention',()=>{
 const all=['SPECIALIST','QUANT','RISK','CONTRA','CHAIR'];assert.equal(tallyReview(all.map((a,i)=>opinion(a,i<3?'FOR':'ABSTAIN')),proposal).decision,'APPROVE');assert.equal(tallyReview(all.slice(0,4).map(a=>opinion(a)),proposal).decision,'CANCEL');assert.equal(tallyReview(all.slice(1).map((a,i)=>opinion(a,i<2?'FOR':'AGAINST')),proposal).decision,'CHAIR_REVIEW');assert.equal(tallyReview(all.slice(1).map((a,i)=>opinion(a,i<2?'FOR':'AGAINST')),proposal,'CANCEL',true).decision,'CANCEL');assert.throws(()=>tallyReview([{...opinion('CHAIR','ABSTAIN'),abstention_reason:null}],proposal),/UNJUSTIFIED/);assert.equal(tallyReview(all.map((a,i)=>opinion(a,i===0?'FOR':i===1?'AGAINST':'ABSTAIN')),proposal,undefined,true).decision,'POSTPONE');
});
test('Initial council calls are independent; unchanged review is reused without a second invoice',async()=>{
 const f=local();try{const value=frame(at,{id:'m'},[],'event',[]);f.repo.putFrame(value);let calls=0;const ask=async(actor:string,c:any)=>{assert.equal(c.opinions,undefined);calls++;const {actor:_,...o}=opinion(actor);return o;};const result=await reviewDossier(f.repo,value.id,proposal,{typed_fact:4},ask);assert.equal(result.tally.decision,'APPROVE');await reviewDossier(f.repo,value.id,proposal,{typed_fact:4},ask);assert.equal(calls,5);assert.equal(result.probability_unchanged,.65);}finally{f.close();}
});
test('Azure consumes no credit without owner budget and never replays an unknown paid response',async()=>{
 const f=local();try{let calls=0;const no=new Phase6Azure(f.repo,{},async()=>{calls++;throw Error('should not call');});await assert.rejects(()=>no.ask('frame','QUANT',{},Review),/BUDGET_NOT_APPROVED/);assert.equal(calls,0);
 const azure=new Phase6Azure(f.repo,{endpoint:'https://fixture.openai.azure.com',key:'fixture-not-secret',budget:{approved_by_owner:true,total_eur:'1',daily_eur:'1',deployment:'fixture-only',approved_at:at}},async()=>{calls++;throw Error('INJECTED_NETWORK_LOSS');});await assert.rejects(()=>azure.ask('frame','QUANT',{},Review),/NETWORK_LOSS/);await assert.rejects(()=>azure.ask('frame','QUANT',{},Review),/PREVIOUS_RESPONSE_UNKNOWN/);assert.equal(calls,1);assert.equal(f.repo.one('SELECT status FROM p6_usage').status,'UNKNOWN');}finally{f.close();}
});
test('A successful Azure response records observed tokens separately from upper cost assumptions',async()=>{
 const f=local();try{let calls=0;const {actor:_,...o}=opinion('QUANT');const azure=new Phase6Azure(f.repo,{endpoint:'https://fixture.openai.azure.com',key:'fixture-not-secret',budget:{approved_by_owner:true,total_eur:'1',daily_eur:'1',deployment:'fixture-only',approved_at:at}},async()=>{calls++;return Response.json({usage:{input_tokens:100,output_tokens:30},model:'fixture',output:[{content:[{type:'output_text',text:JSON.stringify(o)}]}]});});await azure.ask('frame','QUANT',{},Review);await azure.ask('frame','QUANT',{},Review);assert.equal(calls,1);const usage=f.repo.one('SELECT * FROM p6_usage');assert.equal(usage.input_tokens,100);assert.equal(usage.output_tokens,30);assert.equal(usage.invoice_eur,null);}finally{f.close();}
});
test('A method cannot skip validation, self-approve, change its preregistration or reactivate after quarantine',()=>{
 const f=local();try{f.repo.registerMethod('v1',{domain:'tennis'});assert.throws(()=>changeMethod(f.repo,'v1','APPROVED',{}),/TRANSITION_DENIED/);changeMethod(f.repo,'v1','SHADOW',{why:'candidate'});changeMethod(f.repo,'v1','VALIDATING',{});assert.throws(()=>changeMethod(f.repo,'v1','APPROVED',{}));registerProtocol(f.repo,'v1',{registered_at:at,test_start:'2026-12-02T10:00:00.000Z',minimum_events:100,minimum_net_return:0,owner_authorized:true});assert.throws(()=>registerProtocol(f.repo,'v1',{registered_at:at,test_start:'2026-12-02T10:00:00.000Z',minimum_events:30,minimum_net_return:0,owner_authorized:true}),/IMMUTABLE/);changeMethod(f.repo,'v1','QUARANTINED',{reason:'bad data'});assert.throws(()=>changeMethod(f.repo,'v1','APPROVED',{}),/TRANSITION_DENIED/);}finally{f.close();}
});
test('Liquidation uses executable bids and fees; missing depth stays unknown rather than acquisition cost',()=>{
 const b={...book(),observed_at:at,fee_rate:'0.07'};const value=liquidateValue(b,'10',at);assert.equal(value.complete,true);assert.equal(value.proceeds,'4.72507');assert.equal(liquidateValue({...b,bids:[{price:'.49',size:'2'}]},'10',at).complete,false);assert.equal(liquidateValue({...b,bids:[{price:'.49',size:'2'}]},'10',at).proceeds,null);assert.equal(liquidateValue(b,'2',at).code,'NOT_LIQUIDATABLE_MINIMUM');assert.equal(liquidateValue(b,'10','2026-12-01T11:00:00.000Z').code,'STALE_ORDERBOOK');
});
test('Notification failure is isolated, deduplicated and never recursively enqueued',async()=>{
 const f=local();try{f.repo.initialize('research','RESEARCH');notifyLater(f.repo,'research','INCIDENT','error1','Incident de source.');notifyLater(f.repo,'research','INCIDENT','error1','Incident de source.');assert.equal(f.repo.rows('SELECT * FROM p6_outbox').length,1);const before=f.repo.rows('SELECT * FROM p6_ledger');const result=await deliverNotifications(f.repo,{topic:'fixture-topic-only'},async()=>{throw Error('NETWORK_LOSS');});assert.equal(result.delivered,0);assert.equal(f.repo.one('SELECT status FROM p6_outbox').status,'UNKNOWN');assert.equal(f.repo.rows('SELECT * FROM p6_outbox').length,1);assert.deepEqual(f.repo.rows('SELECT * FROM p6_ledger'),before);}finally{f.close();}
});
test('A later retrieval of the same official result cannot block an interrupted settlement or rewrite first availability',()=>{
 const f=local();try{const evidence={final:true,market_id:'m',reference:'https://example.org/final',available_at:at,transaction_hash:'same-transaction'};recordLabel(f.repo,'m','v1','1',evidence,at);const restored=recordLabel(f.repo,'m','v1','1',{...evidence,available_at:'2026-12-01T10:01:00.000Z'},'2026-12-01T10:01:00.000Z');assert.equal(restored.available_at,at);assert.equal(f.repo.rows('SELECT * FROM p6_labels').length,1);assert.throws(()=>recordLabel(f.repo,'m','v2','0',evidence,at),/RESOLUTION_CHANGED/);}finally{f.close();}
});
test('Calendar closure leaves no manufactured settlement and frozen policies cannot change after seeding',()=>{
 const f=local();try{assert.throws(()=>f.repo.run("UPDATE p6_experiments SET fx='2' WHERE id='services'"),/IMMUTABLE/);closeCalendar(f.repo,'services','2026-12-09T10:00:00.000Z');assert.equal(f.repo.experiment('services').status,'FINISHED');assert.equal(f.repo.rows("SELECT * FROM p6_ledger WHERE kind='SETTLEMENT'").length,0);assert.throws(()=>startCertified(f.repo,'services',{}, {phrase:'START services',certificate_hash:'x'}, {usd_per_eur:'1',reference_date:'2026-12-01',source:'fixture',method:'fixture'},'x',at));}finally{f.close();}
});
test('Research explores unseen distinct events before repeating the same first markets',()=>{
 const m=market(),many=[{...m,id:'seen',group:'one'},{...m,id:'fresh-a',group:'two'},{...m,id:'fresh-duplicate',group:'two'},{...m,id:'fresh-b',group:'three'}];assert.deepEqual(researchSelection(many,id=>id==='seen'?at:null).map(m=>m.id),['fresh-a','fresh-b']);
});
test('A provider denial opens a bounded circuit rather than making dozens of forbidden queries',async()=>{
 const f=local();try{let calls=0;const fetcher=providerTransport(f.repo,async()=>{calls++;return new Response('Forbidden',{status:403});});assert.equal((await fetcher('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard')).status,403);await assert.rejects(()=>fetcher('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=20261201'),/CIRCUIT_OPEN/);assert.equal(calls,1);}finally{f.close();}
});
test('Held money is settled ahead of a large unbet backlog and already labelled markets leave the queue',()=>{
 const rows=Array.from({length:600},(_,i)=>({...market(),id:String(i),event_end_at:'2026-01-01T10:00:00.000Z'}));const selected=settlementSelection(rows,new Set(['599']),new Set(['0','1','2']));assert.equal(selected[0].id,'599');assert.equal(selected.length,20);assert.ok(selected.every(m=>!['0','1','2'].includes(m.id)));
});
test('Remote checkpoint verifies scope, encrypted bytes and plaintext before restoration',()=>{
 const f=local();try{const key=Buffer.alloc(32,5),plain=snapshot(f.repo.db,f.path),encrypted=seal(plain,'phase6:services',key),manifest={version:1,experiment:'services',scope:'phase6:services',at:new Date().toISOString(),asset_id:1,sha256:sha(encrypted),plain_sha256:sha(plain),bytes:encrypted.length};assert.deepEqual(decodeRemote(manifest,encrypted,'services',key),plain);assert.throws(()=>decodeRemote(manifest,encrypted,'other',key),/MISMATCH/);assert.throws(()=>decodeRemote({...manifest,plain_sha256:'0'.repeat(64)},encrypted,'services',key),/MISMATCH/);const tampered=Buffer.from(encrypted);tampered[40]^=1;assert.throws(()=>decodeRemote(manifest,tampered,'services',key),/MISMATCH/);}finally{f.close();}
});
test('Chair arbitration is separately requested, can cancel its earlier FOR, and survives replay',async()=>{
 const f=local();try{const packet=frame(at,{id:'m'},[],'event',[]);f.repo.putFrame(packet);const review=await reviewDossier(f.repo,packet.id,proposal,{},async(actor)=>{if(actor==='RISK')throw Error('UNAVAILABLE');const {actor:_,...o}=opinion(actor,actor==='SPECIALIST'||actor==='CHAIR'?'FOR':'AGAINST');return o;});assert.equal(review.tally.decision,'CHAIR_REVIEW');let calls=0;const ask=async()=>{calls++;return {proposal_hash:digest(proposal),decision:'CANCEL' as const,reason:'Après recul, le dossier doit être annulé malgré mon premier vote favorable.',fact_ids:[]};};const result=await arbitrateDossier(f.repo,review.id,ask);assert.equal(result.tally.decision,'CANCEL');assert.equal(result.probability_unchanged,.65);await arbitrateDossier(f.repo,review.id,ask);assert.equal(calls,1);}finally{f.close();}
});

test('A changed side, stake or limit requires five new hash-bound votes and preserves the probability',async()=>{
 const f=local();try{const packet=frame(at,{id:'m'},[],'event',[]);f.repo.putFrame(packet);
  for(const amendment of [{side:'NO' as const,amount:null,limit:null},{side:null,amount:'20',limit:null},{side:null,amount:null,limit:'0.45'}]){
   let calls=0;const ask=async(actor:string,c:any)=>{calls++;const {actor:_,...o}=opinion(actor);return {...o,proposal_hash:c.proposal_hash,amendment:actor==='CHAIR'&&c.proposal.version===1?amendment:null};};
   const result=await reviewWithAmendment(f.repo,packet.id,proposal,{case:amendment},ask);assert.equal(calls,10);assert.equal(result.proposal.version,2);assert.equal(result.proposal.model_probability,.65);assert.ok(result.amended_from);assert.equal(result.tally.decision,'APPROVE');
   for(const vote of result.final)assert.equal(vote.proposal_hash,digest(result.proposal));assert.throws(()=>tallyReview([opinion('CHAIR')],result.proposal),/STALE_PROPOSAL/);
   await reviewWithAmendment(f.repo,packet.id,proposal,{case:amendment},ask);assert.equal(calls,10);
  }
 }finally{f.close();}
});

test('Cold history collection stays bounded, shares its slot budget and progresses after disk reopen',async()=>{
 const f=local();try{const store=new PublicDataStore(f.repo);let calls=0;const get=async(url:string)=>{calls++;return {events:[{id:url.split('dates=')[1],date:at}]};};
  const first=await incrementalHistory({get} as any,store,'basketball/nba',new Date(at),3);assert.equal(calls,3);assert.equal(first.events.length,3);
  await incrementalHistory({get} as any,store,'basketball/nba',new Date(at),3);assert.equal(calls,3);
  const second=await incrementalHistory({get} as any,new PublicDataStore(f.repo),'basketball/nba',new Date(Date.parse(at)+600000),3);assert.equal(calls,6);assert.equal(second.events.length,6);assert.ok(second.events.every(e=>e._p6_source_url&&e._p6_fetched_at));
 }finally{f.close();}
});

test('A bounded precompetition campaign credits only five shadows once and counts missing elapsed slots',()=>{
 const f=local();try{f.repo.initialize('research','RESEARCH');const config={hours:48,code_hash:'a'.repeat(40),scope:'PRECOMPETITION_SHADOW',budget:{approved_by_owner:true,total_eur:'30',daily_eur:'15',deployment:'fixture',approved_at:at,credits_only:true,credit_coverage_verified:true}},fx={usd_per_eur:'1.1',reference_date:'2026-12-01',source:'fixture',method:'fixture'};
  const c=prepareCampaign(f.repo,'research',config,fx,at);prepareCampaign(f.repo,'research',config,fx,at);assert.equal(c.official_start,false);assert.equal(f.repo.cash('research','MAIN').toFixed(),'0');assert.equal(f.repo.cash('research','SHADOW_QUANT').toFixed(),'1100');assert.equal(reconcile(f.repo,'research').ok,true);assert.throws(()=>prepareCampaign(f.repo,'research',{...config,hours:72},fx,at),/IMMUTABLE/);
  const report=campaignReport(f.repo,'research','2026-12-01T10:21:00.000Z')!;assert.equal(report.expected,2);assert.equal(report.complete,0);assert.equal(report.availability,0);assert.equal(report.slots[0].status,'MISSED');assert.equal(report.main_authorized,false);
  const state=publishLocal(f.repo,'research',join(f.dir,'research.json'));assert.equal(state.portfolios[0].profit_eur,null);assert.equal(state.portfolios[0].funded,false);assert.equal(state.portfolios[0].drawdown,null);
 }finally{f.close();}
});

test('A real-clock shadow simulation uses the refreshed book and never funds MAIN',async()=>{
 const f=local();try{const start=new Date(Date.now()-600000).toISOString(),cutoff=new Date().toISOString();f.repo.initialize('research','RESEARCH');prepareCampaign(f.repo,'research',{hours:48,code_hash:'a'.repeat(40),scope:'PRECOMPETITION_SHADOW',budget:{approved_by_owner:true,total_eur:'30',daily_eur:'15',deployment:'fixture',approved_at:start,credits_only:true,credit_coverage_verified:true}},{usd_per_eur:'1',reference_date:cutoff.slice(0,10),source:'fixture',method:'fixture'},start);
  const m={...market(),id:'refresh-market',group:'event',rules_complete:true,books:{YES:{...book(),observed_at:cutoff},NO:{...book(),asset_id:'tokenNO',observed_at:cutoff}},event_end_at:new Date(Date.now()+12*3600000).toISOString()},entities=['a','b'];
  const history=Array.from({length:40},(_,i)=>({event_id:String(i),event_at:new Date(Date.UTC(2026,0,i+1)).toISOString(),available_at:new Date(Date.UTC(2026,0,i+1,2)).toISOString(),domain:'football',competition:'fixture-league',home:'a',away:'b',home_goals:2,away_goals:0,scope:'90_MINUTES'}));
  const observations=[{id:'fresh-source',source:'fixture',url:'https://example.org/source',published_at:null,available_at:cutoff,fetched_at:cutoff,event_at:m.start_at!,event_id:'event',entities,version:'1',quality:1,coverage:1,status:'VALIDATED' as const,values:{fixture:true},licence_reference:'fixture-only'}];
  let refreshed=0;await evaluateFrame(f.repo,'research',{cutoff,market:m,entities,history,observations,parameters:{home:'a',away:'b',competition:'fixture-league'},target:'HOME',contract:{market_id:m.id,event_id:'event',yes_entity:'a',target:'HOME',scope:'90_MINUTES',evidence_ids:['fresh-source'],station:null,timezone:null,local_day:null,unit:null}},{refreshMarket:async()=>{refreshed++;return {...m,books:{...m.books,YES:{...m.books.YES!,observed_at:new Date().toISOString(),evidence:'fresh-second-book',asks:[{price:'.49',size:'1000'}]}}};}});
  assert.equal(refreshed,1);const position=f.repo.one("SELECT * FROM p6_positions WHERE experiment='research'");assert.equal(position.portfolio,'SHADOW_QUANT');assert.equal(JSON.parse(position.payload).book.evidence,'fresh-second-book');assert.equal(JSON.parse(f.repo.one('SELECT payload FROM p6_fills WHERE position=?',position.id).payload).price,'0.49');assert.equal(f.repo.cash('research','MAIN').toFixed(),'0');assert.equal(reconcile(f.repo,'research').ok,true);
 }finally{f.close();}
});

test('Council context keeps exact rates, counts and probabilities without repeating thousands of IDs',()=>{
 const values={p_market:.42,p_model_raw:.64,model_version:'hash',quant_result:{method:'elo',status:'PARTIAL',events:Array.from({length:2000},(_,i)=>'event-'+i),counts:{a:23,b:24},rates:[1.23456789,2.34567891],parameters:{k:24},limitations:['Research only']}};
 const packed=councilForecast(values);assert.equal(packed.p_model_raw,.64);assert.deepEqual(packed.quant_result?.rates,values.quant_result.rates);assert.deepEqual(packed.quant_result?.counts,values.quant_result.counts);assert.equal(packed.quant_result?.used_events,2000);assert.ok(JSON.stringify(packed).length<1000);
});

test('NBA fixture identity crosses UTC midnight without borrowing a different game or unsupported spread',async()=>{
 const f=local();try{const start=new Date();start.setUTCDate(start.getUTCDate()+1);start.setUTCHours(1,0,0,0);const previous=new Date(start.getTime()-86400000).toISOString().slice(0,10).replace(/-/g,''),at=new Date().toISOString();
  const m={...market(),category:'basketball' as const,question:'Raptors vs. Spurs',description:'The final score including overtime.',rules_complete:true,url:'https://polymarket.com/event/nba-tor-sas-test',outcome_labels:{YES:'Raptors',NO:'Spurs'},start_at:start.toISOString()};
  const competitor=(name:string,id:string,homeAway:string)=>({homeAway,team:{id,name,displayName:name}}),event={id:'fixture-nba',date:start.toISOString(),competitions:[{id:'one',date:start.toISOString(),competitors:[competitor('Spurs','1','home'),competitor('Raptors','2','away')]}]};
  const get=async(url:string)=>url.includes('limit=1000')?{events:[]}:url.endsWith('dates='+previous)?{events:[event]}:{events:[]};
  const original=[{id:'rules',source:'Polymarket',url:m.url,published_at:null,available_at:at,fetched_at:at,event_at:m.start_at,event_id:m.group,entities:['unmatched'],version:'1',quality:.5,coverage:0,status:'PARTIAL' as const,values:{excerpt:m.description},licence_reference:m.url}];
  const result=await sportsFrame({get} as any,new PublicDataStore(f.repo),m,original);assert.ok(result);assert.equal(result!.parameters.a,'espn:basketball/nba:2');assert.equal(result!.parameters.b,'espn:basketball/nba:1');assert.equal(String(result!.observations[1].values.fixture_url).endsWith('dates='+previous),true);
  assert.equal(modelCompatible({...m,question:'Spread: Raptors (-2.5)'}),false);assert.equal(researchSelection([{...m,id:'spread',question:'Spread: Raptors (-2.5)'},{...m,id:'winner'}],()=>null,1)[0].id,'winner');
 }finally{f.close();}
});

test('A matching dataset hash cannot launder invented certificate scores into APPROVED',()=>{
 const f=local();try{const method='verified-candidate';f.repo.registerMethod(method,{domain:'football'});changeMethod(f.repo,method,'SHADOW',{});changeMethod(f.repo,method,'VALIDATING',{});
  const windows={train_end:'2026-10-01T00:00:00.000Z',validation_end:'2026-11-01T00:00:00.000Z',test_end:'2026-11-30T00:00:00.000Z'};registerProtocol(f.repo,method,{...windows,registered_at:'2026-11-01T00:00:00.000Z',test_start:'2026-11-02T00:00:00.000Z',minimum_events:100,minimum_trades:10,minimum_net_return:0,owner_authorized:true});
  const certificate={partition:'TEST',independent_events:100,...windows,dataset_hash:'d'.repeat(64),code_hash:'a'.repeat(64),model_brier:.1,market_brier:.2,model_log_loss:.3,market_log_loss:.5,improvement_lower95:.02,improvement_upper95:.1,net_return:.01,missing_books:0,event_purged:true,label_availability_checked:true,development_archives:false,report_hash:'f'.repeat(64)};
  f.repo.run('INSERT INTO p6_meta VALUES(?,?)','verified-report:'+certificate.report_hash,JSON.stringify({kind:'PREDICTIVE',method,dataset_hash:certificate.dataset_hash,certificate_hash:'wrong'}));assert.throws(()=>changeMethod(f.repo,method,'APPROVED',certificate,at),/UNVERIFIED_REPORT/);assert.equal(f.repo.method(method).status,'VALIDATING');
 }finally{f.close();}
});

test('Real Python proof computation refuses an empty reserved TEST and never promotes MAIN',async()=>{
 const f=local();try{f.repo.initialize('research','RESEARCH');const now=Date.now(),iso=(hours:number)=>new Date(now+hours*3600000).toISOString(),method='empty-quant';f.repo.registerMethod(method,{portfolio:'SHADOW_QUANT',domain:'football',quant_code:'a'.repeat(64)});
  const windows={train_end:iso(-24),validation_end:iso(-12),test_end:iso(48)};registerProtocol(f.repo,method,{...windows,registered_at:iso(0),test_start:iso(1),minimum_events:100,minimum_trades:10,minimum_net_return:0,owner_authorized:true});
  await assert.rejects(()=>buildPredictiveProof(f.repo,'research',method,{...windows,test_end:iso(47)},iso(49)),/UNRESERVED/);
  const proof=await buildPredictiveProof(f.repo,'research',method,windows,iso(49));assert.equal(proof.evidence.eligible,false);assert.equal(proof.evidence.certificate,null);assert.ok(proof.evidence.reasons.includes('INSUFFICIENT_INDEPENDENT_TEST_EVENTS'));assert.equal(proof.evidence.statistical.comparisons.quant_raw.model.events,0);assert.equal(f.repo.method(method).status,'RESEARCH');assert.equal(f.repo.cash('research','MAIN').toFixed(),'0');
 }finally{f.close();}
});

test('A failing weather backlog cannot consume the four other domains or old slots',async()=>{
 const f=local();try{const runtime=new Phase6Runtime(f.repo,'services'),slot=new Date().toISOString(),old='2026-01-01T10:00:00.000Z';
  for(let i=0;i<20;i++){runtime.enqueue('weather','COLLECT',{},'old:'+i+':'+old,at);runtime.enqueue('weather','COLLECT',{},'weather:'+i+':'+slot,at);}
  for(const domain of ['football','basketball','tennis','esport'])runtime.enqueue(domain,'COLLECT',{},domain+':'+slot,at);
  const seen:string[]=[];await runtime.process(async job=>{assert.ok(job.id.endsWith(slot));seen.push(job.domain);if(job.domain==='weather')throw Error('PROVIDER_HTTP_422');},5,{onePerDomain:true,suffix:':'+slot});
  assert.equal(new Set(seen).size,5);assert.equal(seen.filter(d=>d==='weather').length,1);expireOldCollections(f.repo,'services',slot);assert.equal(f.repo.one("SELECT COUNT(*) n FROM p6_jobs WHERE id LIKE 'old:%' AND status='EXPIRED'").n,20);
 }finally{f.close();}
});

test('Selection cutoff and final closure require no new discovery, AI calls, credit or invented settlement',async()=>{
 const f=local();try{const now=Date.now(),start=new Date(now-72*3600000).toISOString();f.repo.initialize('closed-research','RESEARCH');prepareCampaign(f.repo,'closed-research',{hours:48,code_hash:'a'.repeat(40),scope:'PRECOMPETITION_SHADOW',budget:{approved_by_owner:true,total_eur:'30',daily_eur:'15',deployment:'fixture',approved_at:start,credits_only:true,credit_coverage_verified:true}},{usd_per_eur:'1',reference_date:start.slice(0,10),source:'fixture',method:'fixture'},start);
  const before=f.repo.rows('SELECT * FROM p6_ledger');let requests=0;const result=await collectResearch(f.repo,'closed-research',async()=>{requests++;throw Error('UNEXPECTED_NETWORK');});assert.equal(requests,0);assert.equal(result.complete,true);assert.equal(result.phase,'SETTLEMENT_ONLY');assert.equal(f.repo.experiment('closed-research').status,'FINISHED');assert.deepEqual(f.repo.rows('SELECT * FROM p6_ledger'),before);assert.equal(campaignReport(f.repo,'closed-research')!.expected,288);assert.equal(campaignReport(f.repo,'closed-research')!.finished,true);
  const end=new Date(now+5*3600000).toISOString();assert.equal(discoveryOpen({status:'RUNNING',end_at:end,policy:{settlement_margin_hours:6}}),false);
  const markets=new Markets({} as any,async()=>{requests++;throw Error('UNEXPECTED_NETWORK');});assert.deepEqual(await markets.catalog('weather',start),[]);await assert.rejects(()=>markets.catalog('weather','invalid'),/INVALID_DISCOVERY_DEADLINE/);assert.equal(requests,0);
 }finally{f.close();}
});

test('A MATCH claim cannot apply full-game Elo to halftime or first-score rules',()=>{
 const m={...market(),category:'basketball' as const,question:'Wizards vs. Heat',outcome_labels:{YES:'Wizards',NO:'Heat'},rules_complete:true,description:'The result is determined by the final score including any overtime periods.'},entities=['wizards','heat'];
 const contract={market_id:m.id,event_id:m.group,yes_entity:'wizards',target:null,scope:'MATCH',evidence_ids:['rules'],station:null,timezone:null,local_day:null,unit:null},observations=[{id:'rules'}] as any;
 assert.equal(basketballWinnerScope(m),true);assert.equal(matchContract(m,entities,observations,contract,{a:'wizards',b:'heat'}).ok,true);
 for(const [question,description] of [
  ['Wizards vs. Heat: 1H Moneyline','The market is determined by the score at halftime only.'],
  ['Wizards vs. Heat: Team to Score First','The result is based on the first point of the game scored only.'],
  ['Wizards vs. Heat: 1Q Moneyline','The final score in the first quarter.'],
  ['Wizards vs. Heat','The result is determined by the score at halftime only.'],
  ['Wizards vs. Heat','The result is determined by the first to score a point.'],
 ]){const wrong={...m,question,description};assert.equal(basketballWinnerScope(wrong),false);assert.equal(matchContract(wrong,entities,observations,contract,{a:'wizards',b:'heat'}).code,'BASKETBALL_OUTCOME_SCOPE_MISMATCH');}
});

test('Validation excludes an early unsupported half-time forecast without deleting it or replacing the later full-game evidence',()=>{
 const f=local();try{const method='nba-scope-audit',code='a'.repeat(64),entities=['wizards','heat'];f.repo.registerMethod(method,{portfolio:'SHADOW_QUANT',domain:'basketball',quant_code:code});
  for(const [id,question,description,p,cutoff] of [
   ['half','Wizards vs. Heat: 1H Moneyline','Score at halftime only.',.9,at],
   ['full','Wizards vs. Heat','The result uses the final score including any overtime periods.',.4,'2026-12-01T10:01:00.000Z'],
  ] as const){const m={...market(),id,category:'basketball' as const,question,description,rules_complete:true,outcome_labels:{YES:'Wizards',NO:'Heat'}},obs={id:'rules:'+id,source:'fixture',url:'https://example.org/rules',published_at:null,available_at:cutoff,fetched_at:cutoff,event_at:m.start_at!,event_id:m.group,entities,version:'1',quality:1,coverage:1,status:'VALIDATED' as const,values:{fixture:true},licence_reference:'fixture-only'},packet=frame(cutoff,m,[obs],m.group,entities,{quant_code:code});f.repo.putFrame(packet);f.repo.saveForecast(packet.id,method,'SHADOW_QUANT',{p_yes:p,p_market:.5,uncertainty:null,model_version:'1'});
   recordLabel(f.repo,id,'1','0',{final:true,market_id:id,reference:'https://example.org/final',available_at:'2026-12-03T10:00:00.000Z'},'2026-12-03T10:00:00.000Z');
  }
  const data=methodDataset(f.repo,method);assert.equal(data.unsupported.length,1);assert.equal(data.unsupported[0].market_id,'half');assert.equal(data.rows.length,1);assert.equal(data.rows[0].market_id,'full');assert.equal(data.rows[0].p_model,.4);assert.equal(f.repo.rows('SELECT * FROM p6_forecasts WHERE method=?',method).length,2);
 }finally{f.close();}
});
