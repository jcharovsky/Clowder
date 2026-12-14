import {prepareReceipt,publishReceipt} from './linear-receipt.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {LinearAdapter,requestDigest,externalPath,readPlain,runtimeDirectory,durableJSON,validateSchema,canonical,reservedLinearMarker} from './linear-adapter.mjs';
const check=(ok,message)=>{if(!ok)throw Error(message);};
const hash=s=>createHash('sha256').update(s).digest('hex');
const equal=(a,b)=>canonical(a)===canonical(b);
const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const LOG='\n\nCLOWDER_LINEAR_PLANNING_LOG v1\n';
const redact=({name,description,...rest})=>({...rest,'name-sha256':hash(name),'description-sha256':hash(description)});
const snapshot=({id:_id,...state})=>state;
function decode(raw,scope){
 check(raw&&uuid(raw.id)&&typeof raw.name==='string'&&raw.name&&typeof(raw.description??'')==='string','malformed milestone response');
 const [description,trail,...extra]=(raw.description??'').split(LOG);check(!extra.length,'duplicate planning log');let records=[];
 if(trail!==undefined){try{records=trail.split('\n').map(line=>JSON.parse(line));}catch{throw Error('malformed planning log');}}
 check(!reservedLinearMarker(description)&&records.every(r=>r&&['intent','completion'].includes(r.kind)&&typeof r.id==='string'&&/^[a-f0-9]{64}$/.test(r.digest)),'invalid planning evidence');
 return {state:{id:raw.id,project:scope.project.id,team:scope.team.id,name:raw.name,description},records};
}
function content(description,records){return description+LOG+records.map(canonical).join('\n');}
function findRecords(records,r,digest){
 const matches=records.filter(record=>record.id===r['mutation-id']);
 check(matches.every(record=>record.digest===digest),'planning mutation ID has conflicting digest');
 const wanted=kind=>({kind,id:r['mutation-id'],digest,actor:r.actor,source:r.expected?redact(r.expected):null,target:redact(r.target),reason:r.reason,evidence:r.evidence,'next-action':r['next-action']});
 const found={};for(const kind of ['intent','completion']){const rows=matches.filter(row=>row.kind===kind);check(rows.length<=1&&rows.every(row=>equal(row,wanted(kind))),'duplicate or conflicting planning record');found[kind]=rows[0]??null;}
 check(!found.completion||found.intent,'planning completion without intent');return {...found,wanted};
}
export class LinearPlanningAdapter extends LinearAdapter {
 async catalog(){const raw=await this.tool('list_milestones',{project:this.scope.project.id});check(!raw.hasNextPage,'unpageable milestone metadata');const rows=Array.isArray(raw)?raw:raw.milestones;check(Array.isArray(rows)&&rows.every(m=>uuid(m.id))&&new Set(rows.map(m=>m.id)).size===rows.length,'malformed or duplicate scoped milestone');return rows;}
 async load(reference){const rows=await this.catalog();check(rows.some(m=>m.id===reference),'milestone outside configured project');const raw=await this.tool('get_milestone',{project:this.scope.project.id,query:reference});check(raw.id===reference,'milestone identity drift');return decode(raw,this.scope);}
 async readMilestone(reference){if(!this.scope)await this.discoverScope();return (await this.load(reference)).state;}
 async mutate(r,{receiptPath}={}){
  const receipt=await prepareReceipt(this.repo,receiptPath);await validateSchema('linear-planning-request',r);await this.discoverScope();check(this.config.user!==undefined,'Linear configuration needs migration: set linear.user to an active human member before new writes');
  check(r.target.project===this.scope.project.id&&r.target.team===this.scope.team.id&&(!r.expected||(r.expected.project===r.target.project&&r.expected.team===r.target.team)),'planning scope mismatch');
  for(const state of [r.expected,r.target].filter(Boolean)){
   check(!reservedLinearMarker(state.name)&&!reservedLinearMarker(state.description),'reserved planning marker in user content');
  }
  const runtime=await runtimeDirectory(this.repo),lock=path.join(runtime,'lock');try{await fs.mkdir(lock,{mode:0o700});}catch{throw Error('Linear mutation lock exists, reconcile the interrupted process before retry');}
  try{return await this.applyPlanning(r,receipt,runtime);}finally{await fs.rmdir(lock);}
 }
 async applyPlanning(r,receipt,runtime){
  const digest=requestDigest(r),file=path.join(runtime,hash(r['mutation-id'])+'.json');let journal=null;
  try{journal=JSON.parse(await readPlain(file));}catch(e){if(e.code!=='ENOENT')throw e;}
  const prior=Boolean(journal);
  if(journal)check(equal(Object.keys(journal).sort(),['attempted','digest','issue'])&&journal.digest===digest&&typeof journal.attempted==='boolean'&&(journal.issue===null||uuid(journal.issue)),'mutation ID reused with conflicting digest or invalid journal');
  else{journal={digest,attempted:false,issue:null};await durableJSON(file,journal,true);}
  let loaded;
  if(r.operation==='create'){
   const matches=[];for(const row of await this.catalog()){
    const value=await this.load(row.id);if(value.records.some(record=>record.id===r['mutation-id'])){findRecords(value.records,r,digest);matches.push(value);}
   }
   check(matches.length<=1,'duplicate planning creation markers require reconciliation');
   if(journal.issue){loaded=await this.load(journal.issue);check(loaded.records.some(x=>x.id===r['mutation-id'])&&(!matches.length||matches[0].state.id===journal.issue),'planning journal/marker drift');}
   else if(matches.length){loaded=matches[0];journal.issue=loaded.state.id;await durableJSON(file,journal);}
   else{
    check(!journal.attempted,'ambiguous create is not indexed, retry later, never create again');journal.attempted=true;await durableJSON(file,journal);
    const record=findRecords([],r,digest).wanted('intent');
    const created=await this.tool('save_milestone',{project:r.target.project,name:r.target.name,description:content(r.target.description,[record])});
    check(uuid(created.id),'milestone creation reply missing identity');journal.issue=created.id;await durableJSON(file,journal);loaded=await this.load(created.id);
   }
  }else{
   loaded=await this.load(r['item-reference']);check(!journal.issue||journal.issue===loaded.state.id,'planning journal identity drift');journal.issue=loaded.state.id;await durableJSON(file,journal);
  }
  let records=findRecords(loaded.records,r,digest);const mode=records.completion?'replayed':prior?'recovered':'applied';
  if(!records.intent&&r.expected)check(equal(snapshot(loaded.state),r.expected),'stale planning source');
  if(records.completion)check(equal(snapshot(loaded.state),r.target),'completed planning target drift');
  if(!records.intent){
   await this.save(loaded.state.id,{description:content(loaded.state.description,[...loaded.records,records.wanted('intent')])});loaded=await this.load(loaded.state.id);records=findRecords(loaded.records,r,digest);check(records.intent&&!records.completion,'planning intent did not verify');
  }
  if(!records.completion){
   const actual=snapshot(loaded.state);check(Object.keys(r.target).every(k=>equal(actual[k],r.target[k])||(r.expected&&equal(actual[k],r.expected[k]))),'planning state drift after intent');
   if(!equal(actual,r.target)){await this.save(loaded.state.id,{name:r.target.name,description:content(r.target.description,loaded.records)});loaded=await this.load(loaded.state.id);}
   check(equal(snapshot(loaded.state),r.target),'planning target did not verify');records=findRecords(loaded.records,r,digest);check(records.intent,'planning intent lost');
   await this.save(loaded.state.id,{description:content(r.target.description,[...loaded.records,records.wanted('completion')])});
  }
  loaded=await this.load(loaded.state.id);records=findRecords(loaded.records,r,digest);check(records.intent&&records.completion&&equal(snapshot(loaded.state),r.target),'planning completion did not verify');
  const result={'schema-version':1,kind:'clowder-linear-planning-receipt',provider:'linear',result:'passed','mutation-id':r['mutation-id'],'request-digest':digest,operation:r.operation,actor:r.actor,'work-type':'Epic',parent:r.target.project,'lifecycle-phase':null,status:null,scope:{project:r.target.project,team:r.target.team},item:{id:loaded.state.id},source:r.expected?redact(r.expected):null,target:redact(r.target),reason:r.reason,evidence:r.evidence,'next-action':r['next-action'],records:{intent:hash(canonical(records.intent)),completion:hash(canonical(records.completion))},mode,'generated-at':new Date().toISOString()};
  await validateSchema('linear-planning-receipt',result);await publishReceipt(receipt,result);return result;
 }
 async save(id,change){const raw=await this.tool('save_milestone',{project:this.scope.project.id,id,...change});check(raw.id===id,'milestone update identity drift');}
}

// Read-only public seam for PM to build exact expected snapshots.
if(process.argv[1]&&import.meta.url===(await import('node:url')).pathToFileURL(process.argv[1]).href){
 try{
  const args=process.argv.slice(2);check(args.length===4&&args[0]==='--repo'&&args[2]==='--read','Usage: linear-planning.mjs --repo PATH --read MILESTONE_UUID');
  const repo=await fs.realpath(args[1]);const YAML=(await import('yaml')).default;
  const c=YAML.parse(await readPlain(path.join(repo,'.clowder/project.yaml')));check(c.tracker?.provider==='linear'&&!c.jira&&c.linear?.integration==='mcp','repository must select only Linear with integration mcp');
  const item=await new LinearPlanningAdapter({repo,config:c.linear}).readMilestone(args[3]);process.stdout.write(JSON.stringify(item)+'\n');
 }catch(error){process.stderr.write(`clowder: Linear planning: ${error.message}\n`);process.exitCode=1;}
}
