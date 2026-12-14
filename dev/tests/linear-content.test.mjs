import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {LinearAdapter,STATUSES} from '../../scripts/linear-adapter.mjs';
import {fakeTool,serviceState,uuid} from './fixtures/linear-service.mjs';

const config={project:'Scope',team:'TEAM',user:uuid(900),integration:'mcp','mcp-server':'linear','mcp-endpoint':'https://mcp.linear.app/mcp','phase-label-group':'Phases','type-label-group':'Types','required-statuses':STATUSES,'milestone-policy':'optional',hierarchy:{'max-depth':3}};
async function fixture(t,{published=false}={}) {
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'clowder-linear-content-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const repo=path.join(root,'repo');await fs.mkdir(path.join(repo,'docs'),{recursive:true});execFileSync('git',['init','-q',repo]);execFileSync('git',['-C',repo,'config','user.email','fixture@example.invalid']);execFileSync('git',['-C',repo,'config','user.name','Fixture']);
 await fs.writeFile(path.join(repo,'.gitignore'),'.clowder/runtime/\n');await fs.writeFile(path.join(repo,'docs/PRD.md'),'# Accepted scope\n');execFileSync('git',['-C',repo,'add','.']);execFileSync('git',['-C',repo,'commit','-qm','feat: publish card evidence.\n\nEvidence body.']);
 const revision=execFileSync('git',['-C',repo,'rev-parse','HEAD'],{encoding:'utf8'}).trim();if(published){execFileSync('git',['-C',repo,'remote','add','origin','https://github.com/owner/repo.git']);execFileSync('git',['-C',repo,'update-ref','refs/remotes/origin/main',revision]);}
 const state=serviceState(),callTool=fakeTool(state),adapter=new LinearAdapter({repo,config,callTool});return {root,repo,state,adapter,revision};
}
const desired=(revision)=>({requirements:[{text:'Acceptance is observable',done:false}],implementation:'The delivered scope is verified.', 'non-code-changes':['Publish the reviewed artifacts'],documents:[{title:'Product Requirements Document',path:'docs/PRD.md',revision}],commits:[{revision}]});

test('content preview composes brief sections and records unpublished evidence without Resources',async t=>{
 const f=await fixture(t),plan=await f.adapter.previewContent('TEAM-1',desired(f.revision));
 assert.match(plan.target.description,/^Approved scope\.\n\n# Requirements/m);
 assert.match(plan.target.description,/- \[ \] Acceptance is observable\./);
 assert.match(plan.target.description,/# Implementation\nThe delivered scope is verified\./);
 assert.match(plan.target.description,/## Non-Code Changes\n- Publish the reviewed artifacts\./);
 assert.match(plan.target.description,/# Documents\n- Pending publication: Product Requirements Document/);
 assert.equal(plan.target.resources.length,0);
 assert.equal(plan.evidence.commits[0].title,'feat: publish card evidence.');
 assert.equal(plan.evidence.commits[0].published,false);
 assert.equal(plan.evidence.documents[0].published,false);
});

test('published commit Resources use the exact subject and full URL while unrelated links survive apply',async t=>{
 const f=await fixture(t,{published:true});f.state.issues[0].attachments=[{id:'foreign',title:'Unrelated link',url:'https://example.com/context'}];
 const plan=await f.adapter.previewContent('TEAM-1',desired(f.revision));
 const commitURL=`https://github.com/owner/repo/commit/${f.revision}`;
 assert.deepEqual(plan.target.resources,[{title:'Unrelated link',url:'https://example.com/context'},{title:'feat: publish card evidence.',url:commitURL}]);
 assert.equal(plan.evidence.documents[0].published,true);assert.match(plan.target.description,/# Documents\n- \[Product Requirements Document\]\(https:\/\/github.com\/owner\/repo\/blob\//);
 const receipt=await f.adapter.applyContent(plan,{actor:'Product Manager',evidence:['TEST_PLAN.md'],mutationId:'content-apply',receiptPath:path.join(f.root,'receipt.json')});
 assert.equal(receipt.mode,'applied');assert.deepEqual((await f.adapter.readItem('TEAM-1')).resources,plan.target.resources);
 const save=f.state.calls.filter(([tool])=>tool==='save_issue').at(-1)[1];assert.deepEqual(save.links,[{title:'feat: publish card evidence.',url:commitURL}]);
});

test('a supplied document URL remains pending without repository evidence',async t=>{
 const f=await fixture(t),plan=await f.adapter.previewContent('TEAM-1',{documents:[{title:'Unverified document',url:'https://docs.example.com/plan'}]});
 assert.equal(plan.evidence.documents[0].verified,false);assert.equal(plan.evidence.documents[0].published,false);assert.equal(plan.target.resources.length,0);assert.match(plan.target.description,/Pending publication: Unverified document, document URLs require repository revision evidence/);
});

test('content apply can validate a serialized plan for recovery without rebuilding a stale preview',async t=>{
 const f=await fixture(t),plan=await f.adapter.previewContent('TEAM-1',{requirements:['Keep the accepted scope']});
 await f.adapter.validateContentPlan(plan,plan.expected);
 assert.equal(plan.digest,(await f.adapter.validateContentPlan(plan)).digest);
 await assert.rejects(f.adapter.applyContent({...plan,digest:'0'.repeat(64)},{actor:'Product Manager',evidence:['TEST_PLAN.md'],mutationId:'content-bad-plan',receiptPath:path.join(f.root,'bad.json')}),/digest mismatch/);
});
