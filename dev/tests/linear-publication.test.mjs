import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {prepareReceipt,publishReceipt} from '../../scripts/linear-receipt.mjs';
import {LinearAdapter} from '../../scripts/linear-adapter.mjs';
import {LinearPlanningAdapter} from '../../scripts/linear-planning.mjs';
import {serviceState,fakeTool,uuid} from './fixtures/linear-service.mjs';
const config={project:'Scope',team:'TEAM',user:uuid(900),integration:'mcp','mcp-endpoint':'https://mcp.linear.app/mcp','milestone-policy':'optional',hierarchy:{'max-depth':3},'mcp-server':'linear','phase-label-group':'Phases','type-label-group':'Types','required-statuses':['To Do','Product Manager','Architect','Developer','Tester','Reviewer','Done']};
async function setup(t){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'clowder-publication-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const repo=path.join(root,'consumer'),external=path.join(root,'external'),inside=path.join(repo,'redirected');
 await fs.mkdir(repo);await fs.mkdir(external);await fs.mkdir(inside);await fs.writeFile(path.join(repo,'.gitignore'),'.clowder/runtime/\n');
 execFileSync('git',['init','-q',repo]);return {root,repo,external,inside};
}
test('shared publisher rejects replaced ancestors and occupied leaf kinds without changing them',async t=>{
 const f=await setup(t),file=path.join(f.external,'receipt.json');
 const binding=await prepareReceipt(f.repo,file);
 await fs.rename(f.external,f.external+'-original');await fs.symlink(f.inside,f.external);
 await assert.rejects(publishReceipt(binding,{result:'passed'}));assert.equal(await fs.stat(path.join(f.inside,'receipt.json')).then(()=>true,()=>false),false);
 await fs.unlink(f.external);await fs.rename(f.external+'-original',f.external);
 for(const kind of ['file','directory','symlink']){
  const fresh=await prepareReceipt(f.repo,file);
  if(kind==='file')await fs.writeFile(file,'retained');
  if(kind==='directory')await fs.mkdir(file);
  if(kind==='symlink')await fs.symlink(f.inside,file);
  await assert.rejects(publishReceipt(fresh,{result:'passed'}),/exists/);
  await assert.rejects(prepareReceipt(f.repo,file),/exists/);
  if(kind==='file')assert.equal(await fs.readFile(file,'utf8'),'retained');
  if(kind==='directory')assert.deepEqual(await fs.readdir(file),[]);
  if(kind==='symlink')assert.equal(await fs.readlink(file),f.inside);
  await fs.rm(file,{recursive:true,force:true});
 }
 await assert.rejects(prepareReceipt(f.repo,path.join(f.inside,'receipt.json')),/outside/);
 const symlink=path.join(f.root,'alias');await fs.symlink(f.inside,symlink);
 await assert.rejects(prepareReceipt(f.repo,path.join(symlink,'receipt.json')),/outside/);
 await publishReceipt(await prepareReceipt(f.repo,file),{result:'passed'});
 assert.equal((await fs.lstat(file)).isFile(),true);assert.equal((await fs.stat(file)).nlink,1);
});
for(const planning of [false,true])test(`${planning?'planning':'issue'} failed publication recovers same create and digest without duplicate effects`,async t=>{
 const f=await setup(t),state=serviceState(),native=fakeTool(state);let swapped=false;
 const adapter=new (planning?LinearPlanningAdapter:LinearAdapter)({repo:f.repo,config,callTool:async call=>{
  const result=await native(call);
  const complete=planning?call.tool==='save_milestone'&&call.arguments.description?.includes('"kind":"completion"'):call.tool==='save_comment'&&call.arguments.body.startsWith('CLOWDER_LINEAR_MUTATION_COMPLETION');
  if(complete&&!swapped){swapped=true;await fs.rename(f.external,f.external+'-original');await fs.symlink(f.inside,f.external);}
  return result;
 }});
 const request={'schema-version':1,kind:planning?'clowder-linear-planning-mutation':'clowder-linear-mutation',provider:'linear','mutation-id':'publication-create',operation:'create',actor:'Product Manager','item-reference':null,expected:null,target:planning?{project:uuid(2),team:uuid(1),name:'Epic',description:'Use CLOWDER_ROOT and CLOWDER_LINEAR_LIVE.'}:{'work-type':'Feature',project:uuid(2),team:uuid(1),milestone:uuid(3),parent:null,status:'To Do','lifecycle-phase':'Intake',summary:'Outcome',description:'Use CLOWDER_ROOT and CLOWDER_LINEAR_LIVE.',labels:[uuid(100),uuid(200)],assignee:uuid(900),priority:3,resources:[]},reason:'Approved scope.',evidence:['TEST_PLAN.md'],'next-action':'Verify receipt.'};
 await assert.rejects(adapter.mutate(request,{receiptPath:path.join(f.external,'receipt.json')}));
 assert.equal(swapped,true);assert.deepEqual(await fs.readdir(f.inside),[]);
 const writes=state.calls.filter(([tool])=>tool.startsWith('save')).length;
 await fs.unlink(f.external);await fs.rename(f.external+'-original',f.external);
 const receipt=await adapter.mutate(request,{receiptPath:path.join(f.external,'retry.json')});
 assert.equal(receipt.mode,'replayed');assert.equal(state.calls.filter(([tool])=>tool.startsWith('save')).length,writes);
 assert.equal(planning?state.milestones.length:state.issues.length,2);
 await assert.rejects(adapter.mutate({...request,reason:'Changed digest.'},{receiptPath:path.join(f.external,'changed.json')}),/conflicting digest/);
 assert.equal(state.calls.filter(([tool])=>tool.startsWith('save')).length,writes);
});
for(const oracle of ['gate-race','gate-directory'])test(`Ready for Merge rejects ${oracle} and reports ok:false`,()=>{
 const root=path.resolve(import.meta.dirname,'../..');
 const env={...process.env};delete env.NODE_TEST_CONTEXT;
 const output=execFileSync(process.execPath,[path.join(root,'dev/linear-compatibility/tester-evidence',oracle+'.mjs'),root],{cwd:root,env,encoding:'utf8',timeout:120000});
 const report=output.split('\n').find(line=>line.startsWith('{'));
 assert.ok(report,'gate oracle returned its publication report');
 const result=JSON.parse(report);
 assert.ok(result.error,'publication failure exits nonzero');
 const gate=JSON.parse(result.output.slice(result.output.indexOf('{')));
 assert.equal(gate.ok,false);assert.equal(gate.receipt,null);assert.ok(gate.errors.length>0);
});
test('publisher rejects directory identity replacement and changed symbolic aliases',async t=>{
 const f=await setup(t),alias=path.join(f.root,'alias');await fs.symlink(f.external,alias);
 const binding=await prepareReceipt(f.repo,path.join(alias,'receipt.json'));
 await fs.unlink(alias);await fs.symlink(f.inside,alias);
 await assert.rejects(publishReceipt(binding,{result:'passed'}),/path changed/);
 assert.deepEqual(await fs.readdir(f.inside),[]);
 const original=await prepareReceipt(f.repo,path.join(f.external,'receipt.json'));
 await fs.rename(f.external,f.external+'-original');await fs.mkdir(f.external);
 await assert.rejects(publishReceipt(original,{result:'passed'}),/identity changed/);
 assert.deepEqual(await fs.readdir(f.external),[]);
 assert.deepEqual(await fs.readdir(f.external+'-original'),[]);
});
