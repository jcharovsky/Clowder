import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {LinearAdapter, PHASES, STATUSES} from '../../scripts/linear-adapter.mjs';

const config = {project:'Scope',team:'TEAM',user:'00000000-0000-4000-8000-000000000900',integration:'mcp','mcp-endpoint':'https://mcp.linear.app/mcp','milestone-policy':'optional',hierarchy:{'max-depth':3},'mcp-server':'linear','phase-label-group':'Phases','type-label-group':'Types','required-statuses':['To Do','Product Manager','Architect','Developer','Tester','Reviewer','Done']};
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const team=id(1), project=id(2), milestone=id(3);
function fixture() {
  const labels=[{id:id(10),name:'Phases',isGroup:true},{id:id(11),name:'Types',isGroup:true},
    ...PHASES.map((name,i)=>({id:id(100+i),name,parentId:id(10)})),
    ...['Feature','Subfeature','Bug'].map((name,i)=>({id:id(200+i),name:`Clowder ${name}`,parentId:id(11)})),{id:id(300),name:'Unrelated'}];
  const issues=new Map(), comments=new Map(), calls=[];
  const tools=async ({tool,arguments:a})=>{
    calls.push([tool,structuredClone(a)]);
    let result;
    switch(tool){
      case 'list_teams': result={teams:[{id:team,key:'TEAM',name:'Team'}],hasNextPage:false};break;
      case 'list_users': result={users:[{id:id(900),isActive:true,isGuest:false,teamId:team}],hasNextPage:false};break;
      case 'get_project': result={id:project,name:'Scope',teams:[{id:team}]};break;
      case 'list_milestones': result={milestones:[{id:milestone,name:'Epic'}]};break;
      case 'list_issue_statuses':result=STATUSES.map((name,i)=>({id:id(400+i),name}));break;
      case 'list_issue_labels': result={labels,hasNextPage:false};break;
      case 'get_issue':result=[...issues.values()].find(i=>i.uuid===a.id||i.id===a.id);if(!result)throw Error('not found');break;
      case 'list_issues':{
        const parent=[...issues.values()].find(i=>[i.id,i.uuid].includes(a.parentId));
        result={issues:[...issues.values()].filter(i=>(!a.parentId||[a.parentId,parent?.id,parent?.uuid].filter(Boolean).includes(i.parentId))&&(!a.project||i.projectId===a.project||a.project==='Scope'&&i.projectId===project)&&(!a.team||i.teamId===a.team||['TEAM','Team'].includes(a.team)&&i.teamId===team)&&(a.includeArchived||!i.archivedAt)&&(!a.query||[i.title,i.description].some(text=>text?.includes(a.query)))),hasNextPage:false};break;
      }
      case 'list_comments':result={comments:comments.get(a.issueId)||[],hasNextPage:false};break;
      case 'save_comment':{const list=comments.get(a.issueId)||[];result={id:id(800+list.length),body:a.body};list.push(result);comments.set(a.issueId,list);break;}
      case 'save_issue':{
        let issue=a.id?[...issues.values()].find(i=>i.uuid===a.id):undefined;
        if(!issue){const n=issues.size+1;issue={id:`TEAM-${n}`,uuid:id(1000+n),title:a.title,description:a.description,teamId:a.team,projectId:a.project,parentId:a.parentId??null,projectMilestone:{id:a.milestone},status:'To Do',labels:[],assigneeId:a.assignee,priority:{value:a.priority},attachments:a.links??[]};issues.set(issue.uuid,issue);}
        if(a.title!==undefined)issue.title=a.title;
        if(a.description!==undefined)issue.description=a.description;
        if(a.parentId!==undefined)issue.parentId=a.parentId;
        if(a.assignee!==undefined)issue.assigneeId=a.assignee;
        if(a.priority!==undefined)issue.priority={value:a.priority};
        if(a.links)issue.attachments=[...(issue.attachments??[]),...a.links];
        if(a.state!==undefined)issue.status=STATUSES[Number(a.state.slice(-12))-400];
        if(a.addLabels)issue.labels=[...new Set([...issue.labels,...a.addLabels.map(x=>labels.find(l=>l.id===x).name)])];
        if(a.removeLabels)issue.labels=issue.labels.filter(x=>!a.removeLabels.some(y=>labels.find(l=>l.id===y).name===x));
        result={id:issue.id,uuid:issue.uuid};break;
      }
      default: throw Error(`unexpected ${tool}`);
    }
    const wire=issue=>{
      const raw={...issue,parentId:[...issues.values()].find(i=>i.uuid===issue.parentId)?.id??issue.parentId};
      return a.fields?.length?Object.fromEntries([...new Set(['id',...a.fields])].map(key=>[key,raw[key]??null])):raw;
    };
    if(tool==='get_issue')result=wire(result);
    if(tool==='list_issues')result={...result,issues:result.issues.map(wire)};
    return {content:[{type:'text',text:JSON.stringify(result)}]};
  };
  return {tools,issues,comments,calls,labels};
}
async function setup(t){
  const root=await mkdtemp(path.join(tmpdir(),'clowder-adapter-'));
  const repo=path.join(root,'repo');await mkdir(repo);execFileSync('git',['init','-q',repo]);
  await writeFile(path.join(repo,'.gitignore'),'.clowder/runtime/\n');
  t.after(()=>rm(root,{recursive:true,force:true}));
  const f=fixture();const adapter=new LinearAdapter({repo,config,callTool:f.tools});
  return {...f,adapter,repo,root};
}
test('discovery resolves canonical metadata without provisioning',async t=>{
 const f=await setup(t);const scope=await f.adapter.discoverScope();
 assert.equal(scope.project.id,project);assert.equal(scope.team.id,team);assert.equal(scope.phases.Development.id,id(108));
 assert.equal(f.calls.some(([name])=>name.startsWith('save')||name.startsWith('create')),false);
});
function state(type='Feature',overrides={}) {
 return {'work-type':type,project,team,milestone,parent:null,status:'To Do','lifecycle-phase':'Intake',summary:'Outcome',description:'Scope and reason.',labels:[id(100),id(200+['Feature','Subfeature','Bug'].indexOf(type))],assignee:id(900),priority:3,resources:[],...overrides};
}
function request(op,target,expected=null,reference=null) {
 return {'schema-version':1,kind:'clowder-linear-mutation',provider:'linear','mutation-id':`test-${op}`,operation:op,actor:'Architect','item-reference':reference,expected,target,reason:'Approved bounded change.',evidence:['artifact:approved-design'],'next-action':'Validate the result.'};
}
const snapshot = ({id:_id,identifier:_identifier,...state})=>state;
test('create verifies To Do issue and durable records, replay is safe',async t=>{
 const f=await setup(t);const req=request('create',state());
 const first=await f.adapter.mutate(req,{receiptPath:path.join(f.root,'first.json')});
 assert.equal(first.mode,'applied');assert.equal(first.item.identifier,'TEAM-1');
 assert.equal((await f.adapter.readItem('TEAM-1')).status,'To Do');
 const replay=await f.adapter.mutate(req,{receiptPath:path.join(f.root,'replay.json')});
 assert.equal(replay.mode,'replayed');assert.equal(f.issues.size,1);
 assert.equal(f.comments.get(first.item.id).length,2);
 assert.equal(JSON.stringify(first).includes('Scope and reason.'),false);
});
async function create(f,type='Feature',overrides={},mutation=type){
 const target=state(type,overrides);return f.adapter.mutate({...request('create',target),'mutation-id':`create-${mutation}`},{receiptPath:path.join(f.root,`${mutation}.json`)});
}
async function change(f,op,ref,overrides,actor='Architect',extra={}) {
 const before=snapshot(await f.adapter.readItem(ref));const target={...before,...overrides};
 const req={...request(op,target,before,ref),actor,...extra};
 return {req,result:await f.adapter.mutate(req,{receiptPath:path.join(f.root,`${req['mutation-id']}.json`)})};
}
test('edit, native parent replacement, phase/status transition and comment all verify and replay',async t=>{
 const f=await setup(t);const feature=await create(f);
 const second=await create(f,'Feature',{},'second');
 const sub=await create(f,'Subfeature',{parent:feature.item.id},'sub');
 const edit=await change(f,'edit',sub.item.identifier,{summary:'Updated',description:'Accepted content.'});
 assert.equal((await f.adapter.readItem(sub.item.id)).description,'Accepted content.');
 const relationship=await change(f,'relationship',sub.item.id,{parent:second.item.id});
 assert.equal((await f.adapter.readItem(sub.item.id)).parent,second.item.id);
 const transition=await change(f,'transition',sub.item.id,{status:'Developer','lifecycle-phase':'Development',labels:[id(108),id(201)]},'Orchestrator');
 assert.equal((await f.adapter.readItem(sub.item.id)).status,'Developer');
 const comment=await change(f,'comment',sub.item.id,{},'Developer',{body:'Verification is complete.'});
 for(const {req} of [edit,relationship,transition,comment]) {
  // Replay immediately requires target still current. Older mutations fail after state evolves.
  if(['comment','transition'].includes(req.operation))assert.equal((await f.adapter.mutate(req,{receiptPath:path.join(f.root,req.operation+'-replay.json')})).mode,'replayed');
  else await assert.rejects(f.adapter.mutate(req,{receiptPath:path.join(f.root,req.operation+'-stale.json')}),/drift|source/);
 }
});
test('same mutation ID with changed evidence is rejected even on a different issue',async t=>{
 const f=await setup(t);const req=request('create',state());await f.adapter.mutate(req,{receiptPath:path.join(f.root,'a.json')});
 await assert.rejects(f.adapter.mutate({...req,evidence:['changed']},{receiptPath:path.join(f.root,'b.json')}),/conflicting digest/);
 assert.equal(f.issues.size,1);
});
test('read rejects wrong team/project/milestone and ambiguous type labels',async t=>{
 const f=await setup(t);const feature=await create(f);const issue=f.issues.get(feature.item.id);
 const original=structuredClone(issue);
 for(const override of [{teamId:id(99)},{projectId:id(99)},{projectMilestone:{id:id(99)}},{labels:['Intake','Clowder Feature','Clowder Bug']}]) {
  Object.assign(issue,original,override);await assert.rejects(f.adapter.readItem(feature.item.id));
 }
 Object.assign(issue,original);
 assert.equal(f.issues.size,1);
});
test('Feature-level Bugs are valid native leaves and cannot own decomposition children',async t=>{
 const f=await setup(t),feature=await create(f),bug=await create(f,'Bug',{parent:feature.item.id},'direct-bug');
 assert.equal((await f.adapter.readItem(bug.item.id))['work-type'],'Bug');
 await assert.rejects(create(f,'Subfeature',{parent:bug.item.id},'invalid-child'),/invalid native hierarchy/);
});
test('configured Chore is an independent root with the same native decomposition contract as a Feature',async t=>{
 const f=await setup(t);
 f.adapter.config['type-labels']={Feature:'Clowder Feature',Subfeature:'Clowder Subfeature',Bug:'Clowder Bug',Chore:'Clowder Chore'};
 f.labels.push({id:id(203),name:'Clowder Chore',parentId:id(11)});
 const chore=await create(f,'Chore',{labels:[id(100),id(203)]},'chore-root');
 assert.equal((await f.adapter.readItem(chore.item.id))['work-type'],'Chore');
 const sub=await create(f,'Subfeature',{parent:chore.item.id},'chore-sub');
 assert.equal((await f.adapter.readItem(sub.item.id)).parent,chore.item.id);
 await assert.rejects(create(f,'Chore',{parent:chore.item.id,labels:[id(100),id(203)]},'nested-chore'),/must be top level/);
});
test('Features may close without descendants and nested Subfeatures respect max-depth',async t=>{
 const f=await setup(t);f.adapter.verifyClosure=async()=>{};
 const feature=await create(f);const proof=await closureEvidence(f,await f.adapter.readItem(feature.item.id));f.adapter.runCommand=proof.runCommand;const closed=await change(f,'transition',feature.item.id,{status:'Done','lifecycle-phase':'Complete',labels:[id(115),id(200)]},'Product Manager',{closure:proof.closure,delivery:proof.delivery});
 assert.equal(closed.result.mode,'applied');
 const root=await create(f,'Feature',{},'depth-root'),sub=await create(f,'Subfeature',{parent:root.item.id},'depth-sub'),nested=await create(f,'Subfeature',{parent:sub.item.id},'depth-nested');
 assert.equal((await f.adapter.readItem(nested.item.id)).parent,sub.item.id);
 await assert.rejects(create(f,'Subfeature',{parent:nested.item.id},'depth-exceeded'),/cyclic or excessive native hierarchy/);
});
test('reparenting a native subtree rejects cycles before save_issue',async t=>{
 const f=await setup(t),root=await create(f,'Feature',{},'cycle-root'),sub=await create(f,'Subfeature',{parent:root.item.id},'cycle-sub'),nested=await create(f,'Subfeature',{parent:sub.item.id},'cycle-nested');
 const writes=()=>f.calls.filter(([tool])=>tool==='save_issue').length;
 await assert.rejects(change(f,'relationship',sub.item.id,{parent:nested.item.id}),/cyclic|excessive|native reparent would create a cycle/);
 assert.equal(writes(),3);
});
test('reparenting a native subtree rejects the resulting depth before save_issue',async t=>{
 const f=await setup(t),source=await create(f,'Feature',{},'depth-source-root'),sub=await create(f,'Subfeature',{parent:source.item.id},'depth-source-sub'),nested=await create(f,'Subfeature',{parent:sub.item.id},'depth-source-nested'),target=await create(f,'Feature',{},'depth-target-root'),targetSub=await create(f,'Subfeature',{parent:target.item.id},'depth-target-sub');
 const writes=()=>f.calls.filter(([tool])=>tool==='save_issue').length;
 await assert.rejects(change(f,'relationship',sub.item.id,{parent:targetSub.item.id}),/max-depth|cyclic|excessive/);
 assert.equal(writes(),5);assert.equal((await f.adapter.readItem(sub.item.id)).parent,source.item.id);
});
test('unauthorized and stale requests fail before external mutation',async t=>{
 const f=await setup(t);const feature=await create(f);const before=snapshot(await f.adapter.readItem(feature.item.id));
 const writes=()=>f.calls.filter(([tool])=>tool.startsWith('save')).length;const n=writes();
 const edit=request('edit',{...before,summary:'Target'},before,feature.item.id);
 await assert.rejects(f.adapter.mutate({...edit,actor:'Developer'},{receiptPath:path.join(f.root,'bad-owner.json')}),/queued/);
 await assert.rejects(f.adapter.mutate({...edit,expected:{...before,summary:'Stale'}},{receiptPath:path.join(f.root,'stale.json')}),/stale source/);
 assert.equal(writes(),n);
});
test('phase-only transition preserves unrelated labels and independent Status',async t=>{
 const f=await setup(t);const feature=await create(f,'Feature',{labels:[id(100),id(200),id(300)]});
 await change(f,'transition',feature.item.id,{'lifecycle-phase':'Development',labels:[id(108),id(200),id(300)]},'Orchestrator');
 const actual=await f.adapter.readItem(feature.item.id);assert.equal(actual.status,'To Do');assert.deepEqual(actual.labels,[id(108),id(200),id(300)]);
 const bad=request('transition',{...snapshot(actual),'lifecycle-phase':'Review',labels:[id(111),id(200)]},snapshot(actual),feature.item.id);bad.actor='Orchestrator';
 await assert.rejects(f.adapter.mutate(bad,{receiptPath:path.join(f.root,'lost.json')}),/preserve/);
});
test('a timed out create waits for indexing and never creates a second issue',async t=>{
 const f=await setup(t),req=request('create',state());let hide=false,fail=true;
 f.adapter.callTool=async call=>{
  if(hide&&call.tool==='list_issues')return {content:[{type:'text',text:JSON.stringify({issues:[],hasNextPage:false})}]};
  const result=await f.tools(call);
  if(fail&&call.tool==='save_issue'&&!call.arguments.id){fail=false;hide=true;throw Error('uncertain create');}
  return result;
 };
 await assert.rejects(f.adapter.mutate(req,{receiptPath:path.join(f.root,'first.json')}),/reconcile/);
 await assert.rejects(f.adapter.mutate(req,{receiptPath:path.join(f.root,'second.json')}),/not indexed/);
 assert.equal(f.issues.size,1);hide=false;
 assert.equal((await f.adapter.mutate(req,{receiptPath:path.join(f.root,'third.json')})).mode,'recovered');
 assert.equal(f.issues.size,1);
});
test('duplicate creation markers and duplicate completion records never emit a receipt',async t=>{
 const f=await setup(t),req=request('create',state());const receipt=await f.adapter.mutate(req,{receiptPath:path.join(f.root,'initial.json')});
 const original=f.issues.get(receipt.item.id);f.issues.set(id(9999),{...original,id:'TEAM-99',uuid:id(9999)});
 await assert.rejects(f.adapter.mutate(req,{receiptPath:path.join(f.root,'duplicate-create.json')}),/duplicate creation markers/);
 f.issues.delete(id(9999));const comments=f.comments.get(receipt.item.id);comments.push({...comments[1],id:id(8888)});
 await assert.rejects(f.adapter.mutate(req,{receiptPath:path.join(f.root,'duplicate-comment.json')}),/duplicate or conflicting durable completion/);
});
for(const op of ['edit','relationship','transition','comment'])test(`partial ${op} write and missing completion recover exactly once`,async t=>{
 const f=await setup(t),feature=await create(f),second=await create(f,'Feature',{},'second');
 const sub=await create(f,'Subfeature',{parent:feature.item.id},'sub');const before=snapshot(await f.adapter.readItem(sub.item.id));
 const overrides={edit:{summary:'Changed',description:'Revised content.'},relationship:{parent:second.item.id},transition:{status:'Developer','lifecycle-phase':'Development',labels:[id(108),id(201)]},comment:{}}[op];
 const req={...request(op,{...before,...overrides},before,sub.item.id),actor:op==='transition'?'Orchestrator':'Architect',...(op==='comment'?{body:'Bounded comment.'}:{})};
 let fail=true;
 f.adapter.callTool=async call=>{
  const result=await f.tools(call);
  const fault=op==='comment'?call.tool==='save_comment'&&call.arguments.body.startsWith('CLOWDER_LINEAR_COMMENT '):call.tool==='save_issue';
  if(fail&&fault){fail=false;throw Error('connection dropped after write');}return result;
 };
 await assert.rejects(f.adapter.mutate(req,{receiptPath:path.join(f.root,'failed.json')}));
 assert.equal((await f.adapter.mutate(req,{receiptPath:path.join(f.root,'recovered.json')})).mode,'recovered');
 assert.equal((await f.adapter.mutate(req,{receiptPath:path.join(f.root,'replay.json')})).mode,'replayed');
 assert.equal(f.comments.get(sub.item.id).filter(c=>c.body.startsWith(`CLOWDER_LINEAR_MUTATION_COMPLETION v1 id=test-${op} `)).length,1);
});
for(const afterWrite of [false,true])test(`completion failure ${afterWrite?'after':'before'} write has no success receipt and reconciles`,async t=>{
 const f=await setup(t),feature=await create(f);const before=snapshot(await f.adapter.readItem(feature.item.id));
 const req=request('edit',{...before,summary:'Edited'},before,feature.item.id);let fail=true;
 f.adapter.callTool=async call=>{
  if(fail&&call.tool==='save_comment'&&call.arguments.body.startsWith('CLOWDER_LINEAR_MUTATION_COMPLETION v1 id=test-edit ')){
    fail=false;if(afterWrite)await f.tools(call);throw Error('interrupted completion');
  }return f.tools(call);
 };
 const failed=path.join(f.root,'failed.json');await assert.rejects(f.adapter.mutate(req,{receiptPath:failed}));
 await assert.rejects(import('node:fs/promises').then(fs=>fs.stat(failed)),/ENOENT/);
 const recovered=await f.adapter.mutate(req,{receiptPath:path.join(f.root,'recovered.json')});
 assert.equal(recovered.mode,afterWrite?'replayed':'recovered');
 assert.equal(f.comments.get(feature.item.id).filter(c=>c.body.startsWith('CLOWDER_LINEAR_MUTATION_COMPLETION v1 id=test-edit ')).length,1);
});
test('metadata cache drift, missing canonical states and ambiguous grouped label names fail closed',async t=>{
 for(const fault of ['status','cached','group','name']) {
  const f=await setup(t);
  if(fault==='cached')f.adapter.config['status-ids']={'To Do':id(9999)};
  if(fault==='group')f.labels.find(l=>l.name==='Development').parentId=id(11);
  if(fault==='name')f.labels.push({id:id(9999),name:'Clowder Feature'});
  const original=f.adapter.callTool;
  f.adapter.callTool=async call=>{
   const result=await original(call);
   if(fault==='status'&&call.tool==='list_issue_statuses')return {content:[{type:'text',text:JSON.stringify([{id:id(400),name:'Todo'}])}]};
   return result;
  };
  await assert.rejects(f.adapter.discoverScope());
 }
});
for(const fault of ['repeated','missing','error','json','empty','duplicate'])test(`discovery rejects ${fault} provider pagination or response`,async t=>{
 const f=await setup(t);const original=f.tools;let count=0;
 f.adapter.callTool=async call=>{
  if(call.tool!=='list_teams')return original(call);
  count++;
  if(fault==='error')return {isError:true,content:[{type:'text',text:'{}'}]};
  if(fault==='json')return {content:[{type:'text',text:'broken'}]};
  if(fault==='empty')return {content:[]};
  const teams=fault==='duplicate'?[{id:team,key:'TEAM'},{id:team,key:'TEAM'}]:[{id:team,key:'TEAM'}];
  return {content:[{type:'text',text:JSON.stringify({teams,hasNextPage:fault!=='duplicate',...(fault==='repeated'?{cursor:'same'}:{})})}]};
 };
 await assert.rejects(f.adapter.discoverScope());assert.ok(count<=2);
});
test('pagination discovers labels and teams after the first page and search returns normalized IDs',async t=>{
 const f=await setup(t),original=f.tools;
 f.adapter.callTool=async call=>{
  if(call.tool==='list_teams'&&!call.arguments.cursor)return {content:[{type:'text',text:JSON.stringify({teams:[],hasNextPage:true,cursor:'teams-next'})}]};
  if(call.tool==='list_issue_labels'&&!call.arguments.cursor)return {content:[{type:'text',text:JSON.stringify({labels:[],hasNextPage:true,cursor:'labels-next'})}]};
  return original(call);
 };
 const receipt=await create(f);const found=await f.adapter.searchItems('Scope');assert.equal(found.length,1);assert.equal(found[0].id,receipt.item.id);assert.equal(found[0].identifier,'TEAM-1');
});
test('cross-milestone parent replacement and multi-parent request fields are rejected before writes',async t=>{
 const f=await setup(t),feature=await create(f),sub=await create(f,'Subfeature',{parent:feature.item.id},'sub');
 const actual=snapshot(await f.adapter.readItem(sub.item.id));const writes=f.calls.filter(([n])=>n.startsWith('save')).length;
 await assert.rejects(f.adapter.mutate(request('relationship',{...actual,parent:[feature.item.id]},actual,sub.item.id),{receiptPath:path.join(f.root,'multiple.json')}),/schema/);
 await assert.rejects(f.adapter.mutate(request('relationship',{...actual,milestone:id(99)},actual,sub.item.id),{receiptPath:path.join(f.root,'milestone.json')}));
 assert.equal(f.calls.filter(([n])=>n.startsWith('save')).length,writes);
});
test('player ownership, return to queue, terminal Done and create Status are enforced',async t=>{
 const f=await setup(t),feature=await create(f);await change(f,'transition',feature.item.id,{status:'Developer'},'Orchestrator');
 let before=snapshot(await f.adapter.readItem(feature.item.id));
 for(const [actor,status] of [['Tester','Reviewer'],['Developer','To Do']])await assert.rejects(f.adapter.mutate({...request('transition',{...before,status},before,feature.item.id),actor,'mutation-id':`invalid-${status}`},{receiptPath:path.join(f.root,`${status}.json`)}));
 const raw=f.issues.get(feature.item.id);raw.status='Done';before=snapshot(await f.adapter.readItem(feature.item.id));
 await assert.rejects(f.adapter.mutate({...request('transition',{...before,status:'Developer'},before,feature.item.id),actor:'Orchestrator'},{receiptPath:path.join(f.root,'terminal.json')}),/terminal/);
 await assert.rejects(create(f,'Feature',{status:'Developer'},'bad-status'),/To Do|schema/);
});
test('receipt overwrite, in-repository paths and symlink journals are rejected',async t=>{
 const f=await setup(t),req=request('create',state());const existing=path.join(f.root,'existing.json');await writeFile(existing,'preserve');
 await assert.rejects(f.adapter.mutate(req,{receiptPath:existing}),/already exists/);
 await assert.rejects(f.adapter.mutate(req,{receiptPath:path.join(f.repo,'receipt.json')}),/outside/);
 const {symlink}=await import('node:fs/promises');await symlink(f.root,path.join(f.repo,'.clowder'));
 await assert.rejects(f.adapter.mutate(req,{receiptPath:path.join(f.root,'symlink.json')}),/symbolic|ignored/);
 assert.equal(f.issues.size,0);
});
async function closureEvidence(f,item){
 const {createHash}=await import('node:crypto');
 const scopeDigest='d'.repeat(64),receipt={'schema-version':1,kind:'clowder-ready-for-merge-receipt',result:'passed','generated-at':'2026-11-15T10:00:00Z',repository:'owner/repo','tracker-provider':'linear','tracker-id':item.identifier,'pull-request':'https://github.com/owner/repo/pull/1','review-evidence':'clowder-attestation','reviewed-code-head':'a'.repeat(40),'final-pull-request-head':'b'.repeat(40),'attestation-revision':'c'.repeat(64),'required-checks':[{name:'test',result:'passed'}],'delivery-scope-digest':scopeDigest,'delivery-scope':{mode:'complete',feature:item.identifier,included:[item.identifier],deferred:[],'reviewed-code-head':'a'.repeat(40),'final-pull-request-head':'b'.repeat(40),'pull-request':'https://github.com/owner/repo/pull/1','delivery-id':'fixture-delivery'}};
 const body=JSON.stringify(receipt)+'\n',file=path.join(f.root,'merge.json');await writeFile(file,body);
 await mkdir(path.join(f.repo,'.clowder'),{recursive:true});await writeFile(path.join(f.repo,'.clowder/project.yaml'),JSON.stringify({github:{repository:'owner/repo','review-evidence':'clowder-attestation'},quality:{'required-checks':['test']}}));
 const closure={receipt:file,sha256:createHash('sha256').update(body).digest('hex'),'pull-request':receipt['pull-request'],'receipt-comment':receipt['pull-request']+'#issuecomment-42'};
 const pr={state:'MERGED',headRefOid:'b'.repeat(40),mergedAt:'2026-11-15T10:03:00Z',mergeCommit:{oid:'b'.repeat(40)},reviewDecision:''};
 const published={html_url:closure['receipt-comment'],issue_url:'https://api.github.com/repos/owner/repo/issues/1',body,created_at:'2026-11-15T10:01:00Z',updated_at:'2026-11-15T10:01:00Z'};
 const runCommand=async (command,args)=>{assert.ok(Array.isArray(args));if(command==='git')return {stdout:args.includes('rev-parse')?'b'.repeat(40)+'\n':''};assert.equal(command,'gh');return {stdout:JSON.stringify(args[0]==='pr'?pr:published)};};
 const delivery={receipt:file,'receipt-sha256':createHash('sha256').update(body).digest('hex'),'scope-digest':scopeDigest,item:item.identifier,'receipt-comment':closure['receipt-comment']};
 return {closure,receipt,pr,published,runCommand,delivery};
}
test('Feature closure requires all native descendants Done and Complete plus durable published merged-PR gate evidence',async t=>{
 const f=await setup(t),feature=await create(f),sub=await create(f,'Subfeature',{parent:feature.item.id},'sub'),bug=await create(f,'Bug',{parent:sub.item.id},'bug');
 const actual=await f.adapter.readItem(feature.item.id),before=snapshot(actual),{createHash}=await import('node:crypto');const proof=await closureEvidence(f,actual);proof.receipt['delivery-scope'].included=[actual.identifier,sub.item.identifier,bug.item.identifier];const proofSource=JSON.stringify(proof.receipt)+'\n';await writeFile(proof.closure.receipt,proofSource);proof.published.body=proofSource;proof.closure.sha256=createHash('sha256').update(proofSource).digest('hex');proof.delivery['receipt-sha256']=proof.closure.sha256;f.adapter.runCommand=proof.runCommand;
 const req={...request('transition',{...before,status:'Done','lifecycle-phase':'Complete',labels:[id(115),id(200)]},before,feature.item.id),actor:'Product Manager',closure:proof.closure,delivery:proof.delivery};
 const invoke=name=>f.adapter.mutate(req,{receiptPath:path.join(f.root,name+'.json')});
 await assert.rejects(invoke('unfinished-sub'),/unfinished/);
 Object.assign(f.issues.get(sub.item.id),{status:'Done',labels:['Complete','Clowder Subfeature']});
 await assert.rejects(invoke('unfinished-bug'),/unfinished/);
 Object.assign(f.issues.get(bug.item.id),{status:'Done',labels:['Complete','Clowder Bug']});
 proof.published.body='unrelated';await assert.rejects(invoke('missing-published'),/published/);
 proof.published.body=JSON.stringify(proof.receipt)+'\n';
 const completed=await invoke('closed');assert.equal(completed.target.status,'Done');
 assert.equal((await invoke('replayed')).mode,'replayed');
});
for(const fault of ['unmerged','head','provider','published','late','review'])test(`Feature closure rejects ${fault} gate evidence`,async t=>{
 const {verifyFeatureClosure}=await import('../../scripts/linear-adapter.mjs');
 const f=await setup(t),item={identifier:'TEAM-1'},proof=await closureEvidence(f,item);
 if(fault==='unmerged')proof.pr.state='OPEN';
 if(fault==='head')proof.pr.headRefOid='d'.repeat(40);
 if(fault==='provider'){
  proof.receipt['tracker-provider']='jira';const source=JSON.stringify(proof.receipt)+'\n';await writeFile(proof.closure.receipt,source);const {createHash}=await import('node:crypto');proof.closure.sha256=createHash('sha256').update(source).digest('hex');
 }
 if(fault==='published')proof.published.issue_url='https://api.github.com/repos/owner/repo/issues/2';
 if(fault==='late')proof.published.updated_at='2026-11-15T10:04:00Z';
 if(fault==='review')proof.pr.reviewDecision='CHANGES_REQUESTED';
 await assert.rejects(verifyFeatureClosure({repo:f.repo,item,closure:proof.closure,runCommand:proof.runCommand}));
});
test('native group names and configured distinct type labels preserve unrelated default Bug labels',async t=>{
 const f=await setup(t);for(const label of f.labels){if(label.parentId){label.parent=label.parentId===id(10)?'Phases':'Types';delete label.parentId;}}
 f.labels.push({id:id(301),name:'Bug'},{id:id(302),name:'Feature'});
 const feature=await create(f,'Feature',{labels:[id(100),id(200),id(301),id(302)]});
 assert.equal((await f.adapter.readItem(feature.item.id))['work-type'],'Feature');
 await change(f,'transition',feature.item.id,{'lifecycle-phase':'Development',labels:[id(108),id(200),id(301),id(302)]},'Orchestrator');
 assert.deepEqual((await f.adapter.readItem(feature.item.id)).labels,[id(108),id(200),id(301),id(302)]);
});
test('cyclic Subfeature parent state fails closed with bounded reads',async t=>{
 const f=await setup(t),feature=await create(f),sub=await create(f,'Subfeature',{parent:feature.item.id},'sub');
 f.issues.get(sub.item.id).parentId=sub.item.id;const count=f.calls.length;
 await assert.rejects(f.adapter.readItem(sub.item.id),/cyclic/);assert.ok(f.calls.length-count<5);
});
test('planning objects, unknown request fields and unauthorized comment markers are rejected before writes',async t=>{
 const f=await setup(t);
 for(const type of ['Stage','Epic'])await assert.rejects(f.adapter.mutate(request('create',state(type)),{receiptPath:path.join(f.root,type+'.json')}),/schema/);
 await assert.rejects(f.adapter.mutate({...request('create',state()),unexpected:true},{receiptPath:path.join(f.root,'unknown.json')}),/schema/);
 assert.equal(f.issues.size,0);
});
test('documented creation example satisfies the strict public request schema',async()=>{
 const {readFile}=await import('node:fs/promises');const {default:Ajv}=await import('ajv/dist/2020.js');
 const doc=await readFile(new URL('../linear-compatibility/LINEAR_ADAPTER.md',import.meta.url),'utf8');const source=JSON.parse(await readFile(new URL('../../schemas/linear-mutation-request.schema.json',import.meta.url),'utf8'));
 const sample=JSON.parse(doc.match(/```json\n([\s\S]*?)\n```/)[1]);assert.equal(new Ajv({strict:true}).compile(source)(sample),true);
});
test('native project display ID and separate UUID normalize to the mutation scope',async t=>{
 const f=await setup(t);f.adapter.callTool=async call=>call.tool==='get_project'?{content:[{type:'text',text:JSON.stringify({id:'P-TEAM-1',uuid:project,name:'Scope',teams:[{id:team}]})}]}:f.tools(call);
 const scope=await f.adapter.discoverScope();assert.equal(scope.project.id,project);assert.equal(scope.project.identifier,'P-TEAM-1');
});
test('sanitized live native fixtures resolve project identities and reject default Todo ownership',async t=>{
 const f=await setup(t);const {readFile}=await import('node:fs/promises');
 const native=JSON.parse(await readFile(new URL('./fixtures/linear-native-mcp.json',import.meta.url),'utf8'));
 f.adapter.callTool=async call=>['get_project','get_issue'].includes(call.tool)?{content:[{type:'text',text:JSON.stringify(native[call.tool])}]}:f.tools(call);
 const scope=await f.adapter.discoverScope();assert.equal(scope.project.id,project);assert.equal(scope.project.identifier,'P-TEAM-1');
 await assert.rejects(f.adapter.readItem('TEAM-1'),/noncanonical issue status/);
});
for(const op of ['edit','comment'])test(`malformed ${op} write replies fail closed and reconcile without duplicate effects`,async t=>{
 const f=await setup(t),feature=await create(f),before=snapshot(await f.adapter.readItem(feature.item.id));
 const req={...request(op,{...before,...(op==='edit'?{summary:'Updated'}:{})},before,feature.item.id),...(op==='comment'?{body:'Verified.'}:{})};let fault=true;
 f.adapter.callTool=async call=>{
  const result=await f.tools(call);if(fault&&call.tool===(op==='edit'?'save_issue':'save_comment')){fault=false;return {content:[{type:'text',text:'{}'}]};}return result;
 };
 await assert.rejects(f.adapter.mutate(req,{receiptPath:path.join(f.root,'bad-response.json')}),/malformed/);
 const result=await f.adapter.mutate(req,{receiptPath:path.join(f.root,'recovered.json')});assert.equal(result.mode,'recovered');
});
test('existing receipt paths created concurrently are preserved',async t=>{
 const f=await setup(t),file=path.join(f.root,'race.json');let created=false;
 f.adapter.callTool=async call=>{const result=await f.tools(call);if(!created&&call.tool==='save_comment'&&call.arguments.body.includes('MUTATION_COMPLETION')){created=true;await writeFile(file,'preserve concurrent file');}return result;};
 await assert.rejects(f.adapter.mutate(request('create',state()),{receiptPath:file}),/EEXIST/);
 const {readFile}=await import('node:fs/promises');assert.equal(await readFile(file,'utf8'),'preserve concurrent file');
});

test('ordinary Clowder environment names are allowed while durable marker lines remain reserved',async t=>{
 const f=await setup(t);const result=await create(f,'Feature',{description:'Use CLOWDER_ROOT and CLOWDER_LINEAR_LIVE for the documented workflow.'},'environment');
 const before=snapshot(await f.adapter.readItem(result.item.id));
 await f.adapter.mutate({...request('comment',before,before,result.item.id),body:'CLOWDER_ROOT configures Clowder. Set CLOWDER_LINEAR_LIVE=1.', 'mutation-id':'environment-comment'},{receiptPath:path.join(f.root,'environment-comment.json')});
 for(const marker of ['CLOWDER_LINEAR_CREATION','CLOWDER_LINEAR_MUTATION_INTENT','CLOWDER_LINEAR_MUTATION_COMPLETION','CLOWDER_LINEAR_COMMENT','CLOWDER_LINEAR_PLANNING_LOG']){
  const r={...request('comment',before,before,result.item.id),body:'Ordinary text.\n'+marker+' v1 id=forged', 'mutation-id':'forged-'+marker};
  await assert.rejects(f.adapter.mutate(r,{receiptPath:path.join(f.root,marker+'.json')}),/reserved marker/);
 }
});
test('native public parent references normalize two levels and preserve identity, scope and cycle checks',async t=>{
 const f=await setup(t);const feature=await create(f);const sub=await create(f,'Subfeature',{parent:feature.item.id},'native-sub');
 const bug=await create(f,'Bug',{parent:sub.item.id},'native-bug');
 const wire=await f.tools({tool:'get_issue',arguments:{id:bug.item.id}});
 assert.equal(JSON.parse(wire.content[0].text).parentId,sub.item.identifier);
 assert.equal((await f.adapter.readItem(bug.item.identifier)).parent,sub.item.id);
 // Both supported wire forms resolve against the returned public and UUID identity.
 const native=f.tools;f.adapter.callTool=async call=>{
  const reply=await native(call);const raw=JSON.parse(reply.content[0].text);
  if(call.tool==='get_issue'&&raw.parentId)raw.parentId=[...f.issues.values()].find(i=>i.id===raw.parentId).uuid;
  return {content:[{type:'text',text:JSON.stringify(raw)}]};
 };
 assert.equal((await f.adapter.readItem(bug.item.id)).parent,sub.item.id);
 f.adapter.callTool=async call=>{
  const reply=await native(call);const raw=JSON.parse(reply.content[0].text);
  if(call.tool==='get_issue'&&call.arguments.id===sub.item.identifier)raw.id='TEAM-999';
  return {content:[{type:'text',text:JSON.stringify(raw)}]};
 };
 await assert.rejects(f.adapter.readItem(bug.item.id),/resolution drift/);
 f.adapter.callTool=native;
 f.issues.get(feature.item.id).parentId=bug.item.identifier;
 await assert.rejects(f.adapter.readItem(bug.item.id),/cyclic|excessive/);
 f.issues.get(feature.item.id).parentId=null;f.issues.get(sub.item.id).projectId=id(999);
 await assert.rejects(f.adapter.readItem(bug.item.id),/project drift/);
});
