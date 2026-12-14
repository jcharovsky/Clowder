#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import YAML from 'yaml';
import {LinearAdapter,externalPath,durableJSON,readPlain} from '../../scripts/linear-adapter.mjs';
import {LinearPlanningAdapter} from '../../scripts/linear-planning.mjs';
import {checkLinearHealth} from '../../scripts/linear-health.mjs';
const snapshot=({id:_id,identifier:_identifier,...state})=>state;
export async function runLinearCharter({repo,config,directory,callTool,runId='disposable-'+Date.now()}){
 let providerWrites=0;const observedCall=async request=>{if(['save_issue','save_comment'].includes(request.tool))providerWrites++;return callTool(request);};const adapter=new LinearAdapter({repo,config,callTool:observedCall}),planning=new LinearPlanningAdapter({repo,config,callTool});
 const scope=await adapter.discoverScope();
 if(!/^Clowder Disposable\b/.test(scope.project.name))throw Error('Live charter requires an explicitly disposable project named Clowder Disposable followed by its name.');
 const rawStatuses=await adapter.tool('list_issue_statuses',{team:scope.team.id});const statuses=Array.isArray(rawStatuses)?rawStatuses:rawStatuses.statuses;
 const canceled=statuses.filter(s=>s.name==='Canceled');if(canceled.length!==1)throw Error('Live charter cleanup requires exactly one Canceled team state before any write.');
 await fs.mkdir(directory,{recursive:true});const reportPath=await externalPath(repo,path.join(directory,runId+'-summary.json'),false);
 const evidence=['charter:'+runId],created=[],receipts=[];let milestone,error;
 const file=id=>path.join(directory,id+'.json');
 const apply=async r=>{const receipt=await adapter.mutate(r,{receiptPath:file(r['mutation-id'])});receipts.push({operation:r.operation,item:receipt.item,mode:receipt.mode});return receipt.item;};
 const base=(operation,id,reference,expected,target,actor='Architect')=>({'schema-version':1,kind:'clowder-linear-mutation',provider:'linear','mutation-id':runId+'-'+id,operation,actor,'item-reference':reference,expected,target,reason:'Explicit disposable native integration test.',evidence,'next-action':'Verify and clean up disposable test residue.'});
 const create=async(type,parent,name)=>{const target={'work-type':type,project:scope.project.id,team:scope.team.id,milestone,parent,status:'To Do','lifecycle-phase':'Intake',summary:'Clowder Disposable '+name,description:'Disposable integration test. CLOWDER_LINEAR_LIVE=1 is explicit opt-in.',labels:[scope.phases.Intake.id,scope.types[type].id].sort(),assignee:scope.user.id,priority:3,resources:[]};const item=await apply(base('create','create-'+name,null,null,target));created.push(item);return item;};
 const change=async(item,operation,id,patch,actor='Architect',extra={})=>{const before=snapshot(await adapter.readItem(item.id));return apply({...base(operation,id,item.id,before,{...before,...patch},actor),...extra});};
 try{
  const result=await planning.mutate({'schema-version':1,kind:'clowder-linear-planning-mutation',provider:'linear','mutation-id':runId+'-epic',operation:'create',actor:'Product Manager','item-reference':null,expected:null,target:{project:scope.project.id,team:scope.team.id,name:'Clowder Disposable '+runId,description:'Explicit disposable milestone charter.'},reason:'Disposable native planning test.',evidence,'next-action':'Create and verify disposable native issue hierarchy.'},{receiptPath:file(runId+'-epic')});milestone=result.item.id;
  const feature=await create('Feature',null,'feature'),second=await create('Feature',null,'second-feature');
  const sub=await create('Subfeature',feature.id,'subfeature'),bug=await create('Bug',sub.id,'bug');
  await change(feature,'edit','edit',{summary:'Clowder Disposable refined Feature'});
  await change(feature,'comment','comment',{},'Architect',{body:'Disposable verification uses CLOWDER_ROOT.'});
  await change(sub,'relationship','move',{parent:second.id});await change(sub,'relationship','restore',{parent:feature.id});
  const handoffs=[['Product Manager','PRD'],['Architect','Design'],['Developer','Development'],['Tester','Testing'],['Reviewer','Review']];
  for(const [name,item] of [['sub',sub],['bug',bug]]){
   let actor='Orchestrator';for(const [status,phase] of handoffs){const before=await adapter.readItem(item.id),labels=before.labels.filter(id=>!Object.values(scope.phases).some(p=>p.id===id));labels.push(scope.phases[phase].id);await change(item,'transition',name+'-'+status.replaceAll(' ','-'),{status,'lifecycle-phase':phase,labels:labels.sort()},actor);actor=status;}
   const before=await adapter.readItem(item.id),labels=before.labels.filter(id=>!Object.values(scope.phases).some(p=>p.id===id));labels.push(scope.phases.Complete.id);const writes=providerWrites;const request={...base('transition',name+'-Done-without-proof',item.id,before,{...before,status:'Done','lifecycle-phase':'Complete',labels:labels.sort()},'Reviewer')};try{await adapter.mutate(request,{receiptPath:file(name+'-Done-without-proof')});throw Error('direct Done transition without a merged delivery proof was accepted');}catch(e){if(e.message==='direct Done transition without a merged delivery proof was accepted')throw e;}if(providerWrites!==writes)throw Error('Done proof guard wrote to Linear before rejecting');
  }
  const read=await adapter.readItem(feature.identifier);if(read.id!==feature.id)throw Error('Native public identity failed to round-trip.');
 }catch(e){error=e;}
 const cleanup=[];
 try{
  const rows=await adapter.pages('list_issues',{project:scope.project.id,team:scope.team.id,query:'CLOWDER_LINEAR_CREATION v1 id='+runId,includeArchived:true,fields:['id','uuid','description','teamId','projectId']},'issues');
  for(const row of rows){
   const raw=await adapter.tool('get_issue',{id:row.uuid??row.id,fields:['id','uuid','description','status','teamId','projectId']});
   if(raw.teamId!==scope.team.id||raw.projectId!==scope.project.id||!raw.description.split('\n').some(line=>line.startsWith('CLOWDER_LINEAR_CREATION v1 id='+runId+'-')))throw Error('Cleanup candidate scope or disposable marker drift.');
   await adapter.tool('save_issue',{id:raw.uuid,state:canceled[0].id});const final=await adapter.tool('get_issue',{id:raw.uuid,fields:['id','uuid','status']});
   if(final.uuid!==raw.uuid||final.status!=='Canceled')throw Error('Disposable cancellation did not verify.');cleanup.push({id:final.uuid,identifier:final.id,status:'Canceled'});
  }
  if(created.some(i=>!cleanup.some(c=>c.id===i.id)))throw Error('Cleanup did not recover every known disposable issue.');
 }catch(e){error??=e;}
 const report={kind:'clowder-disposable-linear-charter',result:error?'failed':'passed',project:scope.project.id,team:scope.team.id,milestone:milestone??null,receipts,cleanup,'done-guard':'Direct Done transitions without a verified merged delivery proof were rejected before provider writes.','feature-closure':'Offline contract verified separately. Live closure requires a merged approved pull request.','retained-residue':milestone?'Native milestone retained because deletion is unavailable.':'No known milestone.'};
 await durableJSON(reportPath,report,true);if(error)throw Error(`Disposable native charter failed. Inspect identity-only evidence at ${reportPath}.`);return report;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  if(process.env.CLOWDER_LINEAR_LIVE!=='1')throw Error('Set CLOWDER_LINEAR_LIVE=1 for explicit disposable live authorization.');
  const repo=process.env.CLOWDER_LINEAR_LIVE_REPO;if(!repo)throw Error('CLOWDER_LINEAR_LIVE_REPO must identify an onboarded disposable Linear consumer.');
  const config=YAML.parse(await readPlain(path.join(repo,'.clowder/project.yaml')));if(config.tracker?.provider!=='linear'||config.jira)throw Error('Live charter consumer must select only Linear.');
  await checkLinearHealth({repo,config:config.linear});
  const directory=process.env.CLOWDER_LINEAR_LIVE_EVIDENCE;if(!directory)throw Error('CLOWDER_LINEAR_LIVE_EVIDENCE must be an external evidence directory.');
  const result=await runLinearCharter({repo,config:config.linear,directory});process.stdout.write(JSON.stringify({ok:true,project:result.project,team:result.team,cleanup:result.cleanup})+'\n');
 }catch(error){process.stderr.write(`clowder: live prerequisites or charter: ${error.message}\n`);process.exitCode=1;}
}
