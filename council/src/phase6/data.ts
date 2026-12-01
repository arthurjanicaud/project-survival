import {Observation,digest} from './schema';
export function qualify(values:Observation[],event:string,entities:string[],cutoff:string,maxAgeSeconds=3600){
 const at=Date.parse(cutoff);if(!Number.isFinite(at))throw Error('INVALID_CUTOFF');
 if(!values.length)return {status:'UNAVAILABLE',code:'DATA_PROVIDER_UNAVAILABLE'};
 for(const raw of values){
  const o=Observation.parse(raw),available=Date.parse(o.available_at),fetched=Date.parse(o.fetched_at);
  if(o.event_id!==event||o.entities.length!==entities.length||!entities.every(e=>o.entities.includes(e)))return {status:'CONTRADICTORY',code:'ENTITY_MISMATCH'};
  if(available>at||fetched>at||o.published_at&&Date.parse(o.published_at)>available)return {status:'INSUFFICIENT',code:'NOT_AVAILABLE_AT_DECISION'};
  if(at-fetched>maxAgeSeconds*1000)return {status:'STALE',code:'SOURCE_STALE'};
  if(o.status!=='VALIDATED'||o.coverage<1)return {status:o.status==='VALIDATED'?'PARTIAL':o.status,code:'SOURCE_INSUFFICIENT'};
 }
 return {status:'VALIDATED',code:null};
}
export function frame(cutoff:string,market:unknown,observations:Observation[],event:string,entities:string[],features:unknown=null){
 const quality=qualify(observations,event,entities,cutoff),payload={cutoff,market,observations,quality,event,entities,features};
 return {id:digest(payload),payload};
}
