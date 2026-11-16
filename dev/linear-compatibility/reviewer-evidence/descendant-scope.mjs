// Independent public-mutation oracle. No remote calls and no product code edits.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const {LinearAdapter, STATUSES} = await import(path.join(root, 'scripts/linear-adapter.mjs'));
const {serviceState, fakeTool, uuid} = await import(path.join(root, 'dev/tests/fixtures/linear-service.mjs'));
const config = {project:'Scope', team:'TEAM', 'mcp-server':'linear',
  'phase-label-group':'Phases', 'type-label-group':'Types', 'required-statuses':STATUSES};
const results = [];

for (const level of ['Feature', 'Subfeature', 'Bug']) {
  for (const drift of ['project', 'team', 'archived']) {
    for (const providerFilters of [false, true]) {
      const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'clowder-review-descendants-'));
      try {
        const repo = path.join(directory, 'repo');
        await fs.mkdir(repo);
        execFileSync('git', ['init', '-q', repo]);
        await fs.writeFile(path.join(repo, '.gitignore'), '.clowder/runtime/\n');
        await fs.mkdir(path.join(repo, '.clowder'));
        await fs.writeFile(path.join(repo, '.clowder/project.yaml'), JSON.stringify({
          github:{repository:'owner/repo', 'review-evidence':'clowder-attestation'},
          quality:{'required-checks':['test']},
        }));
        const state = serviceState();
        const feature = state.issues[0];
        const sub = {...feature, id:'TEAM-2', uuid:uuid(1002), parentId:feature.uuid,
          status:'Done', labels:['Complete', 'Clowder Subfeature']};
        const bug = {...feature, id:'TEAM-3', uuid:uuid(1003), parentId:sub.uuid,
          status:'Done', labels:['Complete', 'Clowder Bug']};
        state.issues.push(sub, bug);
        const parent = {Feature:feature, Subfeature:sub, Bug:bug}[level];
        const invalid = {...feature, id:'TEAM-4', uuid:uuid(1004), parentId:parent.uuid,
          status:'Developer', labels:['Development', level==='Feature'?'Clowder Subfeature':'Clowder Bug']};
        if (drift==='project') Object.assign(invalid, {projectId:uuid(999), projectMilestone:null});
        else if (drift==='team') invalid.teamId = uuid(999);
        else invalid.archivedAt = '2026-11-15T10:00:00Z';
        state.issues.push(invalid);
        const service = fakeTool(state);
        const childQueries = [];
        const callTool = async call => {
          const response = await service(call);
          if (call.tool!=='list_issues') return response;
          const args = call.arguments;
          if (args.parentId) childQueries.push(args);
          const data = JSON.parse(response.content[0].text);
          data.issues = data.issues.filter(issue =>
            (args.includeArchived || issue.archivedAt==null) &&
            (!providerFilters || ((!args.project || issue.projectId===args.project) &&
              (!args.team || issue.teamId===args.team))));
          return {content:[{type:'text', text:JSON.stringify(data)}]};
        };
        const receipt = {'schema-version':1, kind:'clowder-ready-for-merge-receipt', result:'passed',
          'generated-at':'2026-11-15T10:00:00Z', repository:'owner/repo',
          'tracker-provider':'linear', 'tracker-id':feature.id,
          'pull-request':'https://github.com/owner/repo/pull/1',
          'review-evidence':'clowder-attestation', 'reviewed-code-head':'a'.repeat(40),
          'final-pull-request-head':'b'.repeat(40), 'attestation-revision':'c'.repeat(64),
          'required-checks':[{name:'test', result:'passed'}]};
        const source = JSON.stringify(receipt)+'\n';
        const proof = path.join(directory, 'ready.json');
        await fs.writeFile(proof, source);
        const closure = {receipt:proof, sha256:createHash('sha256').update(source).digest('hex'),
          'pull-request':receipt['pull-request'], 'receipt-comment':receipt['pull-request']+'#issuecomment-42'};
        const runCommand = async (command, args) => {
          assert.equal(command, 'gh');
          return {stdout:JSON.stringify(args[0]==='pr' ? {
            state:'MERGED', headRefOid:'b'.repeat(40), mergedAt:'2026-11-15T10:03:00Z', reviewDecision:'',
          } : {html_url:closure['receipt-comment'], issue_url:'https://api.github.com/repos/owner/repo/issues/1',
            body:source, created_at:'2026-11-15T10:01:00Z', updated_at:'2026-11-15T10:01:00Z'})};
        };
        const adapter = new LinearAdapter({repo, config, callTool, runCommand});
        const {id, identifier, ...expected} = await adapter.readItem(feature.id);
        assert.equal(id, feature.uuid);
        assert.equal(identifier, feature.id);
        let outcome, error;
        try {
          outcome = await adapter.mutate({'schema-version':1, kind:'clowder-linear-mutation', provider:'linear',
            'mutation-id':'review-descendant-scope', operation:'transition', actor:'Product Manager',
            'item-reference':feature.id, expected, target:{...expected, status:'Done',
              'lifecycle-phase':'Complete', labels:[uuid(115), uuid(200)]},
            reason:'Close accepted Feature.', evidence:['artifact:accepted'], 'next-action':'Verify closure.', closure,
          }, {receiptPath:path.join(directory, 'closure.json')});
        } catch (caught) { error = caught.message; }
        results.push({level, drift, providerFilters, closed:feature.status==='Done',
          published:outcome?.result==='passed', invalidStatus:invalid.status,
          invalidRead:state.calls.some(([tool, args]) => tool==='get_issue' && [invalid.id, invalid.uuid].includes(args.id)),
          childQueries:childQueries.map(({parentId, project, team, includeArchived})=>({parentId, project, team, includeArchived})), error:error??null});
      } finally { await fs.rm(directory, {recursive:true, force:true}); }
    }
  }
}
process.stdout.write(JSON.stringify(results, null, 2)+'\n');
assert.ok(results.every(result=>!result.closed && !result.published),
  'Feature closure must reject every invalid native descendant before state writes and receipt publication');
