import {D} from '../finance';
import type {Policy} from './schema';
export type Exposure={cost:string;domain:string;event:string;sources:string[];model:string;method:string};
export type RiskInput={initial:string;realized:string;cash:string;daily_realized:string;method_realized:string;open:Exposure[];reserved:Exposure[];turnover:string;proposed:Exposure};
export function riskCheck(x:RiskInput,p:Policy){
 if(![x.initial,x.realized,x.cash,x.daily_realized,x.method_realized,x.turnover,x.proposed.cost,...x.open.map(e=>e.cost),...x.reserved.map(e=>e.cost)].every(v=>D(v).isFinite()))throw Error('INVALID_ACCOUNTING_INPUT');
 const sum=(rows:Exposure[])=>rows.reduce((n,r)=>n.plus(r.cost),D(0));
 const engagements=[...x.open,...x.reserved],open=sum(x.open),reserved=sum(x.reserved),cost=D(x.proposed.cost);
 if(cost.lte(0)||engagements.some(e=>D(e.cost).lt(0)))return {allowed:false,code:'INVALID_EXPOSURE'};
 const worst=D(x.initial).plus(x.realized).minus(open).minus(reserved),cashWorst=D(x.cash).minus(reserved);
 if(worst.minus(cashWorst).abs().gt('0.0000000000000000000000000001'))throw Error('RISK_ACCOUNTING_MISMATCH');
 const after=worst.minus(cost),floor=D(x.initial).minus(p.weekly_loss);
 if(after.lt(floor))return {allowed:false,code:'WEEKLY_LOSS_LIMIT',worst_after:after.toFixed()};
 if(cost.plus(reserved).gt(x.cash))return {allowed:false,code:'INSUFFICIENT_CASH'};
 // Include carried positions: a new day never resets the weekly floor.
 if(D(x.daily_realized).minus(open).minus(reserved).minus(cost).lt(D(p.daily_loss).negated()))return {allowed:false,code:'DAILY_LOSS_LIMIT'};
 const method=engagements.filter(e=>e.method===x.proposed.method);
 if(D(x.method_realized).minus(sum(method)).minus(cost).lt(D(p.method_loss).negated()))return {allowed:false,code:'METHOD_LOSS_LIMIT'};
 const matches:[string,Exposure[],string][]=[['DOMAIN',engagements.filter(e=>e.domain===x.proposed.domain),p.domain_exposure],['EVENT',engagements.filter(e=>e.event===x.proposed.event),p.event_exposure],['MODEL',engagements.filter(e=>e.model===x.proposed.model),p.model_exposure]];
 for(const source of x.proposed.sources)matches.push(['SOURCE',engagements.filter(e=>e.sources.includes(source)),p.source_exposure]);
 for(const [name,rows,limit] of matches)if(sum(rows).plus(cost).gt(limit))return {allowed:false,code:name+'_EXPOSURE_LIMIT'};
 if(D(x.turnover).plus(reserved).plus(cost).gt(p.turnover_limit))return {allowed:false,code:'TURNOVER_LIMIT'};
 return {allowed:true,code:null,worst_after:after.toFixed(),floor:floor.toFixed()};
}
