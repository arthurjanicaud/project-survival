import {Phase6Repository} from './repository';
import {digest} from './schema';
import type {Source} from '../domain';
/** Compatibility bridge exposes only the public-data functions of the proven market adapter. */
export class PublicDataStore {
 constructor(readonly repo:Phase6Repository){}
 get<T=any>(key:string):T|null{const r=this.repo.one('SELECT payload FROM p6_meta WHERE key=?','provider:'+key);return r?JSON.parse(r.payload):null;}
 set(key:string,value:unknown){this.repo.run('INSERT INTO p6_meta VALUES(?,?) ON CONFLICT(key) DO UPDATE SET payload=excluded.payload','provider:'+key,JSON.stringify(value));}
 cache<T=any>(key:string):T|null{const entry=this.get<any>('cache:'+key);return entry&&Date.parse(entry.expires_at)>Date.now()?entry.value:null;}
 putCache(key:string,value:unknown,seconds:number){this.set('cache:'+key,{expires_at:new Date(Date.now()+seconds*1000).toISOString(),value});}
 market(id:string){return this.get('market:'+id);}
 saveMarket(value:any){this.set('market:'+value.id,value);}
 requestSource(url:string){this.set('demand:'+digest(url),{url,at:new Date().toISOString()});}
 document(value:Source){this.set('document:'+value.id,value);}
 run(query:string,...args:any[]){if(query!=='DELETE FROM meta WHERE key=?')throw Error('READ_ADAPTER_MUTATION_DENIED');this.repo.run('DELETE FROM p6_meta WHERE key=?','provider:'+String(args[0]));}
}
const allowed=new Set(['blast.tv','gamma-api.polymarket.com','clob.polymarket.com','data-api.polymarket.com','api.frankfurter.dev','api.weather.gov','api.open-meteo.com','ensemble-api.open-meteo.com','site.api.espn.com','site.web.api.espn.com','sports.core.api.espn.com','api.opendota.com','aviationweather.gov']);
/** Persistent pacing/circuit state. Restrictions are surfaced, never bypassed. */
export function providerTransport(repo:Phase6Repository,transport:typeof fetch=fetch,maximumRequests=240):typeof fetch{
 let requests=0;return async(input,init)=>{
  const url=new URL(String(input));if(url.protocol!=='https:'||!allowed.has(url.hostname)||url.username||url.password)throw Error('PROVIDER_NOT_ALLOWED');if(++requests>maximumRequests)throw Error('LOCAL_PROVIDER_REQUEST_BUDGET');
  // Use the real native client's User-Agent. The legacy product header returns 403
  // on ESPN's dated feeds; no browser identity, proxy, IP or authentication is substituted.
  const headers=new Headers(init?.headers);if(url.hostname.endsWith('.espn.com'))headers.delete('User-Agent');
  const key='circuit:'+url.hostname,row=repo.one('SELECT payload FROM p6_meta WHERE key=?',key),prior=row?JSON.parse(row.payload):{};
  if(prior.until&&Date.parse(prior.until)>Date.now())throw Error('PROVIDER_CIRCUIT_OPEN');
  const today=new Date().toISOString().slice(0,10),day=repo.one('SELECT COUNT(*) n FROM p6_provider_requests WHERE provider=? AND at>=?',url.hostname,today).n;
  if((url.hostname.includes('open-meteo.com')&&day>=9000)||day>=15000)throw Error('LOCAL_DAILY_REQUEST_BUDGET');
  const spacing=url.hostname==='api.opendota.com'?1100:150,wait=spacing-(Date.now()-Number(prior.last||0));if(wait>0)await new Promise(r=>setTimeout(r,wait));
  const at=new Date().toISOString();try{const response=await transport(url.href,{...init,headers,redirect:'manual',signal:init?.signal||AbortSignal.timeout(15000)});const denied=response.status===401||response.status===403,failed=denied||response.status===429||response.status>=500,failures=failed?Number(prior.failures||0)+1:0;const retry=Number(response.headers.get('retry-after')),until=denied?Date.now()+300000:response.status===429?Date.now()+Math.max(Number.isFinite(retry)?retry*1000:0,30000):failures>=3?Date.now()+300000:0;
   repo.run('INSERT INTO p6_meta VALUES(?,?) ON CONFLICT(key) DO UPDATE SET payload=excluded.payload',key,JSON.stringify({last:Date.now(),failures,until:until?new Date(until).toISOString():null}));repo.run('INSERT INTO p6_provider_requests(provider,at,status) VALUES(?,?,?)',url.hostname,at,String(response.status));return response;
  }catch(error){repo.run('INSERT INTO p6_meta VALUES(?,?) ON CONFLICT(key) DO UPDATE SET payload=excluded.payload',key,JSON.stringify({last:Date.now(),failures:Number(prior.failures||0)+1,until:Number(prior.failures||0)>=2?new Date(Date.now()+300000).toISOString():null}));repo.run('INSERT INTO p6_provider_requests(provider,at,status) VALUES(?,?,?)',url.hostname,at,'NETWORK_ERROR');throw error;}
 };
}
