import assert from 'node:assert/strict';import path from 'node:path';
const root=process.argv[2]??process.cwd();const {checkLinearHealth}=await import(path.join(root,'scripts/linear-health.mjs'));const {serviceState,fakeTool}=await import(path.join(root,'dev/tests/fixtures/linear-service.mjs'));
const config={project:'Scope',team:'TEAM',integration:'mcp','mcp-server':'linear','mcp-endpoint':'https://mcp.linear.app/mcp','phase-label-group':'Phases','type-label-group':'Types','required-statuses':['To Do','Product Manager','Architect','Developer','Tester','Reviewer','Done']};
const reports=[];
for(const name of ['Phases','Types','Intake','Clowder Feature']){
const state=serviceState();state.labels.find(l=>l.name===name).retiredAt='2026-11-16T14:52:01.474Z';let result,error;
try{result=await checkLinearHealth({repo:root,config,callTool:fakeTool(state),runCommand:async()=>({stdout:JSON.stringify({name:'linear',enabled:true,transport:{type:'streamable_http',url:'https://mcp.linear.app/mcp'}})})});}catch(e){error=e.message;}
reports.push({retiredManagedLabel:name,healthPassed:result?.ok===true,error:error??null,writes:state.calls.filter(([tool])=>tool.startsWith('save')).length});}
console.log(JSON.stringify(reports));assert.ok(reports.every(r=>r.error&&!r.healthPassed),'health must reject retired managed labels that cannot be applied to new issues');
