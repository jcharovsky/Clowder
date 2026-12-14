#!/usr/bin/env node

import {createHash} from 'node:crypto';

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const check = (condition, message) => { if (!condition) throw new Error(message); };

export const canonical = value => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (object(value)) return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
};

export const digest = value => createHash('sha256').update(canonical(value)).digest('hex');

function cardID(card) {
  return card?.identifier ?? card?.id ?? card?.key;
}

function providerScope(card) {
  return card?.['provider-scope'] ?? card?.scope ?? card?.project ?? card?.team ?? null;
}

function contentDigest(card) {
  return card?.['content-digest'] ?? card?.contentDigest ?? digest({summary: card?.summary ?? '', description: card?.description ?? ''});
}

function relationshipDigest(card) {
  return card?.['relationship-digest'] ?? card?.relationshipDigest ?? digest({
    parent: card?.parent ?? card?.['native-parent'] ?? card?.stageParent ?? card?.['stage-parent'] ?? null,
    linkedParent: card?.['linked-parent'] ?? card?.linkedParent ?? null,
    labels: card?.labels ?? [],
    resources: card?.resources ?? []
  });
}

function provenanceDigest(card) {
  return card?.['provenance-digest'] ?? card?.provenanceDigest ?? digest(card?.provenance ?? null);
}

export function cardSnapshot(card) {
  const id = cardID(card);
  check(typeof id === 'string' && id.length > 0, 'assignment card is missing a public identifier');
  return {
    id,
    provider: card.provider,
    scope: providerScope(card),
    'work-type': card['work-type'] ?? card.workType ?? null,
    status: card.status ?? null,
    'lifecycle-phase': card['lifecycle-phase'] ?? card.lifecyclePhase ?? null,
    parent: card.parent ?? card['native-parent'] ?? card.stageParent ?? card['stage-parent'] ?? null,
    'linked-parent': card['linked-parent'] ?? card.linkedParent ?? null,
    assignee: card.assignee ?? card.assigneeId ?? null,
    'content-digest': contentDigest(card),
    'relationship-digest': relationshipDigest(card),
    'provenance-digest': provenanceDigest(card),
    archived: card.archived === true || card.archivedAt != null,
    locked: card.locked === true
  };
}

function scopeIdentity(scope) {
  if (typeof scope === 'string') return scope;
  if (!object(scope)) return null;
  return scope.id ?? scope['consumer-id'] ?? scope.consumer ?? scope.repository ?? null;
}

function sanitizedProvenance(card, scope, allowlist = []) {
  const id = cardID(card);
  const raw = object(card?.provenance) ? card.provenance : {};
  const expected = scopeIdentity(scope);
  const expectedProviderScope = object(scope) ? scope['provider-scope'] : undefined;
  const conflictingProviderScope = expectedProviderScope !== undefined && providerScope(card) !== expectedProviderScope;
  const conflictingConsumer = raw.consumer !== undefined && raw.consumer !== expected || raw['consumer-id'] !== undefined && raw['consumer-id'] !== expected;
  const expectedRepository = object(scope) ? scope.repository : undefined;
  const conflictingRepository = expectedRepository !== undefined && raw.repository !== undefined && raw.repository !== expectedRepository;
  const allow = allowlist.find(entry => object(entry) && entry.id === id);
  const allowlisted = Boolean(allow && typeof allow.reason === 'string' && allow.reason.trim() && Array.isArray(allow.evidence) && allow.evidence.length > 0 && allow.evidence.every(value => typeof value === 'string' && value.trim()));
  const exactScope = raw.scope === scope || raw['consumer-scope'] === scope || canonical(raw.scope) === canonical(scope) || canonical(raw['consumer-scope']) === canonical(scope) || raw.consumer === expected || raw['consumer-id'] === expected;
  const marker = typeof raw.marker === 'string' && raw.marker.trim().length > 0;
  const positive = !conflictingProviderScope && !conflictingConsumer && !conflictingRepository && (allowlisted || exactScope && (marker || raw['manifest-id'] === expected || raw['repository'] === expectedRepository));
  const evidence = allowlisted ? {kind: 'legacy-allowlist', id, reason: allow.reason.trim(), evidence: allow.evidence.map(value => value.trim())} : {
    kind: positive ? 'consumer-scope' : conflictingProviderScope || conflictingConsumer || conflictingRepository ? 'conflict' : marker ? 'marker-without-consumer-scope' : 'missing-consumer-scope',
    ...(exactScope ? {consumer: expected} : {}),
    ...(marker ? {marker: digest(raw.marker)} : {})
  };
  return {positive, conflict: conflictingProviderScope || conflictingConsumer || conflictingRepository, evidence};
}

export function classifyAssignment({card, provider, targetAssignee, consumerScope, allowlist = []} = {}) {
  const snapshot = cardSnapshot(card);
  if (provider !== undefined && card.provider !== undefined && card.provider !== provider) return {classification: 'unresolved', reason: 'provider-mismatch', snapshot, provenance: {kind: 'provider-mismatch'}};
  const provenance = sanitizedProvenance(card, consumerScope, allowlist);
  if (snapshot.archived) return {classification: 'unresolved', reason: 'archived-card', snapshot, provenance: provenance.evidence};
  if (snapshot.locked) return {classification: 'unresolved', reason: 'provider-locked-card', snapshot, provenance: provenance.evidence};
  if (provenance.conflict) return {classification: 'unresolved', reason: 'conflicting-consumer-provenance', snapshot, provenance: provenance.evidence};
  if (!provenance.positive) return {classification: 'unresolved', reason: 'consumer-provenance-not-proven', snapshot, provenance: provenance.evidence};
  if (snapshot.assignee === targetAssignee) return {classification: 'already-matched', snapshot, provenance: provenance.evidence};
  return {classification: 'change', snapshot, provenance: provenance.evidence};
}

export function buildAssignmentPlan({provider, consumerScope, sourceConfigDigest, targetAssignee, entries = [], generatedAt = new Date().toISOString(), batchID = `assignment-${digest({provider, consumerScope, sourceConfigDigest, targetAssignee, generatedAt}).slice(0, 16)}`, allowlist = []} = {}) {
  check(['jira', 'linear'].includes(provider), 'assignment plan provider is unsupported');
  check(consumerScope !== undefined && consumerScope !== null, 'assignment plan consumer scope is required');
  check(/^[a-f0-9]{64}$/.test(sourceConfigDigest ?? ''), 'assignment plan source configuration digest is invalid');
  check(typeof targetAssignee === 'string' && targetAssignee.length > 0, 'assignment plan target assignee is required');
  check(typeof generatedAt === 'string' && Number.isFinite(Date.parse(generatedAt)), 'assignment plan generation time is invalid');
  check(Array.isArray(entries), 'assignment plan entries must be an array');
  const planned = entries.map(card => {
    const classification = classifyAssignment({card, provider, targetAssignee, consumerScope, allowlist});
    return {
      'card-id': classification.snapshot.id,
      classification: classification.classification,
      reason: classification.reason ?? null,
      'expected-snapshot': classification.snapshot,
      'expected-snapshot-digest': digest(classification.snapshot),
      provenance: classification.provenance
    };
  });
  check(new Set(planned.map(entry => entry['card-id'])).size === planned.length, 'assignment plan contains duplicate card identifiers');
  const body = {
    'schema-version': 1,
    kind: 'clowder-assignment-plan',
    provider,
    'consumer-scope': consumerScope,
    'source-config-digest': sourceConfigDigest,
    'target-assignee': targetAssignee,
    'target-assignee-digest': digest(targetAssignee),
    'generated-at': generatedAt,
    'batch-id': batchID,
    entries: planned
  };
  return {...body, 'plan-digest': digest(body)};
}

export function validateAssignmentPlan(plan, context = {}) {
  check(object(plan) && plan.kind === 'clowder-assignment-plan' && plan['schema-version'] === 1, 'invalid assignment plan');
  const {['plan-digest']: planDigest, ...body} = plan;
  check(typeof planDigest === 'string' && /^[a-f0-9]{64}$/.test(planDigest) && digest(body) === planDigest, 'assignment plan digest mismatch');
  check(context.provider === undefined || context.provider === plan.provider, 'assignment plan provider changed');
  check(context.consumerScope === undefined || canonical(context.consumerScope) === canonical(plan['consumer-scope']), 'assignment plan consumer scope changed');
  check(context.sourceConfigDigest === undefined || context.sourceConfigDigest === plan['source-config-digest'], 'assignment plan source configuration changed');
  check(context.targetAssignee === undefined || context.targetAssignee === plan['target-assignee'], 'assignment plan target assignee changed');
  check(plan['target-assignee-digest'] === digest(plan['target-assignee']), 'assignment plan target digest mismatch');
  check(Array.isArray(plan.entries) && new Set(plan.entries.map(entry => entry['card-id'])).size === plan.entries.length, 'assignment plan entries are invalid or duplicated');
  for (const entry of plan.entries) {
    check(['already-matched', 'change', 'unresolved'].includes(entry.classification), 'assignment plan classification is invalid');
    check(entry['expected-snapshot-digest'] === digest(entry['expected-snapshot']), 'assignment plan expected snapshot digest mismatch');
  }
  return plan;
}

function preserveSnapshot(snapshot) {
  const preserved = {...snapshot};
  delete preserved.assignee;
  return preserved;
}

function mutationID(plan, cardID) {
  const safe = String(cardID).replace(/[^A-Za-z0-9._:-]/g, '_');
  return `assignment-${plan['batch-id']}-${safe}`.slice(0, 128);
}

export async function applyAssignmentPlan({plan, context = {}, readCard, applyAssignee, actor = 'Orchestrator'} = {}) {
  validateAssignmentPlan(plan, context);
  check(typeof readCard === 'function', 'assignment apply requires a card reader');
  check(typeof applyAssignee === 'function', 'assignment apply requires a provider writer');
  const results = [];
  for (const entry of plan.entries) {
    if (entry.classification === 'already-matched') {
      results.push({'card-id': entry['card-id'], status: 'already-matched'});
      continue;
    }
    if (entry.classification === 'unresolved') {
      results.push({'card-id': entry['card-id'], status: 'unresolved', reason: entry.reason});
      continue;
    }
    let current;
    try { current = await readCard(entry['card-id']); } catch { results.push({'card-id': entry['card-id'], status: 'unresolved', reason: 'card-read-failed'}); continue; }
    const currentSnapshot = cardSnapshot(current);
    if (currentSnapshot.assignee === plan['target-assignee'] && digest(preserveSnapshot(currentSnapshot)) === digest(preserveSnapshot(entry['expected-snapshot']))) {
      results.push({'card-id': entry['card-id'], status: 'replayed'});
      continue;
    }
    if (digest(currentSnapshot) !== entry['expected-snapshot-digest']) {
      results.push({'card-id': entry['card-id'], status: 'unresolved', reason: 'stale-card-snapshot'});
      continue;
    }
    const provenanceStillProven = ['consumer-scope', 'legacy-allowlist'].includes(entry.provenance?.kind);
    if (!provenanceStillProven) {
      results.push({'card-id': entry['card-id'], status: 'unresolved', reason: 'consumer-provenance-not-proven'});
      continue;
    }
    if (currentSnapshot.assignee === plan['target-assignee']) {
      results.push({'card-id': entry['card-id'], status: 'replayed'});
      continue;
    }
    const id = mutationID(plan, entry['card-id']);
    try {
      const receipt = await applyAssignee({card: current, targetAssignee: plan['target-assignee'], mutationID: id, actor, planDigest: plan['plan-digest']});
      const after = cardSnapshot(await readCard(entry['card-id']));
      if (after.assignee !== plan['target-assignee']) throw new Error('assignment target did not verify');
      if (digest(preserveSnapshot(after)) !== digest(preserveSnapshot(currentSnapshot))) throw new Error('assignment changed protected card state');
      results.push({'card-id': entry['card-id'], status: 'changed', 'mutation-id': id, receipt: receipt ?? null});
    } catch (error) {
      try {
        const recovered = cardSnapshot(await readCard(entry['card-id']));
        if (recovered.assignee === plan['target-assignee'] && digest(preserveSnapshot(recovered)) === digest(preserveSnapshot(currentSnapshot))) {
          results.push({'card-id': entry['card-id'], status: 'recovered', 'mutation-id': id});
          continue;
        }
      } catch { /* keep the original failure classification */ }
      results.push({'card-id': entry['card-id'], status: 'unresolved', reason: 'provider-write-unverified', 'mutation-id': id});
    }
  }
  const successful = new Set(['already-matched', 'changed', 'replayed', 'recovered']);
  const result = results.every(item => successful.has(item.status)) ? 'passed' : 'partial';
  return {kind: 'clowder-assignment-result', 'schema-version': 1, provider: plan.provider, 'plan-digest': plan['plan-digest'], result, entries: results};
}

export function createJiraAssignmentRequest({card, targetAssignee, mutationID: id, actor = 'Orchestrator', reason = 'Apply reviewed configured-assignee plan.', evidence = ['assignment-plan'], nextAction = 'Verify the assignment receipt.'} = {}) {
  check(typeof card?.summary === 'string' && card.summary.length > 0, 'Jira assignment card summary is required');
  check(typeof card?.description === 'string' && card.description.length > 0, 'Jira assignment card description is required');
  check(typeof card?.key === 'string' || typeof card?.identifier === 'string', 'Jira assignment card key is required');
  const key = card.key ?? card.identifier;
  const from = {summary: card.summary, description: card.description, assignee: card.assignee ?? null};
  const to = {...from, assignee: targetAssignee};
  return {
    'schema-version': 1,
    kind: 'clowder-jira-mutation',
    'mutation-id': id,
    operation: 'edit',
    actor,
    card: {key, 'work-type': card['work-type'] ?? card.workType, 'stage-parent': card['stage-parent'] ?? card.stageParent ?? null, 'linked-parent': card['linked-parent'] ?? card.linkedParent ?? null},
    edit: {from, to, reason, evidence, 'next-action': nextAction}
  };
}

export async function applyLinearAssignmentPlan({adapter, ...options} = {}) {
  check(adapter && typeof adapter.readItem === 'function' && typeof adapter.previewMetadata === 'function' && typeof adapter.applyMetadata === 'function', 'Linear assignment apply requires the Linear adapter');
  check(typeof options.receiptPath === 'function', 'Linear assignment apply requires an external receipt path function');
  return applyAssignmentPlan({
    ...options,
    readCard: id => adapter.readItem(id),
    applyAssignee: async ({card, targetAssignee, mutationID: id, actor, planDigest}) => {
      const preview = await adapter.previewMetadata(card.id ?? card.identifier, {assignee: targetAssignee}, card);
      return adapter.applyMetadata(preview, {actor, mutationId: id, receiptPath: options.receiptPath(id), reason: 'Apply reviewed configured-assignee plan.', evidence: [`assignment-plan:${planDigest}`]});
    }
  });
}

export async function applyJiraAssignmentPlan({mutate, ...options} = {}) {
  check(typeof mutate === 'function', 'Jira assignment apply requires a mutation dispatcher');
  return applyAssignmentPlan({
    ...options,
    readCard: options.readCard,
    applyAssignee: async ({card, targetAssignee, mutationID: id, actor}) => mutate(createJiraAssignmentRequest({card, targetAssignee, mutationID: id, actor}))
  });
}
