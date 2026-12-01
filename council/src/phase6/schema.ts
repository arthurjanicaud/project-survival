import {z} from 'zod';
import {createHash} from 'node:crypto';
import Decimal from 'decimal.js';
export const Portfolios=['MAIN','SHADOW_LLM','SHADOW_QUANT','SHADOW_HYBRID','SHADOW_BASELINE','SHADOW_CASH'] as const;
export type Portfolio=typeof Portfolios[number];
export const Amount=z.string().regex(/^\d+(?:\.\d+)?$/).max(40);
export const Category=z.enum(['weather','football','basketball','tennis','esport']);
export const DataState=z.enum(['VALIDATED','PARTIAL','INSUFFICIENT','STALE','CONTRADICTORY','UNAVAILABLE']);
export const Observation=z.object({id:z.string().min(1),source:z.string().min(1),url:z.url(),published_at:z.iso.datetime().nullable(),available_at:z.iso.datetime(),fetched_at:z.iso.datetime(),event_at:z.iso.datetime(),event_id:z.string().min(1),entities:z.array(z.string().min(1)).min(1),version:z.string().min(1),quality:z.number().min(0).max(1),coverage:z.number().min(0).max(1),status:DataState,values:z.record(z.string(),z.union([z.number().finite(),z.string(),z.boolean(),z.null()])),licence_reference:z.string().min(1)}).strict();
export type Observation=z.infer<typeof Observation>;
export const Policy=z.object({version:z.literal('phase6-candidate-1'),initial_eur:z.literal('1000'),weekly_loss:Amount,daily_loss:Amount,method_loss:Amount,domain_exposure:Amount,event_exposure:Amount,source_exposure:Amount,model_exposure:Amount,turnover_limit:Amount,minimum_edge:Amount,maximum_book_age_seconds:z.number().int().positive().max(180),settlement_margin_hours:z.number().int().min(6),duration_hours:z.literal(168)}).strict().refine(p=>new Decimal(p.weekly_loss).gt(0)&&new Decimal(p.weekly_loss).lte(new Decimal(p.initial_eur).mul('.1'))&&new Decimal(p.daily_loss).gt(0)&&new Decimal(p.daily_loss).lte(p.weekly_loss)&&new Decimal(p.method_loss).lte(p.weekly_loss)&&new Decimal(p.minimum_edge).gt(0)&&new Decimal(p.minimum_edge).lt(1),'Invalid candidate loss budget');
export type Policy=z.infer<typeof Policy>;
export const CANDIDATE_POLICY:Policy={version:'phase6-candidate-1',initial_eur:'1000',weekly_loss:'100',daily_loss:'25',method_loss:'35',domain_exposure:'40',event_exposure:'20',source_exposure:'40',model_exposure:'35',turnover_limit:'200',minimum_edge:'0.02',maximum_book_age_seconds:180,settlement_margin_hours:6,duration_hours:168};
export const States=['DISCOVERED','DATA_PENDING','DATA_VALIDATED','FORECAST_COMPUTED','CALIBRATION_CHECKED','PROPOSAL_READY','REVIEWED','RISK_CHECKED','EXECUTION_CHECKED','EXECUTED','OBSERVATION_ONLY','REJECTED','EXPIRED','QUARANTINED'] as const;
export type State=typeof States[number];
export function digest(value:unknown):string{
 const canonical=(x:any):any=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
 return createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
}
