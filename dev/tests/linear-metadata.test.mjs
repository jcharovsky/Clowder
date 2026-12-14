import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {execFileSync} from 'node:child_process';
import {LinearAdapter} from '../../scripts/linear-adapter.mjs';
import {LinearPlanningAdapter} from '../../scripts/linear-planning.mjs';
import {checkLinearHealth} from '../../scripts/linear-health.mjs';
import {fakeTool,serviceState,uuid} from './fixtures/linear-service.mjs';
const config={project:'Scope',team:'TEAM',user:uuid(900),integration:'mcp','mcp-server':'linear','mcp-endpoint':'https://mcp.linear.app/mcp','milestone-policy':'optional',hierarchy:{'max-depth':3},'phase-label-group':'Phases','type-label-group':'Types','required-statuses':['To Do','Product Manager','Architect','Developer','Tester','Reviewer','Done']};
const server={name:'linear',enabled:true,transport:{type:'streamable_http',url:'https://mcp.linear.app/mcp'}};
const runCommand=async()=>({stdout:JSON.stringify(server)});
const retired='2026-11-16T14:52:01.474Z';
const snapshot=({id:_id,identifier:_identifier,...state})=>state;
async function fixture(t){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'clowder-metadata-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const repo=path.join(root,'repo');await fs.mkdir(repo);execFileSync('git',['init','-q',repo]);
 await fs.writeFile(path.join(repo,'.gitignore'),'.clowder/runtime/\n');
 const state=serviceState(),callTool=fakeTool(state);
 return {repo,root,state,callTool,adapter:new LinearAdapter({repo,config,callTool}),health:()=>checkLinearHealth({repo,config,callTool,runCommand})};
}
function request(target,patch={}){return {'schema-version':1,kind:'clowder-linear-mutation',provider:'linear','mutation-id':'active-metadata',operation:'create',actor:'Product Manager','item-reference':null,expected:null,target,reason:'Approved scope.',evidence:['TEST_PLAN.md'],'next-action':'Validate readiness.',...patch};}
const feature={'work-type':'Feature',project:uuid(2),team:uuid(1),milestone:uuid(3),parent:null,status:'To Do','lifecycle-phase':'Intake',summary:'Outcome',description:'Approved scope.',labels:[uuid(100),uuid(200)],assignee:uuid(900),priority:3,resources:[]};
for(const field of ['retiredAt','archivedAt'])for(const name of ['Phases','Types','Intake','Clowder Feature'])test(`health and both mutation paths reject ${field} on required ${name} before writes`,async t=>{
 const f=await fixture(t);Object.assign(f.state.labels.find(l=>l.name===name),{archivedAt:null,retiredAt:null,[field]:retired});
 const diagnostic=new RegExp(`${name}.*retired or archived`);
 await assert.rejects(f.health(),diagnostic);
 await assert.rejects(f.adapter.mutate(request(feature),{receiptPath:path.join(f.root,'issue.json')}),diagnostic);
 const planning=new LinearPlanningAdapter({repo:f.repo,config,callTool:f.callTool});
 const r={'schema-version':1,kind:'clowder-linear-planning-mutation',provider:'linear','mutation-id':'inactive-planning',operation:'create',actor:'Product Manager','item-reference':null,expected:null,target:{project:uuid(2),team:uuid(1),name:'Epic',description:'Approved scope.'},reason:'Approved scope.',evidence:['TEST_PLAN.md'],'next-action':'Validate readiness.'};
 await assert.rejects(planning.mutate(r,{receiptPath:path.join(f.root,'planning.json')}),diagnostic);
 assert.equal(f.state.calls.some(([tool])=>tool.startsWith('save')||tool.startsWith('restore')||tool.startsWith('create')),false);
 await assert.rejects(fs.stat(path.join(f.root,'issue.json')));await assert.rejects(fs.stat(path.join(f.root,'planning.json')));
});
for(const flags of ['missing','null'])test(`active label metadata with ${flags} retirement and archival is ready and writable`,async t=>{
 const f=await fixture(t);
 if(flags==='null')for(const label of f.state.labels)Object.assign(label,{retiredAt:null,archivedAt:null});
 assert.equal((await f.health()).ok,true);
 const receipt=await f.adapter.mutate(request(feature),{receiptPath:path.join(f.root,'receipt.json')});
 assert.equal(receipt.mode,'applied');
 assert.equal(f.state.calls.find(([tool])=>tool==='list_issue_labels')[1].includeArchived,true);
});
for(const field of ['retiredAt','archivedAt'])test(`unrelated historical ${field} labels and groups survive reads, edits and phase transitions`,async t=>{
 const f=await fixture(t);f.state.labels.push({id:uuid(900),name:'Historical group',isGroup:true,[field]:retired});
 Object.assign(f.state.labels.find(l=>l.name==='Unrelated'),{parent:'Historical group',[field]:retired});f.state.issues[0].labels.push('Unrelated');
 assert.equal((await f.health()).ok,true);
 const before=snapshot(await f.adapter.readItem('TEAM-1'));assert.ok(before.labels.includes(uuid(300)));
 const edit=request({...before,summary:'Refined outcome.'},{operation:'edit',expected:before,'item-reference':'TEAM-1'});
 await f.adapter.mutate(edit,{receiptPath:path.join(f.root,'edit.json')});
 const from=snapshot(await f.adapter.readItem('TEAM-1')),target={...from,'lifecycle-phase':'Development',labels:[uuid(108),uuid(200),uuid(300)]};
 await f.adapter.mutate(request(target,{'mutation-id':'preserve-history',operation:'transition',actor:'Orchestrator',expected:from,'item-reference':'TEAM-1'}),{receiptPath:path.join(f.root,'phase.json')});
 assert.deepEqual((await f.adapter.readItem('TEAM-1')).labels,target.labels);
 const update=f.state.calls.filter(([tool])=>tool==='save_issue').at(-1)[1];
 assert.deepEqual(update.addLabels,[uuid(108)]);assert.deepEqual(update.removeLabels,[uuid(100)]);
 assert.ok(f.adapter.scope.labels.some(l=>l.id===uuid(300)&&l[field]===retired));
});
for(const name of ['Phases','Types','Intake','Clowder Feature'])test(`active and retired same-name ${name} remain ambiguous before writes`,async t=>{
 const f=await fixture(t),original=f.state.labels.find(l=>l.name===name);
 f.state.labels.push({...original,id:uuid(999),archivedAt:null,retiredAt:retired});
 await assert.rejects(f.health(),/ambiguous/);
 await assert.rejects(f.adapter.mutate(request(feature),{receiptPath:path.join(f.root,'ambiguous.json')}),/ambiguous/);
 assert.equal(f.state.calls.some(([tool])=>tool.startsWith('save')),false);
});
for(const field of ['retiredAt','archivedAt'])test(`new issues cannot newly apply unrelated historical ${field} labels`,async t=>{
 const f=await fixture(t);f.state.labels.find(l=>l.name==='Unrelated')[field]=retired;
 assert.equal((await f.health()).ok,true);
 await assert.rejects(f.adapter.mutate(request({...feature,labels:[uuid(100),uuid(200),uuid(300)]}),{receiptPath:path.join(f.root,'new.json')}),/Unrelated.*retired or archived/);
 assert.equal(f.state.calls.some(([tool])=>tool.startsWith('save')),false);
});
test('native label listing retains retired group and child when includeArchived is false',async t=>{
 const f=await fixture(t);
 for(const name of ['Phases','Intake'])Object.assign(f.state.labels.find(l=>l.name===name),{archivedAt:null,retiredAt:retired});
 f.state.labels.find(l=>l.name==='Unrelated').archivedAt=retired;
 for(const includeArchived of [false,true]){
  const response=await f.callTool({tool:'list_issue_labels',arguments:{includeGroups:true,includeArchived}});
  const labels=JSON.parse(response.content[0].text).labels;
  for(const name of ['Phases','Intake'])assert.equal(labels.find(l=>l.name===name)?.retiredAt,retired);
  assert.equal(labels.some(l=>l.name==='Unrelated'),includeArchived);
 }
 await assert.rejects(f.health(),/Phases is retired or archived/);
});
for(const field of ['retiredAt','archivedAt'])test(`completed creation replays after an unrelated applied label gains ${field}`,async t=>{
 const f=await fixture(t),r=request({...feature,labels:[uuid(100),uuid(200),uuid(300)]});
 const first=await f.adapter.mutate(r,{receiptPath:path.join(f.root,'first.json')});
 f.state.labels.find(l=>l.name==='Unrelated')[field]=retired;
 const writes=f.state.calls.filter(([tool])=>tool.startsWith('save')).length;
 const replay=await f.adapter.mutate(r,{receiptPath:path.join(f.root,'replay.json')});
 assert.equal(replay.mode,'replayed');assert.equal(replay.item.id,first.item.id);
 assert.equal(f.state.calls.filter(([tool])=>tool.startsWith('save')).length,writes);
 assert.deepEqual((await f.adapter.readItem(first.item.id)).labels,r.target.labels);
});
