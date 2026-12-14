import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import YAML from 'yaml';
import {LinearAdapter, STATUSES} from '../../scripts/linear-adapter.mjs';
import {serviceState, fakeTool, uuid} from './fixtures/linear-service.mjs';

const root = path.resolve(import.meta.dirname, '../..');
const baseline = YAML.parse(await fs.readFile(path.join(root, 'templates/project-config-template.yaml'), 'utf8'));

function linearConfig(overrides = {}) {
  const config = structuredClone(baseline);
  delete config.jira;
  config.tracker.provider = 'linear';
  config.project.name = 'Fixture';
  config.github.repository = 'owner/repository';
  config.quality.commands.unit = 'true';
  config.quality['required-checks'] = ['test'];
  for (const key of Object.keys(config.approvals)) config.approvals[key] = 'Human';
  config.linear = {
    project: 'Scope', team: 'TEAM', user: uuid(900), integration: 'mcp',
    'mcp-server': 'linear', 'mcp-endpoint': 'https://mcp.linear.app/mcp',
    'milestone-policy': 'required', hierarchy: {'max-depth': 3},
    'phase-label-group': 'Phases', 'type-label-group': 'Types',
    'type-labels': {Feature: 'Clowder Feature', Subfeature: 'Clowder Subfeature', Bug: 'Clowder Bug', Chore: 'Clowder Chore'},
    'required-statuses': STATUSES,
    ...overrides
  };
  return config;
}

test('Linear Chore supports setup, gates, verified closure, child rejection, and legacy mappings', async t => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'clowder-linear-chore-'));
  t.after(() => fs.rm(temp, {recursive: true, force: true}));
  const repo = path.join(temp, 'repo');
  const bin = path.join(temp, 'bin');
  const stateFile = path.join(temp, 'service.json');
  await fs.mkdir(repo);
  await fs.mkdir(bin);
  execFileSync('git', ['init', '-q', '-b', 'main', repo]);
  execFileSync('git', ['-C', repo, 'config', 'user.name', 'Fixture']);
  execFileSync('git', ['-C', repo, 'config', 'user.email', 'fixture@example.invalid']);

  const state = serviceState();
  state.labels.push({id: uuid(203), name: 'Clowder Chore', parent: 'Types'});
  state.issues.push({
    id: 'TEAM-10', uuid: uuid(1010), title: 'Database migration', description: 'Approved Chore scope.',
    status: 'To Do', labels: ['Intake', 'Clowder Chore'], teamId: uuid(1), projectId: uuid(2), parentId: null,
    projectMilestone: {id: uuid(3), name: 'Epic'}, assigneeId: uuid(900), priority: {value: 3, name: 'Medium'}, attachments: []
  });
  await fs.writeFile(stateFile, JSON.stringify(state));
  await fs.symlink(path.join(root, 'dev/tests/fixtures/linear-codex'), path.join(bin, 'codex'));
  const env = {...process.env, PATH: `${bin}:${process.env.PATH}`, CLOWDER_LINEAR_FIXTURE: stateFile, CLOWDER_LINEAR_CODEX_BIN: path.join(bin, 'codex')};
  const call = (name, args = [], cwd = repo) => execFileSync(path.join(root, 'scripts', name), ['--repo', cwd, ...args], {env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']});

  call('onboard.sh', ['--provider', 'linear', '--linear-project', 'Scope', '--linear-team', 'TEAM']);
  const config = linearConfig();
  await fs.writeFile(path.join(repo, '.clowder/project.yaml'), YAML.stringify(config));
  const commit = (cwd = repo) => {
    execFileSync('git', ['-C', cwd, 'add', '.']);
    execFileSync('git', ['-C', cwd, 'commit', '-qm', 'test: chore fixture.']);
    return execFileSync('git', ['-C', cwd, 'rev-parse', 'HEAD'], {encoding: 'utf8'}).trim();
  };
  commit();

  call('start-feature.sh', ['--local', '--work-type', 'Chore', 'linear:TEAM-10', 'db-migration']);
  const wt = path.join(temp, '.clowder-worktrees', 'TEAM-10-db-migration');
  const feature = path.join(wt, 'docs/features/TEAM-10-db-migration');
  const manifestPath = path.join(feature, 'feature.yaml');
  let manifest = YAML.parse(await fs.readFile(manifestPath, 'utf8'));
  assert.equal(manifest.feature['work-type'], 'Chore');
  assert.equal(JSON.parse(call('check-feature.sh', ['--json'], wt)).ok, true);

  for (const name of ['PRD', 'TECHNICAL_DESIGN', 'TEST_PLAN']) await fs.writeFile(path.join(feature, `${name}.md`), '# Approved artifact\n\nAccepted Chore behavior.\n');
  for (const name of ['developer', 'tester', 'reviewer']) await fs.writeFile(path.join(feature, 'evidence', `${name}.md`), '# Evidence\n\n| Field | Value |\n| --- | --- |\n| Status | Approved |\n');
  const head = commit(wt);
  const prdHash = execFileSync('bash', ['-c', 'source "$1/scripts/lib.sh"; approval_revision "$2" "$3" "$4"', 'fixture', root, wt, feature, 'prd'], {encoding: 'utf8'}).trim();
  const archHash = execFileSync('bash', ['-c', 'source "$1/scripts/lib.sh"; approval_revision "$2" "$3" "$4"', 'fixture', root, wt, feature, 'architecture'], {encoding: 'utf8'}).trim();
  for (const [approval, revision] of [['prd', prdHash], ['architecture', archHash], ['testing', head], ['review', head]]) {
    call('record-approval.sh', ['--approval', approval, '--by', 'Human', '--revision', revision], wt);
  }
  manifest = YAML.parse(await fs.readFile(manifestPath, 'utf8'));
  manifest.feature['pull-request'] = 'https://github.com/owner/repository/pull/10';
  await fs.writeFile(manifestPath, YAML.stringify(manifest));
  await fs.writeFile(path.join(feature, 'PULL_REQUEST.md'), '# Accepted pull request\n\nApproved Chore merge evidence.\n');
  const deliveryScope = {
    'schema-version': 1, kind: 'clowder-delivery-scope', mode: 'complete', feature: 'TEAM-10',
    included: ['TEAM-10'], deferred: [], 'reviewed-code-head': head, 'final-pull-request-head': null,
    'pull-request': 'https://github.com/owner/repository/pull/10', 'delivery-id': 'chore-delivery-1',
    'native-descendants': [], evidence: [{id: 'TEAM-10', implemented: true, tested: true, reviewer: {status: 'approved', head}, ci: {status: 'passed', head}}], approval: null
  };
  await fs.writeFile(path.join(feature, 'DELIVERY_SCOPE.json'), `${JSON.stringify(deliveryScope)}\n`);
  call('record-approval.sh', ['--approval', 'merge', '--by', 'Human', '--revision', head, '--delivery-scope', path.join(feature, 'DELIVERY_SCOPE.json')], wt);
  const finalHead = commit(wt);
  await fs.writeFile(path.join(bin, 'gh'), `#!/usr/bin/env node\nconsole.log(JSON.stringify({state:'OPEN',isDraft:false,headRefOid:'${finalHead}',reviewDecision:'APPROVED',statusCheckRollup:[{name:'test',status:'COMPLETED',conclusion:'SUCCESS'}]}));\n`, {mode: 0o755});
  const readyReceiptPath = path.join(temp, 'chore-ready-for-merge.json');
  call('check-feature.sh', ['--gate', 'ready-for-merge', '--receipt', readyReceiptPath, '--json'], wt);
  const readySource = await fs.readFile(readyReceiptPath, 'utf8');
  const readyReceipt = JSON.parse(readySource);
  assert.equal(readyReceipt.result, 'passed');
  assert.equal(readyReceipt['tracker-id'], 'TEAM-10');

  const liveState = JSON.parse(await fs.readFile(stateFile, 'utf8'));
  const closure = {receipt: readyReceiptPath, sha256: createHash('sha256').update(readySource).digest('hex'), 'pull-request': readyReceipt['pull-request'], 'receipt-comment': `${readyReceipt['pull-request']}#issuecomment-10`};
  const delivery = {receipt: readyReceiptPath, 'receipt-sha256': closure.sha256, 'scope-digest': readyReceipt['delivery-scope-digest'], item: 'TEAM-10', 'receipt-comment': closure['receipt-comment']};
  const generatedAt = Date.parse(readyReceipt['generated-at']);
  const commentTime = new Date(generatedAt + 1000).toISOString();
  const mergedTime = new Date(generatedAt + 2000).toISOString();
  const runCommand = async (command, args) => {
    if (command === 'git') return {stdout: args.includes('rev-parse') ? `${finalHead}\n` : ''};
    assert.equal(command, 'gh');
    return {stdout: JSON.stringify(args[0] === 'pr' ? {state: 'MERGED', headRefOid: finalHead, mergedAt: mergedTime, mergeCommit: {oid: finalHead}, reviewDecision: 'APPROVED'} : {html_url: closure['receipt-comment'], issue_url: 'https://api.github.com/repos/owner/repository/issues/10', body: readySource, created_at: commentTime, updated_at: commentTime})};
  };
  const adapter = new LinearAdapter({repo, config: config.linear, callTool: fakeTool(liveState), runCommand});
  const {id: _id, identifier: _identifier, ...expected} = await adapter.readItem('TEAM-10');
  const closeRequest = {
    'schema-version': 1, kind: 'clowder-linear-mutation', provider: 'linear', 'mutation-id': 'close-chore-10',
    operation: 'transition', actor: 'Product Manager', 'item-reference': 'TEAM-10',
    expected, target: {...expected, status: 'Done', 'lifecycle-phase': 'Complete', labels: [uuid(115), uuid(203)]},
    reason: 'Verified Chore closure.', evidence: ['artifact:accepted'], 'next-action': 'Archive Chore.', closure, delivery
  };
  const closed = await adapter.mutate(closeRequest, {receiptPath: path.join(temp, 'chore-closed.json')});
  assert.equal(closed.result, 'passed');
  assert.equal(liveState.issues.find(i => i.id === 'TEAM-10').status, 'Done');
  const replayed = await adapter.mutate(closeRequest, {receiptPath: path.join(temp, 'chore-replayed.json')});
  assert.equal(replayed.mode, 'replayed');

  const savesBefore = liveState.calls.filter(([tool]) => tool === 'save_issue').length;
  await assert.rejects(adapter.mutate({
    'schema-version': 1, kind: 'clowder-linear-mutation', provider: 'linear', 'mutation-id': 'nested-chore-reject',
    operation: 'create', actor: 'Product Manager', 'item-reference': null, expected: null,
    target: {
      'work-type': 'Chore', project: uuid(2), team: uuid(1), milestone: uuid(3), parent: uuid(1001),
      status: 'To Do', 'lifecycle-phase': 'Intake', summary: 'Invalid nested chore', description: 'Must fail.',
      labels: [uuid(100), uuid(203)], assignee: uuid(900), priority: 3, resources: []
    },
    reason: 'Attempt nested chore.', evidence: ['test:reject'], 'next-action': 'Reject before write.'
  }, {receiptPath: path.join(temp, 'nested-chore.json')}), /Chore must be top level/);
  assert.equal(liveState.calls.filter(([tool]) => tool === 'save_issue').length, savesBefore);

  const legacyState = serviceState();
  const legacyAdapter = new LinearAdapter({
    repo,
    config: linearConfig({'type-labels': {Feature: 'Clowder Feature', Subfeature: 'Clowder Subfeature', Bug: 'Clowder Bug'}}).linear,
    callTool: fakeTool(legacyState)
  });
  const legacyFeature = await legacyAdapter.readItem('TEAM-1');
  assert.equal(legacyFeature['work-type'], 'Feature');
});

test('Jira Chore supports setup, gates, verified closure, child rejection, and legacy mappings', async t => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'clowder-jira-chore-'));
  t.after(() => fs.rm(temp, {recursive: true, force: true}));
  const repo = path.join(temp, 'repo');
  const fakeBin = path.join(temp, 'bin');
  const stateFile = path.join(temp, 'jira-state.json');
  const commentsFile = path.join(temp, 'jira-comments.json');
  const logFile = path.join(temp, 'jira.log');
  await fs.mkdir(path.join(repo, '.clowder'), {recursive: true});
  await fs.mkdir(fakeBin);
  execFileSync('git', ['init', '-q', '-b', 'main', repo]);
  execFileSync('git', ['-C', repo, 'config', 'user.name', 'Fixture']);
  execFileSync('git', ['-C', repo, 'config', 'user.email', 'fixture@example.invalid']);

  const config = structuredClone(baseline);
  config.project.name = 'Jira Chore Fixture';
  config.jira = {
    integration: 'acli',
    'project-key': 'FIX',
    'child-link-type': 'Child',
    'lifecycle-phase-field': 'labels',
    user: 'account:fixture'
  };
  config.github.repository = 'owner/repository';
  config.quality.commands.unit = 'true';
  config.quality['required-checks'] = ['test'];
  for (const key of Object.keys(config.approvals)) config.approvals[key] = 'Human';
  await fs.writeFile(path.join(repo, '.clowder/project.yaml'), YAML.stringify(config));
  execFileSync('git', ['-C', repo, 'add', '.']);
  execFileSync('git', ['-C', repo, 'commit', '-qm', 'test: jira chore fixture.']);

  const env = {...process.env, PATH: `${fakeBin}:${process.env.PATH}`, CLOWDER_FAKE_JIRA_STATE: stateFile, CLOWDER_FAKE_JIRA_COMMENTS: commentsFile, CLOWDER_FAKE_JIRA_LOG: logFile};
  execFileSync(path.join(root, 'scripts/start-feature.sh'), ['--repo', repo, '--local', '--work-type', 'Chore', 'FIX-10', 'tracker-migration'], {env, encoding: 'utf8'});
  const wt = path.join(temp, '.clowder-worktrees', 'FIX-10-tracker-migration');
  const manifest = YAML.parse(await fs.readFile(path.join(wt, 'docs/features/FIX-10-tracker-migration/feature.yaml'), 'utf8'));
  assert.equal(manifest.feature['work-type'], 'Chore');
  const checkResult = JSON.parse(execFileSync(path.join(root, 'scripts/check-feature.sh'), ['--repo', wt, '--json'], {env, encoding: 'utf8'}));
  assert.equal(checkResult.ok, true);

  const cards = {
    'FIX-1': {key: 'FIX-1', fields: {summary: 'Stage 1', description: 'Stage', status: {name: 'To Do'}, labels: ['Intake'], issuetype: {name: 'Stage'}, parent: null, issuelinks: []}},
    'FIX-2': {key: 'FIX-2', fields: {summary: 'Epic 1', description: 'Epic', status: {name: 'To Do'}, labels: ['Intake'], issuetype: {name: 'Epic'}, parent: {key: 'FIX-1', fields: {issuetype: {name: 'Stage'}}}, issuelinks: []}},
    'FIX-3': {key: 'FIX-3', fields: {summary: 'Feature 1', description: 'Feature', status: {name: 'To Do'}, labels: ['Intake'], issuetype: {name: 'Feature'}, parent: {key: 'FIX-1', fields: {issuetype: {name: 'Stage'}}}, issuelinks: [{id: 'l-3', type: {name: 'Child', outward: 'is child of'}, outwardIssue: {key: 'FIX-2', fields: {issuetype: {name: 'Epic'}}}}]}},
    'FIX-10': {key: 'FIX-10', fields: {summary: 'Tracker migration', description: 'Approved Chore', status: {name: 'To Do'}, labels: ['Ready-for-Merge'], issuetype: {name: 'Chore'}, parent: {key: 'FIX-1', fields: {issuetype: {name: 'Stage'}}}, issuelinks: [{id: 'l-10', type: {name: 'Child', outward: 'is child of'}, outwardIssue: {key: 'FIX-2', fields: {issuetype: {name: 'Epic'}}}}], assignee: {accountId: 'account:fixture', active: true}}}
  };
  await fs.writeFile(stateFile, JSON.stringify(cards));
  await fs.writeFile(commentsFile, '{}');
  await fs.writeFile(logFile, '');
  const acli = path.join(fakeBin, 'acli');
  await fs.writeFile(acli, `#!/usr/bin/env node
import fs from 'node:fs';
const args = process.argv.slice(2);
fs.appendFileSync(process.env.CLOWDER_FAKE_JIRA_LOG, args.join(' ') + '\\n');
const stateFile = process.env.CLOWDER_FAKE_JIRA_STATE;
const commentsFile = process.env.CLOWDER_FAKE_JIRA_COMMENTS;
const load = () => JSON.parse(fs.readFileSync(stateFile, 'utf8'));
const save = value => fs.writeFileSync(stateFile, JSON.stringify(value));
const loadComments = () => JSON.parse(fs.readFileSync(commentsFile, 'utf8'));
const saveComments = value => fs.writeFileSync(commentsFile, JSON.stringify(value));
if (args[0] === 'jira' && args[1] === 'workitem' && args[2] === 'view') {
  const key = args[3];
  const card = load()[key];
  if (!card) process.exit(1);
  console.log(JSON.stringify(card));
  process.exit(0);
}
if (args[0] === 'jira' && args[1] === 'workitem' && args[2] === 'comment' && args[3] === 'list') {
  const key = args[args.indexOf('--key') + 1];
  console.log(JSON.stringify(loadComments()[key] ?? []));
  process.exit(0);
}
if (args[0] === 'jira' && args[1] === 'workitem' && args[2] === 'comment' && args[3] === 'create') {
  const key = args[args.indexOf('--key') + 1];
  const file = args[args.indexOf('--body-file') + 1];
  const all = loadComments();
  all[key] = [...(all[key] ?? []), {body: fs.readFileSync(file, 'utf8')}];
  saveComments(all);
  console.log(JSON.stringify({ok: true}));
  process.exit(0);
}
if (args[0] === 'jira' && args[1] === 'workitem' && args[2] === 'edit') {
  const key = args[args.indexOf('--key') + 1];
  const state = load();
  const labelsIdx = args.indexOf('--labels');
  if (labelsIdx !== -1) state[key].fields.labels = [args[labelsIdx + 1]];
  save(state);
  console.log(JSON.stringify({ok: true}));
  process.exit(0);
}
if (args[0] === 'jira' && args[1] === 'workitem' && args[2] === 'transition') {
  const key = args[args.indexOf('--key') + 1];
  const status = args[args.indexOf('--status') + 1];
  const state = load();
  state[key].fields.status = {name: status};
  save(state);
  console.log(JSON.stringify({ok: true}));
  process.exit(0);
}
process.exit(64);
`, {mode: 0o755});

  const nestedChoreReq = path.join(temp, 'nested-chore.json');
  await fs.writeFile(nestedChoreReq, JSON.stringify({
    'schema-version': 1, kind: 'clowder-jira-mutation', 'mutation-id': 'create-nested-chore', operation: 'create',
    actor: 'Product Manager',
    card: {'work-type': 'Chore', 'stage-parent': 'FIX-1', 'linked-parent': 'FIX-3'},
    create: {summary: 'Nested Chore', description: 'Must be rejected.', status: 'To Do', 'lifecycle-phase': 'Intake', reason: 'Test nested chore rejection.', evidence: ['test:reject'], 'next-action': 'Reject before create.'}
  }));
  assert.throws(
    () => execFileSync(path.join(root, 'scripts/tracker-mutate.sh'), ['--repo', repo, '--request', nestedChoreReq, '--receipt', path.join(temp, 'nested-chore-receipt.json'), '--json'], {env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']}),
    error => /Chore linked parent must be an Epic/.test(error.stderr.toString())
  );
  assert.equal((await fs.readFile(logFile, 'utf8')).includes('workitem create'), false);

  const closeReq = path.join(temp, 'close-chore.json');
  const closeReceipt = path.join(temp, 'close-chore-receipt.json');
  await fs.writeFile(closeReq, JSON.stringify({
    'schema-version': 1, kind: 'clowder-jira-mutation', 'mutation-id': 'close-jira-chore-10', operation: 'transition',
    actor: 'Product Manager',
    card: {key: 'FIX-10', 'work-type': 'Chore', 'stage-parent': 'FIX-1', 'linked-parent': 'FIX-2'},
    transition: {from: 'To Do', to: 'Done', reason: 'Verified Chore closure.', evidence: ['pr:merged', 'receipt:passed'], 'next-action': 'Complete Chore.'},
    'lifecycle-phase': {from: 'Ready for Merge', to: 'Complete'}
  }));
  const closedOut = JSON.parse(execFileSync(path.join(root, 'scripts/tracker-mutate.sh'), ['--repo', repo, '--request', closeReq, '--receipt', closeReceipt, '--json'], {env, encoding: 'utf8'}));
  assert.equal(closedOut.ok, true);
  assert.equal(closedOut.card, 'FIX-10');
  const closedState = JSON.parse(await fs.readFile(stateFile, 'utf8'));
  assert.equal(closedState['FIX-10'].fields.status.name, 'Done');
  assert.deepEqual(closedState['FIX-10'].fields.labels, ['Complete']);
  const closedReceiptBody = JSON.parse(await fs.readFile(closeReceipt, 'utf8'));
  assert.equal(closedReceiptBody.result, 'passed');

  const legacyConfig = structuredClone(config);
  delete legacyConfig.jira.user;
  delete legacyConfig.jira['rest-base-url'];
  await fs.writeFile(path.join(repo, '.clowder/project.yaml'), YAML.stringify(legacyConfig));
  const legacyDryRun = execFileSync(path.join(root, 'scripts/start-feature.sh'), ['--repo', repo, '--dry-run', 'FIX-3', 'legacy-feature'], {env, encoding: 'utf8'});
  assert.match(legacyDryRun, /branch=feat\/FIX-3-legacy-feature/);
});
