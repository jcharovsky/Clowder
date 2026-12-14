const check=(ok,message)=>{if(!ok)throw new Error(message);};
const commitHash=value=>typeof value==='string'&&/^[0-9a-f]{40}$/.test(value);
const pullRequestPattern=/^https:\/\/github\.com\/([^/]+\/[^/]+)\/pull\/([0-9]+)$/;
const commentPattern=/^https:\/\/github\.com\/([^/]+\/[^/]+)\/pull\/([0-9]+)#issuecomment-([0-9]+)$/;

async function command(runCommand,commandName,args,repo){
  const result=await runCommand(commandName,args,{cwd:repo,maxBuffer:1048576});
  check(result&&typeof result.stdout==='string',`${commandName} command returned no output`);return result;
}
async function jsonCommand(runCommand,args,repo){
  try{return JSON.parse((await command(runCommand,'gh',args,repo)).stdout);}catch(error){if(error instanceof SyntaxError)throw new Error('GitHub command returned invalid JSON');throw error;}
}

export async function verifyGitHubMergeEvidence({repo,config,receipt,source,receiptComment,runCommand}){
  check(receipt.repository===config.github?.repository,'merge receipt repository does not match configured GitHub repository');
  const requiredChecks=config.quality?.['required-checks']??[];check(Array.isArray(requiredChecks)&&requiredChecks.length>0&&requiredChecks.every(name=>receipt['required-checks']?.some(item=>item.name===name&&item.result==='passed')),'merge receipt is missing configured CI evidence');
  const comment=commentPattern.exec(receiptComment),pull=pullRequestPattern.exec(receipt['pull-request']);check(pull&&pull[1]===config.github.repository,'merge receipt pull request does not match configured GitHub repository');check(pull&&comment&&pull[1]===comment[1]&&pull[2]===comment[2],'published receipt comment does not belong to the merge pull request');
  const pr=await jsonCommand(runCommand,['pr','view',receipt['pull-request'],'--json','state,headRefOid,mergedAt,mergeCommit,reviewDecision'],repo);check(pr.state==='MERGED'&&typeof pr.mergedAt==='string'&&pr.mergedAt&&pr.headRefOid===receipt['final-pull-request-head'],'pull request is not merged at the verified final head');check(pr.reviewDecision!=='CHANGES_REQUESTED'&&(config.github?.['review-evidence']!=='github-approval'||pr.reviewDecision==='APPROVED'),'merged pull request review policy is not satisfied');const mergedCommit=pr.mergeCommit?.oid;check(commitHash(mergedCommit),'merged pull request has no verified merge commit');
  const published=await jsonCommand(runCommand,['api',`repos/${comment[1]}/issues/comments/${comment[3]}`],repo);check(published.html_url===receiptComment&&published.issue_url===`https://api.github.com/repos/${comment[1]}/issues/${comment[2]}`&&published.body===source,'published merge receipt comment differs from the exact local receipt');
  const generated=Date.parse(receipt['generated-at']),created=Date.parse(published.created_at),updated=Date.parse(published.updated_at),merged=Date.parse(pr.mergedAt);check([generated,created,updated,merged].every(Number.isFinite)&&generated<=created&&created<=updated&&updated<=merged,'merge receipt was not published unchanged before the merge');
  const head=(await command(runCommand,'git',['-C',repo,'rev-parse','HEAD'],repo)).stdout.trim();check(commitHash(head),'current repository HEAD is not a full commit hash');const ancestor=await runCommand('git',['-C',repo,'merge-base','--is-ancestor',mergedCommit,head],{cwd:repo,maxBuffer:1048576}).then(()=>true,()=>false);check(ancestor,'merged commit is not integrated into the current repository HEAD');
  return {mergedCommit,currentHead:head,pullRequest:receipt['pull-request'],receiptComment};
}
