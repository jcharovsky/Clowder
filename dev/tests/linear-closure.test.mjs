import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {LinearAdapter,STATUSES} from '../../scripts/linear-adapter.mjs';
import {serviceState,fakeTool,uuid} from './fixtures/linear-service.mjs';
const config={project:'Scope',team:'TEAM',user:uuid(900),integration:'mcp','mcp-endpoint':'https://mcp.linear.app/mcp','milestone-policy':'optional',hierarchy:{'max-depth':3},'mcp-server':'linear','phase-label-group':'Phases','type-label-group':'Types','required-statuses':STATUSES};
async function fixture(t){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'clowder-closure-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const repo=path.join(root,'repo');await fs.mkdir(repo);execFileSync('git',['init','-q',repo]);await fs.writeFile(path.join(repo,'.gitignore'),'.clowder/runtime/\n');await fs.mkdir(path.join(repo,'.clowder'));
 await fs.writeFile(path.join(repo,'.clowder/project.yaml'),JSON.stringify({github:{repository:'owner/repo','review-evidence':'clowder-attestation'},quality:{'required-checks':['test']}}));
 const state=serviceState(),feature=state.issues[0];
 const sub={...feature,id:'TEAM-2',uuid:uuid(1002),parentId:feature.id,status:'Done',labels:['Complete','Clowder Subfeature']};
 const bug={...feature,id:'TEAM-3',uuid:uuid(1003),parentId:sub.id,status:'Done',labels:['Complete','Clowder Bug']};state.issues.push(sub,bug);
 const scopeDigest='d'.repeat(64),receipt={'schema-version':1,kind:'clowder-ready-for-merge-receipt',result:'passed','generated-at':'2026-11-15T10:00:00Z',repository:'owner/repo','tracker-provider':'linear','tracker-id':feature.id,'pull-request':'https://github.com/owner/repo/pull/1','review-evidence':'clowder-attestation','reviewed-code-head':'a'.repeat(40),'final-pull-request-head':'b'.repeat(40),'attestation-revision':'c'.repeat(64),'required-checks':[{name:'test',result:'passed'}],'delivery-scope-digest':scopeDigest,'delivery-scope':{mode:'complete',feature:feature.id,included:[feature.id],deferred:[],'reviewed-code-head':'a'.repeat(40),'final-pull-request-head':'b'.repeat(40),'pull-request':'https://github.com/owner/repo/pull/1','delivery-id':'fixture-delivery'}};
 const source=JSON.stringify(receipt)+'\n',proof=path.join(root,'ready.json');await fs.writeFile(proof,source);
 const closure={receipt:proof,sha256:createHash('sha256').update(source).digest('hex'),'pull-request':receipt['pull-request'],'receipt-comment':receipt['pull-request']+'#issuecomment-42'};
 const githubCalls=[];const runCommand=async(command,args)=>{githubCalls.push([command,args]);assert.ok(Array.isArray(args));if(command==='git')return {stdout:args.includes('rev-parse')?'b'.repeat(40)+'\n':''};assert.equal(command,'gh');return {stdout:JSON.stringify(args[0]==='pr'?{state:'MERGED',headRefOid:'b'.repeat(40),mergedAt:'2026-11-15T10:03:00Z',mergeCommit:{oid:'b'.repeat(40)},reviewDecision:''}:{html_url:closure['receipt-comment'],issue_url:'https://api.github.com/repos/owner/repo/issues/1',body:source,created_at:'2026-11-15T10:01:00Z',updated_at:'2026-11-15T10:01:00Z'})};};
 const native=fakeTool(state),adapter=new LinearAdapter({repo,config,callTool:native,runCommand});
 const {id:_id,identifier:_identifier,...expected}=await adapter.readItem(feature.id);
 const delivery={receipt:proof,'receipt-sha256':createHash('sha256').update(source).digest('hex'),'scope-digest':scopeDigest,item:feature.id,'receipt-comment':closure['receipt-comment']};
 const request={'schema-version':1,kind:'clowder-linear-mutation',provider:'linear','mutation-id':'complete-native-feature',operation:'transition',actor:'Product Manager','item-reference':feature.id,expected,target:{...expected,status:'Done','lifecycle-phase':'Complete',labels:[uuid(115),uuid(200)]},reason:'Verified complete native hierarchy.',evidence:['artifact:accepted'],'next-action':'Verify closure.',closure,delivery};
 return {root,state,feature,sub,bug,native,adapter,githubCalls,invoke:name=>adapter.mutate(request,{receiptPath:path.join(root,name+'.json')})};
}
function invalid(f,level,fault){
 const parent={Feature:f.feature,Subfeature:f.sub,Bug:f.bug}[level];
 const child={...f.feature,id:'TEAM-4',uuid:uuid(1004),parentId:parent.id,status:'Developer',labels:['Development',level==='Feature'?'Clowder Subfeature':'Clowder Bug']};
 if(fault==='project')Object.assign(child,{projectId:uuid(999),projectMilestone:null});
 if(fault==='team')child.teamId=uuid(999);
 if(fault==='archived')child.archivedAt='2026-11-15T10:00:00Z';
 if(fault==='milestone')child.projectMilestone={id:uuid(999)};
 if(fault==='type')child.labels=['Complete','Clowder Feature'];
 if(fault==='phase')Object.assign(child,{status:'Done',labels:['Development',level==='Feature'?'Clowder Subfeature':'Clowder Bug']});
 f.state.issues.push(child);return {parent,child};
}
async function rejected(f,name){
 await assert.rejects(f.invoke(name));assert.equal(f.feature.status,'To Do');
 assert.equal(f.state.calls.some(([tool])=>tool.startsWith('save')),false);
 await assert.rejects(fs.stat(path.join(f.root,name+'.json')));
}
for(const level of ['Feature','Subfeature','Bug'])for(const fault of ['project','team','archived'])test(`closure rejects ${fault} native children of ${level} without writes`,async t=>{
 const f=await fixture(t),{child}=invalid(f,level,fault);await rejected(f,'invalid');
 const queries=f.state.calls.filter(([tool,args])=>tool==='list_issues'&&args.parentId);
 assert.ok(queries.length>0);for(const [,args]of queries){assert.equal(args.project,undefined);assert.equal(args.team,undefined);assert.equal(args.includeArchived,true);assert.equal(args.fields.includes('title'),false);assert.equal(args.fields.includes('description'),false);}
 const reads=f.state.calls.filter(([tool,args])=>tool==='get_issue'&&[child.id,child.uuid].includes(args.id));assert.ok(reads.length>0);
 if(['project','team'].includes(fault))for(const [,args]of reads){assert.equal(args.fields.includes('title'),false);assert.equal(args.fields.includes('description'),false);}
});
for(const level of ['Feature','Subfeature','Bug'])for(const fault of ['project','team'])test(`later-page ${fault} child of ${level} cannot disappear from closure`,async t=>{
 const f=await fixture(t),{parent}=invalid(f,level,fault);
 f.adapter.callTool=async call=>{const response=await f.native(call);if(call.tool!=='list_issues'||call.arguments.parentId!==parent.uuid)return response;const data=JSON.parse(response.content[0].text);return {content:[{type:'text',text:JSON.stringify(call.arguments.cursor?{issues:data.issues.slice(level==='Bug'?0:1),hasNextPage:false}:{issues:level==='Bug'?[]:data.issues.slice(0,1),hasNextPage:true,cursor:'later-child'})}]};};
 await rejected(f,'later-page');assert.ok(f.state.calls.some(([tool,args])=>tool==='list_issues'&&args.cursor==='later-child'));
});
for(const level of ['Feature','Subfeature'])for(const fault of ['milestone','type','phase'])test(`closure rejects ${fault} drift at ${level} children`,async t=>{const f=await fixture(t);invalid(f,level,fault);await rejected(f,'drift');});
test('valid archived hierarchy closes and replays while unrelated foreign issues stay unread',async t=>{
 const f=await fixture(t);f.sub.archivedAt=f.bug.archivedAt='2026-11-15T10:00:00Z';
 const foreign={...f.feature,id:'OTHER-1',uuid:uuid(999),projectId:uuid(998),teamId:uuid(997),status:'Developer',parentId:null};
 const other={...foreign,id:'OTHER-2',uuid:uuid(996),parentId:foreign.id};f.state.issues.push(foreign,other);
 assert.equal((await f.invoke('closed')).result,'passed');assert.equal((await f.invoke('replayed')).mode,'replayed');assert.ok(f.githubCalls.length>=4);
 assert.equal(f.state.calls.some(([tool,args])=>tool==='get_issue'&&[foreign.id,foreign.uuid,other.id,other.uuid].includes(args.id)),false);
 assert.equal(f.state.calls.filter(([tool])=>tool==='list_issues').every(([,args])=>Boolean(args.parentId)),true);
});
for(const fault of ['missing-cursor','repeated-cursor','duplicate-public','duplicate-uuid','parent-drift','identity-drift'])test(`closure rejects ${fault} relationship enumeration before writes`,async t=>{
 const f=await fixture(t);f.adapter.callTool=async call=>{
  const response=await f.native(call);if(call.tool==='list_issues'&&call.arguments.parentId===f.feature.uuid){const data=JSON.parse(response.content[0].text);if(fault==='missing-cursor')Object.assign(data,{hasNextPage:true});if(fault==='repeated-cursor')Object.assign(data,{issues:[],hasNextPage:true,cursor:'repeat'});if(fault==='duplicate-public')data.issues.push({...data.issues[0]});if(fault==='duplicate-uuid')data.issues.push({...data.issues[0],id:'TEAM-99'});return {content:[{type:'text',text:JSON.stringify(data)}]};}
  if(call.tool==='get_issue'&&call.arguments.id===f.sub.uuid){const raw=JSON.parse(response.content[0].text);if(fault==='parent-drift')raw.parentId='TEAM-999';if(fault==='identity-drift')raw.id='TEAM-999';return {content:[{type:'text',text:JSON.stringify(raw)}]};}
  return response;
 };
 await rejected(f,'malformed');
});
test('a completed Bug with any native child still prevents Feature closure',async t=>{const f=await fixture(t),{child}=invalid(f,'Bug','status');child.status='Done';child.labels=['Complete','Clowder Bug'];await rejected(f,'graph-shape');});
test('sanitized official parent projection closes the verified native public-reference graph',async t=>{
 const f=await fixture(t),native=JSON.parse(await fs.readFile(new URL('./fixtures/linear-native-mcp.json',import.meta.url),'utf8')).native_child_projection;
 const levels=new Map([[f.feature.uuid,'Feature'],[f.sub.uuid,'Subfeature'],[f.bug.uuid,'Bug']]);
 f.adapter.callTool=async call=>{const response=await f.native(call);if(call.tool==='list_issues'&&levels.has(call.arguments.parentId)){assert.deepEqual(call.arguments.fields,native.fields);return {content:[{type:'text',text:JSON.stringify(native[levels.get(call.arguments.parentId)])}]};}return response;};
 assert.equal((await f.invoke('native-projection')).result,'passed');
});
test('relationship changes between metadata and state rereads reject before closure writes',async t=>{
 const f=await fixture(t);const other={...f.feature,id:'TEAM-5',uuid:uuid(1005)};f.state.issues.push(other);
 f.adapter.callTool=async call=>{if(call.tool==='get_issue'&&call.arguments.id===f.sub.uuid&&call.arguments.fields.includes('description'))f.sub.parentId=other.id;return f.native(call);};
 await rejected(f,'changed-parent');
});
