import {z} from 'zod';
import type {Market} from '../domain';
import type {Observation} from './schema';
import {basketballWinnerScope} from './market-scope';
export const Contract=z.object({market_id:z.string(),event_id:z.string(),yes_entity:z.string().nullable(),target:z.union([z.enum(['HOME','DRAW','AWAY']),z.number().int().nonnegative()]).nullable(),scope:z.enum(['90_MINUTES','MATCH','SERIES','STATION_LOCAL_DAY']),evidence_ids:z.array(z.string()).min(1),station:z.string().nullable(),timezone:z.string().nullable(),local_day:z.string().nullable(),unit:z.enum(['C','F']).nullable()}).strict();
export function matchContract(market:Market,entities:string[],observations:Observation[],raw:unknown,parameters:Record<string,unknown>,target?:string|number){
 const parsed=Contract.safeParse(raw);if(!parsed.success)return {ok:false,code:'MARKET_CONTRACT_UNVERIFIED'};const c=parsed.data;
 if(c.market_id!==market.id||c.event_id!==market.group||c.evidence_ids.some(id=>!observations.some(o=>o.id===id)))return {ok:false,code:'ENTITY_MISMATCH'};
 if(c.target!==(target??null))return {ok:false,code:'OUTCOME_MAPPING_MISMATCH'};
 if(market.category==='weather'){
  if(c.scope!=='STATION_LOCAL_DAY'||!c.station||!c.timezone||!c.local_day||c.unit!=='C'||c.station!==parameters.station)return {ok:false,code:'STATION_RULES_UNVERIFIED'};
  try{new Intl.DateTimeFormat('en',{timeZone:c.timezone}).format();}catch{return {ok:false,code:'STATION_TIMEZONE_UNKNOWN'};}
 }else if(market.category==='football'){
  if(c.scope!=='90_MINUTES'||!entities.includes(String(parameters.home))||!entities.includes(String(parameters.away))||c.yes_entity!==(target==='HOME'?parameters.home:target==='AWAY'?parameters.away:null))return {ok:false,code:'FOOTBALL_OUTCOME_SCOPE_MISMATCH'};
 }else{
  if(market.category==='basketball'&&!basketballWinnerScope(market))return {ok:false,code:'BASKETBALL_OUTCOME_SCOPE_MISMATCH'};
  if(c.scope!==(market.category==='esport'?'SERIES':'MATCH')||c.yes_entity!==parameters.a||!entities.includes(String(parameters.a))||!entities.includes(String(parameters.b)))return {ok:false,code:'OUTCOME_MAPPING_MISMATCH'};
 }
 return {ok:true,code:null,contract:c};
}
