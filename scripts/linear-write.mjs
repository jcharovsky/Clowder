#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import YAML from 'yaml';
import {LinearAdapter,externalPath,readPlain} from './linear-adapter.mjs';
import {LinearPlanningAdapter} from './linear-planning.mjs';
const controller=new AbortController(),interrupt=()=>controller.abort();
process.on('SIGINT',interrupt);process.on('SIGTERM',interrupt);
try{
 const args=process.argv.slice(2),v={};for(let i=0;i<args.length;i++){
  if(args[i]==='--preview'){if(v.preview)throw Error('invalid Linear write arguments');v.preview=true;continue;}
  if(!['--repo','--request','--receipt'].includes(args[i])||v[args[i]]||!args[i+1])throw Error('invalid Linear write arguments');v[args[i]]=args[++i];
 }
 const repo=await fs.realpath(v['--repo']??process.cwd());
 const c=YAML.parse(await readPlain(path.join(repo,'.clowder/project.yaml')));
 if(c.tracker?.provider!=='linear'||c.jira||c.linear?.integration!=='mcp')throw Error('repository must select only Linear with integration mcp');
 const file=await externalPath(repo,v['--request'],true);const request=JSON.parse(await readPlain(file));
 const adapter=new LinearAdapter({repo,config:c.linear,signal:controller.signal});
 if(request.kind==='clowder-linear-content-request') {
   await adapter.validateContentRequest(request);
   if(v.preview||request.operation==='preview') {
     const plan=await adapter.previewContent(request['item-reference'],request.content,request.expected);
     process.stdout.write(JSON.stringify({ok:true,provider:'linear',mode:'preview',plan})+'\n');
   } else {
     const plan=request.plan?await adapter.validateContentPlan(request.plan,request.expected):await adapter.previewContent(request['item-reference'],request.content,request.expected);
     const receipt=await adapter.applyContent(plan,{actor:request.actor,evidence:request.evidence,reason:request.reason,nextAction:request['next-action'],mutationId:request['mutation-id'],receiptPath:v['--receipt']});
     process.stdout.write(JSON.stringify({ok:true,provider:'linear',item:receipt.item,'mutation-id':receipt['mutation-id'],digest:receipt['request-digest'].slice(0,12),mode:receipt.mode,receipt:v['--receipt']})+'\n');
   }
 } else {
   if(v.preview)throw Error('--preview requires a clowder-linear-content-request');
   const Adapter=request.kind==='clowder-linear-planning-mutation'?LinearPlanningAdapter:LinearAdapter;
   const receipt=await new Adapter({repo,config:c.linear,signal:controller.signal}).mutate(request,{receiptPath:v['--receipt']});
   process.stdout.write(JSON.stringify({ok:true,provider:'linear',item:receipt.item,'mutation-id':receipt['mutation-id'],digest:receipt['request-digest'].slice(0,12),mode:receipt.mode,receipt:v['--receipt']})+'\n');
 }
}catch(error){process.stderr.write(`clowder: Linear write: ${error.message}\n`);process.exitCode=1;}
finally{process.removeListener('SIGINT',interrupt);process.removeListener('SIGTERM',interrupt);}
