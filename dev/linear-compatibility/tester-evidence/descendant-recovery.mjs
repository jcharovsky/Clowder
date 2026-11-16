// Independent R1 public-mutation oracle, synthetic MCP/GitHub only.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath, pathToFileURL} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const adapterPath = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, 'scripts/linear-adapter.mjs');
const {LinearAdapter, STATUSES} = await import(pathToFileURL(adapterPath));
const {serviceState, fakeTool, uuid} = await import(path.join(root, 'dev/tests/fixtures/linear-service.mjs'));
const config = {project:'Scope', team:'TEAM', 'mcp-server':'linear',
  'phase-label-group':'Phases', 'type-label-group':'Types', 'required-statuses':STATUSES};
const results = [];
const minimal = ['id', 'uuid', 'teamId', 'projectId', 'projectMilestone', 'parentId'].sort();

for (const level of ['Feature', 'Subfeature', 'Bug']) {
  for (const fault of ['project', 'team', 'metadata-drift', 'page-error']) {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'clowder-tester-descendants-'));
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
      const sub = {...feature, id:'TEAM-2', uuid:uuid(1002), parentId:feature.id,
        status:'Done', labels:['Complete', 'Clowder Subfeature'], archivedAt:'2026-11-15T10:00:00Z'};
      const bug = {...feature, id:'TEAM-3', uuid:uuid(1003), parentId:sub.uuid,
        status:'Done', labels:['Complete', 'Clowder Bug'], archivedAt:'2026-11-15T10:00:00Z'};
      const parent = {Feature:feature, Subfeature:sub, Bug:bug}[level];
      const invalid = {...feature, id:'TEAM-4', uuid:uuid(1004), parentId:parent.id,
        status:'Developer', labels:['Development', level==='Feature'?'Clowder Subfeature':'Clowder Bug'],
        archivedAt:'2026-11-15T10:00:00Z'};
      if (fault==='project') invalid.projectId = uuid(900);
      if (fault==='team') invalid.teamId = uuid(901);
      const foreign = {...invalid, id:'OTHER-99', uuid:uuid(999), parentId:null,
        teamId:uuid(902), projectId:uuid(903), title:'Private unrelated issue', description:'Must remain unread'};
      state.issues.push(sub, bug, invalid, foreign);
      const service = fakeTool(state);
      let injecting = true;
      const callTool = async call => {
        const response = await service(call);
        const args = call.arguments;
        if (!injecting) return response;
        if (call.tool==='get_issue' && args.id===invalid.uuid && fault==='metadata-drift') {
          const raw = JSON.parse(response.content[0].text);
          raw.teamId = uuid(901);
          return {content:[{type:'text', text:JSON.stringify(raw)}]};
        }
        if (call.tool!=='list_issues' || args.parentId!==parent.uuid) return response;
        const data = JSON.parse(response.content[0].text);
        // A legitimate first page and an empty middle page must not hide the last page.
        const bad = data.issues.filter(row=>row.uuid===invalid.uuid);
        const good = data.issues.filter(row=>row.uuid!==invalid.uuid);
        if (args.cursor==='last' && fault==='page-error') throw Error('Synthetic final-page outage');
        const page = !args.cursor ? {issues:good, hasNextPage:true, cursor:'middle'}
          : args.cursor==='middle' ? {issues:[], hasNextPage:true, cursor:'last'}
          : {issues:bad, hasNextPage:false};
        return {content:[{type:'text', text:JSON.stringify(page)}]};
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
      let githubCalls = 0;
      const runCommand = async (command, args) => {
        assert.equal(command, 'gh');
        githubCalls++;
        return {stdout:JSON.stringify(args[0]==='pr' ? {
          state:'MERGED', headRefOid:'b'.repeat(40), mergedAt:'2026-11-15T10:03:00Z', reviewDecision:'',
        } : {html_url:closure['receipt-comment'], issue_url:'https://api.github.com/repos/owner/repo/issues/1',
          body:source, created_at:'2026-11-15T10:01:00Z', updated_at:'2026-11-15T10:01:00Z'})};
      };
      const adapter = new LinearAdapter({repo, config, callTool, runCommand});
      const {id, identifier, ...expected} = await adapter.readItem(feature.id);
      assert.equal(id, feature.uuid);
      assert.equal(identifier, feature.id);
      const request = {'schema-version':1, kind:'clowder-linear-mutation', provider:'linear',
        'mutation-id':'tester-r1-recovery', operation:'transition', actor:'Product Manager',
        'item-reference':feature.id, expected, target:{...expected, status:'Done',
          'lifecycle-phase':'Complete', labels:[uuid(115), uuid(200)]},
        reason:'Close independently verified hierarchy.', evidence:['artifact:accepted'],
        'next-action':'Verify closure.', closure};
      const invoke = name => adapter.mutate(request, {receiptPath:path.join(directory, name+'.json')});
      const expectedFailure = fault==='page-error' ? /Linear list_issues failed/
        : fault==='metadata-drift' ? /native descendant identity or scope changed/
        : /native descendant team or project drift/;
      let diagnostic;
      await assert.rejects(invoke('blocked'), error => {
        diagnostic = error.message;
        assert.match(diagnostic, expectedFailure);
        return true;
      });
      assert.equal(feature.status, 'To Do');
      const writes = () => state.calls.filter(([tool])=>tool.startsWith('save')).length;
      assert.equal(writes(), 0);
      await assert.rejects(fs.stat(path.join(directory, 'blocked.json')));
      assert.ok(state.calls.some(([tool, args])=>tool==='list_issues' && args.cursor==='last'));
      for (const [tool, args] of state.calls) {
        if (tool==='list_issues' && args.parentId) {
          assert.equal(args.project, undefined);
          assert.equal(args.team, undefined);
          assert.equal(args.includeArchived, true);
          assert.deepEqual([...args.fields].sort(), minimal);
        }
        if (tool==='get_issue' && [invalid.id, invalid.uuid].includes(args.id)) {
          assert.deepEqual([...args.fields].sort(), minimal, 'invalid descendant content must remain unread');
        }
      }
      // Simulate external repair, then use the exact same request ID and digest.
      injecting = false;
      state.issues.splice(state.issues.indexOf(invalid), 1);
      const applied = await invoke('recovered');
      assert.equal(applied.result, 'passed');
      assert.equal(feature.status, 'Done');
      const appliedWrites = writes();
      assert.equal(appliedWrites, 3, 'one issue transition plus intent/completion');
      const replay = await invoke('replayed');
      assert.equal(replay.mode, 'replayed');
      assert.equal(writes(), appliedWrites);
      assert.ok(githubCalls>=4, 'closure still requires actual published-proof verification');
      assert.equal(state.calls.some(([tool, args])=>tool==='get_issue' && [foreign.id, foreign.uuid].includes(args.id)), false);
      assert.ok(state.calls.filter(([tool])=>tool==='list_issues').every(([,args])=>args.parentId));
      results.push({level, fault, diagnostic, blockedBeforeWrites:true, invalidContentRead:false,
        archivedControlClosed:true, sameRequestRetry:applied.mode, replay:replay.mode, writes:appliedWrites});
    } finally {
      await fs.rm(directory, {recursive:true, force:true});
    }
  }
}
process.stdout.write(JSON.stringify({adapter:adapterPath, cases:results.length, results}, null, 2)+'\n');
