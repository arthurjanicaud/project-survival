import {Markets,normalize,coveragePreference} from '../markets';
import type {Repository} from '../repository';
import {CATEGORIES,type Market} from '../domain';
import {Phase6Repository} from './repository';
import {Phase6Runtime} from './runtime';
import {PublicDataStore,providerTransport} from './providers';
import {evaluateFrame,type FrameInput} from './orchestration';
import type {Phase6Azure} from './azure';
import {digest,type Observation} from './schema';
import {recordLabel} from './reporting';
import {markPortfolios} from './valuation';
import {closeCalendar} from './launch';
import {basketballWinnerScope} from './market-scope';
const key=(s:string)=>s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const leagues:Record<string,string>={nba:'basketball/nba',wnba:'basketball/wnba',epl:'soccer/eng.1',lal:'soccer/esp.1',bund:'soccer/ger.1',bun:'soccer/ger.1',lig1:'soccer/fra.1',ita:'soccer/ita.1',mls:'soccer/usa.1'};
export function modelCompatible(m:Market){return ['football','basketball'].includes(m.category)&&!!leagues[m.url.split('/event/')[1]?.split('-')[0]]&&!!m.start_at&&!!m.rules_complete&&/vs\.?|win|gagne|beat|draw/i.test(m.question)&&!/handicap|spread|total|over|under|points|half|quarter|period|player/i.test(m.question)&&(m.category!=='basketball'||basketballWinnerScope(m))&&(m.category!=='football'||/90\s*(minutes|min)|regulation|full[ -]?time/i.test(m.description)&&!/including extra time|after extra time|to qualify|advance to/i.test(m.question+' '+m.description));}
export function researchSelection(markets:Market[],lastSeen:(id:string)=>string|null,limit=2){
 const sorted=[...markets].sort((a,b)=>{const aSeen=lastSeen(a.id),bSeen=lastSeen(b.id);return Number(modelCompatible(b))-Number(modelCompatible(a))||Number(!!aSeen)-Number(!!bSeen)||(aSeen&&bSeen?Date.parse(aSeen)-Date.parse(bSeen):coveragePreference(b)-coveragePreference(a))||Date.parse(a.event_end_at)-Date.parse(b.event_end_at);}),events=new Set<string>(),selected:Market[]=[];
 for(const m of sorted){if(events.has(m.group))continue;events.add(m.group);selected.push(m);if(selected.length===limit)break;}return selected;
}
export function settlementSelection(markets:Market[],held:Set<string>,known:Set<string>,limit=20){
 return [...new Map(markets.filter(m=>Date.parse(m.event_end_at)<Date.now()&&(held.has(m.id)||!known.has(m.id))).map(m=>[m.id,m] as const)).values()].sort((a,b)=>Number(held.has(b.id))-Number(held.has(a.id))||Date.parse(a.event_end_at)-Date.parse(b.event_end_at)).slice(0,limit);
}
export function discoveryOpen(e:{status:string;end_at:string|null;policy:{settlement_margin_hours:number}},at=new Date().toISOString()){
 if(!e.end_at)return e.status==='READY';
 return e.status==='RUNNING'&&Date.parse(at)<Date.parse(e.end_at)-e.policy.settlement_margin_hours*3600000;
}
export function expireOldCollections(repo:Phase6Repository,experiment:string,slot:string){
 return repo.run("UPDATE p6_jobs SET status='EXPIRED',lease_until=NULL WHERE experiment=? AND kind='COLLECT' AND substr(id,-24)<? AND (status IN ('READY','FAILED') OR status='RUNNING' AND lease_until<?)",experiment,slot,new Date().toISOString());
}
export async function collectResearch(repo:Phase6Repository,experiment:string,transport:typeof fetch=fetch,options:{azure?:Phase6Azure;council?:boolean}={}){
 if(repo.experiment(experiment).mode==='FIXTURE')throw Error('REAL_COLLECTION_FORBIDS_FIXTURE_DATABASE');
 closeCalendar(repo,experiment);
 const e=repo.experiment(experiment),discover=discoveryOpen(e);
 const runtime=new Phase6Runtime(repo,experiment),store=new PublicDataStore(repo);store.set('runtime:backend','github-sqlite');const markets=new Markets(store as unknown as Repository,providerTransport(repo,transport));
 const slot=new Date(Math.floor(Date.now()/600000)*600000).toISOString();
 expireOldCollections(repo,experiment,slot);
 if(discover)for(const domain of CATEGORIES)runtime.enqueue(domain,'COLLECT',{domain},experiment+':collect:'+domain+':'+slot);
 const outcomes:any[]=[];
 if(discover)await runtime.process(async job=>{
  const deadline=e.end_at?new Date(Date.parse(e.end_at)-e.policy.settlement_margin_hours*3600000).toISOString():new Date(Date.now()+162*3600000).toISOString();let raw:any[];
  try{raw=await markets.catalog(job.domain,deadline);}catch(error){repo.event(job.id+':discovery-error',experiment,'PROVIDER_ERROR',{domain:job.domain,code:String(error)});throw error;}
  const available=raw.flatMap(r=>{try{const m=normalize(r,job.domain),supportedHorizon=m.category==='weather'||!!m.start_at&&Date.parse(m.start_at)>Date.now();return m.active&&supportedHorizon&&Date.parse(m.event_end_at)>Date.now()&&Date.parse(m.event_end_at)<=Date.parse(deadline)?[m]:[];}catch{return [];}}).sort((a,b)=>Date.parse(a.event_end_at)-Date.parse(b.event_end_at));
  repo.event(job.id+':discovered',experiment,'DISCOVERY',{domain:job.domain,count:raw.length,eligible:available.length});
  // Bounded fresh market packets; the queue gives every domain its own turn.
  for(const candidate of researchSelection(available,id=>store.get<any>('research-seen:'+id)?.at||null)){
   // Detail responses may omit event tags; retain the independently discovered category/identity.
   store.saveMarket(candidate);
   const m=await markets.inspect(candidate.id,true);if(m.start_at===candidate.start_at){m.event_title=candidate.event_title;m.group=candidate.group;m.url=candidate.url;}store.saveMarket(m);
   const sources=await markets.evidence(m),cutoff=new Date().toISOString(),entities=Object.values(m.outcome_labels||{}).map(v=>'unmatched:'+v);
   let observations:Observation[]=sources.map(s=>({id:digest({source:s.id,fetched_at:s.fetched_at,market:m.id,event:m.group,entities}),source:s.provider,url:s.url,published_at:null,available_at:s.fetched_at,fetched_at:s.fetched_at,event_at:m.start_at||m.event_end_at,event_id:m.group,entities,version:digest(s.text),quality:s.status==='VERIFIED'?.5:0,coverage:0,status:s.status==='VERIFIED'?'PARTIAL':'UNAVAILABLE',values:{excerpt:s.text,scope:'Unqualified source; not a model feature dataset.'},licence_reference:s.url}));
   let input:FrameInput={cutoff,market:m,observations,entities,history:[],parameters:{}};
   try{const structured=await sportsFrame(markets,store,m,observations);if(structured)input=structured;}
   catch(error){repo.event(job.id+':feature-error:'+m.id,experiment,'PROVIDER_ERROR',{domain:job.domain,market:m.id,stage:'STRUCTURED_HISTORY',code:String(error)});}
   const result=await evaluateFrame(repo,experiment,input,{...options,refreshMarket:async id=>{store.saveMarket(m);const fresh=await markets.inspect(id,true);fresh.group=m.group;fresh.event_title=m.event_title;fresh.url=m.url;return fresh;}});outcomes.push({domain:job.domain,market:m.id,quality:result.quality});
   store.set('research-seen:'+m.id,{at:input.cutoff,event:m.group,quality:result.quality});
  }
 },5,{onePerDomain:true,suffix:':'+slot});
 // Settlement is independent of new purchases and includes unbet forecast markets.
 const held=new Set(repo.rows("SELECT market FROM p6_positions WHERE experiment=? AND status='PENDING'",experiment).map(p=>p.market));
 const tracked=repo.rows('SELECT payload FROM p6_frames').map(r=>JSON.parse(r.payload).market),known=new Set<string>(repo.rows('SELECT DISTINCT market FROM p6_labels').map(r=>r.market));
 for(const m of settlementSelection(tracked,held,known)){
  try{store.saveMarket(m);const official=await markets.inspect(m.id,false);if(!official.resolved||!official.payouts)continue;const at=new Date().toISOString(),{observed_at,...proof}=official.resolution_evidence||{},evidence={...proof,final:true,market_id:m.id,reference:'https://data-api.polymarket.com/v2/resolutions?'+(m.condition_id?'condition_id='+encodeURIComponent(m.condition_id):'question_id='+encodeURIComponent(String(official.question_id))),available_at:at},version=digest({payouts:official.payouts,evidence:proof}),frozenEvidence=recordLabel(repo,m.id,version,official.payouts.YES,evidence,at);for(const p of repo.rows("SELECT id,payload FROM p6_positions WHERE experiment=? AND market=? AND status='PENDING'",experiment,m.id))repo.settle(p.id,version,official.payouts[JSON.parse(p.payload).side as 'YES'|'NO'],frozenEvidence,at);
  }catch(error){repo.event(experiment+':resolution-error:'+m.id+':'+slot,experiment,'RESOLUTION_ERROR',{market:m.id,code:String(error)});}
 }
 const failures=repo.rows("SELECT id,error FROM p6_jobs WHERE experiment=? AND id LIKE ? AND status!='COMPLETE'",experiment,experiment+':collect:%:'+slot);
 const books:Record<string,any>={};for(const row of repo.rows("SELECT payload FROM p6_meta WHERE key LIKE 'provider:market:%'")){const m=JSON.parse(row.payload);for(const b of Object.values(m.books||{}))books[(b as any).asset_id]=b;}markPortfolios(repo,experiment,books);
 closeCalendar(repo,experiment);return {slot,phase:discover?'DISCOVERY':'SETTLEMENT_ONLY',outcomes,complete:failures.length===0,failures};
}
export async function sportsFrame(markets:Markets,store:PublicDataStore,m:Market,original:Observation[]):Promise<FrameInput|null>{
 if(!modelCompatible(m)||!m.start_at||m.start_at<=new Date().toISOString())return null;
 const league=leagues[m.url.split('/event/')[1]?.split('-')[0]];if(!league||!m.outcome_labels)return null;
 const aliases=(c:any)=>[c.team?.displayName,c.team?.shortDisplayName,c.team?.name].filter(Boolean).map(key),matches=new Map<string,any>();
 const labels=Object.values(m.outcome_labels).map(key),named=labels.every(v=>!['yes','no'].includes(v)),context=' '+key(m.question+' '+(m.event_title||''))+' ';
 // The provider groups NBA fixtures by local sporting day, not the UTC date.
 // Deduplicate overlapping feeds before requiring one exact fixture identity.
 for(const offset of [0,-1,1]){
  const day=new Date(Date.parse(m.start_at)+offset*86400000).toISOString().slice(0,10).replace(/-/g,''),url='https://site.api.espn.com/apis/site/v2/sports/'+league+'/scoreboard?dates='+day,response=await markets.get(url,300);
  for(const event of response.events||[])for(const c of event.competitions||[])if(c.competitors?.length===2&&Math.abs(Date.parse(c.date||event.date)-Date.parse(m.start_at))<=15*60000&&(named?labels.every(label=>c.competitors.some((p:any)=>aliases(p).includes(label))):c.competitors.every((p:any)=>aliases(p).some((name:string)=>name.length>=4&&context.includes(' '+name+' ')))))matches.set(String(event.id)+':'+String(c.id),{event,c,url});
 }
 if(matches.size!==1)return null;const {event,c,url}=[...matches.values()][0],home=c.competitors.find((p:any)=>p.homeAway==='home'),away=c.competitors.find((p:any)=>p.homeAway==='away');if(!home?.team?.id||!away?.team?.id)return null;
 const prefix='espn:'+league+':',a=prefix+home.team.id,b=prefix+away.team.id,question=' '+key(m.question)+' ',isDraw=m.category==='football'&&/\bdraw\b/i.test(m.question);
 if(m.category==='football'&&(!/90\s*(minutes|min)|regulation|full[ -]?time/i.test(m.description)||/including extra time|after extra time|to qualify|advance to/i.test(m.question+' '+m.description)))return null;
 const questionNames=(p:any)=>aliases(p).some((name:string)=>name.length>=4&&question.includes(' '+name+' '));
 const yes=isDraw?null:named?(aliases(home).includes(key(m.outcome_labels.YES))?a:aliases(away).includes(key(m.outcome_labels.YES))?b:null):questionNames(home)&&!questionNames(away)?a:questionNames(away)&&!questionNames(home)?b:null;if(!yes&&!isDraw)return null;
 const start=new Date(Date.now()-120*86400000).toISOString().slice(0,10).replace(/-/g,''),end=new Date().toISOString().slice(0,10).replace(/-/g,''),historyURL='https://site.api.espn.com/apis/site/v2/sports/'+league+'/scoreboard?dates='+start+'-'+end+'&limit=1000';
 // The scoreboard rejects a long date range on some leagues. Collect bounded
 // daily feeds instead, reusing verified responses; never infer missing games.
 let past:any,historyFetched='',historyReference=historyURL;try{past=await markets.get(historyURL,3600);historyFetched=store.cache<any>('research:'+historyURL)?.fetched_at||store.cache<string>('observed:'+historyURL)||new Date().toISOString();}catch(error){
  if(!String(error).includes('HTTP_400'))throw error;
  const loaded=await incrementalHistory(markets,store,league);past={events:loaded.events};historyFetched=loaded.fetched_at;historyReference=url;
 }
 const fetched=historyFetched,cutoff=new Date().toISOString(),history:any[]=[];
 for(const e of past.events||[])for(const comp of e.competitions||[]){const h=comp.competitors?.find((p:any)=>p.homeAway==='home'),a=comp.competitors?.find((p:any)=>p.homeAway==='away');if(!comp.status?.type?.completed&&!e.status?.type?.completed||!h?.team?.id||!a?.team?.id||Date.parse(e.date)>Date.parse(fetched)||Number(comp.periods?.count)>4)continue;const hs=Number(h.score),as=Number(a.score);if(!Number.isFinite(hs)||!Number.isFinite(as)||hs===as&&m.category==='basketball')continue;
  const base={event_id:prefix+e.id,event_at:new Date(e.date).toISOString(),available_at:e._p6_fetched_at||fetched,domain:m.category,competition:league,source_url:e._p6_source_url||historyURL,a:prefix+h.team.id,b:prefix+a.team.id,outcome_a:hs>as?1:hs<as?0:.5};
  if(m.category==='football'){
   // Extra time / shootout outcomes cannot be silently used as a 90-minute score.
   if(Number(comp.status?.period||e.status?.period||2)>2||!/full time|final|ft/i.test(comp.status?.type?.description||e.status?.type?.description||''))continue;
   history.push({...base,home:base.a,away:base.b,home_goals:hs,away_goals:as,scope:'90_MINUTES'});
  }else history.push(base);
 }
 // Preserve first actual retrieval per result version. A cache refresh must not rewrite availability.
 for(let i=0;i<history.length;i++){const {available_at,...facts}=history[i],key='result-version:'+digest(facts),known=store.get<any>(key);if(known)history[i]=known;else store.set(key,history[i]);}
 const entities=[a,b],observation:Observation={id:digest({url,historyURL,fetched,event:event.id,history}),source:'ESPN',url:historyReference,published_at:null,available_at:fetched,fetched_at:fetched,event_at:new Date(event.date).toISOString(),event_id:m.group,entities,version:digest(history),quality:1,coverage:1,status:'VALIDATED',values:{fixture_url:url,provider_event_id:String(event.id),history_rows:history.length,history_hash:digest(history),identity_method:'Exact official aliases, unique fixture, kickoff within 15 minutes; binary match-winner outcomes only.'},licence_reference:'https://disneytermsofuse.com/ · public non-commercial research; rights for redistribution not certified'};
 const rules=original.find(o=>o.source==='Polymarket');if(!rules)return null;const observations=[{...rules,id:digest({source:rules.id,entities}),entities,quality:1,coverage:1,status:'VALIDATED' as const},observation],target=m.category==='football'?(isDraw?'DRAW':yes===a?'HOME':'AWAY') as 'HOME'|'AWAY'|'DRAW':undefined;
 return {cutoff,market:m,observations,entities,history,parameters:m.category==='football'?{home:a,away:b,competition:league}:{a:yes,b:yes===a?b:a,competition:league},target,contract:{market_id:m.id,event_id:m.group,yes_entity:yes,target:target??null,scope:m.category==='football'?'90_MINUTES':'MATCH',evidence_ids:observations.map(o=>o.id),station:null,timezone:null,local_day:null,unit:null}};
}

/** Cold histories advance by at most eight requests per league/slot. Every saved
 * feed keeps its real retrieval time; a new cycle does not download all 120 days. */
export async function incrementalHistory(markets:Pick<Markets,'get'>,store:PublicDataStore,league:string,now=new Date(),maximum=8){
 const slot=Math.floor(now.getTime()/600000),batchKey='history-batch:'+league+':'+slot;
 let used=store.get<number>(batchKey)||0;const events=new Map<string,any>();let fetched_at='';
 for(let back=0;back<120;back++){
  const day=new Date(now.getTime()-back*86400000).toISOString().slice(0,10).replace(/-/g,''),url='https://site.api.espn.com/apis/site/v2/sports/'+league+'/scoreboard?dates='+day,cacheKey='history-feed:'+url;
  let saved=store.get<any>(cacheKey);const ttl=back<3?3600000:7*86400000;
  if((!saved||now.getTime()-Date.parse(saved.fetched_at)>ttl)&&used<maximum){
   // Persist the attempt budget before requesting, including failed responses.
   store.set(batchKey,++used);const data=await markets.get(url,3600);
   saved={fetched_at:store.cache<any>('research:'+url)?.fetched_at||store.cache<string>('observed:'+url)||new Date().toISOString(),events:data.events||[]};store.set(cacheKey,saved);
  }
  if(!saved)continue;if(saved.fetched_at>fetched_at)fetched_at=saved.fetched_at;
  for(const event of saved.events)events.set(String(event.id),{...event,_p6_source_url:url,_p6_fetched_at:saved.fetched_at});
 }
 return {events:[...events.values()],fetched_at:fetched_at||now.toISOString()};
}
