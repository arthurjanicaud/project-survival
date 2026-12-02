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
import {researchSelection,settlementSelection,incrementalHistory} from '../src/phase6/collector';
import {market} from './helpers';
import {providerTransport,PublicDataStore} from '../src/phase6/providers';
import {decodeRemote} from '../src/phase6/remote-state';
import {seal,sha,snapshot} from '../src/node/persistence';
import {prepareCampaign,campaignReport} from '../src/phase6/campaign';
import {evaluateFrame} from '../src/phase6/orchestration';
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
