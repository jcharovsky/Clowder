import {PHASES,STATUSES} from '../../../scripts/linear-adapter.mjs';
export const uuid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
export function serviceState(){return {
 project:{id:'P-TEAM-1',uuid:uuid(2),name:'Scope',teams:[{id:uuid(1),name:'Team',key:'TEAM'}]},
 teams:[{id:uuid(1),key:'TEAM',name:'Team'}],
 users:[{id:uuid(900),name:'Fixture Human',isActive:true,isGuest:false,teamId:uuid(1)}],
 milestones:[{id:uuid(3),name:'Epic',description:'Accepted planning scope.',progress:0,sortOrder:1}],
 statuses:STATUSES.map((name,i)=>({id:uuid(400+i),name})),
 labels:[{id:uuid(10),name:'Phases',isGroup:true},{id:uuid(11),name:'Types',isGroup:true},...PHASES.map((name,i)=>({id:uuid(100+i),name,parent:'Phases'})),...['Feature','Subfeature','Bug'].map((name,i)=>({id:uuid(200+i),name:`Clowder ${name}`,parent:'Types'})),{id:uuid(300),name:'Unrelated'}],
 issues:[{id:'TEAM-1',uuid:uuid(1001),title:'Accepted outcome',description:'Approved scope.',status:'To Do',labels:['Intake','Clowder Feature'],teamId:uuid(1),projectId:uuid(2),parentId:null,projectMilestone:{id:uuid(3),name:'Epic'},assigneeId:uuid(900),priority:{value:3,name:'Medium'},attachments:[]}],comments:[],calls:[],
 };}
export function fakeTool(state){return async ({tool,arguments:a})=>{
 state.calls.push([tool,structuredClone(a)]);let result;
 if(state.failure==='auth')throw Error('private authentication failure');
 switch(tool){
  case 'list_teams':result={teams:state.teams,hasNextPage:false};break;
  case 'list_users':result={users:state.users??[],hasNextPage:false};break;
  case 'get_project':result=state.project;break;
  case 'list_issue_statuses':result=state.statuses;break;
  case 'list_issue_labels':result={labels:state.labels.filter(l=>a.includeArchived||!l.archivedAt),hasNextPage:false};break;
  case 'list_milestones':result=state.milestones;break;
  case 'get_milestone':result=state.milestones.find(m=>[m.id,m.name].includes(a.query));break;
  case 'save_milestone':{
   let m=a.id?state.milestones.find(m=>m.id===a.id):null;
   if(!m){m={id:uuid(500+state.milestones.length),name:a.name,description:a.description??'',progress:0,sortOrder:1};state.milestones.push(m);}
   for(const k of ['name','description'])if(a[k]!==undefined)m[k]=a[k];result=m;break;
  }
  case 'get_issue':result=state.issues.find(i=>[i.id,i.uuid].includes(a.id));break;
  case 'get_attachment':result=(state.issues.flatMap(i=>i.attachments??[]).find(x=>x.id===a.id)??{});break;
  case 'list_issues':{
   const parent=state.issues.find(i=>[i.id,i.uuid].includes(a.parentId));
   const project=[state.project.id,state.project.uuid,state.project.name].includes(a.project)?state.project.uuid:a.project;
   const team=state.teams.find(t=>[t.id,t.key,t.name].includes(a.team))?.id??a.team;
   result={issues:state.issues.filter(i=>(!a.parentId||[a.parentId,parent?.id,parent?.uuid].filter(Boolean).includes(i.parentId))&&(!project||i.projectId===project)&&(!team||i.teamId===team)&&(a.includeArchived||!i.archivedAt)&&(!a.query||[i.title,i.description].some(text=>text?.includes(a.query)))),hasNextPage:false};break;
  }
  case 'list_comments':result={comments:state.comments.filter(c=>c.issueId===a.issueId),hasNextPage:false};break;
  case 'save_comment':result={id:uuid(800+state.comments.length),body:a.body,issueId:a.issueId};state.comments.push(result);break;
  case 'save_issue':{
   let i=a.id?state.issues.find(i=>i.uuid===a.id):null;
   if(!i){const n=state.issues.length+1;i={id:`TEAM-${n}`,uuid:uuid(1000+n),title:a.title,description:a.description,status:'To Do',labels:[],teamId:a.team,projectId:a.project,parentId:a.parentId??null,projectMilestone:{id:a.milestone},attachments:[]};state.issues.push(i);}
   for(const k of ['title','description','parentId'])if(a[k]!==undefined)i[k]=a[k];
   if(a.assignee!==undefined)i.assigneeId=a.assignee;
   if(a.priority!==undefined)i.priority={value:a.priority,name:String(a.priority)};
   if(a.links)i.attachments=[...(i.attachments??[]),...a.links.map((link,n)=>({id:`attachment-${i.uuid}-${n}`,title:link.title,url:link.url}))].filter((x,n,all)=>all.findIndex(y=>y.url===x.url)===n);
   if(a.state)i.status=state.statuses.find(s=>s.id===a.state)?.name??a.state;
   if(a.addLabels)i.labels=[...new Set([...i.labels,...a.addLabels.map(id=>state.labels.find(l=>l.id===id).name)])];
   if(a.removeLabels)i.labels=i.labels.filter(name=>!a.removeLabels.some(id=>state.labels.find(l=>l.id===id).name===name));
   result={id:i.id,uuid:i.uuid};break;
  }
  default:throw Error('unexpected tool');
 }
 if(!result)throw Error('missing result');
 const wire=issue=>{
  const raw={...issue,parentId:state.issues.find(i=>i.uuid===issue.parentId)?.id??issue.parentId};
  return a.fields?.length?Object.fromEntries([...new Set(['id',...a.fields])].map(key=>[key,raw[key]??null])):raw;
 };
 if(tool==='get_issue')result=wire(result);
 if(tool==='list_issues')result={...result,issues:result.issues.map(wire)};
 return {content:[{type:'text',text:JSON.stringify(result)}]};
};}
