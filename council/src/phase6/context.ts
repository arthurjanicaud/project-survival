import type {FrameInput} from './orchestration';
import {digest} from './schema';
import {D,execute} from '../finance';

export function councilMarket(input:FrameInput, budget:string, probability:number){
 const sides=(['YES','NO'] as const).map(side=>{
  const book=input.market.books[side];
  const ask=book?.asks[0]?.price;
  const preview=book&&ask?execute(book,budget,ask,input.cutoff):null;
  const p=side==='YES'?probability:1-probability;
  const unitCost=preview?.fills.length?D(preview.spent).div(preview.quantity):null;
  return {side,outcome:input.market.outcome_labels?.[side]??side,probability:p,
   ask:ask??null,observed_at:book?.observed_at??null,minimum_shares:book?.minimum??null,
   quote:preview?{status:preview.status,reason:preview.reason,shares:preview.quantity,fees:preview.fees,total:preview.spent,
    cost_per_share:unitCost?.toFixed()??null,estimated_edge_after_fees:unitCost?D(p).minus(unitCost).toFixed():null}:null};
 });
 return {question:input.market.question,contract:input.contract,sides,quote_unit:'USD de référence',
  history:independentContext(input).context.history.map(team=>({...team,recent:team.recent.slice(-3)}))};
}
/** Summaries are arithmetic descriptions, never a hidden model probability or invented injury adjustment. */
export function independentContext(input:FrameInput){
 const rows=input.history.filter(r=>Date.parse(r.available_at)<=Date.parse(input.cutoff));
 const history=input.entities.map(entity=>{const relevant=rows.filter(r=>[r.a,r.b,r.home,r.away].includes(entity)),wins=relevant.filter(r=>r.a===entity?r.outcome_a===1:r.b===entity?r.outcome_a===0:r.home===entity?r.home_goals>r.away_goals:r.away_goals>r.home_goals).length;
  return {entity,comparable_rows:relevant.length,wins,scope:'Observed historical frequency, not a future win probability',recent:relevant.slice(-6).map(r=>Object.fromEntries(['event_id','event_at','available_at','domain','competition','a','b','home','away','home_goals','away_goals','outcome_a','surface','scope','best_of','game_version'].filter(k=>r[k]!==undefined).map(k=>[k,r[k]])))};});
 const observations=input.observations.map(o=>({id:o.id,source:o.source,values:Object.fromEntries(Object.entries(o.values).filter(([key])=>!(o.source==='Polymarket'&&key==='excerpt'))),published_at:o.published_at,available_at:o.available_at}));
 const {evidence_ids,...contract}=input.contract as any||{};
 const material=digest({market:input.market.id,rules:input.market.description,contract,history_hash:digest(rows),facts:input.observations.map(o=>({source:o.source,version:o.version,values:o.values}))});
 return {material,context:{task:'Prévision indépendante pour SHADOW_LLM ; aucun modèle quantitatif ni autre avis fourni.',market:input.market.question,rules:input.market.description,contract:input.contract,cutoff:input.cutoff,source_ids:input.observations.map(o=>o.id),observations,history,limitations:['Only the reported facts are known. Missing injury, lineup or roster information must stay unknown.','Recent history is a bounded excerpt. The immutable dataset hash identifies all underlying model inputs.'],dataset_hash:digest(input.history)}};
}

/** Detailed datasets stay immutable in storage. Council reads exact numeric
 * results and their references, without repeating thousands of historical IDs. */
export function councilForecast<T extends Record<string,any>>(values:T){
 const {quant_result,...summary}=values;
 return {...summary,quant_result:quant_result?{method:quant_result.method??null,status:quant_result.status??null,reason:quant_result.reason??null,rates:quant_result.rates??null,parameters:quant_result.parameters??null,counts:quant_result.counts??null,used_events:quant_result.events?.length??0,limitations:quant_result.limitations??[]}:null};
}
