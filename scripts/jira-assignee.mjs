#!/usr/bin/env node
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import process from 'node:process';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import YAML from 'yaml';

const exec = promisify(execFile);
const statuses = new Set(['eligible', 'unknown', 'inactive', 'ambiguous', 'unauthorized', 'unavailable', 'tenant-mismatch', 'malformed']);

function fail(message) {
  throw new Error(message);
}

function result(status, details = {}) {
  if (!statuses.has(status)) fail(`invalid Jira assignee result: ${status}`);
  return {ok: status === 'eligible', status, ...details};
}

function accountId(value) {
  return typeof value === 'string' && /^[A-Za-z0-9:_-]{1,255}$/.test(value);
}

function baseURL(value) {
  if (typeof value !== 'string' || !value) return null;
  let parsed;
  try { parsed = new URL(value); } catch { return null; }
  if (parsed.protocol !== 'https:') return null;
  if (!parsed.hostname || parsed.username || parsed.password || parsed.search || parsed.hash) return null;
  return parsed.toString().replace(/\/$/, '');
}

export function jiraTenantHost(value) {
  const root = baseURL(value);
  if (!root) return null;
  try { return new URL(root).hostname.toLowerCase().replace(/\.$/, ''); } catch { return null; }
}

export async function resolveAcliJiraTenant({projectKey, repo, runCommand = exec} = {}) {
  if (typeof projectKey !== 'string' || !/^[A-Z][A-Z0-9]+$/.test(projectKey)) {
    return {ok: false, status: 'malformed', diagnostic: 'Jira project key is invalid'};
  }
  try {
    const response = await runCommand('acli', ['jira', 'project', 'view', '--key', projectKey, '--json'], {
      cwd: repo,
      maxBuffer: 1024 * 1024,
      shell: false
    });
    let payload;
    try { payload = JSON.parse(response.stdout); } catch { return {ok: false, status: 'unavailable', diagnostic: 'ACLI Jira project identity is not valid JSON'}; }
    const candidates = [];
    const collect = value => {
      if (!value || typeof value !== 'object') return;
      for (const [key, child] of Object.entries(value)) {
        if (['self', 'url', 'site', 'baseUrl'].includes(key) && typeof child === 'string') candidates.push(child);
        else if (child && typeof child === 'object') collect(child);
      }
    };
    collect(payload);
    const hosts = [...new Set(candidates.map(jiraTenantHost).filter(Boolean))];
    if (hosts.length !== 1) return {ok: false, status: 'unavailable', diagnostic: 'ACLI Jira project identity is unavailable or ambiguous'};
    return {ok: true, status: 'eligible', host: hosts[0]};
  } catch {
    return {ok: false, status: 'unavailable', diagnostic: 'ACLI Jira project identity is unavailable'};
  }
}

function responseAccounts(payload) {
  if (Array.isArray(payload)) return payload;
  if (payload && Array.isArray(payload.values)) return payload.values;
  return null;
}

export async function resolveJiraAssignee({projectKey, configuredUser, baseUrl, authorization, expectedTenant, fetchImpl = fetch} = {}) {
  if (!accountId(configuredUser)) return result('unknown', {diagnostic: 'jira.user is missing or invalid'});
  const root = baseURL(baseUrl);
  if (!root) return result('unavailable', {diagnostic: 'Jira REST base URL is missing or must use https'});
  if (expectedTenant !== undefined) {
    const expectedHost = jiraTenantHost(expectedTenant);
    const restHost = jiraTenantHost(root);
    if (!expectedHost || !restHost) return result('unavailable', {diagnostic: 'Jira REST and ACLI tenant identity is indeterminate'});
    if (expectedHost !== restHost) return result('tenant-mismatch', {diagnostic: 'Jira REST and ACLI tenant identity differs'});
  }
  if (typeof authorization !== 'string' || !authorization.trim()) return result('unavailable', {diagnostic: 'Jira REST authentication is unavailable'});
  if (typeof projectKey !== 'string' || !/^[A-Z][A-Z0-9]+$/.test(projectKey)) return result('malformed', {diagnostic: 'Jira project key is invalid'});

  const endpoint = new URL('/rest/api/3/user/assignable/search', `${root}/`);
  endpoint.searchParams.set('project', projectKey);
  endpoint.searchParams.set('query', configuredUser);
  let response;
  try {
    response = await fetchImpl(endpoint, {
      headers: {accept: 'application/json', authorization},
      redirect: 'error'
    });
  } catch {
    return result('unavailable', {diagnostic: 'Jira REST eligibility endpoint is unavailable'});
  }
  if (response.status === 401 || response.status === 403) return result('unauthorized', {diagnostic: 'Jira REST eligibility authorization was rejected'});
  if (!response.ok) return result('unavailable', {diagnostic: `Jira REST eligibility endpoint returned HTTP ${response.status}`});
  let payload;
  try { payload = await response.json(); } catch { return result('malformed', {diagnostic: 'Jira REST eligibility response is not valid JSON'}); }
  const accounts = responseAccounts(payload);
  if (!accounts || accounts.some(item => !item || typeof item !== 'object')) return result('malformed', {diagnostic: 'Jira REST eligibility response has an invalid shape'});
  const matches = accounts.filter(item => item.accountId === configuredUser);
  if (matches.length > 1) return result('ambiguous', {diagnostic: 'Jira REST returned multiple matching assignees'});
  if (matches.length === 0) return result('unknown', {diagnostic: 'configured Jira user is not assignable in the project'});
  const match = matches[0];
  if (match.active === false || match.accountType === 'app' || match.accountType === 'atlassian-system') {
    return result('inactive', {diagnostic: 'configured Jira user is inactive or not a human account'});
  }
  const digest = createHash('sha256').update(JSON.stringify({project: projectKey, accountId: configuredUser, active: match.active !== false})).digest('hex');
  return result('eligible', {accountId: configuredUser, digest});
}

async function main() {
  const args = process.argv.slice(2);
  const repoIndex = args.indexOf('--repo');
  if (repoIndex < 0 || !args[repoIndex + 1]) fail('--repo is required');
  const repo = await fs.realpath(args[repoIndex + 1]);
  const config = YAML.parse(await fs.readFile(path.join(repo, '.clowder/project.yaml'), 'utf8'));
  const jira = config.jira ?? {};
  const identity = await resolveAcliJiraTenant({projectKey: jira['project-key'], repo});
  if (!identity.ok) {
    process.stdout.write(`${JSON.stringify(identity)}\n`);
    process.exitCode = 1;
    return;
  }
  const output = await resolveJiraAssignee({
    projectKey: jira['project-key'],
    configuredUser: jira.user,
    baseUrl: jira['rest-base-url'] ?? process.env.CLOWDER_JIRA_REST_BASE_URL,
    authorization: process.env.CLOWDER_JIRA_REST_AUTHORIZATION,
    expectedTenant: `https://${identity.host}`
  });
  process.stdout.write(`${JSON.stringify(output)}\n`);
  if (!output.ok) process.exitCode = 1;
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch(error => {
  process.stderr.write(`clowder: Jira assignee eligibility: ${error.message}\n`);
  process.exitCode = 1;
});
