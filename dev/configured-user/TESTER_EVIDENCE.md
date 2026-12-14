# Configured assignment Tester evidence

## STATUS

Slice 1 Jira assignee eligibility is accepted for its local provider boundary. Live acceptance remains blocked by an unverified REST-to-ACLI tenant binding.

## SOURCES

- `dev/configured-user/PRD.md` acceptance outcomes A2 and A3.
- `dev/configured-user/TECHNICAL_DESIGN.md`, Jira capability and eligibility sections.
- `dev/configured-user/TEST_PLAN.md`, cases A2 through A4 and the tenant authentication constraint.
- `scripts/jira-assignee.mjs` and `scripts/jira-entity-mutate.sh` at `d7ff852`.
- `dev/tests/jira-assignee.test.mjs` and `dev/tests/jira-entity-mutate.sh`.

## OUTPUTS

- Focused independent retest of the official REST eligibility seam, ACLI create boundary, reread, receipt, and recovery fixture.
- No product code or fixture changes.

## EVIDENCE

| Check | Result |
| --- | --- |
| `node --test dev/tests/jira-assignee.test.mjs` | 3 passed, 0 failed. |
| `./dev/tests/jira-entity-mutate.sh` | Passed. The configured account reached ACLI create, the reread preserved the account, recovery produced `recovered`, and replay produced `replayed` without a duplicate card. |
| `node --test dev/tests/jira-assignee.test.mjs dev/tests/linear-integration.test.mjs` | 11 passed, 0 failed. The Linear compatibility cases remained green. |
| `acli jira auth status --help` and `acli jira auth switch --help` | ACLI documents account status and switching by site, email, or both. No stable noninteractive site identity output was established because the live account was not queried. |

The eligibility fixture verified an HTTPS base URL, project-scoped query, external Authorization header, redirect rejection, and sanitized results. It covered eligible, unknown, inactive, ambiguous, unauthorized, malformed, unavailable, missing-authentication, insecure-host, userinfo, and query-bearing URL inputs. Rejected eligibility paths did not invoke ACLI or emit a receipt.

## DECISIONS

- The local REST boundary is correctly fail-closed for authentication, host syntax, redirects, response shape, and account eligibility.
- ACLI remains the only Jira write boundary. The successful fixture create and recovery path carries `--assignee account:fixture` and rereads the same account ID.

## DEFECTS

### D1, P1, REST eligibility is not bound to the ACLI tenant

**Reproduction.** Configure `jira.rest-base-url` for `https://tenant-a.atlassian.net` while the authenticated ACLI session writes to `tenant-b.atlassian.net`. The eligibility reader queries tenant A using the configured project key and account ID. The subsequent ACLI create or assignment writes to tenant B. The implementation checks that the REST URL is HTTPS and that the response contains the configured account, but it does not compare the REST host with the active ACLI site or verify a shared tenant identity.

**Impact.** A user can be reported eligible for one tenant while the mutation targets another. A project key and account ID are not sufficient cross-tenant identity. This can produce a false eligibility result, an avoidable write failure, or assignment to an unintended account if identifiers overlap.

**Evidence.** `resolveJiraAssignee` accepts an arbitrary secure host and receives no ACLI site identity. The inspected ACLI help documents `auth switch --site`, but the implementation neither selects a site nor reads a stable current-site identity. The deterministic tests assert the requested host and header, but do not assert that the host is the active ACLI tenant.

**Required outcome.** Bind the REST reader and ACLI mutation to one configured Jira site. The Doctor and creation gate must fail closed when the active ACLI site cannot be established or differs from the REST host. Add a fixture with two tenants and assert zero ACLI writes on mismatch. A documented, stable ACLI site identity or an approved external binding is required before live acceptance.

## ASSUMPTIONS

- The user-approved REST capability supplies authentication externally and is read-only. No credential value was inspected or persisted.
- The configured account ID is intended to be stable within one Jira tenant and is not a cross-tenant identity proof.

## RISKS

- Live Jira creation and assignment should remain blocked until D1 is resolved. The existing no-auth and unavailable diagnostics do not detect a valid but unrelated tenant.

## QUESTIONS

- Which supported ACLI or external authentication surface provides a stable current site identity that Clowder may compare with `jira.rest-base-url` without switching accounts or reading secrets?

## NEXT_GATE

Developer remediation of D1, followed by a focused Tester retest with tenant-mismatch and zero-write fixtures. The other Slice 1 local checks are green.
