import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {D,execute} from '../finance';
const input=process.argv[2],output=process.argv[3];if(!input||!output)throw Error('Usage: replay-cli.ts INPUT.json OUTPUT.json');
const archive=JSON.parse(readFileSync(resolve(input),'utf8')),results=archive.cases.map((c:any)=>{
 if(!c.book)return {...c,book:undefined,code:'NO_ARCHIVED_BOOK',reconstructed:false};
 if(c.action!=='BUY')return {...c,book:undefined,code:'HISTORICAL_SELL_NOT_IMPLEMENTED_IN_BUY_REPLAY',reconstructed:false};
 const age=Date.parse(c.at)-Date.parse(c.book.observed_at);
 if(!Number.isFinite(age)||age<0)return {...c,book:undefined,code:'BOOK_NOT_AVAILABLE_AT_RECORDED_DECISION',reconstructed:false};
 try{const actual=execute(c.book,c.budget,c.limit,c.at),equal=D(actual.spent).eq(c.expected_cost)&&D(actual.quantity).eq(c.expected_quantity);return {...c,book:undefined,actual,equal,code:!actual.fills.length?actual.reason:equal?'EXECUTION_PARITY':'IMPLEMENTATION_DIFFERENCE',reconstructed:!!actual.fills.length};}catch(error){return {...c,book:undefined,code:'INVALID_ARCHIVE:'+String(error),reconstructed:false};}
});
const phases=[1,2,3,4,5].map(phase=>{const rows=results.filter((r:any)=>r.phase===phase);return {phase,total:rows.length,codes:rows.reduce((n:any,r:any)=>(n[r.code]=(n[r.code]||0)+1,n),{})};});
mkdirSync(dirname(resolve(output)),{recursive:true});writeFileSync(output,JSON.stringify({scope:archive.scope,phases,source_files:archive.source_files,results,new_strategy_ablation:archive.new_strategy_ablation},null,2));console.log(JSON.stringify(phases));
