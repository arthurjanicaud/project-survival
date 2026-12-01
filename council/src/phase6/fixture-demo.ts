/** Complete reproducible fixture demonstration. No providers, Azure, real prices or official START. */
import {parseArgs} from 'node:util';
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';
import type {Market} from '../domain';
import {Phase6Repository} from './repository';
import {evaluateFrame} from './orchestration';
import {markPortfolios} from './valuation';
import {recordLabel} from './reporting';
import {publishLocal} from './runtime';
const {values}=parseArgs({options:{db:{type:'string'},output:{type:'string'}}});if(!values.db||!values.output)throw Error('Explicit --db and --output required');if(existsSync(values.db))throw Error('NEW_FIXTURE_DATABASE_REQUIRED');
const repo=new Phase6Repository(resolve(values.db));try{
 const experiment='phase6-fixture-demo',at='2026-12-01T10:00:00.000Z';repo.initialize(experiment,'FIXTURE');repo.seedFixture(experiment,'1',at);markPortfolios(repo,experiment,{},at);
 const book={asset_id:'fixture-yes',observed_at:at,bids:[{price:'0.49',size:'1000'}],asks:[{price:'0.5',size:'1000'}],minimum:'5',tick:'0.01',fee_rate:'0.07',fee_exponent:'1',evidence:'fixture-book-1'};
 const market:Market={id:'fixture-market',question:'TEST ARTIFICIEL : l’équipe A gagne-t-elle ?',description:'Données artificielles destinées aux tests de calcul, sans événement réel.',rules_complete:true,category:'football',url:'https://example.org/fixture-not-a-polymarket-market',group:'fixture-event',version:'v1',condition_id:null,question_id:null,assets:{YES:'fixture-yes',NO:'fixture-no'},outcome_labels:{YES:'Oui',NO:'Non'},start_at:'2026-12-02T08:00:00.000Z',end_at:'2026-12-02T12:00:00.000Z',event_end_at:'2026-12-02T11:00:00.000Z',resolution_source:'https://example.org/fixture-result',active:true,resolved:false,payouts:null,resolution_evidence:null,liquidity:'1000',volume:'1000',books:{YES:book,NO:{...book,asset_id:'fixture-no'}},delay_seconds:0,observed_at:at,tags:['fixture']};
 const entities=['fixture-a','fixture-b'],history=Array.from({length:40},(_,i)=>({event_id:'fixture-history-'+i,event_at:new Date(Date.UTC(2026,0,i+1)).toISOString(),available_at:new Date(Date.UTC(2026,0,i+1,2)).toISOString(),domain:'football',competition:'fixture-league',home:entities[0],away:entities[1],home_goals:2,away_goals:0,scope:'90_MINUTES'})),observations=[{id:'fixture-facts',source:'Faits artificiels',url:market.url,published_at:at,available_at:at,fetched_at:at,event_at:market.start_at!,event_id:market.group,entities,version:'1',quality:1,coverage:1,status:'VALIDATED' as const,values:{history_rows:40,artificial:true},licence_reference:'fixture-only'}];
 await evaluateFrame(repo,experiment,{cutoff:at,market,observations,entities,history,parameters:{home:entities[0],away:entities[1],competition:'fixture-league'},target:'HOME',contract:{market_id:market.id,event_id:market.group,yes_entity:entities[0],target:'HOME',scope:'90_MINUTES',evidence_ids:['fixture-facts'],station:null,timezone:null,local_day:null,unit:null}});
 markPortfolios(repo,experiment,{[book.asset_id]:book},'2026-12-01T10:00:01.000Z');
 const finalAt='2026-12-02T12:00:00.000Z',evidence={final:true,market_id:market.id,reference:market.resolution_source,available_at:finalAt,artificial:true};recordLabel(repo,market.id,'fixture-v1','1',evidence,finalAt);for(const p of repo.rows("SELECT id FROM p6_positions WHERE experiment=?",experiment))repo.settle(p.id,'fixture-v1','1',evidence,finalAt);markPortfolios(repo,experiment,{},finalAt);
 const state=publishLocal(repo,experiment,resolve(values.output));console.log(JSON.stringify({mode:state.experiment.mode,portfolios:state.portfolios.length,trades:state.portfolios.reduce((n,p)=>n+p.trades,0),reconciled:state.reconciliation.ok,main_ready:false}));
}finally{repo.close();}
