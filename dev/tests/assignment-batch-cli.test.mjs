import test from 'node:test';
import assert from 'node:assert/strict';
import {chmod, mkdir, mkdtemp, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

const run = promisify(execFile);
const root = path.resolve(new URL('../..', import.meta.url).pathname);
const cli = path.join(root, 'scripts', 'assignment-batch.mjs');

async function fixture(t) {
  const directory = await mkdtemp(path.join(tmpdir(), 'clowder-assignment-cli-'));
  const repo = path.join(directory, 'consumer');
  const fakeBin = path.join(directory, 'bin');
  const artifacts = path.join(directory, 'artifacts');
  await mkdir(path.join(repo, '.clowder'), {recursive: true});
  await mkdir(fakeBin);
  await mkdir(artifacts);
  await run('git', ['init', '-q', repo]);
  await writeFile(path.join(repo, '.clowder', 'project.yaml'), `tracker:\n  provider: jira\njira:\n  integration: acli\n  project-key: FIX\n  child-link-type: Child\n  lifecycle-phase-field: labels\n  user: account:fixture\n  rest-base-url: https://jira.example\ngithub:\n  repository: owner/repository\n`);
  const stateFile = path.join(directory, 'jira-state.json');
  const commentsFile = path.join(directory, 'jira-comments.json');
  const logFile = path.join(directory, 'jira.log');
  const marker = `CLOWDER_JIRA_CREATION v1 id=fixture sha256=${'a'.repeat(64)}`;
  await writeFile(stateFile, JSON.stringify({key: 'FIX-20', fields: {
    summary: 'Managed fixture', description: `Managed fixture\n\n${marker}`, status: {name: 'To Do'}, labels: ['Intake'],
    issuetype: {name: 'Subfeature'}, parent: {key: 'FIX-1', fields: {issuetype: {name: 'Stage'}}},
    issuelinks: [{id: 'link-1', type: {name: 'Child', outward: 'is child of'}, outwardIssue: {key: 'FIX-10', fields: {issuetype: {name: 'Feature'}}}}],
    assignee: {accountId: 'account:old', active: true}
  }}));
  await writeFile(commentsFile, '[]');
  await writeFile(logFile, '');
  const acli = path.join(fakeBin, 'acli');
  await writeFile(acli, `#!/usr/bin/env node
import fs from 'node:fs';
const args = process.argv.slice(2);
fs.appendFileSync(process.env.CLOWDER_FAKE_JIRA_LOG, args.join(' ') + '\\n');
const stateFile = process.env.CLOWDER_FAKE_JIRA_STATE;
const commentsFile = process.env.CLOWDER_FAKE_JIRA_COMMENTS;
const state = () => JSON.parse(fs.readFileSync(stateFile, 'utf8'));
const save = value => fs.writeFileSync(stateFile, JSON.stringify(value));
if (args.join(' ') === 'jira project view --key FIX --json') { console.log(JSON.stringify({self: 'https://jira.example/rest/api/3/project/10000'})); process.exit(0); }
if (args[0] === 'jira' && args[1] === 'workitem' && args[2] === 'search') { console.log(JSON.stringify([{key: 'FIX-20'}])); process.exit(0); }
if (args[0] === 'jira' && args[1] === 'workitem' && args[2] === 'view') { console.log(JSON.stringify(state())); process.exit(0); }
if (args[0] === 'jira' && args[1] === 'workitem' && args[2] === 'comment' && args[3] === 'list') { console.log(fs.readFileSync(commentsFile, 'utf8')); process.exit(0); }
if (args[0] === 'jira' && args[1] === 'workitem' && args[2] === 'comment' && args[3] === 'create') {
  const file = args[args.indexOf('--body-file') + 1]; const comments = JSON.parse(fs.readFileSync(commentsFile, 'utf8'));
  comments.push({body: fs.readFileSync(file, 'utf8')}); fs.writeFileSync(commentsFile, JSON.stringify(comments)); console.log(JSON.stringify({ok: true})); process.exit(0);
}
if (args[0] === 'jira' && args[1] === 'workitem' && args[2] === 'edit') {
  const value = state(); const summary = args[args.indexOf('--summary') + 1]; const descriptionFile = args[args.indexOf('--description-file') + 1];
  const assignee = args[args.indexOf('--assignee') + 1]; value.fields.summary = summary; value.fields.description = fs.readFileSync(descriptionFile, 'utf8'); value.fields.assignee = {accountId: assignee, active: true}; save(value); console.log(JSON.stringify({ok: true})); process.exit(0);
}
process.exit(64);
`);
  await chmod(acli, 0o755);
  const fetchShim = path.join(directory, 'fetch-shim.mjs');
  await writeFile(fetchShim, `globalThis.fetch = async () => ({ok: true, status: 200, json: async () => [{accountId: 'account:fixture', active: true}]});\n`);
  t.after(() => rm(directory, {recursive: true, force: true}));
  return {directory, repo, fakeBin, artifacts, stateFile, commentsFile, logFile, fetchShim};
}

test('CLI previews and applies a Jira batch through the real dispatcher and receipts', async t => {
  const f = await fixture(t);
  const allowlist = path.join(f.artifacts, 'allowlist.json');
  const plan = path.join(f.artifacts, 'assignment-plan.json');
  const receipts = path.join(f.artifacts, 'receipts');
  await writeFile(allowlist, JSON.stringify([{id: 'FIX-20', reason: 'Reviewed fixture assignment.', evidence: ['fixture:approved']} ]));
  const env = {PATH: `${f.fakeBin}:${process.env.PATH}`, CLOWDER_FAKE_JIRA_STATE: f.stateFile, CLOWDER_FAKE_JIRA_COMMENTS: f.commentsFile, CLOWDER_FAKE_JIRA_LOG: f.logFile, CLOWDER_JIRA_REST_AUTHORIZATION: 'Bearer fixture', NODE_OPTIONS: `--import=${f.fetchShim}`};
  const preview = await run(process.execPath, [cli, 'preview', '--repo', f.repo, '--plan', plan, '--allowlist', allowlist], {cwd: root, env: {...process.env, ...env}});
  const previewOutput = JSON.parse(preview.stdout);
  assert.equal(previewOutput.provider, 'jira');
  assert.equal(JSON.parse(await readFile(plan, 'utf8')).entries[0].classification, 'change');
  let apply;
  try { apply = await run(process.execPath, [cli, 'apply', '--repo', f.repo, '--plan', plan, '--receipt-dir', receipts], {cwd: root, env: {...process.env, ...env}}); }
  catch (error) { console.error(error.stdout, error.stderr, await readFile(f.logFile, 'utf8'), await readFile(f.stateFile, 'utf8')); throw error; }
  assert.equal(JSON.parse(apply.stdout).result, 'passed');
  assert.equal(JSON.parse(await readFile(f.stateFile, 'utf8')).fields.assignee.accountId, 'account:fixture');
  assert.equal(JSON.parse(await readFile(f.commentsFile, 'utf8')).length, 2);
  assert.ok((await readdir(receipts)).some(name => name.endsWith('.json')));
  const replay = await run(process.execPath, [cli, 'apply', '--repo', f.repo, '--plan', plan, '--receipt-dir', receipts], {cwd: root, env: {...process.env, ...env}});
  assert.equal(JSON.parse(replay.stdout).entries[0].status, 'replayed');
  assert.equal(JSON.parse(await readFile(f.commentsFile, 'utf8')).length, 2);
});

test('CLI rejects invalid operations and missing apply arguments', async () => {
  await assert.rejects(run(process.execPath, [cli, 'unsupported']), /unsupported assignment batch operation/);
  await assert.rejects(run(process.execPath, [cli, 'apply', '--repo', '/tmp/repo', '--plan', '/tmp/plan.json']), /apply requires --receipt-dir/);
});
