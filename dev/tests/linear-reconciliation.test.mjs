import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {LinearAdapter} from '../../scripts/linear-adapter.mjs';
import {fakeTool,serviceState,uuid} from './fixtures/linear-service.mjs';

const config={project:'Scope',team:'TEAM',user:uuid(900),integration:'mcp','mcp-server':'linear','mcp-endpoint':'https://mcp.linear.app/mcp','phase-label-group':'Phases','type-label-group':'Types','required-statuses':['To Do','Product Manager','Architect','Developer','Tester','Reviewer','Done'],'milestone-policy':'optional',hierarchy:{'max-depth':3}};
const stateOf=({id:_id,identifier:_identifier,...state})=>state;
async function fixture(t,{pagedUsers=false}={}){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'clowder-linear-reconciliation-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const repo=path.join(root,'repo');await fs.mkdir(repo);await fs.writeFile(path.join(repo,'.gitignore'),'.clowder/runtime/\n');execFileSync('git',['init','-q',repo]);
 const state=serviceState(),native=fakeTool(state);let firstUserPage=true;
 const callTool=async call=>{
  if(pagedUsers&&call.tool==='list_users'&&!call.arguments.cursor&&firstUserPage){firstUserPage=false;state.calls.push([call.tool,structuredClone(call.arguments)]);return {content:[{type:'text',text:JSON.stringify({users:[],hasNextPage:true,cursor:'next-user-page'})}]};}
  return native(call);
 };
 return {root,repo,state,callTool,adapter:new LinearAdapter({repo,config,callTool})};
}
function target(overrides={}){return {'work-type':'Feature',project:uuid(2),team:uuid(1),milestone:null,parent:null,status:'To Do','lifecycle-phase':'Intake',summary:'Managed outcome',description:'Approved managed scope.',labels:[uuid(100),uuid(200)],assignee:uuid(900),priority:3,resources:[],...overrides};}
function request(id,targetValue,overrides={}){return {'schema-version':1,kind:'clowder-linear-mutation',provider:'linear','mutation-id':id,operation:'create',actor:'Product Manager','item-reference':null,expected:null,target:targetValue,reason:'Approved managed scope.',evidence:['TEST_PLAN.md'],'next-action':'Verify managed metadata.',...overrides};}

test('configured human membership is resolved across all list_users pages',async t=>{
 const f=await fixture(t,{pagedUsers:true});const scope=await f.adapter.discoverScope();
 assert.deepEqual(scope.user,{id:uuid(900)});
 assert.equal(f.state.calls.filter(([tool])=>tool==='list_users').length,2);
});

test('modern configuration without linear.user remains readable but blocks new writes',async t=>{
 const f=await fixture(t),legacy={...config};delete legacy.user;const adapter=new LinearAdapter({repo:f.repo,config:legacy,callTool:f.callTool});
 const existing=await adapter.readItem('TEAM-1');assert.equal(existing.identifier,'TEAM-1');
 await assert.rejects(adapter.mutate(request('managed-missing-user',target()),{receiptPath:path.join(f.root,'blocked.json')}),/needs migration/);
 assert.equal(f.state.calls.some(([tool])=>tool==='save_issue'),false);
});

for(const priority of [1,2,3,4])test(`managed creation writes native priority ${priority} and configured assignee`,async t=>{
 const f=await fixture(t),r=await f.adapter.mutate(request(`managed-create-${priority}`,target({priority})),{receiptPath:path.join(f.root,`receipt-${priority}.json`)});
 const save=f.state.calls.filter(([tool])=>tool==='save_issue').at(-1)[1];
 assert.equal(save.assignee,uuid(900));assert.equal(save.priority,priority);assert.equal(r.target.assignee,uuid(900));assert.equal(r.target.priority,priority);
});

test('managed creation rejects no priority before save_issue',async t=>{
 const f=await fixture(t);await assert.rejects(f.adapter.mutate(request('managed-no-priority',target({priority:0})),{receiptPath:path.join(f.root,'bad.json')}),/schema/);
 assert.equal(f.state.calls.some(([tool])=>tool==='save_issue'),false);
});

test('metadata preview and apply add Resources without replacing existing metadata and replay safely',async t=>{
 const f=await fixture(t),created=await f.adapter.mutate(request('managed-resource-create',target()),{receiptPath:path.join(f.root,'create.json')});
 const url='https://github.com/clowder/clowder/commit/0123456789abcdef0123456789abcdef01234567';
 const plan=await f.adapter.previewMetadata(created.item.id,{resourcesToAdd:[{title:'feat: reconcile Linear metadata.',url}]});
 assert.deepEqual(plan.changes.resources,{from:[],to:[{title:'feat: reconcile Linear metadata.',url}]});
 const first=await f.adapter.applyMetadata(plan,{actor:'Architect',evidence:['TEST_PLAN.md'],mutationId:'managed-resource-apply',receiptPath:path.join(f.root,'resource.json')});
 assert.equal(first.mode,'applied');
 const writes=f.state.calls.filter(([tool])=>tool==='save_issue').length;
 const replay=await f.adapter.applyMetadata(plan,{actor:'Architect',evidence:['TEST_PLAN.md'],mutationId:'managed-resource-apply',receiptPath:path.join(f.root,'resource-replay.json')});
 assert.equal(replay.mode,'replayed');assert.equal(f.state.calls.filter(([tool])=>tool==='save_issue').length,writes);
 assert.deepEqual((await f.adapter.readItem(created.item.id)).resources,[{title:'feat: reconcile Linear metadata.',url}]);
 await assert.rejects(f.adapter.previewMetadata(created.item.id,{resourcesToAdd:[{title:'different title',url}]}),/different title/);
});

test('metadata apply rejects a stale plan without overwriting a newer priority',async t=>{
 const f=await fixture(t),created=await f.adapter.mutate(request('managed-stale-create',target()),{receiptPath:path.join(f.root,'create.json')});
 const plan=await f.adapter.previewMetadata(created.item.id,{priority:1});
 const newer=await f.adapter.previewMetadata(created.item.id,{priority:2});
 await f.adapter.applyMetadata(newer,{actor:'Architect',evidence:['TEST_PLAN.md'],mutationId:'managed-newer',receiptPath:path.join(f.root,'newer.json')});
 await assert.rejects(f.adapter.applyMetadata(plan,{actor:'Architect',evidence:['TEST_PLAN.md'],mutationId:'managed-stale',receiptPath:path.join(f.root,'stale.json')}),/stale source|drift/);
 assert.equal((await f.adapter.readItem(created.item.id)).priority,2);
});

test('optional milestone policy accepts a managed issue without a milestone',async t=>{
 const f=await fixture(t),r=await f.adapter.mutate(request('managed-no-milestone',target({milestone:null})),{receiptPath:path.join(f.root,'receipt.json')});
 assert.equal(r.target.milestone,null);assert.equal((await f.adapter.readItem(r.item.id)).milestone,null);
});
