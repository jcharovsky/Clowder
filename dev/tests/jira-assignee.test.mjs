import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveAcliJiraTenant, resolveJiraAssignee} from '../../scripts/jira-assignee.mjs';

const response = (status, body) => ({ok: status >= 200 && status < 300, status, json: async () => body});
const request = (body, status = 200) => resolveJiraAssignee({
  projectKey: 'FIX',
  configuredUser: 'account:1',
  baseUrl: 'https://jira.example',
  authorization: 'Bearer external-test-token',
  fetchImpl: async (url, options) => {
    assert.match(url.toString(), /project=FIX/);
    assert.match(url.toString(), /query=account%3A1/);
    assert.equal(options.headers.authorization, 'Bearer external-test-token');
    return response(status, body);
  }
});

test('accepts one active human Jira assignee without exposing response data', async () => {
  const result = await request([{accountId: 'account:1', active: true, accountType: 'atlassian', displayName: 'Private Name'}]);
  assert.equal(result.status, 'eligible');
  assert.equal(result.accountId, 'account:1');
  assert.match(result.digest, /^[a-f0-9]{64}$/);
  assert.equal(result.displayName, undefined);
});

test('classifies missing match, inactive account, ambiguity, authorization, and malformed responses', async () => {
  assert.equal((await request([])).status, 'unknown');
  assert.equal((await request([{accountId: 'account:1', active: false}])).status, 'inactive');
  assert.equal((await request([{accountId: 'account:1', active: true}, {accountId: 'account:1', active: true}])).status, 'ambiguous');
  assert.equal((await request({values: []})).status, 'unknown');
  assert.equal((await request({items: []})).status, 'malformed');
  assert.equal((await request({}, 401)).status, 'unauthorized');
});

test('fails closed without external authentication or a secure base URL', async () => {
  assert.equal((await resolveJiraAssignee({projectKey: 'FIX', configuredUser: 'account:1', baseUrl: 'https://jira.example'})).status, 'unavailable');
  assert.equal((await resolveJiraAssignee({projectKey: 'FIX', configuredUser: 'account:1', baseUrl: 'http://jira.example', authorization: 'Bearer x'})).status, 'unavailable');
  assert.equal((await resolveJiraAssignee({projectKey: 'FIX', configuredUser: 'account:1', baseUrl: 'https://user:password@jira.example', authorization: 'Bearer x'})).status, 'unavailable');
  assert.equal((await resolveJiraAssignee({projectKey: 'FIX', configuredUser: 'account:1', baseUrl: 'https://jira.example?token=private', authorization: 'Bearer x'})).status, 'unavailable');
});

test('compares REST eligibility with the ACLI project tenant before the REST read', async () => {
  const runCommand = async (command, args) => {
    assert.equal(command, 'acli');
    assert.deepEqual(args, ['jira', 'project', 'view', '--key', 'FIX', '--json']);
    return {stdout: JSON.stringify({self: 'https://jira.example/rest/api/3/project/10000'})};
  };
  const identity = await resolveAcliJiraTenant({projectKey: 'FIX', repo: '/tmp/repo', runCommand});
  assert.deepEqual(identity, {ok: true, status: 'eligible', host: 'jira.example'});
  const calls = [];
  const eligible = await resolveJiraAssignee({
    projectKey: 'FIX', configuredUser: 'account:1', baseUrl: 'https://jira.example',
    expectedTenant: 'https://jira.example', authorization: 'Bearer external-test-token',
    fetchImpl: async () => { calls.push('rest'); return response(200, [{accountId: 'account:1', active: true}]); }
  });
  assert.equal(eligible.status, 'eligible');
  assert.deepEqual(calls, ['rest']);
  const mismatch = await resolveJiraAssignee({
    projectKey: 'FIX', configuredUser: 'account:1', baseUrl: 'https://other.example',
    expectedTenant: 'https://jira.example', authorization: 'Bearer external-test-token',
    fetchImpl: async () => { throw new Error('REST must not be called on a mismatch'); }
  });
  assert.equal(mismatch.status, 'tenant-mismatch');
});

test('fails closed when the ACLI project response does not prove a tenant', async () => {
  const identity = await resolveAcliJiraTenant({
    projectKey: 'FIX', repo: '/tmp/repo',
    runCommand: async () => ({stdout: JSON.stringify({id: '10000', key: 'FIX'})})
  });
  assert.equal(identity.status, 'unavailable');
});
