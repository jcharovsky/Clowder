#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import YAML from 'yaml';
import {LinearAdapter} from './linear-adapter.mjs';
import {validateDeliveryBinding,validateDeliveryPartition} from './delivery-scope-contract.mjs';
import {verifyGitHubMergeEvidence} from './merge-proof.mjs';

const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const array=value=>Array.isArray(value);
const hash=value=>createHash('sha256').update(value).digest('hex');
const idsEqual=(a,b)=>JSON.stringify([...a].toSorted())===JSON.stringify([...b].toSorted());
function check(ok,message){if(!ok)throw new Error(message);}
function read(value,kebab,camel){return value?.[kebab]??value?.[camel];}

export async function readScope(file){
  const source=await fs.readFile(file,'utf8');let value;try{value=JSON.parse(source);}catch{throw new Error('delivery scope is not valid JSON');}
  check(object(value),'delivery scope must be an object');return {value,source,digest:hash(source)};
}

export function validateDeliveryScope(scope,{featureId,reviewedHead,currentHead,pullRequest,mergeApproval,requiredDescendants}={}){
  check(object(scope),'delivery scope must be an object');
  const mode=scope.mode??'complete',feature=scope.feature,included=scope.included??[],deferred=scope.deferred??[],reviewed=read(scope,'reviewed-code-head','reviewedCodeHead'),finalHead=read(scope,'final-pull-request-head','finalPullRequestHead'),pr=scope['pull-request']??scope.pullRequest;
  check(scope['schema-version']===1&&scope.kind==='clowder-delivery-scope','unsupported delivery scope schema');
  check(['complete','partial'].includes(mode),'delivery scope mode must be complete or partial');check(typeof feature==='string'&&feature,'delivery scope Feature is required');
  check(array(included)&&included.length>0,'delivery scope included IDs must be non-empty');validateDeliveryPartition(included,deferred,'delivery scope');check(typeof reviewed==='string'&&/^[0-9a-f]{40}$/.test(reviewed),'delivery scope reviewed code head is invalid');
  check(finalHead===null||finalHead===undefined||/^[0-9a-f]{40}$/.test(finalHead),'delivery scope final PR head is invalid');check(typeof pr==='string'&&/^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/[0-9]+$/.test(pr),'delivery scope pull request is invalid');
  check(typeof scope['delivery-id']==='string'&&scope['delivery-id'],'delivery scope delivery-id is required');
  if(featureId)check(feature===featureId,'delivery scope Feature does not match the manifest');if(reviewedHead)check(reviewed===reviewedHead,'delivery scope reviewed head is stale');if(finalHead&&currentHead)check(finalHead===currentHead,'delivery scope final PR head does not match current head');if(pullRequest)check(pr===pullRequest,'delivery scope pull request does not match the manifest');
  const descendants=scope['native-descendants']??scope.nativeDescendants;check(array(descendants),'delivery scope must enumerate native descendants');check(descendants.every(item=>object(item)&&/^[A-Z][A-Z0-9]*-[0-9]+$/.test(item.id)&&['Subfeature','Bug'].includes(item['work-type'])&&(item.parent===null||/^[A-Z][A-Z0-9]*-[0-9]+$/.test(item.parent))),'native descendant descriptors are invalid');const descendantIds=descendants.map(item=>item.id);check(new Set(descendantIds).size===descendantIds.length,'native descendant IDs must be unique');
  if(requiredDescendants){const requiredById=new Map(requiredDescendants.map(item=>[item.id??item,item]));check(idsEqual(descendantIds,requiredDescendants.map(item=>item.id??item)),'delivery scope native descendant enumeration is stale');for(const item of descendants){const expected=requiredById.get(item.id);check(expected&&item.parent===(expected.parent??null)&&item['work-type']===(expected['work-type']??expected['workType']),'delivery scope native descendant metadata is stale');}}
  const required=[feature,...descendantIds];check(idsEqual([...included,...deferred],required),'delivery scope must cover exactly the Feature and every native descendant');check(mode==='complete'?deferred.length===0:deferred.length>0,'delivery scope mode and deferred IDs are inconsistent');
  const evidence=scope.evidence??[];check(array(evidence),'delivery scope evidence must be an array');const evidenceIds=evidence.map(item=>item?.id);check(evidenceIds.every(id=>typeof id==='string')&&new Set(evidenceIds).size===evidenceIds.length,'delivery scope evidence IDs must be unique');const byId=new Map(evidence.map(item=>[item.id,item]));
  for(const id of included){const item=byId.get(id);check(item?.implemented===true&&item?.tested===true,`included card lacks implementation or testing evidence: ${id}`);const review=item.reviewer?.status==='approved'&&item.reviewer.head===reviewed;const previous=item?.['previously-verified'];const priorReceipt=object(previous)&&typeof previous.head==='string'&&/^[0-9a-f]{40}$/.test(previous.head)&&typeof previous.receipt==='string'&&/^[a-f0-9]{64}$/.test(previous['receipt-sha256']??'')&&typeof previous['receipt-comment']==='string';check(review||priorReceipt,`included card lacks current Reviewer or previously verified evidence: ${id}`);check(item.ci?.status==='passed'&&item.ci.head===reviewed,`included card lacks current CI evidence: ${id}`);}
  if(mode==='partial'){
    const approval=scope.approval;check(object(approval)&&approval.decision==='approved'&&approval['approved-by']&&approval['approved-at']&&approval.reason&&approval.impact,'partial delivery requires a complete human approval record');check(approval['reviewed-code-head']===reviewed&&approval['pull-request']===pr&&idsEqual(approval.included,included)&&idsEqual(approval.deferred,deferred),'partial approval is not bound to this exact scope and head');check(mergeApproval?.status==='approved'&&mergeApproval.head===reviewed&&mergeApproval.scopeDigest===scope.__digest,'partial delivery requires the current record-approval merge decision bound to this exact scope');check(typeof mergeApproval.approvedBy==='string'&&mergeApproval.approvedBy.length>0&&approval['approved-by']===mergeApproval.approvedBy,'partial approval decision-maker is not the configured HITL owner');
  }else check(scope.approval===null||scope.approval===undefined,'complete delivery cannot carry a partial approval');
  return {mode,feature,included:[...included],deferred:[...deferred],reviewedCodeHead:reviewed,finalPullRequestHead:finalHead??null,pullRequest:pr,deliveryId:scope['delivery-id'],nativeDescendants:descendants,evidence,approval:scope.approval??null};
}

export async function validateScopeFile(file,context={}){
  const loaded=await readScope(file);
  const historicalProofs=new Map();
  for(const item of loaded.value.evidence??[])if(item['previously-verified']){
    const proof=item['previously-verified'],receiptPath=path.resolve(path.dirname(file),proof.receipt);check(!receiptPath.split(path.sep).some(part=>part==='.env'||part.startsWith('.env.')),'previous delivery receipt cannot use a secret-file path');let receiptStat;try{receiptStat=await fs.lstat(receiptPath);}catch{throw new Error(`previous delivery receipt is unavailable: ${proof.receipt}`);}check(receiptStat.isFile()&&!receiptStat.isSymbolicLink(),`previous delivery receipt must be a regular non-symbolic file: ${proof.receipt}`);let source;try{source=await fs.readFile(receiptPath,'utf8');}catch{throw new Error(`previous delivery receipt is unavailable: ${proof.receipt}`);}
    check(hash(source)===proof['receipt-sha256'],`previous delivery receipt digest is stale: ${proof.receipt}`);let receipt;try{receipt=JSON.parse(source);}catch{throw new Error(`previous delivery receipt is not valid JSON: ${proof.receipt}`);}check(receipt.result==='passed','previous delivery receipt is not a passed receipt');check(receipt['schema-version']===1&&receipt.kind==='clowder-ready-for-merge-receipt','previous delivery receipt is not a Ready for Merge receipt');check(typeof proof.head==='string'&&/^[0-9a-f]{40}$/.test(proof.head),'previously verified head is invalid');check(typeof receipt['reviewed-code-head']==='string'&&receipt['reviewed-code-head']===proof.head,'previous delivery receipt does not verify the previously reviewed head');check(typeof receipt['final-pull-request-head']==='string'&&/^[0-9a-f]{40}$/.test(receipt['final-pull-request-head']),'previous delivery receipt lacks a verified final pull-request head');check(typeof receipt['pull-request']==='string'&&/^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/[0-9]+$/.test(receipt['pull-request']),'previous delivery receipt lacks a verified pull-request binding');check(receipt['tracker-provider']==='linear'&&receipt['tracker-id']===context.featureId,'previous delivery receipt is not bound to the verified Linear Feature');check(typeof proof['receipt-comment']==='string'&&/^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/[0-9]+#issuecomment-[0-9]+$/.test(proof['receipt-comment'])&&proof['receipt-comment'].startsWith(`${receipt['pull-request']}#issuecomment-`),'previous delivery receipt comment is not bound to its pull request');
    if(receipt['delivery-scope']!==undefined){const binding=validateDeliveryBinding(receipt['delivery-scope'],'previous delivery receipt');check(binding.feature===context.featureId,'previous delivery receipt is bound to a different Feature');check(binding.included.includes(item.id),'previous delivery receipt does not include the verified issue in its delivery scope');check(!binding.deferred.includes(item.id),'previous delivery receipt defers the verified issue');check(binding['reviewed-code-head']===receipt['reviewed-code-head']&&binding['final-pull-request-head']===receipt['final-pull-request-head']&&binding['pull-request']===receipt['pull-request'],'previous delivery receipt scope binding is stale');check(typeof receipt['delivery-scope-digest']==='string'&&/^[a-f0-9]{64}$/.test(receipt['delivery-scope-digest']),'previous delivery receipt scope digest is invalid');}
    else check(item.id===context.featureId,'legacy previous delivery receipts without DeliveryScope can verify only the Feature root');
    if(context.repo&&context.config&&context.runCommand){const key=`${proof['receipt-sha256']}:${proof['receipt-comment']}`;if(!historicalProofs.has(key))historicalProofs.set(key,verifyGitHubMergeEvidence({repo:context.repo,config:context.config,receipt,source,receiptComment:proof['receipt-comment'],runCommand:context.runCommand}));await historicalProofs.get(key);}
  }
  const normalized=validateDeliveryScope({...loaded.value,__digest:loaded.digest},context);return {...normalized,digest:loaded.digest};
}

export async function enumerateLinearDescendants(repo,featureId,providedAdapter){
  const config=YAML.parse(await fs.readFile(path.join(repo,'.clowder/project.yaml'),'utf8')).linear;const adapter=providedAdapter??new LinearAdapter({repo,config});await adapter.discoverScope();const root=await adapter.readItem(featureId),result=[],seen=new Set([root.id]);
  const visit=async parent=>{const children=await adapter.closureChildren(parent,seen);for(const child of children){const item=await adapter.closureItem(child);result.push({id:item.identifier,parent:item.parent?((await adapter.readItem(item.parent)).identifier??item.parent):null,'work-type':item['work-type']});await visit(item);}};await visit(root);return result;
}

async function main(){
  const args=process.argv.slice(2),values={};for(let i=0;i<args.length;i++){const key=args[i];if(!['--scope','--repo','--feature','--reviewed-head','--current-head','--pull-request','--merge-status','--merge-head','--merge-scope-digest','--merge-approved-by','--native-descendants'].includes(key)||values[key]!==undefined||args[i+1]===undefined)throw new Error('invalid delivery scope arguments');values[key]=args[++i];}
  check(values['--scope'],'--scope is required');let approval=null;if(values['--merge-status']||values['--merge-head']||values['--merge-scope-digest']||values['--merge-approved-by'])approval={status:values['--merge-status'],head:values['--merge-head'],scopeDigest:values['--merge-scope-digest'],approvedBy:values['--merge-approved-by']};
  let requiredDescendants,verificationContext={};
  if(values['--native-descendants'])requiredDescendants=JSON.parse(await fs.readFile(values['--native-descendants'],'utf8'));
  else if(values['--repo']&&values['--feature']){
    const repo=await fs.realpath(values['--repo']),project=YAML.parse(await fs.readFile(path.join(repo,'.clowder/project.yaml'),'utf8')),adapter=new LinearAdapter({repo,config:project.linear});
    requiredDescendants=await enumerateLinearDescendants(repo,values['--feature'],adapter);
    verificationContext={repo,config:project,runCommand:adapter.runCommand};
  }
  const result=await validateScopeFile(values['--scope'],{featureId:values['--feature'],reviewedHead:values['--reviewed-head'],currentHead:values['--current-head'],pullRequest:values['--pull-request'],mergeApproval:approval,requiredDescendants,...verificationContext});process.stdout.write(JSON.stringify({ok:true,scope:result})+'\n');
}
if(import.meta.url===`file://${process.argv[1]}`)main().catch(error=>{process.stderr.write(`clowder: delivery scope: ${error.message}\n`);process.exitCode=1;});
