import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import path from 'node:path';import os from 'node:os';import {execFileSync} from 'node:child_process';import {createRequire} from 'node:module';
const root=process.argv[2]??process.cwd();const require=createRequire(path.join(root,'package.json'));const YAML=require('yaml');const Ajv2020=require('ajv/dist/2020.js').default;
const {serviceState,uuid}=await import(path.join(root,'dev/tests/fixtures/linear-service.mjs'));const read=async file=>JSON.parse(await fs.readFile(path.join(root,file),'utf8'));const ajv=new Ajv2020({strict:true,allErrors:true});
const baseline=YAML.parse(await fs.readFile(path.join(root,'templates/project-config-template.yaml'),'utf8'));
function linear(){const c=structuredClone(baseline);delete c.jira;c.tracker.provider='linear';c.linear={project:'Scope',team:'TEAM',integration:'mcp','mcp-server':'linear','mcp-endpoint':'https://mcp.linear.app/mcp','phase-label-group':'Phases','type-label-group':'Types','required-statuses':['To Do','Product Manager','Architect','Developer','Tester','Reviewer','Done']};return c;}
async function cliFixture(t){
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'clowder-linear-cli-'));t.after(()=>fs.rm(temp,{recursive:true,force:true}));
 const repo=path.join(temp,'repo'),stateFile=path.join(temp,'service.json'),bin=path.join(temp,'bin');await fs.mkdir(repo);await fs.mkdir(bin);
 execFileSync('git',['init','-q','-b','main',repo]);execFileSync('git',['-C',repo,'config','user.name','Fixture']);execFileSync('git',['-C',repo,'config','user.email','fixture@example.invalid']);
 await fs.writeFile(stateFile,JSON.stringify(serviceState()));await fs.symlink(path.join(root,'dev/tests/fixtures/linear-codex'),path.join(bin,'codex'));
 const env={...process.env,PATH:bin+':'+process.env.PATH,CLOWDER_LINEAR_FIXTURE:stateFile,CLOWDER_LINEAR_CODEX_BIN:path.join(bin,'codex')};
 const call=(name,args=[],cwd=repo)=>execFileSync(path.join(root,'scripts',name),['--repo',cwd,...args],{env,encoding:'utf8',stdio:['ignore','pipe','pipe']});
 call('onboard.sh',['--provider','linear','--linear-project','Scope','--linear-team','TEAM']);
 const file=path.join(repo,'.clowder/project.yaml');const c=linear();c.project.name='Fixture';c.github.repository='owner/repository';c.quality.commands.unit='if [[ -n "${CLOWDER_TESTER_RECEIPT_RACE_EXTERNAL:-}" ]]; then mv -- "$CLOWDER_TESTER_RECEIPT_RACE_EXTERNAL" "$CLOWDER_TESTER_RECEIPT_RACE_EXTERNAL-original"; ln -s -- "$CLOWDER_TESTER_RECEIPT_RACE_INSIDE" "$CLOWDER_TESTER_RECEIPT_RACE_EXTERNAL"; fi';c.quality['required-checks']=['test'];for(const k of Object.keys(c.approvals))c.approvals[k]='Human';await fs.writeFile(file,YAML.stringify(c));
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
 f.call('record-approval.sh',['--approval','merge','--by','Human','--revision',head],wt);const final=f.commit(wt);
 await fs.writeFile(path.join(f.bin,'gh'),`#!/usr/bin/env node\nconsole.log(JSON.stringify({state:'OPEN',isDraft:false,headRefOid:'${final}',reviewDecision:'APPROVED',statusCheckRollup:[{name:'test',status:'COMPLETED',conclusion:'SUCCESS'}]}));\n`,{mode:0o755});
 const external=path.join(f.temp,'publication');const inside=path.join(wt,'redirected');await fs.mkdir(external);await fs.mkdir(inside);f.env.CLOWDER_TESTER_RECEIPT_RACE_EXTERNAL=external;f.env.CLOWDER_TESTER_RECEIPT_RACE_INSIDE=inside;
 const receipt=path.join(external,'merge.json');let error=null;let output;try{output=f.call('check-feature.sh',['--gate','ready-for-merge','--receipt',receipt,'--json'],wt);}catch(e){error=e.message;output=e.stdout?.toString();}
 const wroteInside=await fs.stat(path.join(inside,'merge.json')).then(()=>true,()=>false);console.log(JSON.stringify({error,wroteInside,output}));assert.equal(wroteInside,false,'Ready for Merge receipt publication followed replaced parent into consumer repository');assert.ok(error);
});
