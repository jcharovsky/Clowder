import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAssignmentPlan,
  buildAssignmentPlan,
  cardSnapshot,
  createJiraAssignmentRequest,
  digest,
  validateAssignmentPlan
} from '../../scripts/assignment-batch.mjs';

const scope = {id: 'consumer-1', repository: 'example/clowder'};
const configDigest = digest({provider: 'linear', project: 'PROJECT', team: 'TEAM'});
const base = (id, overrides = {}) => ({
  provider: 'linear', identifier: id, project: 'PROJECT', team: 'TEAM', 'work-type': 'Feature', status: 'To Do',
  'lifecycle-phase': 'Intake', parent: null, 'linked-parent': null, assignee: 'user:old', summary: `Summary ${id}`,
  description: `Description ${id}`, labels: ['phase:intake', 'type:feature'], resources: [], provenance: {scope, marker: `creation:${id}`}, ...overrides
});

test('builds a digest-bound plan and requires positive consumer provenance', () => {
  const plan = buildAssignmentPlan({
    provider: 'linear', consumerScope: scope, sourceConfigDigest: configDigest, targetAssignee: 'user:new', generatedAt: '2026-12-14T12:00:00.000Z',
    entries: [
      base('TEAM-1', {assignee: 'user:new'}),
      base('TEAM-2'),
      base('TEAM-3', {provenance: {marker: 'generic-only'}}),
      base('TEAM-4', {archived: true}),
      base('TEAM-5', {provenance: {scope, marker: 'creation:TEAM-5', consumer: 'other-consumer'}})
    ]
  });
  assert.deepEqual(plan.entries.map(entry => entry.classification), ['already-matched', 'change', 'unresolved', 'unresolved', 'unresolved']);
  assert.equal(plan.entries[2].reason, 'consumer-provenance-not-proven');
  assert.match(plan['plan-digest'], /^[a-f0-9]{64}$/);
  assert.equal(JSON.stringify(plan).includes('Description TEAM-2'), false);
  assert.doesNotThrow(() => validateAssignmentPlan(plan, {provider: 'linear', consumerScope: scope, sourceConfigDigest: configDigest, targetAssignee: 'user:new'}));
  assert.throws(() => validateAssignmentPlan({...plan, 'target-assignee': 'user:other'}, {targetAssignee: 'user:new'}), /digest mismatch|target assignee changed/);
});

test('allows a legacy card only through an exact identifier with reason and evidence', () => {
  const plan = buildAssignmentPlan({
    provider: 'jira', consumerScope: scope, sourceConfigDigest: configDigest, targetAssignee: 'account:2', generatedAt: '2026-12-14T12:00:00.000Z',
    entries: [base('FIX-1', {provider: 'jira', key: 'FIX-1', assignee: 'account:1', provenance: {}})],
    allowlist: [{id: 'FIX-1', reason: 'Reviewed migration card.', evidence: ['ticket:approved']}]
  });
  assert.equal(plan.entries[0].classification, 'change');
  assert.equal(plan.entries[0].provenance.kind, 'legacy-allowlist');
  const unresolved = buildAssignmentPlan({
    provider: 'jira', consumerScope: scope, sourceConfigDigest: configDigest, targetAssignee: 'account:2', generatedAt: '2026-12-14T12:00:00.000Z',
    entries: [base('FIX-1', {provider: 'jira', key: 'FIX-1', assignee: 'account:1', provenance: {}})],
    allowlist: [{id: 'FIX-1', reason: '', evidence: []}]
  });
  assert.equal(unresolved.entries[0].classification, 'unresolved');
});

test('applies only assignee changes, rejects stale cards, and recovers deterministically', async () => {
  const cards = new Map([['TEAM-1', base('TEAM-1')], ['TEAM-2', base('TEAM-2')], ['TEAM-3', base('TEAM-3', {status: 'Done', 'lifecycle-phase': 'Complete'})]]);
  const plan = buildAssignmentPlan({
    provider: 'linear', consumerScope: scope, sourceConfigDigest: configDigest, targetAssignee: 'user:new', generatedAt: '2026-12-14T12:00:00.000Z',
    entries: [...cards.values()]
  });
  const writes = [];
  const receipts = new Map();
  const readCard = async id => structuredClone(cards.get(id));
  const applyAssignee = async ({card, targetAssignee, mutationID}) => {
    writes.push({id: card.identifier, mutationID});
    cards.get(card.identifier).assignee = targetAssignee;
    const receipt = {receipt: `receipt:${card.identifier}`, mutationID};
    receipts.set(mutationID, receipt);
    return receipt;
  };
  const verifyReplay = async ({mutationID}) => receipts.get(mutationID) ?? null;
  const result = await applyAssignmentPlan({plan, readCard, applyAssignee, verifyReplay});
  assert.equal(result.result, 'passed');
  assert.deepEqual(result.entries.map(entry => entry.status), ['changed', 'changed', 'changed']);
  assert.equal(writes.length, 3);
  assert.equal(writes[0].mutationID, `assignment-${plan['batch-id']}-TEAM-1`);
  const replay = await applyAssignmentPlan({plan, readCard, applyAssignee, verifyReplay});
  assert.deepEqual(replay.entries.map(entry => entry.status), ['replayed', 'replayed', 'replayed']);
  assert.equal(writes.length, 3);

  const outOfBand = await applyAssignmentPlan({plan, readCard, applyAssignee, verifyReplay: async () => null});
  assert.equal(outOfBand.result, 'partial');
  assert.deepEqual(outOfBand.entries.map(entry => entry.reason), ['stale-card-snapshot', 'stale-card-snapshot', 'stale-card-snapshot']);
  assert.equal(writes.length, 3);

  const staleCards = new Map([['TEAM-1', base('TEAM-1', {status: 'Developer'})]]);
  const stale = await applyAssignmentPlan({plan: buildAssignmentPlan({provider: 'linear', consumerScope: scope, sourceConfigDigest: configDigest, targetAssignee: 'user:new', generatedAt: '2026-12-14T12:00:00.000Z', entries: [base('TEAM-1')]}), readCard: async id => structuredClone(staleCards.get(id)), applyAssignee: async () => { throw new Error('must not write'); }});
  assert.equal(stale.result, 'partial');
  assert.equal(stale.entries[0].reason, 'stale-card-snapshot');
});

test('rereads already-matched entries and rejects assignee drift before reporting success', async () => {
  const preview = base('TEAM-9', {assignee: 'user:new'});
  const plan = buildAssignmentPlan({
    provider: 'linear', consumerScope: scope, sourceConfigDigest: configDigest, targetAssignee: 'user:new', generatedAt: '2026-12-14T12:00:00.000Z', entries: [preview]
  });
  let reads = 0;
  const result = await applyAssignmentPlan({
    plan,
    readCard: async () => { reads += 1; return base('TEAM-9', {assignee: 'user:other'}); },
    applyAssignee: async () => { throw new Error('already-matched drift must not write'); }
  });
  assert.equal(reads, 1);
  assert.equal(result.result, 'partial');
  assert.equal(result.entries[0].reason, 'stale-card-snapshot');
});

test('constructs an exact-key Jira edit that changes only the native assignee', () => {
  const request = createJiraAssignmentRequest({
    card: {key: 'FIX-42', 'work-type': 'Feature', 'stage-parent': 'FIX-1', 'linked-parent': 'FIX-2', summary: 'Summary', description: 'Description', assignee: 'account:1'},
    targetAssignee: 'account:2', mutationID: 'assignment-batch-FIX-42'
  });
  assert.equal(request.operation, 'edit');
  assert.equal(request.card.key, 'FIX-42');
  assert.deepEqual(request.edit.from, {summary: 'Summary', description: 'Description', assignee: 'account:1'});
  assert.deepEqual(request.edit.to, {summary: 'Summary', description: 'Description', assignee: 'account:2'});
  assert.equal(Object.keys(request.edit.to).length, 3);
  assert.deepEqual(cardSnapshot({identifier: 'FIX-42', provider: 'jira', scope: 'FIX', 'work-type': 'Feature', status: 'Done', 'lifecycle-phase': 'Complete', assignee: 'account:2'}).assignee, 'account:2');
});
