import {z} from 'zod';
import {D} from '../finance';
import {Phase6Repository} from './repository';
import {Portfolios,digest} from './schema';
import {reconcile} from './reporting';

const Campaign=z.object({hours:z.union([z.literal(48),z.literal(72)]),code_hash:z.string().regex(/^[a-f0-9]{40,64}$/),scope:z.literal('PRECOMPETITION_SHADOW'),budget:z.object({approved_by_owner:z.literal(true),total_eur:z.string(),daily_eur:z.string(),deployment:z.string(),approved_at:z.string(),credits_only:z.literal(true),credit_coverage_verified:z.literal(true)}).passthrough()}).strict();

/** An isolated research campaign funds five comparators, never MAIN. No official START. */
export function prepareCampaign(repo:Phase6Repository,id:string,configuration:unknown,fx:{usd_per_eur:string;reference_date:string;source:string;method:string},at=new Date().toISOString()){
 const c=Campaign.parse(configuration),rate=D(fx.usd_per_eur),age=Date.parse(at)-Date.parse(fx.reference_date);
 if(!rate.isFinite()||rate.lte(0)||!Number.isFinite(age)||age<0||age>5*86400000||!fx.source||!fx.method)throw Error('FX_UNAVAILABLE_OR_STALE');
 if(D(c.budget.total_eur).lte(0)||D(c.budget.total_eur).gt(30)||D(c.budget.daily_eur).lte(0)||D(c.budget.daily_eur).gt(c.budget.total_eur))throw Error('VALIDATION_CAMPAIGN_BUDGET_LIMIT');
 return repo.atomic(()=>{
  const key='frozen:research:'+id,old=repo.one('SELECT payload FROM p6_meta WHERE key=?',key),e=repo.experiment(id);
  if(old){const previous=JSON.parse(old.payload);if(previous.configuration_hash!==digest(c))throw Error('IMMUTABLE_CAMPAIGN');return previous;}
  if(e.mode!=='RESEARCH'||e.status!=='READY'||e.started_at||repo.one('SELECT id FROM p6_ledger WHERE experiment=?',id))throw Error('EMPTY_RESEARCH_DATABASE_REQUIRED');
  const first=new Date(Math.ceil(Date.parse(at)/600000)*600000).toISOString(),value={configuration:c,configuration_hash:digest(c),first_slot:first,created_at:at,end_at:new Date(Date.parse(first)+c.hours*3600000).toISOString(),fx,official_start:false,
   validation_protocol:{train_end:new Date(Date.parse(first)+12*3600000).toISOString(),validation_end:new Date(Date.parse(first)+24*3600000).toISOString(),test_start:new Date(Date.parse(first)+24*3600000).toISOString(),test_end:new Date(Date.parse(first)+c.hours*3600000).toISOString(),minimum_events:100,minimum_trades:10,minimum_net_return:0}};
  repo.run('INSERT INTO p6_meta VALUES(?,?)',key,JSON.stringify(value));
  repo.run("UPDATE p6_experiments SET status='RUNNING',started_at=?,end_at=?,fx=? WHERE id=?",first,value.end_at,rate.toFixed(),id);
  for(const p of Portfolios.filter(p=>p!=='MAIN'))repo.run('INSERT INTO p6_ledger VALUES(?,?,?,?,?,?,?)',id+':'+p+':initial',id,p,at,'INITIAL',D(e.policy.initial_eur).mul(rate).toFixed(),id);
  repo.event(id+':research-start',id,'RESEARCH_CAMPAIGN',{hours:c.hours,main_funded:false,shadow_portfolios:5,budget_eur:c.budget.total_eur,code_hash:c.code_hash},at);
  if(!reconcile(repo,id).ok)throw Error('RESEARCH_RECONCILIATION_FAILED');return value;
 });
}

/** Missing slots remain in the denominator, even after a crash or a late runner. */
export function campaignReport(repo:Phase6Repository,id:string,at=new Date().toISOString()){
 const row=repo.one('SELECT payload FROM p6_meta WHERE key=?','frozen:research:'+id);if(!row)return null;
 const campaign=JSON.parse(row.payload),end=Date.parse(campaign.end_at),now=Date.parse(at),cycles=new Map(repo.rows('SELECT * FROM p6_cycles').map(r=>[r.expected_at,r])),slots=[];
 for(let instant=Date.parse(campaign.first_slot);instant<end&&instant+600000<=now;instant+=600000){const expected_at=new Date(instant).toISOString(),cycle=cycles.get(expected_at),timely=!!cycle&&cycle.status==='COMPLETE'&&Date.parse(cycle.completed_at)<=instant+600000;slots.push({expected_at,status:cycle?.status||'MISSED',complete_within_slot:timely,cause:cycle?.cause||null});}
 const complete=slots.filter(s=>s.complete_within_slot).length,availability=slots.length?complete/slots.length:null;
 return {campaign,as_of:at,finished:now>=end,expected:slots.length,complete,availability,slots,main_authorized:false,
  representative_financial_load:false,scope:'Real public data, independent forecasts, eligible shadow simulations, Azure and durable persistence. MAIN remains unfunded. Missing forecasts or absent trades are not certified as representative financial load.',
  shadow_positions:repo.one("SELECT COUNT(*) n FROM p6_positions WHERE experiment=? AND portfolio!='MAIN'",id).n,
  measured_azure_calls:repo.one("SELECT COUNT(*) n FROM p6_usage WHERE status='MEASURED'").n};
}
