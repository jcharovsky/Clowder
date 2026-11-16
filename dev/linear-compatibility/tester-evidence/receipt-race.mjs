import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
const root=process.argv[2]??process.cwd();
const {LinearAdapter}=await import(path.join(root,'scripts/linear-adapter.mjs'));
const {serviceState,fakeTool}=await import(path.join(root,'dev/tests/fixtures/linear-service.mjs'));
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'clowder-tester-race-'));
const repo=path.join(temp,'consumer'),external=path.join(temp,'external'),inside=path.join(repo,'redirected');
await fs.mkdir(repo);await fs.mkdir(external);await fs.mkdir(inside);await fs.mkdir(path.join(repo,'.clowder'));
await fs.writeFile(path.join(repo,'.clowder/.gitignore'),'runtime/\n');execFileSync('git',['init','-q',repo]);
const state=serviceState();const tool=fakeTool(state);let swapped=false;
const config={project:'Scope',team:'TEAM','mcp-server':'linear','phase-label-group':'Phases','type-label-group':'Types','required-statuses':['To Do','Product Manager','Architect','Developer','Tester','Reviewer','Done']};
const adapter=new LinearAdapter({repo,config,callTool:async r=>{
const result=await tool(r);
if(r.tool==='save_comment'&&r.arguments.body.startsWith('CLOWDER_LINEAR_MUTATION_COMPLETION')&&!swapped){
await fs.rename(external,external+'-original');await fs.symlink(inside,external);swapped=true;
}return result;
}});
const {id,identifier,...expected}=await adapter.readItem('TEAM-1');
const request={'schema-version':1,kind:'clowder-linear-mutation',provider:'linear','mutation-id':'tester-publication-race',operation:'edit',actor:'Product Manager','item-reference':id,expected,target:{...expected,summary:'Use CLOWDER_ROOT safely.'},reason:'Verify exclusive external receipt publication.',evidence:['TEST_PLAN.md'],'next-action':'Verify external publication.'};
let error=null;try{await adapter.mutate(request,{receiptPath:path.join(external,'receipt.json')});}catch(e){error=e.message;}
const wroteInside=await fs.stat(path.join(inside,'receipt.json')).then(()=>true,()=>false);
console.log(JSON.stringify({temporaryConsumer:repo,swapped,error,wroteInside,remoteWrites:state.calls.filter(([t])=>t.startsWith('save')).length}));
assert.equal(wroteInside,false,'receipt publication followed a replaced parent symlink into the consumer repository');
assert.ok(error,'unsafe publication must fail closed');
