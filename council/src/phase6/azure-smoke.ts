/** Paid API contract test with explicitly artificial inputs; never an official investment/research result. */
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {parseArgs} from 'node:util';
import {resolve,dirname} from 'node:path';
import {parseEnv} from 'node:util';
import {fileURLToPath} from 'node:url';
import {Phase6Repository} from './repository';
import {Phase6Azure,ForecastOpinion} from './azure';
import {Review,reviewDossier} from './council';
import {frame} from './data';
const root=fileURLToPath(new URL('../../../',import.meta.url));if(existsSync(resolve(root,'.env')))for(const [k,v]of Object.entries(parseEnv(readFileSync(resolve(root,'.env'),'utf8'))))if(process.env[k]===undefined)process.env[k]=v;
const {values}=parseArgs({options:{db:{type:'string'},budget:{type:'string'},output:{type:'string'}}});if(!values.db||!values.budget||!values.output)throw Error('Explicit --db --budget --output required');if(existsSync(values.db))throw Error('NEW_AZURE_VALIDATION_DATABASE_REQUIRED');
const repo=new Phase6Repository(resolve(values.db));try{
 const experiment='survival-006-azure-validation';repo.initialize(experiment,'RESEARCH');const budget=JSON.parse(readFileSync(values.budget,'utf8')),azure=new Phase6Azure(repo,{endpoint:process.env.AZURE_OPENAI_ENDPOINT,key:process.env.AZURE_OPENAI_API_KEY,budget});
 const at=new Date().toISOString(),observation={id:'fixture-protocol',source:'Faits artificiels du test technique',url:'https://example.org/phase6-artificial-test',published_at:at,available_at:at,fetched_at:at,event_at:at,event_id:'artificial-api-contract-test',entities:['fixture-a','fixture-b'],version:'1',quality:0,coverage:0,status:'INSUFFICIENT' as const,values:{artificial:true,model_validated:false,injuries_known:false,historical_matches:0},licence_reference:'Artificial input only'};
 const packet=frame(at,{id:'artificial-market',question:'Test uniquement : équipe A gagnante ?'},[observation],observation.event_id,observation.entities);repo.putFrame(packet);
 const forecast=await azure.ask(packet.id,'SPECIALIST_FORECAST',{task:'TEST TECHNIQUE ARTIFICIEL, sans argent et sans compétition. Les données ne permettent aucune estimation sportive : constate les limites sans inventer.',source_ids:[observation.id],observations:[observation]},ForecastOpinion);console.log(JSON.stringify({stage:'forecast_received',probability:forecast.probability}));
 const proposal={market:'artificial-market',side:'YES' as const,amount:'10',limit:'0.5',version:1,model_probability:.7};
 const review=await reviewDossier(repo,packet.id,proposal,{artificial:true,purpose:'Test du schéma, indépendance des rôles et votes. Aucun marché réel, aucun achat possible.',model_status:'RESEARCH_NOT_VALIDATED',probability_note:'La valeur 0,7 est un paramètre artificiel, pas une prévision validée.',source_ids:[observation.id],observations:[observation]},async(actor,context)=>{const value=await azure.ask(packet.id,actor,context,Review);console.log(JSON.stringify({stage:'opinion_received',actor,vote:value.vote}));return value;});
 const usage=repo.rows('SELECT * FROM p6_usage'),report={kind:'Azure technical contract validation with artificial inputs',at,model:budget.deployment,official_start:false,main_cash:repo.cash(experiment,'MAIN').toFixed(),forecast,review,usage,summary:{requests:usage.length,input_tokens:usage.reduce((n,r)=>n+(r.input_tokens||0),0),output_tokens:usage.reduce((n,r)=>n+(r.output_tokens||0),0),unknown:usage.filter(r=>r.status==='UNKNOWN').length},invoice_eur:null,token_reduction_target_measured:false};
 mkdirSync(dirname(resolve(values.output)),{recursive:true});writeFileSync(values.output,JSON.stringify(report,null,2));console.log(JSON.stringify({...report.summary,official_start:false,main_cash:report.main_cash}));
}finally{repo.close();}
