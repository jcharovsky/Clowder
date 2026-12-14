import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import Ajv2020 from 'ajv/dist/2020.js';
import YAML from 'yaml';
const root=path.resolve(import.meta.dirname,'../..');
const read=async file=>JSON.parse(await fs.readFile(path.join(root,file),'utf8'));
const ajv=new Ajv2020({strict:true,allErrors:true});
const schema=ajv.compile(await read('schemas/project.schema.json'));
const baseline=YAML.parse(await fs.readFile(path.join(root,'templates/project-config-template.yaml'),'utf8'));
function linear(){const c=structuredClone(baseline);delete c.jira;c.tracker.provider='linear';c.linear={project:'Scope',team:'TEAM',user:'00000000-0000-4000-8000-000000000900',integration:'mcp','mcp-server':'linear','mcp-endpoint':'https://mcp.linear.app/mcp','milestone-policy':'required',hierarchy:{'max-depth':3},'phase-label-group':'Phases','type-label-group':'Types','required-statuses':['To Do','Product Manager','Architect','Developer','Tester','Reviewer','Done']};return c;}
test('project schema accepts exactly one provider and complete adapter configuration',()=>{
 const c=linear();assert.equal(schema(c),true,JSON.stringify(schema.errors));
 for(const bad of [{...c,jira:baseline.jira},{...c,tracker:{}},{...c,tracker:{provider:'other'}}])assert.equal(schema(bad),false);
 for(const key of ['project','team','mcp-server','mcp-endpoint','type-label-group','phase-label-group']){const bad=structuredClone(c);delete bad.linear[key];assert.equal(schema(bad),false,key);}
 for(const patch of [{'mcp-endpoint':'https://other.invalid'},{'type-labels':{Feature:'F'}},{'status-ids':{'To Do':'not-uuid'}}])assert.equal(schema({...c,linear:{...c.linear,...patch}}),false);
 assert.equal(schema({...c,linear:{...c.linear,'type-labels':{Feature:'F',Subfeature:'S',Bug:'B'}}}),true);
});
test('onboarding emits only the selected provider and preserves user ignore rules',async t=>{
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'clowder-integration-'));t.after(()=>fs.rm(temp,{recursive:true,force:true}));
 execFileSync('git',['init','-q','-b','main',temp]);await fs.mkdir(path.join(temp,'.clowder'));await fs.writeFile(path.join(temp,'.clowder/.gitignore'),'custom/\n');
 execFileSync(path.join(root,'scripts/onboard.sh'),['--repo',temp,'--provider','linear','--linear-project','Scope','--linear-team','TEAM']);
 const c=YAML.parse(await fs.readFile(path.join(temp,'.clowder/project.yaml'),'utf8'));assert.equal(schema(c),true,JSON.stringify(schema.errors));assert.equal(Object.hasOwn(c,'jira'),false);
 assert.match(await fs.readFile(path.join(temp,'.clowder/.gitignore'),'utf8'),/custom\/\n\s*runtime\//);
});

import {checkLinearHealth} from '../../scripts/linear-health.mjs';
import {serviceState,fakeTool,uuid} from './fixtures/linear-service.mjs';
const server={name:'linear',enabled:true,transport:{type:'streamable_http',url:'https://mcp.linear.app/mcp'}};
test('live health validates endpoint, authentication, native scope and complete canonical metadata without writes',async()=>{
 const c=linear().linear,s=serviceState();
 const result=await checkLinearHealth({repo:root,config:c,callTool:fakeTool(s),runCommand:async()=>({stdout:JSON.stringify(server)})});
 assert.equal(result.project,uuid(2));assert.equal(result.team,uuid(1));assert.deepEqual(result.milestones,[uuid(3)]);assert.equal(s.calls.some(([tool])=>tool.startsWith('save')),false);
 for(const patch of [{transport:{type:'streamable_http',url:'https://other.invalid'}},{enabled:false}])await assert.rejects(checkLinearHealth({repo:root,config:c,callTool:fakeTool(s),runCommand:async()=>({stdout:JSON.stringify({...server,...patch})})}),/enabled|endpoint/);
 for(const edit of [s=>s.statuses=s.statuses.filter(x=>x.name!=='Developer'),s=>s.project.teams=[],s=>s.labels=s.labels.filter(x=>x.name!=='Types'),s=>s.milestones=[],s=>s.failure='auth']){
  const bad=serviceState();edit(bad);await assert.rejects(checkLinearHealth({repo:root,config:c,callTool:fakeTool(bad),runCommand:async()=>({stdout:JSON.stringify(server)})}));assert.equal(bad.calls.some(([tool])=>tool.startsWith('save')),false);
 }
});

async function cliFixture(t){
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'clowder-linear-cli-'));t.after(()=>fs.rm(temp,{recursive:true,force:true}));
 const repo=path.join(temp,'repo'),stateFile=path.join(temp,'service.json'),bin=path.join(temp,'bin');await fs.mkdir(repo);await fs.mkdir(bin);
 execFileSync('git',['init','-q','-b','main',repo]);execFileSync('git',['-C',repo,'config','user.name','Fixture']);execFileSync('git',['-C',repo,'config','user.email','fixture@example.invalid']);
 await fs.writeFile(stateFile,JSON.stringify(serviceState()));await fs.symlink(path.join(root,'dev/tests/fixtures/linear-codex'),path.join(bin,'codex'));
 const env={...process.env,PATH:bin+':'+process.env.PATH,CLOWDER_LINEAR_FIXTURE:stateFile,CLOWDER_LINEAR_CODEX_BIN:path.join(bin,'codex')};
 const call=(name,args=[],cwd=repo)=>execFileSync(path.join(root,'scripts',name),['--repo',cwd,...args],{env,encoding:'utf8',stdio:['ignore','pipe','pipe']});
 call('onboard.sh',['--provider','linear','--linear-project','Scope','--linear-team','TEAM']);
 const file=path.join(repo,'.clowder/project.yaml');const c=linear();c.project.name='Fixture';c.github.repository='owner/repository';c.quality.commands.unit='true';c.quality['required-checks']=['test'];for(const k of Object.keys(c.approvals))c.approvals[k]='Human';await fs.writeFile(file,YAML.stringify(c));
 const commit=(cwd=repo)=>{execFileSync('git',['-C',cwd,'add','.']);execFileSync('git',['-C',cwd,'commit','-qm','test: add fixture.']);return execFileSync('git',['-C',cwd,'rev-parse','HEAD'],{encoding:'utf8'}).trim();};
 commit();return {repo,temp,env,call,stateFile,commit,bin};
}
test('Linear setup, recovery and gates bind the provider, native scope and neutral merge receipt',async t=>{
 const f=await cliFixture(t);
 assert.throws(()=>f.call('start-feature.sh',['--local','jira:TEAM-1','outcome']),e=>/provider does not match/.test(e.stderr.toString()));
 f.call('start-feature.sh',['--local','linear:TEAM-1','outcome']);
 const wt=path.join(f.temp,'.clowder-worktrees','TEAM-1-outcome'),feature=path.join(wt,'docs/features/TEAM-1-outcome');
 const manifest=path.join(feature,'feature.yaml');let m=YAML.parse(await fs.readFile(manifest,'utf8'));
 assert.equal(m.feature['jira-key'],undefined);assert.deepEqual(m.feature['tracker-scope'],{project:'Scope',team:'TEAM'});assert.equal((await fs.readdir(feature)).includes('JIRA_FEATURE.md'),false);assert.ok((await fs.readdir(feature)).includes('TRACKER_FEATURE.md'));
 assert.equal(JSON.parse(f.call('check-feature.sh',['--json'],wt)).ok,true);
 f.commit(wt);
 const assessment=JSON.parse(f.call('recover-feature.sh',['--json','linear:TEAM-1','outcome']));assert.equal(assessment.state,'active-complete');assert.equal(assessment['tracker-provider'],'linear');
 m.feature['tracker-scope'].team='OTHER';await fs.writeFile(manifest,YAML.stringify(m));assert.throws(()=>f.call('check-feature.sh',['--json'],wt),e=>/team binding/.test(e.stdout.toString()));m.feature['tracker-scope'].team='TEAM';await fs.writeFile(manifest,YAML.stringify(m));
 const state=JSON.parse(await fs.readFile(f.stateFile));state.issues[0].teamId=uuid(99);await fs.writeFile(f.stateFile,JSON.stringify(state));assert.throws(()=>f.call('check-feature.sh',['--json'],wt),e=>/identity or scope/.test(e.stdout.toString()));state.issues[0].teamId=uuid(1);await fs.writeFile(f.stateFile,JSON.stringify(state));
 for(const name of ['PRD','TECHNICAL_DESIGN','TEST_PLAN'])await fs.writeFile(path.join(feature,name+'.md'),'# Approved artifact\n\nAccepted bounded behavior.\n');
 for(const name of ['developer','tester','reviewer'])await fs.writeFile(path.join(feature,'evidence',name+'.md'),'# Evidence\n\n| Field | Value |\n| --- | --- |\n| Status | Approved |\n');
 const head=f.commit(wt);
 const hash=execFileSync('bash',['-c','source "$1/scripts/lib.sh"; approval_revision "$2" "$3" "$4"','fixture',root,wt,feature,'prd'],{encoding:'utf8'}).trim();
 const arch=execFileSync('bash',['-c','source "$1/scripts/lib.sh"; approval_revision "$2" "$3" "$4"','fixture',root,wt,feature,'architecture'],{encoding:'utf8'}).trim();
 for(const [approval,revision] of [['prd',hash],['architecture',arch],['testing',head],['review',head]])f.call('record-approval.sh',['--approval',approval,'--by','Human','--revision',revision],wt);
 m=YAML.parse(await fs.readFile(manifest,'utf8'));m.feature['pull-request']='https://github.com/owner/repository/pull/1';await fs.writeFile(manifest,YAML.stringify(m));
 const body=f.call('prepare-pr.sh',['--output','-'],wt);assert.match(body,/Tracker Feature: TEAM-1/);assert.doesNotMatch(body,/Jira/);await fs.writeFile(path.join(feature,'PULL_REQUEST.md'),'# Accepted pull request\n\nApproved merge evidence.\n');
 const deliveryScope={"schema-version":1,kind:'clowder-delivery-scope',mode:'complete',feature:'TEAM-1',included:['TEAM-1'],deferred:[],"reviewed-code-head":head,"final-pull-request-head":null,"pull-request":'https://github.com/owner/repository/pull/1',"delivery-id":'integration-delivery-1',"native-descendants":[],evidence:[{id:'TEAM-1',implemented:true,tested:true,reviewer:{status:'approved',head},ci:{status:'passed',head}}],approval:null};await fs.writeFile(path.join(feature,'DELIVERY_SCOPE.json'),JSON.stringify(deliveryScope)+'\n');
 f.call('record-approval.sh',['--approval','merge','--by','Human','--revision',head,'--delivery-scope',path.join(feature,'DELIVERY_SCOPE.json')],wt);const final=f.commit(wt);
 await fs.writeFile(path.join(f.bin,'gh'),`#!/usr/bin/env node\nconsole.log(JSON.stringify({state:'OPEN',isDraft:false,headRefOid:'${final}',reviewDecision:'APPROVED',statusCheckRollup:[{name:'test',status:'COMPLETED',conclusion:'SUCCESS'}]}));\n`,{mode:0o755});
 const receipt=path.join(f.temp,'merge.json');f.call('check-feature.sh',['--gate','ready-for-merge','--receipt',receipt,'--json'],wt);const r=JSON.parse(await fs.readFile(receipt,'utf8'));
 assert.equal(r['tracker-provider'],'linear');assert.equal(r['tracker-id'],'TEAM-1');assert.equal(r['jira-feature'],undefined);assert.equal(r['reviewed-code-head'],head);assert.equal(r['final-pull-request-head'],final);
 assert.equal(ajv.compile(await read('schemas/ready-for-merge-receipt.schema.json'))(r),true);
 const calls=JSON.parse(await fs.readFile(f.stateFile)).calls;assert.equal(calls.some(([tool])=>tool.startsWith('save')),false);
 const scopePath=path.join(feature,'DELIVERY_SCOPE.json'),historicalPath=path.join(feature,'historical-ready.json'),scopeForHistory=JSON.parse(await fs.readFile(scopePath,'utf8')),historicalComment='https://github.com/owner/repository/pull/1#issuecomment-77',historicalReceipt={...r,'generated-at':'2026-01-01T00:00:00Z','tracker-provider':'linear','tracker-id':'TEAM-1','final-pull-request-head':final,'delivery-scope-digest':'d'.repeat(64),'delivery-scope':{...deliveryScope,'final-pull-request-head':final}};
 const historicalSource=JSON.stringify(historicalReceipt)+'\n';scopeForHistory.evidence[0].reviewer=undefined;scopeForHistory.evidence[0]['previously-verified']={head,receipt:'historical-ready.json','receipt-sha256':createHash('sha256').update(historicalSource).digest('hex'),'receipt-comment':historicalComment};await fs.writeFile(historicalPath,historicalSource);await fs.writeFile(scopePath,JSON.stringify(scopeForHistory)+'\n');
 const historyDigest=createHash('sha256').update(await fs.readFile(scopePath)).digest('hex'),historyManifest=YAML.parse(await fs.readFile(manifest,'utf8'));historyManifest.approvals.merge['scope-digest']=historyDigest;await fs.writeFile(manifest,YAML.stringify(historyManifest));
 const ghResponse=(merged)=>`#!/usr/bin/env node\nconst args=process.argv.slice(2);if(args[0]==='pr')process.stdout.write(${JSON.stringify(JSON.stringify(merged?{state:'MERGED',headRefOid:final,mergedAt:'2026-02-01T00:00:00Z',mergeCommit:{oid:final},reviewDecision:'APPROVED'}:{state:'OPEN',headRefOid:final,mergedAt:null,mergeCommit:null,reviewDecision:'APPROVED'}))});else if(args[0]==='api')process.stdout.write(${JSON.stringify(JSON.stringify({html_url:historicalComment,issue_url:'https://api.github.com/repos/owner/repository/issues/1',body:historicalSource,created_at:'2026-01-02T00:00:00Z',updated_at:'2026-01-02T00:00:00Z'}))});else process.exit(1);\n`;
 await fs.writeFile(path.join(f.bin,'gh'),ghResponse(false),{mode:0o755});assert.throws(()=>f.call('check-delivery.sh',['--feature',feature,'--scope',scopePath],wt),error=>/pull request is not merged at the verified final head/.test(error.stderr.toString()));await fs.writeFile(path.join(f.bin,'gh'),ghResponse(true),{mode:0o755});assert.equal(JSON.parse(f.call('check-delivery.sh',['--feature',feature,'--scope',scopePath],wt)).ok,true);
 const projectFile=path.join(wt,'.clowder/project.yaml'),manifestData=YAML.parse(await fs.readFile(manifest,'utf8')),projectData=YAML.parse(await fs.readFile(projectFile,'utf8'));delete projectData.linear.user;delete manifestData.feature['delivery-scope'];await fs.writeFile(projectFile,YAML.stringify(projectData));await fs.writeFile(manifest,YAML.stringify(manifestData));
 assert.throws(()=>f.call('check-feature.sh',['--gate','ready-for-merge','--json'],wt),error=>/migration: set linear\.user/.test(error.stdout.toString())&&/requires a versioned DeliveryScope/.test(error.stdout.toString()));
 await fs.writeFile(projectFile,YAML.stringify(linear()));await fs.writeFile(manifest,YAML.stringify(m));
});

test('doctor exercises official app-server metadata and fails closed on authentication/protocol/scope prerequisites without ACLI',async t=>{
 const f=await cliFixture(t),codexHome=path.join(f.temp,'codex-home');await fs.mkdir(path.join(codexHome,'agents'),{recursive:true});await fs.mkdir(path.join(codexHome,'skills'),{recursive:true});
 for(const role of ['product-manager','architect','developer','tester','reviewer'])await fs.copyFile(path.join(root,'.codex/agents',role+'.toml'),path.join(codexHome,'agents','clowder-'+role+'.toml'));
 for(const name of ['orchestrate-feature','verify-feature','clowder-help','verify-feature-ui','use-playwright','use-linear']){const dir=path.join(codexHome,'skills',name.startsWith('clowder-')?name:'clowder-'+name);await fs.mkdir(dir);await fs.copyFile(path.join(root,'skills',name,'SKILL.md'),path.join(dir,'SKILL.md'));}
 f.env.CODEX_HOME=codexHome;f.env.CLOWDER_UPSTREAM_SKILLS_ROOT=path.join(root,'skills');
 for(const command of ['supacode','gh'])await fs.writeFile(path.join(f.bin,command),'#!/usr/bin/env bash\nexit 0\n',{mode:0o755});
 await fs.writeFile(path.join(f.bin,'acli'),'#!/usr/bin/env bash\nprintf forbidden > "${CLOWDER_LINEAR_FIXTURE}.acli"\nexit 1\n',{mode:0o755});
 assert.equal(JSON.parse(f.call('doctor.sh',['--json'])).ok,true);
 const liveState=JSON.parse(await fs.readFile(f.stateFile));assert.ok(liveState.calls.some(([tool])=>tool==='list_milestones'));assert.equal(liveState.calls.some(([tool])=>tool.startsWith('save')),false);
 for(const [patch,pattern] of [[{endpoint:'https://other.invalid'},/enabled and use/],[{failure:'auth'},/Authenticate with codex mcp login/],[{failure:'protocol'},/experimental app-server protocol/],[{statuses:serviceState().statuses.filter(s=>s.name!=='Developer')},/canonical status Developer/]]){
  await fs.writeFile(f.stateFile,JSON.stringify({...serviceState(),...patch}));assert.throws(()=>execFileSync('node',[path.join(root,'scripts/linear-health.mjs'),'--repo',f.repo],{env:f.env,stdio:['ignore','pipe','pipe']}),e=>pattern.test(e.stderr.toString())&&!e.stderr.toString().includes('private upstream'));
 }
 for(const name of ['Phases','Types','Intake','Clowder Feature']){
  const retired=serviceState();Object.assign(retired.labels.find(l=>l.name===name),{archivedAt:null,retiredAt:'2026-11-16T14:52:01.474Z'});
  await fs.writeFile(f.stateFile,JSON.stringify(retired));
  assert.throws(()=>execFileSync('node',[path.join(root,'scripts/linear-health.mjs'),'--repo',f.repo],{env:f.env,stdio:['ignore','pipe','pipe']}),e=>e.status!==0&&e.stderr.toString().includes(`${name} is retired or archived`));
  assert.throws(()=>f.call('doctor.sh',['--json']),e=>{const report=JSON.parse(e.stdout.toString());return e.status!==0&&report.ok===false&&report.errors.some(message=>message.includes(`${name} is retired or archived`));});
  assert.equal(JSON.parse(await fs.readFile(f.stateFile)).calls.some(([tool])=>tool.startsWith('save')),false);
 }
 await fs.writeFile(f.stateFile,JSON.stringify(serviceState()));assert.equal(JSON.parse(f.call('doctor.sh',['--offline','--json'])).ok,true);assert.equal(JSON.parse(await fs.readFile(f.stateFile)).calls.length,0);await assert.rejects(fs.stat(f.stateFile+'.acli'));
});

test('neutral dispatcher and legacy Jira entry point route typed Linear planning without ACLI',async t=>{
 const f=await cliFixture(t);const r={'schema-version':1,kind:'clowder-linear-planning-mutation',provider:'linear','mutation-id':'planning-cli',operation:'create',actor:'Product Manager','item-reference':null,expected:null,target:{project:uuid(2),team:uuid(1),name:'Explicit Epic',description:'Use CLOWDER_ROOT and CLOWDER_LINEAR_LIVE.'},reason:'Approved scope.',evidence:['PRD.md'],'next-action':'Define Features.'};
 const request=path.join(f.temp,'request.json');await fs.writeFile(request,JSON.stringify(r));
 const receipt=path.join(f.temp,'receipt.json');assert.equal(JSON.parse(f.call('tracker-mutate.sh',['--request',request,'--receipt',receipt,'--json'])).mode,'applied');
 const item=JSON.parse(await fs.readFile(receipt)).item;const readBack=JSON.parse(execFileSync('node',[path.join(root,'scripts/linear-planning.mjs'),'--repo',f.repo,'--read',item.id],{env:f.env,encoding:'utf8'}));assert.equal(readBack.name,r.target.name);
 const replay=path.join(f.temp,'replay.json');assert.equal(JSON.parse(f.call('jira-mutate.sh',['--request',request,'--receipt',replay,'--json'])).mode,'replayed');assert.equal(JSON.parse(await fs.readFile(f.stateFile)).milestones.length,2);
});

import {runLinearCharter} from './linear-live-charter.mjs';
test('disposable native charter traverses planning, issue hierarchy, all player states and verified cleanup',async t=>{
 const f=await cliFixture(t),s=serviceState();s.project.name='Clowder Disposable Fixture';s.statuses.push({id:uuid(499),name:'Canceled'});
 const config={...linear().linear,project:s.project.name};
 const result=await runLinearCharter({repo:f.repo,config,directory:path.join(f.temp,'evidence'),callTool:fakeTool(s),runId:'disposable-fixture'});
 assert.equal(result.result,'passed');assert.equal(result.cleanup.length,4);assert.equal(result.cleanup.every(x=>x.status==='Canceled'),true);assert.equal(s.issues[0].status,'To Do');assert.equal(s.milestones.length,2);
 const labels=structuredClone(s.labels);
 const rerun=await runLinearCharter({repo:f.repo,config,directory:path.join(f.temp,'rerun-evidence'),callTool:fakeTool(s),runId:'disposable-fixture-rerun'});
 assert.equal(rerun.result,'passed');assert.equal(rerun.cleanup.length,4);assert.deepEqual(s.labels,labels);
 assert.equal(s.calls.some(([tool])=>['create_issue_label','retire_issue_label','restore_issue_label'].includes(tool)),false);
 s.labels.find(l=>l.name==='Phases').retiredAt='2026-11-16T14:52:01.474Z';const writes=s.calls.filter(([tool])=>tool.startsWith('save')).length;
 await assert.rejects(runLinearCharter({repo:f.repo,config,directory:path.join(f.temp,'retired-evidence'),callTool:fakeTool(s),runId:'disposable-retired'}),/Phases is retired or archived/);
 assert.equal(s.calls.filter(([tool])=>tool.startsWith('save')).length,writes);
 const bad=serviceState();bad.project.name=s.project.name;bad.statuses=bad.statuses.filter(x=>x.name!=='Developer');await assert.rejects(runLinearCharter({repo:f.repo,config,directory:path.join(f.temp,'blocked'),callTool:fakeTool(bad),runId:'disposable-blocked'}),/canonical status Developer/);assert.equal(bad.calls.some(([tool])=>tool.startsWith('save')),false);
});

test('authenticated smoke runner imports the bridge without starting its stdin CLI from any working directory',async t=>{
 const f=await cliFixture(t);const output=execFileSync('node',[path.join(root,'dev/tests/linear-smoke.mjs')],{cwd:f.temp,env:f.env,encoding:'utf8',stdio:['ignore','pipe','pipe']});assert.deepEqual(JSON.parse(output),{ok:true,probe:'list_teams'});
});
