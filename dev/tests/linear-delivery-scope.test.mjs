import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {validateDeliveryScope, validateScopeFile} from '../../scripts/delivery-scope.mjs';

const head='a'.repeat(40);
const pullRequest='https://github.com/owner/repository/pull/7';
const descendants=[{id:'LIN-2',parent:'LIN-1','work-type':'Subfeature'}];
const evidence=id=>({id,implemented:true,tested:true,reviewer:{status:'approved',head},ci:{status:'passed',head}});
const context={featureId:'LIN-1',reviewedHead:head,currentHead:head,pullRequest,requiredDescendants:descendants};
const complete=()=>({
  'schema-version':1,
  kind:'clowder-delivery-scope',
  mode:'complete',
  feature:'LIN-1',
  included:['LIN-1','LIN-2'],
  deferred:[],
  'reviewed-code-head':head,
  'final-pull-request-head':null,
  'pull-request':pullRequest,
  'delivery-id':'delivery-1',
  'native-descendants':descendants,
  evidence:[evidence('LIN-1'),evidence('LIN-2')],
  approval:null
});

test('complete DeliveryScope requires exact native coverage and current review and CI heads',()=>{
  assert.equal(validateDeliveryScope(complete(),context).mode,'complete');
  const stale=complete();stale.evidence[0].ci.head='b'.repeat(40);
  assert.throws(()=>validateDeliveryScope(stale,context),/current CI evidence/);
  const duplicate=complete();duplicate.evidence.push(evidence('LIN-1'));
  assert.throws(()=>validateDeliveryScope(duplicate,context),/evidence IDs must be unique/);
});

test('partial DeliveryScope requires an exact record-approval digest and configured HITL identity',()=>{
  const scope=complete();scope.mode='partial';scope.included=['LIN-1'];scope.deferred=['LIN-2'];scope.approval={decision:'approved','approved-by':'Human HITL','approved-at':'2026-12-14T12:00:00Z',reason:'Ship the independently verified root first.',impact:'The subfeature remains open.', 'reviewed-code-head':head,included:['LIN-1'],deferred:['LIN-2'],'pull-request':pullRequest};
  const digest='c'.repeat(64);scope.__digest=digest;
  const mergeApproval={status:'approved',head,scopeDigest:digest,approvedBy:'Human HITL'};
  assert.equal(validateDeliveryScope(scope,{...context,mergeApproval}).mode,'partial');
  assert.throws(()=>validateDeliveryScope(scope,{...context,mergeApproval:{...mergeApproval,scopeDigest:undefined}}),/exact scope/);
  assert.throws(()=>validateDeliveryScope(scope,{...context,mergeApproval:{...mergeApproval,approvedBy:'Other HITL'}}),/decision-maker/);
});

test('previous delivery evidence verifies the actual passed receipt, digest, and final PR head',async t=>{
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'clowder-delivery-scope-'));t.after(()=>fs.rm(directory,{recursive:true,force:true}));
  const receipt={'schema-version':1,kind:'clowder-ready-for-merge-receipt',result:'passed','reviewed-code-head':head,'final-pull-request-head':'b'.repeat(40),'pull-request':pullRequest,'tracker-provider':'linear','tracker-id':'LIN-1'};
  const receiptSource=JSON.stringify(receipt)+'\n';await fs.writeFile(path.join(directory,'receipt.json'),receiptSource);
  const scope=complete();scope.evidence[0]={id:'LIN-1',implemented:true,tested:true,'previously-verified':{head,receipt:'receipt.json','receipt-sha256':createHash('sha256').update(receiptSource).digest('hex'),'receipt-comment':`${pullRequest}#issuecomment-42`},ci:{status:'passed',head}};
  const scopeFile=path.join(directory,'DELIVERY_SCOPE.json');await fs.writeFile(scopeFile,JSON.stringify(scope)+'\n');
  assert.equal((await validateScopeFile(scopeFile,context)).mode,'complete');
  await fs.writeFile(path.join(directory,'receipt.json'),JSON.stringify({...receipt,result:'failed'})+'\n');
  await assert.rejects(validateScopeFile(scopeFile,context),/receipt digest is stale/);
});

test('historical partial evidence rejects an issue listed as both included and deferred',async t=>{
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'clowder-delivery-overlap-'));t.after(()=>fs.rm(directory,{recursive:true,force:true}));
  const receipt={'schema-version':1,kind:'clowder-ready-for-merge-receipt',result:'passed','reviewed-code-head':head,'final-pull-request-head':'b'.repeat(40),'pull-request':pullRequest,'tracker-provider':'linear','tracker-id':'LIN-1','delivery-scope-digest':'c'.repeat(64),'delivery-scope':{mode:'partial',feature:'LIN-1',included:['LIN-1'],deferred:['LIN-1'],'reviewed-code-head':head,'final-pull-request-head':'b'.repeat(40),'pull-request':pullRequest,'delivery-id':'prior-overlap'}};
  const source=JSON.stringify(receipt)+'\n',receiptPath=path.join(directory,'receipt.json');await fs.writeFile(receiptPath,source);const scope=complete();scope.evidence[0]={id:'LIN-1',implemented:true,tested:true,'previously-verified':{head,receipt:'receipt.json','receipt-sha256':createHash('sha256').update(source).digest('hex'),'receipt-comment':`${pullRequest}#issuecomment-42`},ci:{status:'passed',head}};const scopeFile=path.join(directory,'DELIVERY_SCOPE.json');await fs.writeFile(scopeFile,JSON.stringify(scope)+'\n');await assert.rejects(validateScopeFile(scopeFile,context),/included and deferred IDs overlap/);
});

test('historical receipts bind to the root Feature and included issue',async t=>{
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'clowder-delivery-binding-'));t.after(()=>fs.rm(directory,{recursive:true,force:true}));
  const receipt={'schema-version':1,kind:'clowder-ready-for-merge-receipt',result:'passed','reviewed-code-head':head,'final-pull-request-head':'b'.repeat(40),'pull-request':pullRequest,'tracker-provider':'linear','tracker-id':'LIN-1','delivery-scope-digest':'d'.repeat(64),'delivery-scope':{mode:'complete',feature:'LIN-1',included:['LIN-1','LIN-2'],deferred:[],'reviewed-code-head':head,'final-pull-request-head':'b'.repeat(40),'pull-request':pullRequest,'delivery-id':'prior-complete'}};
  const receiptPath=path.join(directory,'receipt.json'),scope=complete();scope.evidence[1]={id:'LIN-2',implemented:true,tested:true,'previously-verified':{head,receipt:'receipt.json','receipt-sha256':'','receipt-comment':`${pullRequest}#issuecomment-42`},ci:{status:'passed',head}};const scopeFile=path.join(directory,'DELIVERY_SCOPE.json');await fs.writeFile(scopeFile,JSON.stringify(scope)+'\n');
  const writeReceipt=async value=>{const source=JSON.stringify(value)+'\n';await fs.writeFile(receiptPath,source);scope.evidence[1]['previously-verified']['receipt-sha256']=createHash('sha256').update(source).digest('hex');await fs.writeFile(scopeFile,JSON.stringify(scope)+'\n');};
  await writeReceipt(receipt);assert.equal((await validateScopeFile(scopeFile,context)).mode,'complete');
  await writeReceipt({...receipt,'tracker-id':'LIN-99'});await assert.rejects(validateScopeFile(scopeFile,context),/verified Linear Feature/);
  await writeReceipt({...receipt,'delivery-scope':{...receipt['delivery-scope'],included:['LIN-1']}});await assert.rejects(validateScopeFile(scopeFile,context),/does not include the verified issue/);
});
