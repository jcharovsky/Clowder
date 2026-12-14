#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import YAML from 'yaml';
import {LinearAdapter,externalPath,readPlain,validateSchema} from './linear-adapter.mjs';
import {prepareReceipt,publishReceipt} from './linear-receipt.mjs';
import {enumerateLinearDescendants,validateScopeFile} from './delivery-scope.mjs';

const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const check=(ok,message)=>{if(!ok)throw new Error(message);};
const hash=source=>createHash('sha256').update(source).digest('hex');
const idsEqual=(a,b)=>JSON.stringify([...a].toSorted())===JSON.stringify([...b].toSorted());
const stateOf=({id:_id,identifier:_identifier,...state})=>state;
const publicID=value=>typeof value==='string'&&/^[A-Z][A-Z0-9]*-[0-9]+$/.test(value);
const commitHash=value=>typeof value==='string'&&/^[0-9a-f]{40}$/.test(value);
const pullRequestPattern=/^https:\/\/github\.com\/([^/]+\/[^/]+)\/pull\/([0-9]+)$/;
const commentPattern=/^https:\/\/github\.com\/([^/]+\/[^/]+)\/pull\/([0-9]+)#issuecomment-([0-9]+)$/;

async function command(runCommand,commandName,args,repo){
  const result=await runCommand(commandName,args,{cwd:repo,maxBuffer:1048576});
  check(result&&typeof result.stdout==='string',`${commandName} command returned no output`);
  return result;
}

async function jsonCommand(runCommand,args,repo){
  const result=await command(runCommand,'gh',args,repo);
  try{return JSON.parse(result.stdout);}catch{throw new Error('GitHub command returned invalid JSON');}
}

async function verifyMergeProof({repo,config,scope,scopeDigest,mergeReceipt,receiptComment,runCommand}){
  const receiptPath=await externalPath(repo,mergeReceipt,true),source=await readPlain(receiptPath),mergeDigest=hash(source);
  let receipt;try{receipt=JSON.parse(source);}catch{throw new Error('merge receipt is not valid JSON');}
  await validateSchema('ready-for-merge-receipt',receipt);
  check(receipt.result==='passed'&&receipt.kind==='clowder-ready-for-merge-receipt','merge receipt is not a passed Ready for Merge receipt');
  check(receipt['tracker-provider']==='linear'&&receipt['tracker-id']===scope.feature,'merge receipt is not bound to the Linear Feature');
  check(receipt['pull-request']===scope.pullRequest,'merge receipt pull request does not match DeliveryScope');
  check(receipt['reviewed-code-head']===scope.reviewedCodeHead,'merge receipt reviewed head does not match DeliveryScope');
  check(receipt['delivery-scope-digest']===scopeDigest,'merge receipt DeliveryScope digest does not match the versioned artifact');
  const binding=receipt['delivery-scope'];check(object(binding)&&binding.mode===scope.mode&&binding.feature===scope.feature&&idsEqual(binding.included,scope.included)&&idsEqual(binding.deferred,scope.deferred)&&binding['reviewed-code-head']===scope.reviewedCodeHead&&binding['pull-request']===scope.pullRequest&&binding['delivery-id']===scope.deliveryId,'merge receipt DeliveryScope binding is stale');
  check(commitHash(receipt['final-pull-request-head'])&&binding['final-pull-request-head']===receipt['final-pull-request-head'],'merge receipt final pull-request head is not bound');
  if(scope.finalPullRequestHead!==null)check(scope.finalPullRequestHead===receipt['final-pull-request-head'],'DeliveryScope final pull-request head does not match merge receipt');
  const pull=pullRequestPattern.exec(receipt['pull-request']),comment=commentPattern.exec(receiptComment);check(pull&&comment&&pull[1]===comment[1]&&pull[2]===comment[2],'published receipt comment does not belong to the merge pull request');
  check(receipt.repository===config.github?.repository,'merge receipt repository does not match configured GitHub repository');
  const requiredChecks=config.quality?.['required-checks']??[];check(Array.isArray(requiredChecks)&&requiredChecks.length>0&&requiredChecks.every(name=>receipt['required-checks']?.some(item=>item.name===name&&item.result==='passed')),'merge receipt is missing configured CI evidence');
  const pr=await jsonCommand(runCommand,['pr','view',receipt['pull-request'],'--json','state,headRefOid,mergedAt,mergeCommit,reviewDecision'],repo);check(pr.state==='MERGED'&&typeof pr.mergedAt==='string'&&pr.mergedAt&&pr.headRefOid===receipt['final-pull-request-head'],'pull request is not merged at the verified final head');check(pr.reviewDecision!=='CHANGES_REQUESTED'&&(config.github?.['review-evidence']!=='github-approval'||pr.reviewDecision==='APPROVED'),'merged pull request review policy is not satisfied');const mergedCommit=pr.mergeCommit?.oid;check(commitHash(mergedCommit),'merged pull request has no verified merge commit');
  const published=await jsonCommand(runCommand,['api',`repos/${comment[1]}/issues/comments/${comment[3]}`],repo);check(published.html_url===receiptComment&&published.issue_url===`https://api.github.com/repos/${comment[1]}/issues/${comment[2]}`&&published.body===source,'published merge receipt comment differs from the exact local receipt');
  const generated=Date.parse(receipt['generated-at']),created=Date.parse(published.created_at),updated=Date.parse(published.updated_at),merged=Date.parse(pr.mergedAt);check([generated,created,updated,merged].every(Number.isFinite)&&generated<=created&&created<=updated&&updated<=merged,'merge receipt was not published unchanged before the merge');
  const head=(await command(runCommand,'git',['-C',repo,'rev-parse','HEAD'],repo)).stdout.trim();check(commitHash(head),'current repository HEAD is not a full commit hash');const ancestor=await runCommand('git',['-C',repo,'merge-base','--is-ancestor',mergedCommit,head],{cwd:repo,maxBuffer:1048576}).then(()=>true,()=>false);check(ancestor,'merged commit is not integrated into the current repository HEAD');
  return {receiptPath,source,receipt,mergeDigest,receiptComment,mergedCommit,currentHead:head};
}

function transitionTarget(adapter,item){
  const source=stateOf(item),completeLabel=adapter.scope.phases.Complete.id,currentLabel=adapter.scope.phases[source['lifecycle-phase']]?.id;
  check(currentLabel,'current lifecycle phase is not managed');
  const target={...source,status:'Done','lifecycle-phase':'Complete',labels:[...new Set(source.labels.filter(id=>id!==currentLabel).concat(completeLabel))].sort()};
  return {source,target};
}

function completionProof(comments,mutationId,scopeDigest,mergeDigest,state){
  const escaped=mutationId.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),prefix=new RegExp(`^CLOWDER_LINEAR_MUTATION_COMPLETION v1 id=${escaped} sha256=([a-f0-9]{64})$`);
  return comments.some(comment=>{
    const lines=String(comment.body??'').split('\n'),match=prefix.exec(lines[0]);if(!match||lines.length!==2)return false;
    let data;try{data=JSON.parse(lines[1]);}catch{return false;}
    const target=data?.target;return data.operation==='transition'&&target?.status==='Done'&&target?.['lifecycle-phase']==='Complete'&&data.evidence?.includes(`delivery-scope-digest:${scopeDigest}`)&&data.evidence?.includes(`merge-receipt-sha256:${mergeDigest}`)&&target['summary-sha256']===hash(state.summary)&&target['description-sha256']===hash(state.description);
  });
}

function postOrder(feature,descriptors){
  const children=new Map([[feature,[]]]);for(const descriptor of descriptors){children.set(descriptor.id,[]);if(!children.has(descriptor.parent))children.set(descriptor.parent,[]);children.get(descriptor.parent).push(descriptor.id);}
  const result=[],visiting=new Set(),visited=new Set();const visit=id=>{check(!visiting.has(id),'DeliveryScope native graph contains a cycle');if(visited.has(id))return;visiting.add(id);for(const child of children.get(id)??[])visit(child);visiting.delete(id);visited.add(id);result.push(id);};visit(feature);check(visited.size===children.size,'DeliveryScope native graph is disconnected');return {children,result};
}

function within(file,root){const relative=path.relative(root,file);return relative===''||(!relative.startsWith(`..${path.sep}`)&&relative!=='..'&&!path.isAbsolute(relative));}

async function deliveryFeature(repo,scopeFile,projectConfig){
  const requested=path.resolve(scopeFile);const stat=await fs.lstat(requested);check(stat.isFile()&&!stat.isSymbolicLink(),'DeliveryScope must be a regular non-symbolic file');check(path.basename(requested)==='DELIVERY_SCOPE.json','DeliveryScope must be named DELIVERY_SCOPE.json');const absolute=path.join(await fs.realpath(path.dirname(requested)),path.basename(requested)),featureDir=path.dirname(absolute),featureRoot=projectConfig.documents?.['feature-root']??'docs/features',root=await fs.realpath(path.resolve(repo,featureRoot));check(within(featureDir,root),'DeliveryScope must be inside the configured Feature root');const manifestPath=path.join(featureDir,'feature.yaml');const manifest=YAML.parse(await readPlain(manifestPath));check(manifest?.feature?.['delivery-scope']==='DELIVERY_SCOPE.json','DeliveryScope is not bound by the Feature manifest');check(manifest?.feature?.['tracker-provider']==='linear','postmerge reconciliation requires a Linear Feature');check(publicID(manifest?.feature?.['tracker-id']),'Feature manifest Linear identity is invalid');check(manifest?.feature?.['tracker-scope']?.project===projectConfig.linear?.project&&manifest?.feature?.['tracker-scope']?.team===projectConfig.linear?.team,'Feature manifest Linear scope does not match project configuration');return {absolute,featureDir,manifest};
}

export async function reconcileDelivery({repo,config,scopeFile,mergeReceipt,receiptComment,outputReceipt,receiptDirectory,adapter:providedAdapter,runCommand}){
  const resolvedRepo=await fs.realpath(repo),rawProject=YAML.parse(await readPlain(path.join(resolvedRepo,'.clowder/project.yaml'))),projectConfig=rawProject?.linear??config,effectiveProject={...rawProject,linear:projectConfig};check(projectConfig?.integration==='mcp'&&projectConfig?.['mcp-server']==='linear','reconciliation requires the Linear MCP adapter');const feature=await deliveryFeature(resolvedRepo,scopeFile,effectiveProject),scopePath=feature.absolute;
  check(feature.manifest.feature['tracker-id']&&feature.manifest.feature['head-revision']&&feature.manifest.feature['pull-request'],'Feature manifest is missing trusted identity or reviewed pull-request binding');check(feature.manifest.approvals?.merge?.status==='approved','Feature merge approval is not approved');check(feature.manifest.approvals.merge.head===feature.manifest.feature['head-revision'],'Feature merge approval head is stale');check(feature.manifest.approvals.merge['approved-by']===effectiveProject.approvals?.['merge-owner'],'Feature merge approval owner does not match configuration');
  const adapter=providedAdapter??new LinearAdapter({repo:resolvedRepo,config:projectConfig,runCommand});await adapter.discoverScope();
  const loaded=await (async()=>{const raw=JSON.parse(await readPlain(scopePath));return raw;})();
  check(loaded.feature===feature.manifest.feature['tracker-id'],'DeliveryScope Feature does not match the trusted Feature manifest');check(loaded['reviewed-code-head']===feature.manifest.feature['head-revision'],'DeliveryScope reviewed head does not match the trusted Feature manifest');check(loaded['pull-request']===feature.manifest.feature['pull-request'],'DeliveryScope pull request does not match the trusted Feature manifest');
  const requiredDescendants=await enumerateLinearDescendants(resolvedRepo,loaded.feature,adapter);
  const mergeApproval={status:feature.manifest.approvals?.merge?.status,head:feature.manifest.approvals?.merge?.head,scopeDigest:feature.manifest.approvals?.merge?.['scope-digest'],approvedBy:feature.manifest.approvals?.merge?.['approved-by']??rawProject.approvals?.['merge-owner']};
  const scope=await validateScopeFile(scopePath,{featureId:loaded.feature,reviewedHead:loaded['reviewed-code-head'],pullRequest:loaded['pull-request'],mergeApproval,requiredDescendants});
  check(feature.manifest.approvals.merge['scope-digest']===scope.digest,'Feature merge approval is not bound to the current DeliveryScope');
  const proof=await verifyMergeProof({repo:resolvedRepo,config:effectiveProject,scope,scopeDigest:scope.digest,mergeReceipt,receiptComment,runCommand:runCommand??adapter.runCommand});
  const graph=postOrder(scope.feature,scope.nativeDescendants),ids=[scope.feature,...scope.nativeDescendants.map(item=>item.id)],items=new Map();for(const id of ids)items.set(id,await adapter.readItem(id));
  const publicParents=new Map([[scope.feature,null],...scope.nativeDescendants.map(item=>[item.id,item.parent])]);
  for(const id of scope.nativeDescendants.map(item=>item.id)){const parent=publicParents.get(id),parentItem=items.get(parent);check(parentItem&&items.get(id).parent===parentItem.id,`native parent reread does not match DeliveryScope for ${id}`);}
  const evidenceById=new Map(scope.evidence.map(item=>[item.id,item])),included=new Set(scope.included),deferred=new Set(scope.deferred),mutationId=id=>`delivery-${scope.deliveryId}-${id}`;
  for(const id of scope.included){const item=items.get(id);check(item,`DeliveryScope item ${id} could not be reread`);if(item.status==='Done')check(item['lifecycle-phase']==='Complete',`included ${id} is terminal without Complete phase`);else if(id===scope.feature)check(item.status==='To Do','Feature closure requires Product Manager authority from To Do');else check(item.status==='Reviewer',`included ${id} is not ready for Product Manager closure`);}
  for(const id of scope.deferred){const item=items.get(id);check(item.status!=='Done',`deferred ${id} is already terminal and cannot be deferred`);}
  if(scope.mode==='partial')for(const id of scope.included.filter(value=>value!==scope.feature)){const children=graph.children.get(id)??[];if(children.some(child=>!included.has(child))&&items.get(id).status!=='Done')throw new Error(`included ${id} has deferred native children and cannot be closed in this delivery`);}
  const markerById=new Map();for(const id of scope.included){const item=items.get(id);if(item.status==='Done'&&item['lifecycle-phase']==='Complete'){const marker=mutationId(id);markerById.set(id,completionProof(await adapter.comments(item.id),marker,scope.digest,proof.mergeDigest,item));if(!evidenceById.get(id)?.['previously-verified']&&!markerById.get(id))throw new Error(`included ${id} is already Done/Complete without a verified prior delivery receipt`);}}
  const root=items.get(scope.feature);if(scope.mode==='partial')check(root.status!=='Done','partial delivery cannot close an already terminal Feature');if(scope.mode==='complete'&&root.status!=='Done'&&root.status!=='To Do')throw new Error('complete delivery requires a queued Feature before Product Manager closure');
  const outputBinding=await prepareReceipt(resolvedRepo,outputReceipt),outputPath=await externalPath(resolvedRepo,outputReceipt,false);const outputDir=path.resolve(receiptDirectory??path.join(path.dirname(outputPath),`.delivery-${scope.deliveryId}-${Date.now()}`));check(!path.resolve(outputDir).split(path.sep).some(part=>part==='.env'||part.startsWith('.env.'))&&!within(outputDir,resolvedRepo),'transition receipt directory must be external and non-sensitive');await fs.mkdir(outputDir,{recursive:true});
  const transitions=[],closure={receipt:proof.receiptPath,sha256:proof.mergeDigest,'pull-request':scope.pullRequest,'receipt-comment':receiptComment};
  for(const id of graph.result){if(!included.has(id)||id===scope.feature)continue;const item=items.get(id),children=graph.children.get(id)??[];if(children.some(child=>!included.has(child)||!['Done'].includes(items.get(child).status)||items.get(child)['lifecycle-phase']!=='Complete'))continue;if(item.status==='Done'&&item['lifecycle-phase']==='Complete'){transitions.push({id,'mutation-id':mutationId(id),mode:markerById.get(id)?'replayed':'verified-previous',status:'Done','lifecycle-phase':'Complete'});continue;}const {source,target}=transitionTarget(adapter,item),mutation=mutationId(id),actor=item.status==='To Do'||item.status==='Done'?'Orchestrator':item.status,receiptPath=path.join(outputDir,`${mutation}.json`),request={'schema-version':1,kind:'clowder-linear-mutation',provider:'linear','mutation-id':mutation,operation:'transition',actor, 'item-reference':item.id,expected:source,target,reason:`Reconcile merged DeliveryScope ${scope.deliveryId}.`,evidence:[`merge-receipt-sha256:${proof.mergeDigest}`,`delivery-scope-digest:${scope.digest}`],'next-action':`Verify ${id} is Done and Complete.`,delivery:{receipt:proof.receiptPath,'receipt-sha256':proof.mergeDigest,'scope-digest':scope.digest,item:id,'receipt-comment':receiptComment}};const result=await adapter.mutate(request,{receiptPath});transitions.push({id,'mutation-id':mutation,mode:result.mode,status:'Done','lifecycle-phase':'Complete',receipt:receiptPath});items.set(id,await adapter.readItem(id));}
  let currentRoot=items.get(scope.feature),rootClosed=false;if(scope.mode==='complete'){if(currentRoot.status==='Done'&&currentRoot['lifecycle-phase']==='Complete'){await adapter.validateClosure(currentRoot,{closure});rootClosed=true;transitions.push({id:scope.feature,'mutation-id':mutationId(scope.feature),mode:markerById.get(scope.feature)?'replayed':'verified-previous',status:'Done','lifecycle-phase':'Complete'});}else{check(currentRoot.status==='To Do','Feature closure requires Product Manager authority from To Do');const {source,target}=transitionTarget(adapter,currentRoot),mutation=mutationId(scope.feature),receiptPath=path.join(outputDir,`${mutation}.json`),request={'schema-version':1,kind:'clowder-linear-mutation',provider:'linear','mutation-id':mutation,operation:'transition',actor:'Product Manager','item-reference':currentRoot.id,expected:source,target,reason:`Close complete DeliveryScope ${scope.deliveryId}.`,evidence:[`merge-receipt-sha256:${proof.mergeDigest}`,`delivery-scope-digest:${scope.digest}`],'next-action':'Verify the Feature closure receipt.',closure,delivery:{receipt:proof.receiptPath,'receipt-sha256':proof.mergeDigest,'scope-digest':scope.digest,item:scope.feature,'receipt-comment':receiptComment}};const result=await adapter.mutate(request,{receiptPath});transitions.push({id:scope.feature,'mutation-id':mutation,mode:result.mode,status:'Done','lifecycle-phase':'Complete',receipt:receiptPath});currentRoot=await adapter.readItem(scope.feature);rootClosed=true;}}
  else currentRoot=await adapter.readItem(scope.feature);
  const receipt={'schema-version':1,kind:'clowder-delivery-reconciliation-receipt',result:'passed','delivery-id':scope.deliveryId,feature:scope.feature,mode:scope.mode,included:scope.included,deferred:scope.deferred,'reviewed-code-head':scope.reviewedCodeHead,'final-pull-request-head':proof.receipt['final-pull-request-head'],'pull-request':scope.pullRequest,'delivery-scope-digest':scope.digest,'merge-receipt-sha256':proof.mergeDigest,'receipt-comment':receiptComment,transitions,root:{id:scope.feature,status:currentRoot.status,'lifecycle-phase':currentRoot['lifecycle-phase'],closed:rootClosed},'generated-at':new Date().toISOString()};await validateSchema('delivery-reconciliation-receipt',receipt);await publishReceipt(outputBinding,receipt);return receipt;
}

async function main(){
  const args=process.argv.slice(2);if(args.includes('--help')||args.includes('-h')){process.stdout.write('Usage: reconcile-delivery.mjs --repo PATH --scope PATH --merge-receipt PATH --receipt-comment URL --receipt PATH [--receipt-directory PATH]\n');return;}const values={};for(let i=0;i<args.length;i++){const key=args[i];if(!['--repo','--scope','--merge-receipt','--receipt-comment','--receipt','--receipt-directory'].includes(key)||values[key]!==undefined||args[i+1]===undefined)throw new Error('invalid reconciliation arguments');values[key]=args[++i];}
  for(const key of ['--scope','--merge-receipt','--receipt-comment','--receipt'])check(values[key],`${key} is required`);const repo=await fs.realpath(values['--repo']??process.cwd()),config=YAML.parse(await readPlain(path.join(repo,'.clowder/project.yaml'))).linear;const result=await reconcileDelivery({repo,config,scopeFile:values['--scope'],mergeReceipt:values['--merge-receipt'],receiptComment:values['--receipt-comment'],outputReceipt:values['--receipt'],receiptDirectory:values['--receipt-directory']});process.stdout.write(JSON.stringify({ok:true,kind:result.kind,deliveryId:result['delivery-id'],mode:result.mode,root:result.root,receipt:values['--receipt']})+'\n');
}
if(import.meta.url===`file://${process.argv[1]}`)main().catch(error=>{process.stderr.write(`clowder: reconcile delivery: ${error.message}\n`);process.exitCode=1;});
