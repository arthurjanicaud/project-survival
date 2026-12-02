import {parseArgs} from 'node:util';
import {resolve,join} from 'node:path';
import {existsSync} from 'node:fs';
import {checkout,key,git} from '../node/persistence';
import {Phase6Repository} from './repository';
import {restoreRemote,publishRemote,pruneRemote} from './remote-state';
const {values}=parseArgs({options:{command:{type:'string'},db:{type:'string'},checkout:{type:'string'},experiment:{type:'string',default:'survival-006-research'},bootstrap:{type:'boolean',default:false},prune:{type:'boolean',default:false}}});
if(!values.db||!values.checkout||!['restore','publish'].includes(values.command||''))throw Error('REMOTE_COMMAND_ARGUMENTS_REQUIRED');
const directory=resolve(values.checkout),path=resolve(values.db),experiment=values.experiment!,secret=key();
if(values.command==='restore'){
 checkout(directory,'https://github.com/'+process.env.GITHUB_REPOSITORY+'.git','phase6-state',values.bootstrap);
 // A release tag can share the branch name. Resolve the branch explicitly.
 if(git(directory,['ls-remote','--heads','origin','refs/heads/phase6-state'])){git(directory,['fetch','--no-tags','--depth=1','origin','refs/heads/phase6-state']);git(directory,['checkout','-B','phase6-state','FETCH_HEAD']);}
 if(existsSync(join(directory,'phase6-manifest.json'))){const verified=await restoreRemote(directory,path,experiment,secret);if(values.prune)console.log(JSON.stringify(await pruneRemote(verified)));}
 else {if(!values.bootstrap)throw Error('MISSING_MANIFEST_NO_EMPTY_FALLBACK');const repo=new Phase6Repository(path);try{repo.initialize(experiment,'RESEARCH');}finally{repo.close();}}
 console.log(JSON.stringify({restored:true,experiment,official_start:false}));
}else{const repo=new Phase6Repository(path);try{await publishRemote(repo,experiment,path,directory,secret);console.log(JSON.stringify({published:true,experiment,official_start:false}));}finally{repo.close();}}
