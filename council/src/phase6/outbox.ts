import {Phase6Repository} from './repository';
import {digest} from './schema';
export function notifyLater(repo:Phase6Repository,experiment:string,kind:'MEETING_START'|'MEETING_END'|'INCIDENT',reference:string,message:string){
 if(repo.experiment(experiment).mode==='FIXTURE')return;const id=digest({experiment,kind,reference});repo.run("INSERT OR IGNORE INTO p6_outbox VALUES(?,?,'PENDING',0,?)",id,new Date().toISOString(),JSON.stringify({experiment,kind,reference,message:message.slice(0,1000)}));
}
/** Notifications never call notifyLater, mutate a portfolio or propagate a provider outage. */
export async function deliverNotifications(repo:Phase6Repository,config:{topic?:string;token?:string},transport:typeof fetch=fetch){
 let delivered=0;try{
  if(!config.topic||!/^[a-zA-Z0-9_-]{10,100}$/.test(config.topic))return {delivered,enabled:false};
  for(const row of repo.rows("SELECT * FROM p6_outbox WHERE status='PENDING' AND attempts<3 ORDER BY at LIMIT 3")){
   const claimed=repo.run("UPDATE p6_outbox SET status='SENDING',attempts=attempts+1 WHERE id=? AND status='PENDING'",row.id);if(!claimed.changes)continue;
   try{const p=JSON.parse(row.payload),r=await transport('https://ntfy.sh/'+encodeURIComponent(config.topic),{method:'POST',headers:{Title:'PROJECT SURVIVAL - Phase 6',...(config.token?{Authorization:'Bearer '+config.token}:{})},body:p.message,signal:AbortSignal.timeout(5000)});await r.body?.cancel();repo.run('UPDATE p6_outbox SET status=? WHERE id=?',r.ok?'DELIVERED':r.status===429||r.status>=500?'PENDING':'FAILED',row.id);if(r.ok)delivered++;}
   catch{repo.run("UPDATE p6_outbox SET status='UNKNOWN' WHERE id=?",row.id);}
  }
  return {delivered,enabled:true};
 }catch{return {delivered,enabled:true,error:'NOTIFICATION_DELIVERY_FAILED'};}
}
