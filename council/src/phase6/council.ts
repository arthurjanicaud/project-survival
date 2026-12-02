import {z} from 'zod';
import {digest} from './schema';
import {Phase6Repository} from './repository';
export const Amendment=z.object({side:z.enum(['YES','NO']).nullable(),amount:z.string().regex(/^\d+(\.\d+)?$/).nullable(),limit:z.string().regex(/^\d+(\.\d+)?$/).nullable()}).strict();
export const Review=z.object({proposal_hash:z.string().regex(/^[a-f0-9]{64}$/),vote:z.enum(['FOR','AGAINST','ABSTAIN']),reason:z.string().min(20).max(900),fact_ids:z.array(z.string()).max(8),material_objection:z.string().max(600).nullable(),abstention_reason:z.string().max(500).nullable(),reconsider_if:z.string().max(500).nullable(),amendment:Amendment.nullable()}).strict();
export const Proposal=z.object({market:z.string(),side:z.enum(['YES','NO']),amount:z.string().regex(/^\d+(\.\d+)?$/),limit:z.string().regex(/^\d+(\.\d+)?$/),version:z.number().int().positive(),model_probability:z.number().min(0).max(1)}).strict();
export type Opinion=z.infer<typeof Review>&{actor:string};
export const ROLES=['SPECIALIST','QUANT','RISK','CONTRA','CHAIR'] as const;
export function tallyReview(opinions:Opinion[],proposal:z.infer<typeof Proposal>,chairChoice?:'APPROVE'|'REJECT'|'CANCEL',abstentionsReviewed=false){
 Proposal.parse(proposal);const actors=new Set<string>();for(const o of opinions){Review.parse(Object.fromEntries(Object.entries(o).filter(([k])=>k!=='actor')));if(o.proposal_hash!==digest(proposal))throw Error('STALE_PROPOSAL_VOTE');if(!ROLES.includes(o.actor as any)||actors.has(o.actor))throw Error('INVALID_PANEL');actors.add(o.actor);if(o.vote==='ABSTAIN'&&((o.abstention_reason?.trim().length||0)<25||(o.reconsider_if?.trim().length||0)<15))throw Error('UNJUSTIFIED_ABSTENTION');}
 const missing=ROLES.filter(r=>!actors.has(r)),yes=opinions.filter(o=>o.vote==='FOR').length,no=opinions.filter(o=>o.vote==='AGAINST').length,abstain=opinions.length-yes-no;
 if(missing.includes('CHAIR')||missing.length>=2)return {decision:'CANCEL',yes,no,abstain,missing};
 if(yes>=3)return {decision:'APPROVE',yes,no,abstain,missing};if(no>=3)return {decision:'REJECT',yes,no,abstain,missing};
 if(abstain&&!abstentionsReviewed)return {decision:'REVIEW_ABSTENTIONS',yes,no,abstain,missing};
 if(yes===no&&yes+no>=4)return {decision:chairChoice||'CHAIR_REVIEW',yes,no,abstain,missing};
 return {decision:'POSTPONE',yes,no,abstain,missing};
}
export type AskReview=(actor:string,context:unknown)=>Promise<z.infer<typeof Review>>;
export async function reviewWithAmendment(repo:Phase6Repository,frame:string,proposal:z.infer<typeof Proposal>,facts:unknown,ask:AskReview){
 const first=await reviewDossier(repo,frame,proposal,facts,ask),suggestion=first.final.find((o:Opinion)=>o.actor==='CHAIR')?.amendment;
 if(!suggestion||first.absent.includes('CHAIR')||first.absent.length>=2)return first;
 const amended=Proposal.parse({...proposal,...Object.fromEntries(Object.entries(Amendment.parse(suggestion)).filter(([,v])=>v!==null)),version:proposal.version+1});
 if(amended.side===proposal.side&&amended.amount===proposal.amount&&amended.limit===proposal.limit)return first;
 const second=await reviewDossier(repo,frame,amended,{original_facts:facts,amended_from:first.id},ask);
 const value={...second,amended_from:first.id};repo.run('UPDATE p6_reviews SET payload=? WHERE id=?',JSON.stringify(value),second.id);return value;
}
export const Arbitration=z.object({proposal_hash:z.string().regex(/^[a-f0-9]{64}$/),decision:z.enum(['APPROVE','REJECT','CANCEL']),reason:z.string().min(40).max(1000),fact_ids:z.array(z.string()).max(8)}).strict();
export async function arbitrateDossier(repo:Phase6Repository,id:string,ask:(context:unknown)=>Promise<z.infer<typeof Arbitration>>){
 const row=repo.one('SELECT * FROM p6_reviews WHERE id=?',id);if(!row)throw Error('UNKNOWN_REVIEW');const review=JSON.parse(row.payload);
 if(review.arbitration)return review;if(review.tally.decision!=='CHAIR_REVIEW'||review.absent.includes('CHAIR'))throw Error('ARBITRATION_NOT_ALLOWED');
 const result=Arbitration.parse(await ask({proposal:review.proposal,proposal_hash:row.proposal_hash,opinions:review.final,instructions:'Prends du recul indépendamment de ton vote précédent. Tu peux approuver, refuser ou annuler. Ne change ni la proposition ni la probabilité.'}));
 if(result.proposal_hash!==row.proposal_hash)throw Error('STALE_PROPOSAL_VOTE');const facts=JSON.parse(repo.one('SELECT payload FROM p6_frames WHERE id=?',row.frame).payload);if(result.fact_ids.some(id=>!facts.observations.some((o:any)=>o.id===id)))throw Error('UNKNOWN_CITATION');
 const updated={...review,arbitration:result,tally:{...review.tally,decision:result.decision}};repo.run('UPDATE p6_reviews SET payload=? WHERE id=?',JSON.stringify(updated),id);return updated;
}
/** All initial calls see exactly the same facts, never earlier opinions. No vote can edit a probability. */
export async function reviewDossier(repo:Phase6Repository,frame:string,proposal:z.infer<typeof Proposal>,facts:unknown,ask:AskReview,extraFacts:unknown[]=[]) {
 Proposal.parse(proposal);const proposal_hash=digest(proposal),id=digest({frame,proposal_hash,facts_hash:digest(facts),extraFacts}),old=repo.one('SELECT * FROM p6_reviews WHERE id=?',id);if(old?.status==='COMPLETE')return JSON.parse(old.payload);
 const allowed=new Set((repo.one('SELECT payload FROM p6_frames WHERE id=?',frame)?JSON.parse(repo.one('SELECT payload FROM p6_frames WHERE id=?',frame).payload).observations:[]).map((o:any)=>o.id));
 const context={protocol:'phase6',proposal,proposal_hash,facts,source_ids:[...allowed],instructions:'Analyse indépendante : aucune autre opinion n’est fournie. Cite uniquement les faits disponibles. La probabilité du modèle est immuable. Recopie le proposal_hash exact dans ton vote.'};
 const call=async(actor:string,c:unknown)=>{const parsed=Review.parse(await ask(actor,c));if(parsed.fact_ids.some(x=>!allowed.has(x)))throw Error('UNKNOWN_CITATION');return {...parsed,actor};};
 const concise=(opinions:Opinion[])=>opinions.map(({actor,vote,reason,fact_ids,material_objection,abstention_reason,reconsider_if})=>({actor,vote,reason,fact_ids,material_objection,abstention_reason,reconsider_if}));
 const results=await Promise.allSettled(ROLES.map(actor=>call(actor,context))),opinions:Opinion[]=[],absent:string[]=[];results.forEach((r,i)=>r.status==='fulfilled'?opinions.push(r.value):absent.push(ROLES[i]));
 let revised:Opinion[]=[];
 // One bounded extra round. Only actual supplied new facts or a concrete contrary fact justify a debate.
 const material=extraFacts.length>0||opinions.some(o=>o.vote==='FOR')&&opinions.some(o=>o.vote==='AGAINST'&&o.material_objection&&o.fact_ids.length);
 if(material&&!absent.includes('CHAIR')&&absent.length<2){const round=await Promise.allSettled(opinions.map(o=>call(o.actor,{...context,opinions:concise(opinions),extraFacts,round:1})));revised=round.flatMap(r=>r.status==='fulfilled'?[r.value]:[]);}
 let finalOpinions=revised.length===opinions.length?revised:opinions,tally=tallyReview(finalOpinions,proposal,undefined,revised.length>0);
 if(tally.decision==='REVIEW_ABSTENTIONS'&&finalOpinions.every(o=>o.vote==='ABSTAIN')&&!extraFacts.length)tally=tallyReview(finalOpinions,proposal,undefined,true);
 if(tally.decision==='REVIEW_ABSTENTIONS'){
  const reconsidered=await Promise.allSettled(finalOpinions.filter(o=>o.vote==='ABSTAIN').map(o=>call(o.actor,{...context,opinions:concise(finalOpinions),question:'Maintiens-tu ton abstention ? Décide sans obligation de changer de vote.'})));
  for(const r of reconsidered)if(r.status==='fulfilled')finalOpinions=finalOpinions.map(o=>o.actor===r.value.actor?r.value:o);tally=tallyReview(finalOpinions,proposal,undefined,true);
 }
 // Chair arbitration is deliberately not inferred from its previous vote. An explicit separate response is needed.
 const value={id,frame,proposal,initial:opinions,debate:revised,final:finalOpinions,absent,tally,probability_unchanged:proposal.model_probability};repo.run('INSERT INTO p6_reviews VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status,payload=excluded.payload',id,frame,proposal_hash,'COMPLETE',JSON.stringify(value));return value;
}
