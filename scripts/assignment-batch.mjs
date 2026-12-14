#!/usr/bin/env node

import {createHash} from 'node:crypto';
import {constants} from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import YAML from 'yaml';
import {LinearAdapter, externalPath, readPlain} from './linear-adapter.mjs';
import {resolveJiraAssignee} from './jira-assignee.mjs';

const exec = promisify(execFile);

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

function actorForCard(snapshot, defaultActor) {
  return ['Product Manager', 'Architect', 'Developer', 'Tester', 'Reviewer'].includes(snapshot?.status) ? snapshot.status : defaultActor;
}

export async function applyAssignmentPlan({plan, context = {}, readCard, applyAssignee, verifyReplay, actor = 'Orchestrator'} = {}) {
  validateAssignmentPlan(plan, context);
  check(typeof readCard === 'function', 'assignment apply requires a card reader');
  check(typeof applyAssignee === 'function', 'assignment apply requires a provider writer');
  const results = [];
  for (const entry of plan.entries) {
    if (entry.classification === 'already-matched') {
      let current;
      try { current = await readCard(entry['card-id']); } catch { results.push({'card-id': entry['card-id'], status: 'unresolved', reason: 'card-read-failed'}); continue; }
      const currentSnapshot = cardSnapshot(current);
      if (digest(currentSnapshot) !== entry['expected-snapshot-digest']) {
        results.push({'card-id': entry['card-id'], status: 'unresolved', reason: 'stale-card-snapshot'});
      } else {
        results.push({'card-id': entry['card-id'], status: 'already-matched'});
      }
      continue;
    }
    if (entry.classification === 'unresolved') {
      results.push({'card-id': entry['card-id'], status: 'unresolved', reason: entry.reason});
      continue;
    }
    let current;
    try { current = await readCard(entry['card-id']); } catch { results.push({'card-id': entry['card-id'], status: 'unresolved', reason: 'card-read-failed'}); continue; }
    const currentSnapshot = cardSnapshot(current);
    const id = mutationID(plan, entry['card-id']);
    const entryActor = actorForCard(currentSnapshot, actor);
    if (currentSnapshot.assignee === plan['target-assignee'] && digest(preserveSnapshot(currentSnapshot)) === digest(preserveSnapshot(entry['expected-snapshot']))) {
      const verified = typeof verifyReplay === 'function'
        ? await verifyReplay({card: current, entry, targetAssignee: plan['target-assignee'], mutationID: id, planDigest: plan['plan-digest'], actor: entryActor})
        : null;
      if (verified) {
        results.push({'card-id': entry['card-id'], status: 'replayed', 'mutation-id': id, receipt: verified === true ? null : verified});
        continue;
      }
      results.push({'card-id': entry['card-id'], status: 'unresolved', reason: 'stale-card-snapshot'});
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
    try {
      const receipt = await applyAssignee({card: current, targetAssignee: plan['target-assignee'], mutationID: id, actor: entryActor, planDigest: plan['plan-digest']});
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

function logicalJiraDescription(description) {
  const marker = creationMarker(description);
  if (marker && description.endsWith(`\n\n${marker}`)) return description.slice(0, -(`\n\n${marker}`.length));
  return description;
}

export function createJiraAssignmentRequest({card, targetAssignee, mutationID: id, actor = 'Orchestrator', reason = 'Apply reviewed configured-assignee plan.', evidence = ['assignment-plan'], nextAction = 'Verify the assignment receipt.'} = {}) {
  check(typeof card?.summary === 'string' && card.summary.length > 0, 'Jira assignment card summary is required');
  check(typeof card?.description === 'string' && card.description.length > 0, 'Jira assignment card description is required');
  check(typeof card?.key === 'string' || typeof card?.identifier === 'string', 'Jira assignment card key is required');
  const key = card.key ?? card.identifier;
  const description = logicalJiraDescription(card.description);
  const from = {summary: card.summary, description, assignee: card.assignee ?? null};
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
    verifyReplay: options.verifyReplay ?? (async ({entry, targetAssignee, mutationID: id, planDigest}) => verifyLinearReceipt(options.receiptPath(id), {cardID: entry['card-id'], targetAssignee, mutationID: id, planDigest})),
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
    applyAssignee: async ({card, targetAssignee, mutationID: id, actor, planDigest}) => mutate(createJiraAssignmentRequest({card, targetAssignee, mutationID: id, actor, evidence: [`assignment-plan:${planDigest}`]}))
  });
}

const CLI_USAGE = `Usage:
  node scripts/assignment-batch.mjs preview --repo REPOSITORY --plan PLAN.json [--allowlist ALLOWLIST.json]
  node scripts/assignment-batch.mjs apply --repo REPOSITORY --plan PLAN.json --receipt-dir RECEIPTS [--allowlist ALLOWLIST.json]

Preview reads the configured provider and writes a new external plan. Apply consumes that exact plan and writes per-card receipts plus a batch summary outside the consumer repository.
`;

function cliError(message) {
  throw new Error(`${message}\n\n${CLI_USAGE}`);
}

function parseCLI(argv) {
  if (argv.length === 0 || argv[0] === '--help' || argv[0] === '-h') return {help: true};
  const operation = argv.shift();
  if (!['preview', 'apply'].includes(operation)) cliError(`unsupported assignment batch operation: ${operation}`);
  const values = {operation};
  const options = new Set(['--repo', '--plan', '--allowlist', '--receipt-dir']);
  for (let index = 0; index < argv.length; index += 1) {
    const option = argv[index];
    if (option === '--help' || option === '-h') return {help: true};
    if (!options.has(option) || values[option] !== undefined || argv[index + 1] === undefined || argv[index + 1].startsWith('--')) cliError(`invalid assignment batch argument: ${option}`);
    values[option] = argv[index + 1];
    index += 1;
  }
  if (!values['--repo'] || !values['--plan']) cliError('assignment batch requires --repo and --plan');
  if (operation === 'apply' && !values['--receipt-dir']) cliError('apply requires --receipt-dir');
  if (operation === 'preview' && values['--receipt-dir']) cliError('--receipt-dir is valid only for apply');
  return values;
}

async function externalDirectory(repo, value, {create = false} = {}) {
  if (typeof value !== 'string' || !value || value.split(path.sep).some(part => part === '.env' || part.startsWith('.env.'))) cliError('external artifact path is invalid or sensitive');
  const absolute = path.resolve(value);
  if (absolute === repo || absolute.startsWith(`${repo}${path.sep}`)) cliError('external artifact path must be outside the consumer repository');
  if (create) await fsp.mkdir(absolute, {recursive: true, mode: 0o700});
  const parent = await fsp.realpath(path.dirname(absolute));
  const resolved = path.join(parent, path.basename(absolute));
  if (resolved === repo || resolved.startsWith(`${repo}${path.sep}`)) cliError('external artifact path must be outside the consumer repository');
  let stat;
  try { stat = await fsp.lstat(resolved); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (!stat || !stat.isDirectory() || stat.isSymbolicLink()) cliError(`receipt directory is not a regular directory: ${value}`);
  return resolved;
}

async function writeExternalJSON(file, value) {
  const handle = await fsp.open(file, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
  try { await handle.writeFile(`${JSON.stringify(value, null, 2)}\n`); await handle.sync(); } finally { await handle.close(); }
}

async function readExternalJSON(repo, file) {
  const safe = await externalPath(repo, file, true);
  let value;
  try { value = JSON.parse(await readPlain(safe)); } catch { cliError(`external JSON artifact is invalid: ${file}`); }
  return value;
}

function providerFromConfig(config) {
  const provider = config?.tracker?.provider;
  if (!['jira', 'linear'].includes(provider) || !object(config[provider]) || config[provider === 'jira' ? 'linear' : 'jira'] !== undefined) cliError('consumer configuration must select exactly one Jira or Linear provider');
  return provider;
}

function consumerScope(config, provider) {
  const repository = config.github?.repository;
  check(typeof repository === 'string' && repository.length > 0, 'consumer configuration requires github.repository for assignment provenance');
  const providerScope = provider === 'jira' ? config.jira?.['project-key'] : config.linear?.project;
  check(typeof providerScope === 'string' && providerScope.length > 0, `consumer configuration requires ${provider} provider scope`);
  return {'consumer-id': repository, repository, 'provider-scope': providerScope};
}

function sourceConfigDigest(config, provider) {
  return digest({provider, tracker: config.tracker, providerConfig: config[provider], repository: config.github?.repository});
}

function creationMarker(description) {
  if (typeof description !== 'string') return null;
  return description.split('\n').find(line => /^CLOWDER_(?:LINEAR|JIRA)_CREATION v1 /.test(line)) ?? null;
}

function provenanceFor(marker, scope) {
  if (!marker) return {};
  const repositoryToken = `repository=${scope.repository}`;
  return marker.includes(repositoryToken) ? {marker, scope, repository: scope.repository} : {marker};
}

const linearFields = ['id', 'uuid', 'title', 'description', 'projectMilestone', 'status', 'labels', 'teamId', 'projectId', 'parentId', 'assignee', 'assigneeId', 'priority', 'attachments', 'archivedAt'];

async function enumerateLinear({repo, config, scope}) {
  const adapter = new LinearAdapter({repo, config: config.linear});
  const discovered = await adapter.discoverScope();
  const rows = await adapter.pages('list_issues', {project: discovered.project.id, team: discovered.team.id, query: '', includeArchived: true, fields: linearFields}, 'issues');
  const cards = [];
  for (const row of rows) {
    const raw = await adapter.tool('get_issue', {id: row.uuid ?? row.id, fields: linearFields});
    const item = await adapter.normalize(raw);
    cards.push({...item, provider: 'linear', 'provider-scope': scope['provider-scope'], archived: raw.archivedAt != null, provenance: provenanceFor(creationMarker(raw.description), scope)});
  }
  return {adapter, cards};
}

function jiraDescription(value) {
  if (typeof value === 'string') return value.replace(/\n$/, '');
  if (!value || typeof value !== 'object') return '';
  if (value.type === 'text') return value.text ?? '';
  if (value.type === 'hardBreak') return '\n';
  if (Array.isArray(value.content)) {
    const body = value.content.map(jiraDescription).join('');
    return ['paragraph', 'heading'].includes(value.type) ? `${body}\n` : body;
  }
  return '';
}

function jiraCard(raw, scope) {
  const fields = raw?.fields ?? raw;
  const key = raw?.key ?? fields?.key ?? raw?.id;
  check(typeof key === 'string' && key.length > 0, 'Jira search result is missing an issue key');
  const links = Array.isArray(fields.issuelinks) ? fields.issuelinks : [];
  const linked = links.find(link => link?.type?.name === 'Child' && link.outwardIssue)?.outwardIssue?.key ?? null;
  const description = jiraDescription(fields.description);
  const label = Array.isArray(fields.labels) ? fields.labels[0] ?? null : null;
  const assignee = fields.assignee?.accountId ?? fields.assignee?.accountID ?? fields.assignee ?? null;
  return {
    provider: 'jira', key, identifier: key, project: scope['provider-scope'], 'provider-scope': scope['provider-scope'],
    'work-type': fields.issuetype?.name ?? null, status: fields.status?.name ?? null,
    'lifecycle-phase': typeof label === 'string' ? label.replaceAll('-', ' ') : null,
    summary: fields.summary ?? '', description, assignee,
    parent: fields.parent?.key ?? null, 'stage-parent': fields.parent?.key ?? null, 'linked-parent': linked,
    archived: fields.archived === true || fields.archivedAt != null, provenance: provenanceFor(creationMarker(description), scope)
  };
}

async function runAcli(repo, args) {
  const response = await exec('acli', args, {cwd: repo, shell: false, maxBuffer: 16 * 1024 * 1024});
  try { return JSON.parse(response.stdout); } catch { cliError('ACLI returned invalid JSON'); }
}

function jiraSearchRows(payload) {
  if (Array.isArray(payload)) return payload;
  for (const key of ['issues', 'values', 'items', 'results']) if (Array.isArray(payload?.[key])) return payload[key];
  cliError('ACLI Jira search response has no issue collection');
}

async function readJiraCard(repo, key, scope) {
  const raw = await runAcli(repo, ['jira', 'workitem', 'view', key, '--fields', 'key,summary,description,status,labels,issuetype,parent,issuelinks,assignee', '--json']);
  return jiraCard(raw, scope);
}

async function enumerateJira({repo, scope}) {
  const payload = await runAcli(repo, ['jira', 'workitem', 'search', '--jql', `project = ${scope['provider-scope']}`, '--paginate', '--json']);
  const keys = jiraSearchRows(payload).map(row => row?.key ?? row?.fields?.key ?? row?.id).filter(value => typeof value === 'string');
  const cards = [];
  for (const key of [...new Set(keys)]) cards.push(await readJiraCard(repo, key, scope));
  return {cards};
}

async function loadAllowlist(repo, file) {
  if (!file) return [];
  const value = await readExternalJSON(repo, file);
  check(Array.isArray(value), 'assignment allowlist must be a JSON array');
  return value;
}

async function loadConsumer(repoPath) {
  const repo = await fsp.realpath(repoPath);
  const config = YAML.parse(await readPlain(path.join(repo, '.clowder/project.yaml')));
  const provider = providerFromConfig(config);
  const scope = consumerScope(config, provider);
  const targetAssignee = config[provider].user;
  check(typeof targetAssignee === 'string' && targetAssignee.length > 0, `${provider}.user is required for assignment preview and apply`);
  return {repo, config, provider, scope, targetAssignee, sourceConfigDigest: sourceConfigDigest(config, provider)};
}

function stripProviderEnvelope(card) {
  const {'provider': _provider, 'provider-scope': _providerScope, provenance: _provenance, archived: _archived, locked: _locked, ...state} = card;
  return state;
}

async function readDurableReceipt(receiptPath) {
  try {
    return JSON.parse(await readPlain(receiptPath));
  } catch {
    return null;
  }
}

async function verifyJiraReceipt(receiptPath, {cardID, targetAssignee, mutationID: id, planDigest}) {
  const receipt = await readDurableReceipt(receiptPath);
  if (!object(receipt) || receipt.kind !== 'clowder-jira-mutation-receipt' || receipt.result !== 'passed') return null;
  if (receipt['mutation-id'] !== id || receipt.operation !== 'edit' || receipt.card?.key !== cardID) return null;
  if (receipt.after?.assignee !== targetAssignee) return null;
  if (!Array.isArray(receipt.change?.evidence) || !receipt.change.evidence.includes(`assignment-plan:${planDigest}`)) return null;
  return {receipt: receiptPath, mode: 'replayed', card: cardID};
}

async function verifyLinearReceipt(receiptPath, {cardID, targetAssignee, mutationID: id, planDigest}) {
  const receipt = await readDurableReceipt(receiptPath);
  if (!object(receipt) || receipt.kind !== 'clowder-linear-mutation-receipt' || receipt.result !== 'passed') return null;
  if (receipt['mutation-id'] !== id || receipt.operation !== 'edit') return null;
  if (receipt.item?.identifier !== cardID && receipt.item?.id !== cardID) return null;
  if (receipt.target?.assignee !== targetAssignee) return null;
  if (!Array.isArray(receipt.evidence) || !receipt.evidence.includes(`assignment-plan:${planDigest}`)) return null;
  return receipt;
}

async function applyLinearCLI({consumer, plan, receiptDir}) {
  const adapter = new LinearAdapter({repo: consumer.repo, config: consumer.config.linear});
  await adapter.discoverScope();
  const entries = new Map(plan.entries.map(entry => [entry['card-id'], entry]));
  const readCard = async id => {
    const entry = entries.get(id);
    const raw = await adapter.tool('get_issue', {id, fields: linearFields});
    const item = await adapter.normalize(raw);
    return {...item, provider: 'linear', 'provider-scope': entry?.['expected-snapshot']?.scope ?? consumer.scope['provider-scope'], archived: raw.archivedAt != null, provenance: provenanceFor(creationMarker(raw.description), consumer.scope)};
  };
  return applyAssignmentPlan({
    plan,
    readCard,
    verifyReplay: async ({entry, targetAssignee, mutationID: id, planDigest}) => verifyLinearReceipt(path.join(receiptDir, `${id}.json`), {cardID: entry['card-id'], targetAssignee, mutationID: id, planDigest}),
    applyAssignee: async ({card, targetAssignee, mutationID: id, actor, planDigest}) => {
      const expected = stripProviderEnvelope(card);
      const preview = await adapter.previewMetadata(expected.id, {assignee: targetAssignee}, expected);
      return adapter.applyMetadata(preview, {actor, mutationId: id, receiptPath: path.join(receiptDir, `${id}.json`), reason: 'Apply reviewed configured-assignee plan.', evidence: [`assignment-plan:${planDigest}`]});
    }
  });
}

async function applyJiraCLI({consumer, plan, receiptDir}) {
  const {resolveAcliJiraTenant} = await import('./jira-assignee.mjs');
  const identity = await resolveAcliJiraTenant({projectKey: consumer.config.jira['project-key'], repo: consumer.repo});
  check(identity.ok, identity.diagnostic ?? 'Jira ACLI tenant identity is unavailable');
  const eligibility = await resolveJiraAssignee({
    projectKey: consumer.config.jira['project-key'], configuredUser: consumer.targetAssignee,
    baseUrl: consumer.config.jira['rest-base-url'] ?? process.env.CLOWDER_JIRA_REST_BASE_URL,
    authorization: process.env.CLOWDER_JIRA_REST_AUTHORIZATION,
    expectedTenant: `https://${identity.host}`
  });
  check(eligibility.ok, eligibility.diagnostic ?? 'Jira configured assignee is not eligible');
  const tempRoot = await fsp.mkdtemp(path.join('/tmp', 'clowder-assignment-'));
  try {
    const readCard = async id => readJiraCard(consumer.repo, id, consumer.scope);
    return await applyAssignmentPlan({
      plan,
      readCard,
      verifyReplay: async ({entry, targetAssignee, mutationID: id, planDigest}) => verifyJiraReceipt(path.join(receiptDir, `${id}.json`), {cardID: entry['card-id'], targetAssignee, mutationID: id, planDigest}),
      applyAssignee: async ({card, targetAssignee, mutationID: id, actor, planDigest}) => {
        const request = createJiraAssignmentRequest({card, targetAssignee, mutationID: id, actor, evidence: [`assignment-plan:${planDigest}`]});
        const requestPath = path.join(tempRoot, `${id}.request.json`);
        await writeExternalJSON(requestPath, request);
        const receiptPath = path.join(receiptDir, `${id}.json`);
        const result = await exec(path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'tracker-mutate.sh'), ['--repo', consumer.repo, '--request', requestPath, '--receipt', receiptPath, '--json'], {cwd: consumer.repo, shell: false, maxBuffer: 4 * 1024 * 1024});
        try { return JSON.parse(result.stdout); } catch { cliError('Jira mutation dispatcher returned invalid JSON'); }
      }
    });
  } finally {
    await fsp.rm(tempRoot, {recursive: true, force: true});
  }
}

async function writeBatchResult(receiptDir, plan, result) {
  const file = path.join(receiptDir, `${plan['batch-id']}-${Date.now()}-summary.json`);
  await writeExternalJSON(file, result);
  return file;
}

export async function runCLI(argv = process.argv.slice(2)) {
  const values = parseCLI([...argv]);
  if (values.help) { process.stdout.write(CLI_USAGE); return; }
  const consumer = await loadConsumer(values['--repo']);
  const allowlist = await loadAllowlist(consumer.repo, values['--allowlist']);
  if (values.operation === 'preview') {
    const enumeration = consumer.provider === 'linear' ? await enumerateLinear({repo: consumer.repo, config: consumer.config, scope: consumer.scope}) : await enumerateJira({repo: consumer.repo, scope: consumer.scope});
    const plan = buildAssignmentPlan({provider: consumer.provider, consumerScope: consumer.scope, sourceConfigDigest: consumer.sourceConfigDigest, targetAssignee: consumer.targetAssignee, entries: enumeration.cards, allowlist});
    validateAssignmentPlan(plan, {provider: consumer.provider, consumerScope: consumer.scope, sourceConfigDigest: consumer.sourceConfigDigest, targetAssignee: consumer.targetAssignee});
    const planPath = await externalPath(consumer.repo, values['--plan'], false);
    await writeExternalJSON(planPath, plan);
    process.stdout.write(`${JSON.stringify({ok: true, operation: 'preview', provider: consumer.provider, plan: planPath, 'plan-digest': plan['plan-digest'], entries: plan.entries.length})}\n`);
    return;
  }
  const plan = await readExternalJSON(consumer.repo, values['--plan']);
  validateAssignmentPlan(plan, {provider: consumer.provider, consumerScope: consumer.scope, sourceConfigDigest: consumer.sourceConfigDigest, targetAssignee: consumer.targetAssignee});
  const receiptDir = await externalDirectory(consumer.repo, values['--receipt-dir'], {create: true});
  const result = consumer.provider === 'linear' ? await applyLinearCLI({consumer, plan, receiptDir}) : await applyJiraCLI({consumer, plan, receiptDir});
  const summary = await writeBatchResult(receiptDir, plan, result);
  process.stdout.write(`${JSON.stringify({...result, summary})}\n`);
  if (result.result !== 'passed') process.exitCode = 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCLI().catch(error => { process.stderr.write(`clowder: assignment batch: ${error.message}\n`); process.exitCode = 1; });
}
