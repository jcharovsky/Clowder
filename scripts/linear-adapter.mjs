#!/usr/bin/env node
import fs from 'node:fs/promises';
import {constants} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import Ajv2020 from 'ajv/dist/2020.js';
import YAML from 'yaml';
import {callLinearTool} from './linear-mcp.mjs';
import {prepareReceipt,publishReceipt} from './linear-receipt.mjs';
import {validateDeliveryBinding} from './delivery-scope-contract.mjs';
import {verifyGitHubMergeEvidence} from './merge-proof.mjs';
import {applyLinearAssignmentPlan, buildAssignmentPlan} from './assignment-batch.mjs';

export const STATUSES = ['To Do','Product Manager','Architect','Developer','Tester','Reviewer','Done'];
export const PHASES = ['Intake','Discovery','Feature-Definition','PRD','Design','Test-Planning','Ready-for-Development','Orchestration','Development','Developer-Verification','Testing','Review','Remediation','Ready-for-Merge','Production','Complete','Needs-Information','Rejected'];
const BASE_TYPES = ['Feature','Subfeature','Bug'];
const TYPES = [...BASE_TYPES,'Chore'];
const FIELDS = ['id','uuid','title','description','projectMilestone','status','labels','teamId','projectId','parentId','assignee','assigneeId','priority','attachments'];
const DESCENDANT_FIELDS = ['id','uuid','teamId','projectId','projectMilestone','parentId'];
const run = promisify(execFile);
const publicID = value => typeof value === 'string' && /^[A-Z][A-Z0-9]*-[0-9]+$/.test(value);
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const absoluteHttpURL = value => typeof value === 'string' && /^https?:\/\/[^\s]+$/i.test(value);
const commitHash = value => typeof value === 'string' && /^[0-9a-f]{40}$/i.test(value);
const localHost = hostname => ['localhost','127.0.0.1','::1'].includes(hostname.toLowerCase())||hostname.toLowerCase().endsWith('.local');
const publishedURL = value => {
  if(!absoluteHttpURL(value))return null;
  const parsed=new URL(value);if(localHost(parsed.hostname))return null;
  return `${parsed.protocol}//${parsed.host}${parsed.pathname.replace(/\/+$/,'').replace(/\.git$/,'')}`;
};
const repositoryURL = value => {
  const remote=value.trim();
  if(/^https?:\/\//i.test(remote))return publishedURL(remote);
  if(/^git@[^:]+:.+$/i.test(remote))return publishedURL(`https://${remote.slice(4).replace(/^\/+/,'')}`);
  if(/^ssh:\/\//i.test(remote)) {
    try {const parsed=new URL(remote);return publishedURL(`https://${parsed.hostname}${parsed.pathname}`);}catch {return null;}
  }
  return null;
};
function listLine(value,checked=false) {
  const text=typeof value==='string'?value.trim():String(value?.text??'').trim();check(text,'content list item cannot be empty');
  const done=typeof value==='object'&&value!==null&&value.done===true||checked;
  const evidence=typeof value==='object'&&value!==null&&value.evidence?` (Evidence: ${String(value.evidence).trim()})`:'';
  const line=`- [${done?'x':' '}] ${text}${evidence}`;return /[.!?:)]$/.test(line)?line:`${line}.`;
}
function plainList(value) {
  const items=Array.isArray(value)?value:[value];return items.filter(item=>item!==undefined&&item!==null&&String(typeof item==='string'?item:item.text??'').trim()).map(item=>{
    const text=typeof item==='string'?item.trim():String(item.text??'').trim();check(text,'content list item cannot be empty');const line=`- ${text}`;return /[.!?:)]$/.test(line)?line:`${line}.`;
  });
}
function headingRange(lines,heading) {
  const start=lines.findIndex(line=>line===heading);if(start<0)return null;const level=(heading.match(/^#+/)??[''])[0].length;let end=lines.length;
  for(let i=start+1;i<lines.length;i++){const match=/^(#+)\s/.exec(lines[i]);if(match&&match[1].length<=level){end=i;break;}}
  return {start,end};
}
function upsertSection(description,heading,body) {
  const lines=description.split('\n'),range=headingRange(lines,heading),content=[heading,...body];
  if(range)return [...lines.slice(0,range.start),...content,...lines.slice(range.end)].join('\n').replace(/\n{3,}/g,'\n\n').trim();
  return `${description.trim()}\n\n${content.join('\n')}`.trim();
}
function sectionBody(description,heading) {
  const lines=description.split('\n'),range=headingRange(lines,heading);return range?lines.slice(range.start+1,range.end):null;
}
const equal = (a,b) => canonical(a) === canonical(b);
function check(ok,message) { if(!ok) throw new Error(message); }
function canonical(value) {
  if(Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if(object(value)) return `{${Object.keys(value).sort().map(k=>`${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  return JSON.stringify(value);
}
export const requestDigest = request => createHash('sha256').update(canonical(request)).digest('hex');
export const reservedLinearMarker = text => /^CLOWDER_LINEAR_(?:CREATION|MUTATION_(?:INTENT|COMPLETION)|COMMENT|PLANNING_LOG)(?:[ \t]|$)/m.test(text);

function unique(values,description) { check(new Set(values).size===values.length,`duplicate ${description}`); }
function one(values,predicate,description) { const found=values.filter(predicate);check(found.length===1,`missing or ambiguous ${description}`);return found[0]; }
function activeLabel(label,description) {check(label.retiredAt==null&&label.archivedAt==null,`${description} ${label.name} is retired or archived, configure an active label`);return label;}

export class LinearAdapter {
  constructor({repo,config,callTool=callLinearTool,verifyClosure=verifyFeatureClosure,runCommand=run,signal}) {
    this.repo=path.resolve(repo);this.config=structuredClone(config);this.callTool=callTool;this.verifyClosure=verifyClosure;this.runCommand=runCommand;this.signal=signal;
  }
  async tool(tool,args={}) {
    let response;
    try {response=await this.callTool({server:'linear',endpoint:'https://mcp.linear.app/mcp',tool,arguments:args},{cwd:this.repo,signal:this.signal});}
    catch {throw new Error(`Linear ${tool} failed, retry the identical request to reconcile`);}
    check(object(response)&&(response.isError===undefined||response.isError===null||response.isError===false)&&Array.isArray(response.content)&&response.content.length===1&&response.content[0].type==='text'&&typeof response.content[0].text==='string',`malformed Linear ${tool} response`);
    let parsed;try {parsed=JSON.parse(response.content[0].text);}catch {throw new Error(`malformed Linear ${tool} JSON`);}
    check((object(parsed)||Array.isArray(parsed))&&!parsed.error&&!parsed.errors&&parsed.success!==false,`Linear ${tool} error response`);
    return parsed;
  }
  async pages(tool,args,key) {
    const items=[],cursors=new Set();let cursor;
    for(let page=0;page<1000;page++) {
      const result=await this.tool(tool,{...args,...(cursor?{cursor}:{})});
      check(object(result)&&Array.isArray(result[key])&&typeof result.hasNextPage==='boolean',`malformed ${tool} pagination`);
      items.push(...result[key]);
      if(!result.hasNextPage) { unique(items.map(i=>i.id),`${tool} item`);return items; }
      check(typeof result.cursor==='string'&&result.cursor&&!cursors.has(result.cursor),`missing or repeated ${tool} cursor`);
      cursors.add(result.cursor);cursor=result.cursor;
    }
    throw new Error(`${tool} pagination limit exceeded`);
  }
  async discoverScope() {
    const c=this.config;
    check(object(c)&&c['mcp-server']==='linear'&&typeof c.project==='string'&&typeof c.team==='string'&&typeof c['phase-label-group']==='string'&&typeof c['type-label-group']==='string'&&equal(c['required-statuses'],STATUSES),'invalid Linear configuration');
    check(c['milestone-policy']===undefined||['optional','required'].includes(c['milestone-policy']),'invalid milestone policy');
    check(c.hierarchy===undefined||(object(c.hierarchy)&&Number.isInteger(c.hierarchy['max-depth'])&&c.hierarchy['max-depth']>0),'invalid hierarchy depth');
    const teams=await this.pages('list_teams',{},'teams');
    const team=one(teams,t=>[t.id,t.key,t.name].includes(c.team),'configured Linear team');check(uuid(team.id),'invalid Linear team ID');
    const rawProject=await this.tool('get_project',{query:c.project});
    check(uuid(rawProject.uuid??rawProject.id)&&[rawProject.id,rawProject.uuid,rawProject.name,rawProject.slugId,rawProject.slug,rawProject.identifier].includes(c.project),'project resolution drift');
    const project={id:rawProject.uuid??rawProject.id,identifier:rawProject.identifier??rawProject.id,name:rawProject.name,teams:rawProject.teams};
    check(Array.isArray(project.teams)&&project.teams.some(t=>t.id===team.id),'project does not expose configured team membership');
    const statusRows=await this.tool('list_issue_statuses',{team:team.id});
    check(!statusRows.hasNextPage,'unpageable status response');
    const rows=Array.isArray(statusRows)?statusRows:statusRows.statuses;
    check(Array.isArray(rows),'malformed status metadata');unique(rows.map(s=>s.id),'status ID');
    const statuses={};for(const name of STATUSES) {
      const s=one(rows,s=>s.name===name,`canonical status ${name}`);
      check(uuid(s.id)&&(!s.teamId||s.teamId===team.id),'status team drift');
      if(c['status-ids']?.[name]!==undefined)check(c['status-ids'][name]===s.id,'cached status ID drift');statuses[name]=s;
    }
    if(c['status-ids'])check(equal(Object.keys(c['status-ids']).sort(),STATUSES.toSorted()),'incomplete cached status map');
    const labels=await this.pages('list_issue_labels',{team:team.id,includeGroups:true,includeArchived:true},'labels');
    for(const label of labels)check(uuid(label.id)&&typeof label.name==='string'&&(!label.teamId||label.teamId===team.id),'invalid or out-of-team label metadata');
    const phaseGroup=activeLabel(one(labels,l=>l.isGroup===true&&[l.id,l.name].includes(c['phase-label-group']),'phase label group'),'phase label group');
    const typeGroup=activeLabel(one(labels,l=>l.isGroup===true&&[l.id,l.name].includes(c['type-label-group']),'work type label group'),'work type label group');
    check(phaseGroup.id!==typeGroup.id,'type and phase groups must differ');
    const parentID=l=>l.parentId??(object(l.parent)?l.parent.id:(typeof l.parent==='string'?one(labels,g=>g.isGroup===true&&[g.id,g.name].includes(l.parent),'label parent group').id:undefined));
    const phases={},types={};
    for(const name of PHASES)phases[name]=activeLabel(one(labels,l=>l.name===name&&parentID(l)===phaseGroup.id&&!l.isGroup,`phase label ${name}`),'phase label');
    const typeNames=c['type-labels']??Object.fromEntries(BASE_TYPES.map(name=>[name,`Clowder ${name}`]));
    check(object(typeNames),'invalid canonical type label map');
    const configuredTypes=Object.keys(typeNames).sort();
    check(BASE_TYPES.every(name=>Object.hasOwn(typeNames,name))&&configuredTypes.every(name=>TYPES.includes(name))&&Object.values(typeNames).every(v=>typeof v==='string'&&v.trim()),'invalid canonical type label map');
    unique(Object.values(typeNames),'canonical type mapping');
    for(const name of configuredTypes)types[name]=activeLabel(one(labels,l=>[l.id,l.name].includes(typeNames[name])&&parentID(l)===typeGroup.id&&!l.isGroup,`type label ${name}`),'work type label');
    for(const managed of [...Object.values(types),...Object.values(phases)])one(labels,l=>l.name===managed.name,`managed label name ${managed.name}, rename conflicting labels, retirement does not resolve name ambiguity`);
    let configuredUser=null,eligibleUsers=[];
    if(c.user!==undefined) {
      check(uuid(c.user),'invalid configured Linear user UUID');
      const users=await this.pages('list_users',{team:team.id,limit:50},'users');
      eligibleUsers=users.filter(user=>user.isActive===true&&user.isGuest!==true&&!user.isBot&&(!user.type||!['bot','app','service'].includes(String(user.type).toLowerCase()))&&(!user.status||['active','accepted'].includes(String(user.status).toLowerCase()))&&(!user.teamId||user.teamId===team.id)).map(user=>({id:user.id}));
      const matches=users.filter(user=>user.id===c.user);
      check(matches.length===1,'configured Linear user is missing from the configured team membership');
      const user=matches[0];
      check(user.isActive===true&&user.isGuest!==true&&(!user.status||['active','accepted'].includes(String(user.status).toLowerCase())),'configured Linear user is not an active human member');
      check(!user.isBot&&(!user.type||!['bot','app','service'].includes(String(user.type).toLowerCase())),'configured Linear user must be a human member');
      check(!user.teamId||user.teamId===team.id,'configured Linear user belongs to another team');
      configuredUser={id:user.id};
    }
    const milestoneResult=await this.tool('list_milestones',{project:project.id});
    check(!milestoneResult.hasNextPage,'unpageable milestone response');
    const milestones=Array.isArray(milestoneResult)?milestoneResult:milestoneResult.milestones;
    check(Array.isArray(milestones),'malformed milestone metadata');unique(milestones.map(m=>m.id),'milestone');
    for(const m of milestones)check(uuid(m.id)&&(!m.projectId||m.projectId===project.id),'milestone project drift');
    this.scope={team,project,statuses,phases,types,labels,milestones,phaseGroup,typeGroup,user:configuredUser,users:eligibleUsers};return structuredClone(this.scope);
  }
  milestonePolicy() { return this.config['milestone-policy']??'required'; }
  hierarchyMaxDepth() { return this.config.hierarchy?.['max-depth']??3; }
  managedMetadata() { return this.config.user!==undefined; }
  validateMetadata(state,{creation=false,source=false}={}) {
    if(state.assignee!==undefined)check(state.assignee===null||uuid(state.assignee),'invalid issue assignee');
    if(state.priority!==undefined)check(state.priority===null||(Number.isInteger(state.priority)&&state.priority>=1&&state.priority<=4),'priority must be an integer from 1 to 4');
    if(state.resources!==undefined) {
      check(Array.isArray(state.resources),'resources must be an array');
      unique(state.resources.map(resource=>resource.url),'resource URL');
      for(const resource of state.resources)check(object(resource)&&typeof resource.title==='string'&&resource.title.length>0&&absoluteHttpURL(resource.url),'invalid Resource');
    }
    if(this.managedMetadata()&&!source) {
      check(this.scope.user&&uuid(this.scope.user.id),'configured Linear user is not available');
      check(uuid(state.assignee),'managed issue requires an assignee');
      check(this.scope.users?.some(user=>user.id===state.assignee),'assignee must be an active human member of the configured team');
      check(Number.isInteger(state.priority)&&state.priority>=1&&state.priority<=4,'managed issue requires priority 1 to 4');
      check(Array.isArray(state.resources),'managed issue requires resources');
      if(creation)check(state.assignee===this.scope.user.id,'new issue must use the configured Linear user');
    }
  }
  async resources(raw) {
    if(!Array.isArray(raw.attachments))return undefined;
    const resources=[];
    for(const attachment of raw.attachments) {
      check(object(attachment),'malformed Linear attachment');
      let url=attachment.url??attachment.href;
      if(!url&&attachment.id) {
        const resolved=await this.tool('get_attachment',{id:attachment.id,format:'url'});
        url=resolved?.url??resolved?.href??resolved?.attachment?.url;
      }
      check(absoluteHttpURL(url),'Linear attachment has no absolute URL');
      const title=attachment.title??attachment.name??url;
      check(typeof title==='string'&&title.length>0,'Linear attachment has no title');
      if(!resources.some(resource=>resource.url===url))resources.push({title,url});
    }
    return resources;
  }
  async normalize(raw,{ancestors=[],depth=ancestors.length+1}={}) {
    const s=this.scope;
    check(object(raw)&&uuid(raw.uuid)&&typeof raw.id==='string'&&/^[A-Z][A-Z0-9]*-[0-9]+$/.test(raw.id),'malformed issue identity');
    check(raw.teamId===s.team.id&&raw.projectId===s.project.id,'issue team or project drift');
    check(typeof raw.title==='string'&&raw.title&&typeof raw.description==='string'&&Array.isArray(raw.labels),'malformed issue content');
    check(raw.parentId===null||uuid(raw.parentId)||publicID(raw.parentId),'malformed native parent');
    check(!ancestors.includes(raw.uuid)&&depth<=this.hierarchyMaxDepth(),'cyclic or excessive native hierarchy');
    const milestone=object(raw.projectMilestone)?raw.projectMilestone.id:raw.projectMilestone;
    check((milestone===null&&(this.milestonePolicy()==='optional'||this.recoveryMode))||(uuid(milestone)&&s.milestones.some(m=>m.id===milestone)),'missing or out-of-project milestone');
    check(STATUSES.includes(raw.status),'noncanonical issue status');
    const labels=raw.labels.map(label=>one(s.labels,l=>[l.id,l.name].includes(object(label)?label.id:label),'issue label'));
    unique(labels.map(l=>l.id),'issue label');check(labels.every(l=>!l.isGroup),'group applied as issue label');
    const parentOf=l=>l.parentId??(object(l.parent)?l.parent.id:(typeof l.parent==='string'?one(s.labels,g=>g.isGroup===true&&[g.id,g.name].includes(l.parent),'label parent group').id:undefined));
    const phase=one(labels,l=>parentOf(l)===s.phaseGroup.id,'issue Lifecycle Phase');
    const type=one(labels,l=>parentOf(l)===s.typeGroup.id,'issue work type');
    const canonicalType=one(Object.entries(s.types),([,label])=>label.id===type.id,'canonical issue type')[0];
    check(PHASES.includes(phase.name),'noncanonical phase');
    const markers=raw.description.split('\n').filter(line=>line.startsWith('CLOWDER_LINEAR_CREATION '));
    check(markers.length<=1&&markers.every(line=>/^CLOWDER_LINEAR_CREATION v1 id=[A-Za-z0-9][A-Za-z0-9._:-]{0,127} sha256=[a-f0-9]{64}$/.test(line)),'invalid creation marker');
    const description=markers.length?raw.description.slice(0,raw.description.lastIndexOf('\n\n'+markers[0])):raw.description;
    check(!markers.length||raw.description.endsWith('\n\n'+markers[0]),'creation marker position changed');
    const parent=raw.parentId===null?null:await this.readItem(raw.parentId,{ancestors:[...ancestors,raw.uuid],depth:depth+1});
    const assignee=raw.assigneeId??(object(raw.assignee)?raw.assignee.id:raw.assignee);
    const priorityValue=object(raw.priority)?raw.priority.value:raw.priority;
    const normalizedPriority=priorityValue===null||priorityValue===undefined?undefined:Number(priorityValue);
    const resources=await this.resources(raw);
    const item={id:raw.uuid,identifier:raw.id,'work-type':canonicalType,project:s.project.id,team:s.team.id,milestone:milestone??null,parent:parent?.id??null,status:raw.status,'lifecycle-phase':phase.name,summary:raw.title,description,labels:labels.map(l=>l.id).sort(),...(assignee?{assignee}:{}),...(normalizedPriority!==undefined&&normalizedPriority>=1&&normalizedPriority<=4?{priority:normalizedPriority}:{}),...(resources!==undefined?{resources}: {})};
    this.validateMetadata(item,{source:true});
    await this.validateHierarchy(item,ancestors,parent);
    return item;
  }
  async readItem(reference,{ancestors=[],depth=ancestors.length+1}={}) {
    if(!this.scope)await this.discoverScope();
    const raw=await this.tool('get_issue',{id:reference,fields:FIELDS});
    check(object(raw)&&[raw.uuid,raw.id].includes(reference),'issue resolution drift');
    return this.normalize(raw,{ancestors,depth});
  }
  async validateHierarchy(item,ancestors=[],resolvedParent=null) {
    if(['Feature','Chore'].includes(item['work-type'])) {check(item.parent===null,`${item['work-type']} must be top level`);return;}
    check(uuid(item.parent),'child requires exactly one native parent');
    const parent=resolvedParent??await this.readItem(item.parent,{ancestors:[...ancestors,item.id??'request-target'],depth:2});
    check(['Feature','Chore','Subfeature'].includes(parent['work-type']),'invalid native hierarchy parent type');
    check(item['work-type']==='Bug'||item['work-type']==='Subfeature','invalid native hierarchy child type');
    check(parent.project===item.project&&parent.team===item.team&&parent.milestone===item.milestone,'parent scope or milestone mismatch');
  }
  async searchItems(query='') {
    if(!this.scope)await this.discoverScope();
    const rows=await this.pages('list_issues',{project:this.scope.project.id,team:this.scope.team.id,query,includeArchived:true,fields:FIELDS},'issues');
    const result=[];for(const row of rows)result.push(await this.readItem(row.uuid??row.id));return result;
  }
  validateState(state,{source=false,allowHistoricalRecovery=false}={}) {
    const s=this.scope;
    check(state.project===s.project.id&&state.team===s.team.id&&(state.milestone===null&&(this.milestonePolicy()==='optional'||allowHistoricalRecovery)||s.milestones.some(m=>m.id===state.milestone)),'request scope or milestone mismatch');
    check(equal(state.labels,state.labels.toSorted()),'snapshot labels must be sorted');
    check(typeof state['work-type']==='string'&&s.types[state['work-type']],'snapshot has an unconfigured work type');
    const required=[s.types[state['work-type']].id,s.phases[state['lifecycle-phase']].id];
    check(required.every(id=>state.labels.includes(id)),'snapshot missing type or phase label');
    for(const id of state.labels) {
      const label=one(s.labels,l=>l.id===id&&!l.isGroup,'snapshot label');
      check(!Object.values(s.types).some(l=>l.id===id)||id===required[0],'snapshot has multiple type labels');
      check(!Object.values(s.phases).some(l=>l.id===id)||id===required[1],'snapshot has multiple phase labels');
      const parent=label.parentId??(object(label.parent)?label.parent.id:(typeof label.parent==='string'?one(s.labels,g=>g.isGroup===true&&[g.id,g.name].includes(label.parent),'label parent group').id:undefined));
      check(parent!==s.phaseGroup.id||id===required[1],'snapshot has invalid phase group label');
      check(parent!==s.typeGroup.id||id===required[0],'snapshot has invalid type group label');
    }
    this.validateMetadata(state,{source});
  }
  priorityDecision(request) {
    const decision=request['priority-decision']??{source:'explicit',reason:request.reason};
    check(object(decision)&&['explicit','inferred','inherited'].includes(decision.source)&&typeof decision.reason==='string'&&decision.reason.length>0,'invalid priority decision');
    return decision;
  }
  async prepareRequest(request) {
    await validateSchema('linear-mutation-request',request);
    const prepared=structuredClone(request),decision=this.priorityDecision(prepared);
    if(prepared.operation!=='create'||decision.source==='explicit')return prepared;
    const target={...prepared.target};
    if(decision.source==='inferred') {
      if(target.priority===undefined)target.priority=3;
    } else if(decision.source==='inherited') {
      check(uuid(target.parent),'inherited priority requires a native parent');
      const parent=await this.readItem(target.parent);
      check(uuid(parent.assignee)&&Number.isInteger(parent.priority),'parent has no managed assignee and priority to inherit');
      if(target.assignee===undefined)target.assignee=parent.assignee;
      else check(target.assignee===parent.assignee,'inherited assignee differs from the immediate parent');
      if(target.priority===undefined)target.priority=parent.priority;
      else check(target.priority===parent.priority,'inherited priority differs from the immediate parent');
    }
    prepared.target=target;return prepared;
  }
  async validateRequest(request,{allowHistoricalRecovery=false}={}) {
    await validateSchema('linear-mutation-request',request);
    check(allowHistoricalRecovery||this.managedMetadata(),'Linear configuration needs migration: set linear.user to an active human member before new writes');
    const {operation:op,expected:from,target:to,actor}=request;
    const decision=this.priorityDecision(request);
    check(op==='create'||decision.source!=='inherited','priority inheritance is valid only for creation');
    this.validateState(to,{allowHistoricalRecovery});await this.validateHierarchy(to);
    if(op==='transition'&&to.status==='Done')await this.validateDeliveryProof(request,to);
    check(!reservedLinearMarker(to.description)&&!reservedLinearMarker(to.summary)&&!reservedLinearMarker(request.body??''),'reserved marker in user content');
    if(op==='create') {check(to.status==='To Do','create must enter To Do');this.validateMetadata(to,{creation:true});return;}
    this.validateState(from,{source:true,allowHistoricalRecovery});await this.validateHierarchy(from);
    const allowed={edit:['summary','description','assignee','priority','resources'],relationship:['parent'],transition:['status','lifecycle-phase','labels'],comment:[]}[op];
    const changed=[...new Set([...Object.keys(from),...Object.keys(to)])].filter(k=>!equal(from[k],to[k]));
    check(changed.every(k=>allowed.includes(k)),'operation changes undeclared state');
    check(op==='comment'||changed.length>0,'mutation must change state');
    if(op==='relationship')await this.validateReparent(request['item-reference'],to.parent);
    if(op==='transition') {
      check(from.status!=='Done','Done is terminal');
      check(from.status===to.status||to.status!=='To Do','cannot return a player card to To Do');
      const expectedLabels=from.labels.filter(id=>id!==this.scope.phases[from['lifecycle-phase']].id);
      expectedLabels.push(this.scope.phases[to['lifecycle-phase']].id);
      check(equal([...new Set(expectedLabels)].sort(),to.labels),'transition must preserve all unrelated labels');
      if(from.status==='To Do'&&to.status==='Done')check(actor==='Product Manager'&&['Feature','Chore'].includes(from['work-type']),`only Product Manager closes a queued ${from['work-type']}`);
      else if(from.status==='To Do')check(actor==='Orchestrator','only Orchestrator dispatches or updates a queued phase');
      else check(actor===from.status,'actor must match source owner');
      if(to.status==='Done'&&['Feature','Chore'].includes(to['work-type']))check(actor==='Product Manager'&&from.status==='To Do'&&to['lifecycle-phase']==='Complete'&&request.closure,`${to['work-type']} closure requires Product Manager, Complete and gate evidence`);
      else if(to.status==='Done'){check(!request.closure,'closure evidence only applies to root work-item closure');check(from.status==='Reviewer'&&actor==='Reviewer'&&to['lifecycle-phase']==='Complete','only Reviewer may close a non-root card with Complete phase');}
      else check(!request.closure,'closure evidence only applies to root work-item closure');
    } else if(from.status==='To Do')check(['Orchestrator','Product Manager','Architect'].includes(actor),'actor cannot edit queued card');
    else if(from.status==='Done')check(actor==='Orchestrator','only Orchestrator administratively edits Done');
    else check(actor===from.status,'actor must match source owner');
  }
  async validateDeliveryProof(request,target) {
    const delivery=request.delivery;check(object(delivery),'transition to Done requires a verified posmerge delivery proof');const current=await this.readItem(request['item-reference']),root=await this.rootFeature(current);check(delivery.item===current.identifier,'delivery proof item does not match the transitioned issue');
    const receiptPath=await externalPath(this.repo,delivery.receipt,true),source=await readPlain(receiptPath);check(createHash('sha256').update(source).digest('hex')===delivery['receipt-sha256'],'delivery proof receipt digest mismatch');let receipt;try{receipt=JSON.parse(source);}catch{throw new Error('delivery proof receipt is not valid JSON');}
    await validateSchema('ready-for-merge-receipt',receipt);check(receipt.result==='passed'&&receipt.kind==='clowder-ready-for-merge-receipt'&&receipt['tracker-provider']==='linear'&&receipt['tracker-id']===root.identifier&&receipt['delivery-scope-digest']===delivery['scope-digest'],'delivery proof is not a passed scope-bound Ready for Merge receipt');const binding=validateDeliveryBinding(receipt['delivery-scope']);check(binding.feature===root.identifier&&binding.included.includes(delivery.item)&&!binding.deferred.includes(delivery.item)&&binding['pull-request']===receipt['pull-request']&&binding['final-pull-request-head']===receipt['final-pull-request-head'],'delivery proof does not include the transitioned item');if(!['Feature','Chore'].includes(target['work-type'])||!request.closure)await this.validateDeliveredDescendants(current,binding);check(typeof delivery['receipt-comment']==='string'&&delivery['receipt-comment'].startsWith(`${receipt['pull-request']}#issuecomment-`),'delivery proof comment is not bound to the receipt pull request');const project=YAML.parse(await readPlain(path.join(this.repo,'.clowder/project.yaml')));await verifyGitHubMergeEvidence({repo:this.repo,config:{...project,linear:this.config},receipt,source,receiptComment:delivery['receipt-comment'],runCommand:this.runCommand});
  }
  async previewMetadata(issueId, desired={}, expected) {
    check(object(desired),'metadata preview requires an object');
    const current=await this.readItem(issueId),source=stateOf(current);
    if(expected!==undefined&&expected!==null)check(equal(source,stateOf(expected)),'stale metadata preview source snapshot');
    const target={...source};
    if(desired.assignee!==undefined)target.assignee=desired.assignee;
    if(desired.priority!==undefined)target.priority=desired.priority;
    const additions=desired.resourcesToAdd??desired.resources;
    if(additions!==undefined) {
      check(Array.isArray(additions),'metadata Resources must be an array');
      const existing=source.resources??[], merged=[...existing];
      for(const resource of additions) {
        check(object(resource)&&typeof resource.title==='string'&&absoluteHttpURL(resource.url),'invalid metadata Resource');
        const prior=merged.find(candidate=>candidate.url===resource.url);
        if(prior)check(prior.title===resource.title,'Resource URL already exists with a different title');
        else merged.push(resource);
      }
      target.resources=merged;
    } else if(this.managedMetadata()||source.resources!==undefined)target.resources=source.resources??[];
    this.validateState(target);
    const changes=Object.fromEntries(['assignee','priority','resources'].filter(key=>!equal(source[key],target[key])).map(key=>[key,{from:source[key]??null,to:target[key]??null}]));
    return {version:1,issue:{id:current.id,identifier:current.identifier},expected:source,target,changes,preserved:{labels:source.labels,parent:source.parent,description:source.description,summary:source.summary},digest:requestDigest({operation:'edit',item:current.id,expected:source,target})};
  }
  previewAssignment({cards, consumerScope, sourceConfigDigest, targetAssignee, generatedAt, batchID, allowlist = []} = {}) {
    return buildAssignmentPlan({provider: 'linear', entries: cards, consumerScope, sourceConfigDigest, targetAssignee, generatedAt, batchID, allowlist});
  }
  async applyAssignment(plan, options = {}) {
    return applyLinearAssignmentPlan({adapter: this, plan, ...options});
  }
  async applyMetadata(plan, actorOrOptions, evidence, options={}) {
    check(object(plan)&&plan.version===1&&object(plan.target)&&object(plan.expected),'invalid metadata plan');
    const opts=object(actorOrOptions)?actorOrOptions:{...options,actor:actorOrOptions,evidence};
    const receiptPath=opts.receiptPath;check(typeof receiptPath==='string'&&receiptPath,'metadata application requires an external receipt path');
    const request={'schema-version':1,kind:'clowder-linear-mutation',provider:'linear','mutation-id':opts.mutationId??`metadata-${plan.issue.id}-${plan.digest.slice(0,12)}`,operation:'edit',actor:opts.actor, 'item-reference':plan.issue.id,expected:plan.expected,target:plan.target,reason:opts.reason??'Apply verified Linear metadata plan.',evidence:opts.evidence??['metadata-preview'],'next-action':opts.nextAction??'Verify the metadata receipt.',...(opts.priorityDecision?{'priority-decision':opts.priorityDecision}: {})};
    return this.mutate(request,{receiptPath});
  }
  async gitOutput(args,{optional=false,trim=true}={}) {
    try {
      const result=await this.runCommand('git',['-C',this.repo,...args],{cwd:this.repo,maxBuffer:1048576});
      check(result&&typeof result.stdout==='string','malformed git response');return trim?result.stdout.trim():result.stdout;
    } catch(error) {
      if(optional)return null;throw new Error(`git evidence verification failed: ${error.message}`);
    }
  }
  async verifyCommitEvidence(revision) {
    const requested=revision??await this.gitOutput(['rev-parse','HEAD']);
    check(commitHash(requested),'commit evidence requires a full 40-character hash');
    const resolved=await this.gitOutput(['rev-parse','--verify',`${requested}^{commit}`]);
    check(commitHash(resolved)&&resolved.toLowerCase()===requested.toLowerCase(),'commit evidence does not resolve to the requested commit');
    const message=await this.gitOutput(['show','-s','--format=%B',resolved],{trim:false}),title=message.replace(/\r/g,'').split('\n')[0];check(title,'commit evidence has no title');
    const remote=await this.gitOutput(['remote','get-url','origin'],{optional:true}),repository=remote?repositoryURL(remote):null;
    const remoteRefs=repository?await this.gitOutput(['for-each-ref','--format=%(refname)','--contains',resolved,'refs/remotes/origin'],{optional:true}):null;
    const published=Boolean(repository&&remoteRefs);
    const pending=published?null:(repository?'commit is not present in a local remote-tracking ref, publish it before applying this Resource.':remote?'origin is not a public HTTP repository URL, publish the repository before applying this Resource.':'origin is not configured, publish the repository before applying this Resource.');
    return {revision:resolved,title,url:repository?`${repository}/commit/${resolved}`:null,verified:true,published,pending};
  }
  async verifyDocumentEvidence(document) {
    check(object(document)&&typeof document.title==='string'&&document.title.trim(),'document evidence requires a title');
    const title=document.title.trim();
    if(document.url!==undefined) {
      const url=publishedURL(document.url);return {title,url:null,verified:false,published:false,pending:url?'document URLs require repository revision evidence before they can be verified.':'document URL is local or not a public HTTP URL, publish the document before applying this Resource.',resourceEligible:false};
    }
    check(typeof document.path==='string'&&document.path.trim(),'document evidence requires a repository path or URL');
    const relative=path.posix.normalize(document.path.trim());check(relative!=='.'&&!relative.startsWith('../')&&!relative.startsWith('/')&&!relative.includes('\0'),'document path must remain inside the repository');
    const absolute=path.resolve(this.repo,relative),relativeOS=path.relative(this.repo,absolute);check(relativeOS&&!relativeOS.startsWith(`..${path.sep}`)&&!path.isAbsolute(relativeOS),'document path escapes the repository');
    check(!relative.split('/').some(part=>part==='.env'||part.startsWith('.env.')),'document path cannot reference sensitive files');
    const commit=await this.verifyCommitEvidence(document.revision??null);
    const tree=await this.gitOutput(['ls-tree','-z',commit.revision,'--',relative],{trim:false}),entries=tree.split('\0').filter(Boolean);
    check(entries.length===1&&/^(100644|100755) blob [0-9a-f]{40}\t/.test(entries[0])&&entries[0].endsWith(`\t${relative}`),'document path is not a regular file in the referenced commit');
    const url=commit.url?`${commit.url.replace(`/commit/${commit.revision}`,'')}/blob/${commit.revision}/${relative.split('/').map(encodeURIComponent).join('/')}`:null;
    return {title,url,verified:Boolean(url&&commit.published),published:commit.published,pending:commit.published?null:(commit.pending??'publish the document revision before applying this Resource.'),revision:commit.revision,path:relative,resourceEligible:false};
  }
  async composeContent(description,desired,documents) {
    let result=description;
    if(Object.hasOwn(desired,'requirements'))result=upsertSection(result,'# Requirements',(desired.requirements??[]).map(value=>listLine(value)));
    if(Object.hasOwn(desired,'implementation')) {
      const preservedNonCode=Object.hasOwn(desired,'non-code-changes')||Object.hasOwn(desired,'nonCodeChanges')?null:sectionBody(result,'## Non-Code Changes');
      const body=Array.isArray(desired.implementation)?desired.implementation.flatMap(value=>String(value).split('\n').map(line=>line.trim()).filter(Boolean)):String(desired.implementation??'').trim().split('\n').map(line=>line.trim()).filter(Boolean);
      result=upsertSection(result,'# Implementation',[...(body.length?body:['- No implementation details supplied.']),...(preservedNonCode?['## Non-Code Changes',...preservedNonCode]:[])]);
    }
    const nonCode=desired['non-code-changes']??desired.nonCodeChanges;
    if(nonCode!==undefined)result=upsertSection(result,'## Non-Code Changes',plainList(nonCode));
    if(Object.hasOwn(desired,'documents')) {
      const lines=documents.filter(item=>item.published&&item.url).map(item=>`- [${item.title}](${item.url}).`);
      lines.push(...documents.filter(item=>!item.published).map(item=>`- Pending publication: ${item.title}, ${item.pending??'publish the source before applying this Resource.'}`));
      result=upsertSection(result,'# Documents',lines.length?lines:['- No documents supplied.']);
    }
    check(!reservedLinearMarker(result),'reserved marker in composed content');return result;
  }
  async validateContentRequest(request) {
    await validateSchema('linear-content-request',request);return true;
  }
  async previewContent(issueId,desired={},expected) {
    check(object(desired),'content preview requires an object');
    const current=await this.readItem(issueId),source=stateOf(current);
    if(expected!==undefined&&expected!==null)check(equal(source,stateOf(expected)),'stale content preview source snapshot');
    const documentEvidence=[];
    if(desired.documents!==undefined)for(const document of desired.documents)documentEvidence.push(await this.verifyDocumentEvidence(document));
    const commitEvidence=[];
    if(desired.commits!==undefined)for(const commit of desired.commits)if(commit.relevant!==false)commitEvidence.push(await this.verifyCommitEvidence(commit.revision));
    const additions=commitEvidence.filter(item=>item.published&&item.url).map(({title,url})=>({title,url}));
    const merged=[...(source.resources??[])];
    for(const resource of additions) {
      const existing=merged.find(candidate=>candidate.url===resource.url);
      if(existing)check(existing.title===resource.title,'Resource URL already exists with a different title');else merged.push(resource);
    }
    const target={...source,description:await this.composeContent(source.description,desired,documentEvidence),resources:merged};
    this.validateState(target);
    const evidence={documents:documentEvidence,commits:commitEvidence},pending=[...documentEvidence,...commitEvidence].filter(item=>!item.published);
    const changes={description:{from:source.description,to:target.description},resources:{from:source.resources??[],to:merged}};
    return {version:1,kind:'clowder-linear-content-plan',issue:{id:current.id,identifier:current.identifier},expected:source,target,changes,preserved:{labels:source.labels,parent:source.parent,summary:source.summary,resources:source.resources??[]},evidence,pending,digest:requestDigest({operation:'edit',item:current.id,expected:source,target})};
  }
  async validateContentPlan(plan,expected) {
    check(object(plan)&&plan.version===1&&plan.kind==='clowder-linear-content-plan'&&object(plan.issue)&&typeof plan.issue.id==='string'&&object(plan.expected)&&object(plan.target),'invalid content plan');
    if(!this.scope)await this.discoverScope();
    this.validateState(plan.expected,{source:true});this.validateState(plan.target);
    check(plan.digest===requestDigest({operation:'edit',item:plan.issue.id,expected:plan.expected,target:plan.target}),'content plan digest mismatch');
    if(expected!==undefined)check(equal(plan.expected,stateOf(expected)),'content request expected snapshot differs from plan');
    return plan;
  }
  async applyContent(plan,actorOrOptions,evidence,options={}) {
    await this.validateContentPlan(plan);
    const opts=object(actorOrOptions)?actorOrOptions:{...options,actor:actorOrOptions,evidence};
    const receiptPath=opts.receiptPath;check(typeof receiptPath==='string'&&receiptPath,'content application requires an external receipt path');
    const pending=(plan.pending??[]).map(item=>`pending-publication:${item.title}:${item.pending??'publish source before applying Resource'}`);
    const request={'schema-version':1,kind:'clowder-linear-mutation',provider:'linear','mutation-id':opts.mutationId??`content-${plan.issue.id}-${plan.digest.slice(0,12)}`,operation:'edit',actor:opts.actor,'item-reference':plan.issue.id,expected:plan.expected,target:plan.target,reason:opts.reason??'Apply verified Use Linear content plan.',evidence:[...(opts.evidence??['content-preview']),...pending],'next-action':opts.nextAction??'Verify the content and Resource receipt.'};
    return this.mutate(request,{receiptPath});
  }
  async mutate(request,{receiptPath}={}) {
    // Validate paths before any external calls or writes.
    const receipt=await prepareReceipt(this.repo,receiptPath);
    const runtime=await runtimeDirectory(this.repo);
    const journalPath=path.join(runtime,createHash('sha256').update(object(request)?(request['mutation-id']??''):'').digest('hex')+'.json');
    const journal=await readJournal(journalPath);
    await this.discoverScope();
    const prepared=await this.prepareRequest(request);
    await this.validateRequest(prepared,{allowHistoricalRecovery:Boolean(journal?.issue)});
    if(journal)check(journal.digest===requestDigest(prepared),'mutation ID reused with conflicting digest');
    const lock=path.join(runtime,'lock');
    try {await fs.mkdir(lock,{mode:0o700});}catch {throw new Error('Linear mutation lock exists, reconcile the interrupted process before retry');}
    this.recoveryMode=Boolean(journal?.issue);
    try {return await this.apply(prepared,receipt,runtime);}finally {this.recoveryMode=false;await fs.rmdir(lock);}
  }
  async apply(r,receiptPath,runtime) {
    const digest=requestDigest(r), journalPath=path.join(runtime,createHash('sha256').update(r['mutation-id']).digest('hex')+'.json');
    let journal=await readJournal(journalPath),prior=Boolean(journal);
    if(journal)check(journal.digest===digest,'mutation ID reused with conflicting digest');
    else {journal={digest,attempted:false,issue:null};await durableJSON(journalPath,journal,true);}
    const creation=`CLOWDER_LINEAR_CREATION v1 id=${r['mutation-id']} sha256=${digest}`;
    let item;
    if(r.operation==='create') {
      // Always search the complete project, even when a journal already knows the UUID.
      const rows=await this.pages('list_issues',{project:this.scope.project.id,team:this.scope.team.id,query:`CLOWDER_LINEAR_CREATION v1 id=${r['mutation-id']} `,includeArchived:true,fields:FIELDS},'issues');
      const prefix=`CLOWDER_LINEAR_CREATION v1 id=${r['mutation-id']} `;
      const matches=[];
      for(const row of rows) {
        const raw=await this.tool('get_issue',{id:row.uuid??row.id,fields:FIELDS});
        check(typeof raw.description==='string','malformed creation search result');
        const markers=raw.description.split('\n').filter(line=>line.startsWith(prefix));
        for(const marker of markers)check(marker===creation,'creation ID has conflicting digest');
        if(markers.length) {check(markers.length===1,'duplicate creation marker');matches.push(await this.normalize(raw));}
      }
      check(matches.length<=1,'duplicate creation markers require reconciliation');
      if(journal.issue) {
        item=await this.readItem(journal.issue);
        const raw=await this.tool('get_issue',{id:item.id,fields:FIELDS});
        check(raw.description.endsWith('\n\n'+creation),'journal issue lost creation marker');
        check(!matches.length||matches[0].id===item.id,'creation journal/search disagreement');
      } else if(matches.length) {item=matches[0];journal.issue=item.id;await durableJSON(journalPath,journal);}
      else {
        check(!journal.attempted,'ambiguous create is not indexed, retry later, never create again');
        const target=r.target;
        for(const id of target.labels)activeLabel(this.scope.labels.find(l=>l.id===id),'new issue label');
        journal.attempted=true;await durableJSON(journalPath,journal);
        const result=await this.saveIssue({title:target.summary,description:target.description+'\n\n'+creation,team:target.team,project:target.project,milestone:target.milestone,parentId:target.parent,state:this.scope.statuses['To Do'].id,addLabels:target.labels,...(target.assignee?{assignee:target.assignee}:{}),...(target.priority?{priority:target.priority}:{}),...(target.resources?.length?{links:target.resources}: {})});
        const identity=result.uuid??result.id;check(typeof identity==='string','create reply missing issue identity');
        // Persist the identity before a fallible verification read.
        journal.issue=identity;await durableJSON(journalPath,journal);
        item=await this.readItem(identity);
      }
      check(equal(stateOf(item),r.target),'created issue differs from exact target');
    } else {
      item=await this.readItem(r['item-reference']);
      if(journal.issue)check(journal.issue===item.id,'mutation item identity drift');
      else {journal.issue=item.id;await durableJSON(journalPath,journal);}
    }
    const bodies=recordBodies(r,digest), records=await this.records(item.id,r['mutation-id'],bodies);
    let mode=records.completion?'replayed':(prior||records.intent?'recovered':'applied');
    if(records.completion)check(records.intent,'completion without intent');
    if(r.operation!=='create') {
      if(!records.intent)check(equal(stateOf(item),r.expected),'stale source snapshot');
      else check(compatible(stateOf(item),r.expected,r.target),'state drift after intent');
    }
    if(records.completion)check(equal(stateOf(item),r.target),'completed mutation target drift');
    if(r.closure)await this.validateClosure(item,r);
    if(!records.intent) {
      await this.saveComment({issueId:item.id,body:bodies.intent});
      const verified=await this.records(item.id,r['mutation-id'],bodies);check(verified.intent&&!verified.completion,'intent did not verify');
    }
    if(!records.completion) {
      item=await this.readItem(item.id);
      if(r.operation!=='create')check(compatible(stateOf(item),r.expected,r.target),'source changed after intent');
      else check(equal(stateOf(item),r.target),'created issue changed after intent');
      if(r.operation!=='comment'&&r.operation!=='create'&&!equal(stateOf(item),r.target))item=await this.writeTarget(item,r);
      if(r.operation==='comment') {
        const commentBody=`CLOWDER_LINEAR_COMMENT v1 id=${r['mutation-id']} sha256=${digest}\n${r.body}`;
        let comments=await this.comments(item.id);
        const matches=comments.filter(c=>c.body.startsWith(`CLOWDER_LINEAR_COMMENT v1 id=${r['mutation-id']} `));
        check(matches.length<=1&&matches.every(c=>c.body===commentBody),'conflicting or duplicate user comment');
        if(!matches.length)await this.saveComment({issueId:item.id,body:commentBody});
        comments=await this.comments(item.id);check(comments.filter(c=>c.body===commentBody).length===1,'user comment did not verify');
      }
      item=await this.readItem(item.id);check(equal(stateOf(item),r.target),'target snapshot verification failed');
      await this.saveComment({issueId:item.id,body:bodies.completion});
    }
    const finalRecords=await this.records(item.id,r['mutation-id'],bodies);
    check(finalRecords.intent&&finalRecords.completion,'durable completion did not verify');
    item=await this.readItem(item.id);check(equal(stateOf(item),r.target),'target changed during completion');
    if(r.operation==='comment') {
      const comments=await this.comments(item.id),prefix=`CLOWDER_LINEAR_COMMENT v1 id=${r['mutation-id']} `;
      const matches=comments.filter(c=>c.body.startsWith(prefix));
      check(matches.length===1&&matches[0].body===`CLOWDER_LINEAR_COMMENT v1 id=${r['mutation-id']} sha256=${digest}\n${r.body}`,'completed user comment drift');
    }
    const receipt={'schema-version':1,kind:'clowder-linear-mutation-receipt',provider:'linear',result:'passed','mutation-id':r['mutation-id'],'request-digest':digest,operation:r.operation,actor:r.actor,item:{id:item.id,identifier:item.identifier},source:r.expected?redactState(r.expected):null,target:redactState(r.target),reason:r.reason,evidence:r.evidence,'next-action':r['next-action'],...(Object.hasOwn(r,'priority-decision')?{'priority-decision':r['priority-decision']}:{}),records:{intent:finalRecords.intent.id,completion:finalRecords.completion.id},mode,'generated-at':new Date().toISOString()};
    await validateSchema('linear-mutation-receipt',receipt);await publishReceipt(receiptPath,receipt);return receipt;
  }
  async saveIssue(args) {
    const result=await this.tool('save_issue',args);
    check(object(result)&&typeof result.id==='string'&&result.id&&(result.uuid===undefined||uuid(result.uuid)),'malformed save_issue identity');
    if(args.id)check([result.id,result.uuid].includes(args.id),'save_issue identity drift');
    return result;
  }
  async saveComment(args) {
    const result=await this.tool('save_comment',args);
    check(object(result)&&uuid(result.id)&&(result.body===undefined||result.body===args.body),'malformed save_comment identity or content');
    return result;
  }
  async comments(issueId) {
    const comments=await this.pages('list_comments',{issueId},'comments');
    for(const c of comments)check(uuid(c.id)&&typeof c.body==='string','malformed comment');return comments;
  }
  async records(issueId,mutationId,bodies) {
    const comments=await this.comments(issueId),result={};
    for(const kind of ['intent','completion']) {
      const prefix=`CLOWDER_LINEAR_MUTATION_${kind.toUpperCase()} v1 id=${mutationId} `;
      const matching=comments.filter(c=>c.body.split('\n').some(line=>line.startsWith(prefix)));
      check(matching.length<=1&&matching.every(c=>c.body===bodies[kind]),`duplicate or conflicting durable ${kind}`);
      result[kind]=matching[0]??null;
    }
    return result;
  }
  async writeTarget(item,r) {
    const to=r.target,args={id:item.id};
    if(r.operation==='edit') {
      const raw=await this.tool('get_issue',{id:item.id,fields:FIELDS});
      check(equal(stateOf(await this.normalize(raw)),stateOf(item)),'content changed before edit');
      const marker=raw.description.split('\n').find(l=>l.startsWith('CLOWDER_LINEAR_CREATION '));
      args.title=to.summary;args.description=to.description+(marker?'\n\n'+marker:'');
      if(to.assignee!==undefined&&!equal(to.assignee,item.assignee))args.assignee=to.assignee;
      if(to.priority!==undefined&&!equal(to.priority,item.priority))args.priority=to.priority;
      if(to.resources!==undefined) {
        const current=item.resources??[], currentByURL=new Map(current.map(resource=>[resource.url,resource]));
        for(const resource of current) {
          const desired=to.resources.find(candidate=>candidate.url===resource.url);
          check(desired&&desired.title===resource.title,'Resources cannot be removed or retitled by an additive metadata edit');
        }
        const links=to.resources.filter(resource=>!currentByURL.has(resource.url));
        if(links.length)args.links=links;
      }
    } else if(r.operation==='relationship')args.parentId=to.parent;
    else {
      args.state=this.scope.statuses[to.status].id;
      args.addLabels=to.labels.filter(id=>!item.labels.includes(id));
      args.removeLabels=item.labels.filter(id=>!to.labels.includes(id));
    }
    await this.saveIssue(args);
    const after=await this.readItem(item.id);check(equal(stateOf(after),to),'partial provider write, retry identical request');return after;
  }
  descendantMetadata(raw,parent) {
    check(object(raw)&&uuid(raw.uuid)&&publicID(raw.id),'malformed native descendant identity');
    check([parent.id,parent.identifier].includes(raw.parentId),'native descendant parent drift');
    const milestone=object(raw.projectMilestone)?raw.projectMilestone.id:raw.projectMilestone;
    return {id:raw.uuid,identifier:raw.id,team:raw.teamId,project:raw.projectId,milestone,parent:parent.id};
  }
  async closureChildren(parent,seen) {
    // The native relation is authoritative. Scope filters could hide invalid children.
    const rows=await this.pages('list_issues',{parentId:parent.id,includeArchived:true,fields:DESCENDANT_FIELDS},'issues');
    const children=[];
    for(const row of rows) {
      const listed=this.descendantMetadata(row,parent);
      check(!seen.has(listed.id),'duplicate or cyclic native descendant');seen.add(listed.id);
      const current=this.descendantMetadata(await this.tool('get_issue',{id:listed.id,fields:DESCENDANT_FIELDS}),parent);
      check(equal(listed,current),'native descendant identity or scope changed during enumeration');
      check(current.project===this.scope.project.id&&current.team===this.scope.team.id,'native descendant team or project drift');
      check(current.milestone===parent.milestone,'native descendant milestone mismatch');
      children.push(current);
    }
    return children;
  }
  async closureItem(child) {
    const item=await this.readItem(child.id);
    const current={id:item.id,identifier:item.identifier,team:item.team,project:item.project,milestone:item.milestone,parent:item.parent};
    check(equal(current,child),'native descendant identity or relationship changed after enumeration');return item;
  }
  async hierarchyDepth(item) {
    let current=item,depth=1;const seen=new Set([item.id]);
    while(current.parent) {
      check(!seen.has(current.parent),'native reparent would create a cycle');
      current=await this.readItem(current.parent,{ancestors:[...seen],depth:depth+1});
      check(!seen.has(current.id),'native reparent would create a cycle');seen.add(current.id);depth++;
    }
    return depth;
  }
  async validateSubtree(parent,seen,baseDepth=0,depth=1) {
    check(baseDepth+depth<=this.hierarchyMaxDepth(),'native reparent would exceed hierarchy max-depth');
    const children=await this.closureChildren(parent,seen);
    for(const child of children)await this.validateSubtree(await this.closureItem(child),seen,baseDepth,depth+1);
  }
  async validateReparent(reference,targetParent) {
    const item=await this.readItem(reference),seen=new Set([item.id]);
    const parentDepth=targetParent?await this.hierarchyDepth(await this.readItem(targetParent)):0;
    await this.validateSubtree(item,seen,parentDepth);
    check(!seen.has(targetParent),'native reparent would create a cycle');
  }
  async validateDeliveredDescendants(item,binding) {
    const included=new Set(binding.included),deferred=new Set(binding.deferred),seen=new Set([item.id]);
    const visit=async parent=>{
      const children=await this.closureChildren(parent,seen);
      if(parent['work-type']==='Bug')check(children.length===0,'Bug cannot have decomposition children');
      for(const child of children){
        const current=await this.closureItem(child);
        check(!deferred.has(current.identifier),`delivery proof defers native descendant ${current.identifier} of ${item.identifier}`);
        check(included.has(current.identifier),`delivery proof omits native descendant ${current.identifier} of ${item.identifier}`);
        check(current.status==='Done'&&current['lifecycle-phase']==='Complete',`unfinished or invalid native descendant ${current.identifier}`);
        await visit(current);
      }
    };
    await visit(item);
  }
  async rootFeature(item) {
    let current=item;
    while(current.parent)current=await this.readItem(current.parent);
    check(['Feature','Chore'].includes(current['work-type'])&&current.parent===null,'delivery proof item is not under a native Feature or Chore root');
    return current;
  }
  async validateClosure(item,r) {
    const seen=new Set([item.id]);
    const visit=async parent=>{
      const children=await this.closureChildren(parent,seen);
      if(parent['work-type']==='Bug') { check(children.length===0,'Bug cannot have decomposition children'); return; }
      for(const child of children) {
        const current=await this.closureItem(child);
        check(current.parent===parent.id&&['Subfeature','Bug'].includes(current['work-type']),'invalid native child type or parent');
        check(current.status==='Done'&&current['lifecycle-phase']==='Complete','unfinished or invalid native descendant');
        await visit(current);
      }
    };
    await visit(item);
    await this.verifyClosure({repo:this.repo,item,closure:r.closure,runCommand:this.runCommand});
  }

}

export async function verifyFeatureClosure({repo,item,closure,runCommand=run}) {
  const receiptPath=await externalPath(repo,closure.receipt,true),source=await readPlain(receiptPath);
  check(createHash('sha256').update(source).digest('hex')===closure.sha256,'closure receipt digest mismatch');
  let receipt;try {receipt=JSON.parse(source);}catch {throw new Error('invalid closure receipt JSON');}
  check(receipt['schema-version']===1&&receipt.kind==='clowder-ready-for-merge-receipt'&&receipt.result==='passed','Feature closure requires passed Ready for Merge receipt');
  const requiredReceiptKeys=['schema-version','kind','result','generated-at','repository','tracker-provider','tracker-id','pull-request','review-evidence','reviewed-code-head','final-pull-request-head','attestation-revision','required-checks'];
  const optionalReceiptKeys=['delivery-scope','delivery-scope-digest'];
  check(requiredReceiptKeys.every(key=>Object.hasOwn(receipt,key))&&Object.keys(receipt).every(key=>requiredReceiptKeys.includes(key)||optionalReceiptKeys.includes(key))&&['clowder-attestation','github-approval'].includes(receipt['review-evidence']),'invalid neutral gate receipt shape');
  check(receipt['tracker-provider']==='linear'&&receipt['tracker-id']===item.identifier&&!Object.hasOwn(receipt,'jira-feature')&&receipt['pull-request']===closure['pull-request'],'closure receipt item or pull request mismatch');
  check(typeof receipt['final-pull-request-head']==='string'&&/^[a-f0-9]{40}$/.test(receipt['final-pull-request-head'])&&typeof receipt['reviewed-code-head']==='string'&&/^[a-f0-9]{40}$/.test(receipt['reviewed-code-head'])&&typeof receipt['attestation-revision']==='string'&&/^[a-f0-9]{64}$/.test(receipt['attestation-revision']),'closure receipt missing verified revision evidence');
  check(Array.isArray(receipt['required-checks'])&&receipt['required-checks'].length>0&&receipt['required-checks'].every(c=>typeof c.name==='string'&&c.result==='passed'),'closure receipt contains failed checks');
  const config=YAML.parse(await readPlain(path.join(repo,'.clowder/project.yaml')));
  check(config.github?.repository&&closure['pull-request'].startsWith(`https://github.com/${config.github.repository}/pull/`),'closure pull request repository mismatch');
  const required=config.quality?.['required-checks'];
  check(Array.isArray(required)&&required.every(name=>receipt['required-checks'].some(c=>c.name===name&&c.result==='passed')),'closure receipt missing configured checks');
  let pr;try {pr=JSON.parse((await runCommand('gh',['pr','view',closure['pull-request'],'--json','state,headRefOid,mergedAt,reviewDecision'],{cwd:repo,maxBuffer:1048576})).stdout);}catch {throw new Error('could not verify merged pull request');}
  check(pr.state==='MERGED'&&typeof pr.mergedAt==='string'&&pr.mergedAt&&pr.headRefOid===receipt['final-pull-request-head'],'Feature pull request must be merged at the verified final head');
  check(receipt.repository===config.github.repository&&receipt['review-evidence']===config.github['review-evidence'],'closure receipt repository or review policy drift');
  if(receipt['delivery-scope']!==undefined) {
    const delivery=receipt['delivery-scope'];
    check(typeof receipt['delivery-scope-digest']==='string'&&/^[a-f0-9]{64}$/.test(receipt['delivery-scope-digest']),'closure receipt delivery scope digest is invalid');
    check(object(delivery)&&delivery.mode==='complete'&&delivery.feature===item.identifier&&Array.isArray(delivery.included)&&delivery.included.includes(item.identifier)&&Array.isArray(delivery.deferred)&&delivery.deferred.length===0&&delivery['pull-request']===closure['pull-request']&&delivery['final-pull-request-head']===receipt['final-pull-request-head'],'closure receipt delivery scope is not bound to the merged Feature');
  }
  check(pr.reviewDecision!=='CHANGES_REQUESTED'&&(config.github['review-evidence']!=='github-approval'||pr.reviewDecision==='APPROVED'),'closure review policy is not satisfied');
  const commentMatch=/^https:\/\/github\.com\/([^/]+\/[^/]+)\/pull\/([0-9]+)#issuecomment-([0-9]+)$/.exec(closure['receipt-comment']);
  check(commentMatch&&commentMatch[1]===config.github.repository&&closure['receipt-comment'].split('#')[0]===closure['pull-request'],'invalid receipt comment URL');
  let published;try {published=JSON.parse((await runCommand('gh',['api',`repos/${config.github.repository}/issues/comments/${commentMatch[3]}`],{cwd:repo,maxBuffer:1048576})).stdout);}catch {throw new Error('could not verify published gate receipt');}
  check(published.html_url===closure['receipt-comment']&&published.issue_url===`https://api.github.com/repos/${config.github.repository}/issues/${commentMatch[2]}`&&published.body===source,'published Ready for Merge receipt differs from exact local receipt');
  const generated=Date.parse(receipt['generated-at']),created=Date.parse(published.created_at),updated=Date.parse(published.updated_at),merged=Date.parse(pr.mergedAt);
  check([generated,created,updated,merged].every(Number.isFinite)&&generated<=created&&created<=updated&&updated<=merged,'gate receipt must be generated and published unchanged before merge');

}

function stateOf({id:_id,identifier:_identifier,...state}) {return state;}
function compatible(actual,from,to) {return Object.keys(from).every(k=>equal(actual[k],from[k])||equal(actual[k],to[k]));}
function redactState(state) {
  const {summary,description,...rest}=state;
  return {...rest,'summary-sha256':createHash('sha256').update(summary).digest('hex'),'description-sha256':createHash('sha256').update(description).digest('hex')};
}
function recordBodies(r,digest) {
  const data={operation:r.operation,actor:r.actor,source:r.expected?redactState(r.expected):null,target:redactState(r.target),reason:r.reason,evidence:r.evidence,'next-action':r['next-action']};
  if(Object.hasOwn(r,'priority-decision'))data['priority-decision']=r['priority-decision'];
  const source=canonical(data);
  return Object.fromEntries(['intent','completion'].map(kind=>[kind,`CLOWDER_LINEAR_MUTATION_${kind.toUpperCase()} v1 id=${r['mutation-id']} sha256=${digest}\n${source}`]));
}
const validators=new Map();
async function validateSchema(name,value) {
  if(!validators.has(name)) {
    const source=JSON.parse(await fs.readFile(new URL(`../schemas/${name}.schema.json`,import.meta.url),'utf8'));
    validators.set(name,new Ajv2020({strict:true,allErrors:true}).compile(source));
  }
  check(validators.get(name)(value),`${name} schema validation failed`);
}
function within(file,root) {const relative=path.relative(root,file);return relative===''||(!relative.startsWith('..'+path.sep)&&relative!=='..'&&!path.isAbsolute(relative));}
function forbidSensitive(file) {check(!path.resolve(file).split(path.sep).some(part=>part==='.env'||part.startsWith('.env.')),'sensitive file paths are forbidden');}
async function externalPath(repo,file,existing) {
  check(typeof file==='string'&&file,'external file path required');forbidSensitive(file);
  const absolute=path.resolve(file),parent=await fs.realpath(path.dirname(absolute)),resolved=path.join(parent,path.basename(absolute));
  check(!within(resolved,await fs.realpath(repo)),'request and receipt paths must be outside the product repository');
  let stat;try {stat=await fs.lstat(resolved);}catch(e){if(e.code!=='ENOENT')throw e;}
  if(existing)check(stat?.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1,'request must be a regular non-symbolic file');
  else check(!stat,'receipt path already exists');
  return resolved;
}
async function readPlain(file) {
  forbidSensitive(file);
  const handle=await fs.open(file,constants.O_RDONLY|constants.O_NOFOLLOW);
  try {
    const stat=await handle.stat();check(stat.isFile()&&stat.nlink===1&&stat.size<=1048576,'unsafe or oversized input file');
    return await handle.readFile('utf8');
  }finally {await handle.close();}
}
async function runtimeDirectory(repo) {
  repo=await fs.realpath(repo);
  const relative='.clowder/runtime/linear-creation';
  const ignored=await run('git',['-C',repo,'check-ignore','--no-index','--',relative+'/probe.json']).then(()=>true,()=>false);
  check(ignored,'Linear runtime journal must be Git ignored before mutations');
  let current=repo;
  for(const part of relative.split('/')) {
    current=path.join(current,part);
    try {await fs.mkdir(current,{mode:0o700});}catch(e){if(e.code!=='EEXIST')throw e;}
    const stat=await fs.lstat(current);check(stat.isDirectory()&&!stat.isSymbolicLink(),'runtime journal path must not contain symbolic links');
  }
  return current;
}
async function syncDirectory(directory) {
  const handle=await fs.open(directory,constants.O_RDONLY);try {await handle.sync();}finally {await handle.close();}
}
async function durableJSON(file,value,exclusive=false) {
  if(exclusive) {
    const handle=await fs.open(file,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
    try {await handle.writeFile(JSON.stringify(value)+'\n');await handle.sync();}finally {await handle.close();}
  } else {
    const stat=await fs.lstat(file);check(stat.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1,'unsafe journal file');
    const temporary=file+`.${process.pid}.tmp`;
    const handle=await fs.open(temporary,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
    try {await handle.writeFile(JSON.stringify(value)+'\n');await handle.sync();}finally {await handle.close();}
    await fs.rename(temporary,file);
  }
  await syncDirectory(path.dirname(file));
}
async function readJournal(file) {
  let text;try {text=await readPlain(file);}catch(e){if(e.code==='ENOENT')return null;throw e;}
  let value;try {value=JSON.parse(text);}catch {throw new Error('malformed mutation journal');}
  check(object(value)&&equal(Object.keys(value).sort(),['attempted','digest','issue'])&&/^[a-f0-9]{64}$/.test(value.digest)&&typeof value.attempted==='boolean'&&(value.issue===null||typeof value.issue==='string'),'invalid mutation journal');return value;
}

async function main(signal) {
  const args=process.argv.slice(2),values={};
  for(let i=0;i<args.length;i++) {
    const key=args[i];
    check(['--repo','--request','--receipt','--read','--search','--discover'].includes(key)&&!Object.hasOwn(values,key),'invalid adapter arguments');
    if(key==='--discover')values[key]=true;
    else {check(args[i+1]!==undefined,'adapter argument value missing');values[key]=args[++i];}
  }
  check(['--request','--read','--search','--discover'].filter(k=>Object.hasOwn(values,k)).length===1,'select exactly one adapter operation');
  const repo=await fs.realpath(values['--repo']??process.cwd());
  const configPath=path.join(repo,'.clowder/project.yaml');
  const config=YAML.parse(await readPlain(configPath));
  check(config?.tracker?.provider==='linear'&&!config.jira&&config.linear?.integration==='mcp','repository must select only Linear with integration mcp');
  const adapter=new LinearAdapter({repo,config:config.linear,signal});
  if(values['--discover']) {
    const s=await adapter.discoverScope();
    process.stdout.write(JSON.stringify({ok:true,provider:'linear',project:{id:s.project.id,name:s.project.name},team:{id:s.team.id,key:s.team.key},statuses:s.statuses,phases:s.phases,types:s.types,milestones:s.milestones})+'\n');return;
  }
  if(values['--read']) {process.stdout.write(JSON.stringify(await adapter.readItem(values['--read']))+'\n');return;}
  if(values['--search']!==undefined) {process.stdout.write(JSON.stringify(await adapter.searchItems(values['--search']))+'\n');return;}
  const file=await externalPath(repo,values['--request'],true);
  let request;try {request=JSON.parse(await readPlain(file));}catch {throw new Error('invalid mutation request JSON');}
  const receipt=await adapter.mutate(request,{receiptPath:values['--receipt']});
  process.stdout.write(JSON.stringify({ok:true,provider:'linear',item:receipt.item,'mutation-id':receipt['mutation-id'],digest:receipt['request-digest'].slice(0,12),mode:receipt.mode,receipt:values['--receipt']})+'\n');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  const controller=new AbortController(),interrupt=()=>controller.abort();
  process.on('SIGINT',interrupt);process.on('SIGTERM',interrupt);
  try {await main(controller.signal);}catch(error) {process.stderr.write(`clowder: Linear adapter: ${error.message}\n`);process.exitCode=1;}
  finally {process.removeListener('SIGINT',interrupt);process.removeListener('SIGTERM',interrupt);}
}

// Shared transaction primitives keep issue and native planning writes under the
// same path safeguards, digest rules, journal directory and exclusive lock.
export {externalPath,readPlain,runtimeDirectory,durableJSON,validateSchema,canonical};
