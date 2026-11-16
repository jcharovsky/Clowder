import assert from 'node:assert/strict';import path from 'node:path';
const root=process.argv[2]??process.cwd();const {LinearAdapter}=await import(path.join(root,'scripts/linear-adapter.mjs'));const {serviceState,fakeTool,uuid}=await import(path.join(root,'dev/tests/fixtures/linear-service.mjs'));
const state=serviceState();state.issues.push({...state.issues[0],id:'TEAM-2',uuid:uuid(1002),labels:['Intake','Clowder Subfeature'],parentId:'TEAM-1'});
const config={project:'Scope',team:'TEAM','mcp-server':'linear','phase-label-group':'Phases','type-label-group':'Types','required-statuses':['To Do','Product Manager','Architect','Developer','Tester','Reviewer','Done']};
const adapter=new LinearAdapter({repo:root,config,callTool:fakeTool(state)});
let item,error;try{item=await adapter.readItem('TEAM-2');}catch(e){error=e.message;}
console.log(JSON.stringify({wireParentId:'TEAM-1',expectedNormalizedParent:uuid(1001),error:error??null,remoteWrites:state.calls.filter(([t])=>t.startsWith('save')).length}));
assert.equal(error,undefined,'native get_issue public parentId must resolve to the parent UUID');assert.equal(item.parent,uuid(1001));
