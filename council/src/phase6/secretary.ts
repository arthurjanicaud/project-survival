import {Phase6Repository} from './repository';
export class Phase6Secretary{
 constructor(readonly repo:Phase6Repository){}
 retrieve(query:{market?:string;event?:string;method?:string;before:string;maximum?:number}){
  if(!Number.isFinite(Date.parse(query.before)))throw Error('INVALID_RETRIEVAL_CUTOFF');const limit=Math.min(5,Math.max(1,query.maximum||3));
  const frames=this.repo.rows('SELECT id,payload,cutoff FROM p6_frames WHERE cutoff<=? ORDER BY cutoff DESC',query.before).filter(r=>{const p=JSON.parse(r.payload);return (!query.market||p.market.id===query.market)&&(!query.event||p.event===query.event);}).slice(0,limit);
  return frames.map(f=>{const facts=JSON.parse(f.payload),labels=this.repo.rows('SELECT * FROM p6_labels WHERE market=? AND available_at<=? ORDER BY available_at DESC',facts.market.id,query.before),forecasts=this.repo.rows('SELECT id,method,portfolio,payload FROM p6_forecasts WHERE frame=?'+(query.method?' AND method=?':''),...[f.id,...(query.method?[query.method]:[])]).map(r=>({...r,payload:JSON.parse(r.payload)}));return {frame_id:f.id,available_at:f.cutoff,market:facts.market.id,event:facts.event,facts:facts.observations,forecasts,known_official_results:labels.map(r=>({...r,evidence:JSON.parse(r.evidence)}))};});
 }
}
