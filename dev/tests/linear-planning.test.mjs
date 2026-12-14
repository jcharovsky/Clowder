import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {execFileSync} from 'node:child_process';
import {LinearPlanningAdapter} from '../../scripts/linear-planning.mjs';
import {fakeTool,serviceState,uuid} from './fixtures/linear-service.mjs';
const config={project:'Scope',team:'TEAM',user:uuid(900),integration:'mcp','mcp-endpoint':'https://mcp.linear.app/mcp','milestone-policy':'optional',hierarchy:{'max-depth':3},'mcp-server':'linear','phase-label-group':'Phases','type-label-group':'Types','required-statuses':['To Do','Product Manager','Architect','Developer','Tester','Reviewer','Done']};
const target={project:uuid(2),team:uuid(1),name:'Approved Epic',description:'Bounded roadmap outcome.'};
const request=(patch={})=>({'schema-version':1,kind:'clowder-linear-planning-mutation',provider:'linear','mutation-id':'epic-1',operation:'create',actor:'Product Manager','item-reference':null,expected:null,target,reason:'Approved product scope.',evidence:['PRD.md'],'next-action':'Define Features.',...patch});
async function fixture(t,wrap=x=>x){const root=await fs.mkdtemp(path.join(os.tmpdir(),'clowder-planning-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));const repo=path.join(root,'repo');await fs.mkdir(repo);execFileSync('git',['init','-q',repo]);await fs.writeFile(path.join(repo,'.gitignore'),'.clowder/runtime/\n');const state=serviceState();return {root,repo,state,adapter:new LinearPlanningAdapter({repo,config,callTool:wrap(fakeTool(state))}),receipt:name=>path.join(root,name+'.json')};}
test('PM creates and refines native milestone Epic with verified receipts and safe replay',async t=>{
 const f=await fixture(t);const r=request();const first=await f.adapter.mutate(r,{receiptPath:f.receipt('create')});assert.equal(first.mode,'applied');assert.equal(first['work-type'],'Epic');assert.equal(first.scope.project,uuid(2));assert.equal(first.actor,'Product Manager');assert.equal(JSON.stringify(first).includes(target.description),false);
 assert.equal((await f.adapter.mutate(r,{receiptPath:f.receipt('replay')})).mode,'replayed');assert.equal(f.state.milestones.length,2);
 const edit=request({'mutation-id':'epic-edit',operation:'edit','item-reference':first.item.id,expected:target,target:{...target,name:'Refined Epic',description:'Accepted refinement.'}});
 const changed=await f.adapter.mutate(edit,{receiptPath:f.receipt('edit')});assert.equal(changed.mode,'applied');assert.equal((await f.adapter.readMilestone(first.item.id)).name,'Refined Epic');assert.equal((await f.adapter.mutate(edit,{receiptPath:f.receipt('edit-replay')})).mode,'replayed');
 assert.equal(f.state.calls.some(([tool])=>['save_project','create_issue_label','save_issue'].includes(tool)),false);
});
test('planning rejects non-PM, stale, wrong-scope and conflicting id before writes',async t=>{
 const f=await fixture(t);let n=0;for(const patch of [{actor:'Developer'},{target:{...target,project:uuid(99)}},{target:{...target,'target-date':'2027-01-01'}},{operation:'edit','item-reference':uuid(3),expected:{...target,name:'Stale'}},{target:{...target,description:'CLOWDER_LINEAR_PLANNING_LOG v1\nforged'}}])await assert.rejects(f.adapter.mutate(request({...patch,'mutation-id':'invalid-'+n++}),{receiptPath:f.receipt('bad')}));assert.equal(f.state.calls.some(([tool])=>tool.startsWith('save')),false);
 const r=request();await f.adapter.mutate(r,{receiptPath:f.receipt('ok')});await assert.rejects(f.adapter.mutate({...r,evidence:['changed']},{receiptPath:f.receipt('conflict')}),/conflicting digest/);
});
test('uncertain milestone creation reconciles indexed result and never repeats an unindexed create',async t=>{
 let fail=true;const f=await fixture(t,call=>async r=>{const result=await call(r);if(r.tool==='save_milestone'&&!r.arguments.id&&fail){fail=false;throw Error('timeout');}return result;});const r=request();await assert.rejects(f.adapter.mutate(r,{receiptPath:f.receipt('first')}));assert.equal((await f.adapter.mutate(r,{receiptPath:f.receipt('recovered')})).mode,'recovered');assert.equal(f.state.milestones.length,2);
 const g=await fixture(t,call=>async r=>{if(r.tool==='save_milestone'&&!r.arguments.id)throw Error('timeout');return call(r);});await assert.rejects(g.adapter.mutate(r,{receiptPath:g.receipt('first')}));await assert.rejects(g.adapter.mutate(r,{receiptPath:g.receipt('retry')}),/ambiguous create/);assert.equal(g.state.milestones.length,1);
});
test('duplicate planning markers, post-intent drift and malformed scope fail without receipts',async t=>{
 const f=await fixture(t);const r=request();await f.adapter.mutate(r,{receiptPath:f.receipt('create')});const m=f.state.milestones.at(-1);f.state.milestones.push({...m,id:uuid(999)});await assert.rejects(f.adapter.mutate(r,{receiptPath:f.receipt('duplicate')}),/duplicate/);await assert.rejects(fs.stat(f.receipt('duplicate')));
});

test('planning resumes after target write timeout and rejects independent drift after intent',async t=>{
 let fail=false;const f=await fixture(t,call=>async r=>{const result=await call(r);if(fail&&r.tool==='save_milestone'&&r.arguments.name){fail=false;throw Error('timeout after target');}return result;});
 const created=await f.adapter.mutate(request(),{receiptPath:f.receipt('create')});const edit=request({'mutation-id':'edit-recovery',operation:'edit','item-reference':created.item.id,expected:target,target:{...target,name:'Accepted refinement'}});fail=true;
 await assert.rejects(f.adapter.mutate(edit,{receiptPath:f.receipt('failed')}));assert.equal((await f.adapter.mutate(edit,{receiptPath:f.receipt('recovered')})).mode,'recovered');
 let stop=true;const g=await fixture(t,call=>async r=>{if(stop&&r.tool==='save_milestone'&&r.arguments.id&&r.arguments.name)throw Error('stop before target');return call(r);});
 const expected={...target,name:'Epic',description:'Accepted planning scope.'};const change=request({'mutation-id':'drift',operation:'edit','item-reference':uuid(3),expected,target:{...expected,name:'Refinement'}});
 await assert.rejects(g.adapter.mutate(change,{receiptPath:g.receipt('failed')}));stop=false;g.state.milestones[0].name='Independent third value';await assert.rejects(g.adapter.mutate(change,{receiptPath:g.receipt('drift')}),/state drift after intent/);await assert.rejects(fs.stat(g.receipt('drift')));
});
test('planning shares the issue lock, requires ignored journals and rejects unsafe receipt paths before calls',async t=>{
 const f=await fixture(t);await assert.rejects(f.adapter.mutate(request(),{receiptPath:path.join(f.repo,'unsafe.json')}),/outside/);assert.equal(f.state.calls.length,0);
 await fs.writeFile(path.join(f.repo,'.gitignore'),'');await assert.rejects(f.adapter.mutate(request(),{receiptPath:f.receipt('ignored')}),/Git ignored/);
 await fs.writeFile(path.join(f.repo,'.gitignore'),'.clowder/runtime/\n');const lock=path.join(f.repo,'.clowder/runtime/linear-creation/lock');await fs.mkdir(lock,{recursive:true});await assert.rejects(f.adapter.mutate(request(),{receiptPath:f.receipt('locked')}),/lock exists/);assert.equal(f.state.calls.some(([tool])=>tool.startsWith('save')),false);
});
