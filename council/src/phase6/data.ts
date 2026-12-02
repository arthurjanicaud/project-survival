import {Observation,digest} from './schema';
export function qualify(values:Observation[],event:string,entities:string[],cutoff:string,maxAgeSeconds=3600){
 const at=Date.parse(cutoff);if(!Number.isFinite(at))throw Error('INVALID_CUTOFF');
 if(!values.length)return {status:'UNAVAILABLE',code:'DATA_PROVIDER_UNAVAILABLE'};
 const issues:{status:string;code:string;priority:number}[]=[];
 for(const raw of values){
  const o=Observation.parse(raw),available=Date.parse(o.available_at),fetched=Date.parse(o.fetched_at);
  if(o.event_id!==event||o.entities.length!==entities.length||!entities.every(e=>o.entities.includes(e)))issues.push({status:'CONTRADICTORY',code:'ENTITY_MISMATCH',priority:0});
  if(available>at||fetched>at||o.published_at&&Date.parse(o.published_at)>available)issues.push({status:'INSUFFICIENT',code:'NOT_AVAILABLE_AT_DECISION',priority:1});
  if(at-fetched>maxAgeSeconds*1000)issues.push({status:'STALE',code:'SOURCE_STALE',priority:2});
  if(o.status!=='VALIDATED'||o.coverage<1)issues.push({status:o.status==='VALIDATED'?'PARTIAL':o.status,code:o.status==='UNAVAILABLE'?'DATA_PROVIDER_UNAVAILABLE':'SOURCE_INSUFFICIENT',priority:o.status==='CONTRADICTORY'?0:o.status==='UNAVAILABLE'?3:4});
 }
 if(issues.length){const {status,code}=issues.sort((a,b)=>a.priority-b.priority)[0];return {status,code};}
 return {status:'VALIDATED',code:null};
}
export function frame(cutoff:string,market:unknown,observations:Observation[],event:string,entities:string[],features:unknown=null){
 const quality=qualify(observations,event,entities,cutoff),payload={cutoff,market,observations,quality,event,entities,features};
 return {id:digest(payload),payload};
}
