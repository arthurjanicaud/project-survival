import {Markets,normalize} from '../markets';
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
const key=(s:string)=>s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const leagues:Record<string,string>={nba:'basketball/nba',wnba:'basketball/wnba',epl:'soccer/eng.1',lal:'soccer/esp.1',bund:'soccer/ger.1',bun:'soccer/ger.1',lig1:'soccer/fra.1',ita:'soccer/ita.1',mls:'soccer/usa.1'};
export async function collectResearch(repo:Phase6Repository,experiment:string,transport:typeof fetch=fetch,options:{azure?:Phase6Azure;council?:boolean}={}){
 const e=repo.experiment(experiment);if(e.mode==='FIXTURE')throw Error('REAL_COLLECTION_FORBIDS_FIXTURE_DATABASE');
 closeCalendar(repo,experiment);
 const runtime=new Phase6Runtime(repo,experiment),store=new PublicDataStore(repo);store.set('runtime:backend','github-sqlite');const markets=new Markets(store as unknown as Repository,providerTransport(repo,transport));
 const slot=new Date(Math.floor(Date.now()/600000)*600000).toISOString();
 for(const domain of CATEGORIES)runtime.enqueue(domain,'COLLECT',{domain},experiment+':collect:'+domain+':'+slot);
 const outcomes:any[]=[];
 await runtime.process(async job=>{
  const deadline=e.end_at||new Date(Date.now()+162*3600000).toISOString();let raw:any[];
  try{raw=await markets.catalog(job.domain,deadline);}catch(error){repo.event(job.id+':discovery-error',experiment,'PROVIDER_ERROR',{domain:job.domain,code:String(error)});throw error;}
  const available=raw.flatMap(r=>{try{const m=normalize(r,job.domain);return m.active&&Date.parse(m.event_end_at)>Date.now()&&Date.parse(m.event_end_at)<=Date.parse(deadline)?[m]:[];}catch{return [];}}).sort((a,b)=>Date.parse(a.event_end_at)-Date.parse(b.event_end_at));
  repo.event(job.id+':discovered',experiment,'DISCOVERY',{domain:job.domain,count:raw.length,eligible:available.length});
  // Bounded fresh market packets; the queue gives every domain its own turn.
  for(const candidate of available.slice(0,2)){
   // Detail responses may omit event tags; retain the independently discovered category/identity.
   store.saveMarket(candidate);
   const m=await markets.inspect(candidate.id,true);store.saveMarket(m);
   const sources=await markets.evidence(m),cutoff=new Date().toISOString(),entities=Object.values(m.outcome_labels||{}).map(v=>'unmatched:'+v);
   let observations:Observation[]=sources.map(s=>({id:digest({source:s.id,fetched_at:s.fetched_at}),source:s.provider,url:s.url,published_at:null,available_at:s.fetched_at,fetched_at:s.fetched_at,event_at:m.start_at||m.event_end_at,event_id:m.group,entities,version:digest(s.text),quality:s.status==='VERIFIED'?.5:0,coverage:0,status:s.status==='VERIFIED'?'PARTIAL':'UNAVAILABLE',values:{excerpt:s.text,scope:'Unqualified source; not a model feature dataset.'},licence_reference:s.url}));
   let input:FrameInput={cutoff,market:m,observations,entities,history:[],parameters:{}};
   const structured=await sportsFrame(markets,store,m,observations);if(structured)input=structured;
   const result=await evaluateFrame(repo,experiment,input,options);outcomes.push({domain:job.domain,market:m.id,quality:result.quality});
  }
 },5);
 // Settlement is independent of new purchases and includes unbet forecast markets.
 const tracked=repo.rows('SELECT DISTINCT payload FROM p6_frames').map(r=>JSON.parse(r.payload).market).filter((m:any)=>Date.parse(m.event_end_at)<Date.now());
 for(const m of [...new Map(tracked.map((m:any)=>[m.id,m])).values()].slice(0,20)){
  try{store.saveMarket(m);const official=await markets.inspect(m.id,false);if(!official.resolved||!official.payouts)continue;const at=new Date().toISOString(),evidence={...official.resolution_evidence,final:true,market_id:m.id,reference:'https://data-api.polymarket.com/v2/resolutions?'+(m.condition_id?'condition_id='+encodeURIComponent(m.condition_id):'question_id='+encodeURIComponent(m.question_id)),available_at:at},version=digest({payouts:official.payouts,evidence:official.resolution_evidence});recordLabel(repo,m.id,version,official.payouts.YES,evidence,at);for(const p of repo.rows("SELECT id,payload FROM p6_positions WHERE experiment=? AND market=? AND status='PENDING'",experiment,m.id))repo.settle(p.id,version,official.payouts[JSON.parse(p.payload).side as 'YES'|'NO'],evidence,at);
  }catch(error){repo.event(experiment+':resolution-error:'+m.id+':'+slot,experiment,'RESOLUTION_ERROR',{market:m.id,code:String(error)});}
 }
 const failures=repo.rows("SELECT id,error FROM p6_jobs WHERE experiment=? AND id LIKE ? AND status!='COMPLETE'",experiment,experiment+':collect:%:'+slot);
 const books:Record<string,any>={};for(const row of repo.rows("SELECT payload FROM p6_meta WHERE key LIKE 'provider:market:%'")){const m=JSON.parse(row.payload);for(const b of Object.values(m.books||{}))books[(b as any).asset_id]=b;}markPortfolios(repo,experiment,books);
 return {slot,outcomes,complete:failures.length===0,failures};
}
async function sportsFrame(markets:Markets,store:PublicDataStore,m:Market,original:Observation[]):Promise<FrameInput|null>{
 if(!['football','basketball'].includes(m.category)||!m.start_at||m.start_at<=new Date().toISOString()||!m.rules_complete||!/vs\.?|win|gagne|beat/i.test(m.question)||/handicap|spread|total|over|under|points|half|quarter|period|player/i.test(m.question))return null;
 const league=leagues[m.url.split('/event/')[1]?.split('-')[0]];if(!league||!m.outcome_labels)return null;
 const day=m.start_at.slice(0,10).replace(/-/g,''),url='https://site.api.espn.com/apis/site/v2/sports/'+league+'/scoreboard?dates='+day;
 const response=await markets.get(url,300),aliases=(c:any)=>[c.team?.displayName,c.team?.shortDisplayName,c.team?.name].filter(Boolean).map(key);
 const labels=Object.values(m.outcome_labels).map(key),matches=(response.events||[]).flatMap((event:any)=>(event.competitions||[]).filter((c:any)=>c.competitors?.length===2&&Math.abs(Date.parse(c.date||event.date)-Date.parse(m.start_at!))<=15*60000&&labels.every(label=>c.competitors.some((p:any)=>aliases(p).includes(label)))).map((c:any)=>({event,c})));
 if(matches.length!==1)return null;const {event,c}=matches[0],home=c.competitors.find((p:any)=>p.homeAway==='home'),away=c.competitors.find((p:any)=>p.homeAway==='away');if(!home?.team?.id||!away?.team?.id)return null;
 const prefix='espn:'+league+':',a=prefix+home.team.id,b=prefix+away.team.id,yes=aliases(home).includes(key(m.outcome_labels.YES))?a:aliases(away).includes(key(m.outcome_labels.YES))?b:null;if(!yes)return null;
 const start=new Date(Date.now()-120*86400000).toISOString().slice(0,10).replace(/-/g,''),end=new Date().toISOString().slice(0,10).replace(/-/g,''),historyURL='https://site.api.espn.com/apis/site/v2/sports/'+league+'/scoreboard?dates='+start+'-'+end+'&limit=1000';
 const past=await markets.get(historyURL,3600),fetched=store.cache<any>('research:'+historyURL)?.fetched_at||store.cache<string>('observed:'+historyURL)||new Date().toISOString(),cutoff=new Date().toISOString(),history:any[]=[];
 for(const e of past.events||[])for(const comp of e.competitions||[]){const h=comp.competitors?.find((p:any)=>p.homeAway==='home'),a=comp.competitors?.find((p:any)=>p.homeAway==='away');if(!comp.status?.type?.completed&&!e.status?.type?.completed||!h?.team?.id||!a?.team?.id||Date.parse(e.date)>Date.parse(fetched)||Number(comp.periods?.count)>4)continue;const hs=Number(h.score),as=Number(a.score);if(!Number.isFinite(hs)||!Number.isFinite(as)||hs===as&&m.category==='basketball')continue;
  const base={event_id:prefix+e.id,event_at:e.date,available_at:fetched,domain:m.category,competition:league,a:prefix+h.team.id,b:prefix+a.team.id,outcome_a:hs>as?1:hs<as?0:.5};
  if(m.category==='football'){
   // Extra time / shootout outcomes cannot be silently used as a 90-minute score.
   if(Number(comp.status?.period||e.status?.period||2)>2||!/full time|final|ft/i.test(comp.status?.type?.description||e.status?.type?.description||''))continue;
   history.push({...base,home:base.a,away:base.b,home_goals:hs,away_goals:as,scope:'90_MINUTES'});
  }else history.push(base);
 }
 // Preserve first actual retrieval per result version. A cache refresh must not rewrite availability.
 for(let i=0;i<history.length;i++){const {available_at,...facts}=history[i],key='result-version:'+digest(facts),known=store.get<any>(key);if(known)history[i]=known;else store.set(key,history[i]);}
 const entities=[a,b],observation:Observation={id:digest({url,historyURL,fetched,event:event.id,history}),source:'ESPN',url:historyURL,published_at:null,available_at:fetched,fetched_at:fetched,event_at:event.date,event_id:m.group,entities,version:digest(history),quality:1,coverage:1,status:'VALIDATED',values:{provider_event_id:String(event.id),history_rows:history.length,history_hash:digest(history),identity_method:'Exact official aliases, unique fixture, kickoff within 15 minutes; binary match-winner outcomes only.'},licence_reference:'https://disneytermsofuse.com/ · public non-commercial research; rights for redistribution not certified'};
 const rules=original.find(o=>o.source==='Polymarket');if(!rules)return null;const observations=[{...rules,id:digest({source:rules.id,entities}),entities,quality:1,coverage:1,status:'VALIDATED' as const},observation],target=m.category==='football'?(yes===a?'HOME':'AWAY') as 'HOME'|'AWAY':undefined;
 return {cutoff,market:m,observations,entities,history,parameters:m.category==='football'?{home:a,away:b,competition:league}:{a:yes,b:yes===a?b:a,competition:league},target,contract:{market_id:m.id,event_id:m.group,yes_entity:yes,target:target??null,scope:m.category==='football'?'90_MINUTES':'MATCH',evidence_ids:observations.map(o=>o.id),station:null,timezone:null,local_day:null,unit:null}};
}
