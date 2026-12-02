/** Fault-injection subprocess. Fixtures only; never imported by the operational engine. */
import {Phase6Repository} from './repository';
import {frame} from './data';
import type {Market} from '../domain';
import {writeSync} from 'node:fs';
const [path,point,variant]=process.argv.slice(2);if(!path||!point||!/^\d+$/.test(variant||''))throw Error('FAULT_FIXTURE_ARGUMENTS_REQUIRED');
const repo=new Phase6Repository(path),n=Number(variant),at='2026-12-01T10:00:00.000Z',portfolio=(['SHADOW_QUANT','SHADOW_LLM','SHADOW_HYBRID','SHADOW_BASELINE'] as const)[n%4];repo.initialize('fault-test','FIXTURE');repo.seedFixture('fault-test','1',at);
const book={asset_id:'fixture-token',observed_at:at,bids:[{price:'0.49',size:'1000'}],asks:[{price:'0.5',size:'1000'}],minimum:'5',tick:'0.01',fee_rate:String((n%8)/100),fee_exponent:'1',evidence:'fixture-book-'+n};
const market={id:'fixture-market',category:'basketball',active:true,resolved:false,assets:{YES:'fixture-token',NO:'other'},event_end_at:'2026-12-02T10:00:00.000Z'};
const observation={id:'o',source:'fixture',url:'https://example.org/fixture',published_at:at,available_at:at,fetched_at:at,event_at:market.event_end_at,event_id:'event',entities:['a','b'],version:'1',quality:1,coverage:1,status:'VALIDATED' as const,values:{x:1},licence_reference:'fixture-only'};
const f=frame(at,market,[observation],'event',['a','b']);repo.putFrame(f);repo.registerMethod('fault-method',{domain:'basketball',version:'1'});repo.saveForecast(f.id,'fault-method',portfolio,{p_yes:.8,uncertainty:null,model_version:'1'});
const order={id:'order',experiment:'fault-test',portfolio,market:market.id,event:'event',method:'fault-method',frame:f.id,side:'YES' as const,stake:String(5+n%10),limit:'0.5',probability:.8,exposure:{cost:'0',domain:'basketball',event:'event',sources:['fixture'],model:'1',method:'fault-method'},book,at,event_end_at:market.event_end_at};
const crash=()=>{writeSync(2,'FAULT_INJECTION_POINT:'+point+'\n');process.kill(process.pid,'SIGKILL');};
const original=repo.run.bind(repo);repo.run=(sql:string,...args:any[])=>{const value=original(sql,...args);if(point==='buy-position'&&sql.startsWith('INSERT INTO p6_positions')||point==='buy-debit'&&sql.startsWith('INSERT INTO p6_ledger')&&args[4]==='BUY'||point==='buy-fill'&&sql.startsWith('INSERT INTO p6_fills')||point==='settlement-credit'&&sql.startsWith('INSERT INTO p6_ledger')&&args[4]==='SETTLEMENT'||point==='settlement-position'&&sql.startsWith('UPDATE p6_positions SET status='))crash();return value;};
repo.buy(order);if(point==='buy-committed')crash();
repo.settle('order','v1','1',{final:true,market_id:market.id,reference:'https://example.org/fixture-final',available_at:'2026-12-02T12:00:00.000Z'},'2026-12-02T12:01:00.000Z');if(point==='settlement-committed')crash();repo.close();
